import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  COMMERCIAL_PLANS,
  COMMERCIAL_TERMS_VERSION,
  getCommercialPlan,
  type CommercialPlan,
  type CommercialPlanKey,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { fetchWithTimeout, readJsonLimited } from '../common/http';
import type { AuthUser } from '../common/types';
import { env } from '../config/env';

const STRIPE_API = 'https://api.stripe.com/v1';
const STRIPE_TIMEOUT_MS = 15_000;
const STRIPE_MAX_RESPONSE_BYTES = 32_000;
const STRIPE_SIGNATURE_TOLERANCE_SEC = 300;

interface StripeCheckoutSession {
  id?: string;
  url?: string;
}

interface StripeErrorBody {
  error?: { code?: string; message?: string };
}

interface StripeEvent {
  id?: string;
  type?: string;
  data?: {
    object?: {
      id?: string;
      mode?: string;
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      subscription?: string;
      customer?: string;
      metadata?: Record<string, string>;
    };
  };
}

export interface BillingPlanView extends CommercialPlan {
  available: boolean;
}

function checkoutUrl(): string {
  return `${env.appOrigin}/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`;
}

function cancelUrl(): string {
  return `${env.appOrigin}/settings/billing?checkout=cancelled`;
}

function priceIdFor(plan: CommercialPlan): string | null {
  switch (plan.key) {
    case 'essentiel':
      return env.stripePriceEssentiel;
    case 'pro':
      return env.stripePricePro;
    case 'reseau':
      return env.stripePriceReseau;
    default:
      return null;
  }
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger('Billing');

  constructor(private readonly audit: AuditService) {}

  status(): {
    configured: boolean;
    webhookConfigured: boolean;
    termsVersion: string;
    currency: string;
    plans: BillingPlanView[];
  } {
    return {
      configured: this.checkoutConfigured(),
      webhookConfigured: Boolean(env.stripeWebhookSecret),
      termsVersion: COMMERCIAL_TERMS_VERSION,
      currency: 'EUR',
      plans: COMMERCIAL_PLANS.map((plan) => ({
        ...plan,
        available: Boolean(priceIdFor(plan) && env.stripeSecretKey && env.stripeWebhookSecret),
      })),
    };
  }

  async createCheckout(
    planKey: CommercialPlanKey,
    acceptedTerms: boolean,
    actor: AuthUser,
  ): Promise<{ id: string; url: string; planKey: CommercialPlanKey; termsVersion: string }> {
    if (!acceptedTerms) {
      throw new BadRequestException({
        code: 'TERMS_NOT_ACCEPTED',
        message: 'Vous devez accepter les CGU avant de souscrire.',
      });
    }
    if (!this.checkoutConfigured()) {
      throw new ServiceUnavailableException({
        code: 'BILLING_NOT_CONFIGURED',
        message:
          'Le paiement n’est pas encore configuré. Renseignez STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET et les trois prix Stripe.',
      });
    }

    const plan = getCommercialPlan(planKey);
    if (!plan) {
      throw new BadRequestException({ code: 'PLAN_NOT_FOUND', message: 'Offre inconnue.' });
    }
    const price = priceIdFor(plan);
    if (!price) {
      throw new ServiceUnavailableException({
        code: 'BILLING_PRICE_NOT_CONFIGURED',
        message: `Le prix Stripe de l’offre ${plan.name} n’est pas configuré.`,
      });
    }

    const body = new URLSearchParams();
    body.set('mode', 'subscription');
    body.set('locale', 'fr');
    body.set('success_url', checkoutUrl());
    body.set('cancel_url', cancelUrl());
    body.set('customer_email', actor.email);
    body.set('client_reference_id', actor.id);
    body.set('allow_promotion_codes', 'true');
    body.set('billing_address_collection', 'auto');
    body.set('line_items[0][price]', price);
    body.set('line_items[0][quantity]', '1');
    body.set('metadata[planKey]', plan.key);
    body.set('metadata[userId]', actor.id);
    body.set('metadata[termsVersion]', COMMERCIAL_TERMS_VERSION);
    body.set('subscription_data[metadata][planKey]', plan.key);
    body.set('subscription_data[metadata][userId]', actor.id);
    body.set('subscription_data[metadata][termsVersion]', COMMERCIAL_TERMS_VERSION);

    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${STRIPE_API}/checkout/sessions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.stripeSecretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body,
        },
        STRIPE_TIMEOUT_MS,
      );
    } catch {
      throw new BadGatewayException({
        code: 'STRIPE_UNREACHABLE',
        message: 'Stripe ne répond pas pour le moment. Réessayez dans quelques instants.',
      });
    }

    let payload: StripeCheckoutSession & StripeErrorBody = {};
    try {
      payload = await readJsonLimited<StripeCheckoutSession & StripeErrorBody>(
        response,
        STRIPE_MAX_RESPONSE_BYTES,
      );
    } catch {
      payload = {};
    }

    if (!response.ok) {
      this.logger.warn(
        `Stripe checkout HTTP ${response.status} (${payload.error?.code ?? 'sans code'}).`,
      );
      throw new BadGatewayException({
        code: 'STRIPE_CHECKOUT_FAILED',
        message: 'Stripe n’a pas pu créer la session de paiement. Vérifiez le prix et la configuration Stripe.',
        details: { stripeCode: payload.error?.code ?? null },
      });
    }

    if (!payload.id || !payload.url) {
      throw new BadGatewayException({
        code: 'STRIPE_BAD_RESPONSE',
        message: 'Stripe a renvoyé une session de paiement incomplète.',
      });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(payload.url);
    } catch {
      throw new BadGatewayException({
        code: 'STRIPE_BAD_RESPONSE',
        message: 'Stripe a renvoyé une URL de paiement invalide.',
      });
    }
    if (parsedUrl.protocol !== 'https:') {
      throw new BadGatewayException({
        code: 'STRIPE_BAD_RESPONSE',
        message: 'Stripe a renvoyé une URL de paiement non HTTPS.',
      });
    }

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'billing.checkout.created',
      targetType: 'billing',
      targetId: payload.id,
      metadata: {
        planKey: plan.key,
        termsVersion: COMMERCIAL_TERMS_VERSION,
        amountMonthlyCents: plan.priceMonthlyCents,
        currency: plan.currency,
      },
    });

    return {
      id: payload.id,
      url: parsedUrl.toString(),
      planKey: plan.key,
      termsVersion: COMMERCIAL_TERMS_VERSION,
    };
  }

  /**
   * Verifie l'authenticite du webhook Stripe sur le corps brut, puis journalise
   * l'evenement. Aucun secret, moyen de paiement ou donnee de carte n'est stocke.
   */
  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<{ received: true }> {
    const secret = env.stripeWebhookSecret;
    if (!secret) {
      throw new ServiceUnavailableException({
        code: 'BILLING_WEBHOOK_NOT_CONFIGURED',
        message: 'Le webhook Stripe n’est pas configuré.',
      });
    }
    if (!rawBody || !signature) {
      throw new BadRequestException({
        code: 'STRIPE_SIGNATURE_MISSING',
        message: 'Signature Stripe absente.',
      });
    }
    if (!this.verifySignature(rawBody, signature, secret)) {
      throw new BadRequestException({
        code: 'STRIPE_SIGNATURE_INVALID',
        message: 'Signature Stripe invalide.',
      });
    }

    let event: StripeEvent;
    try {
      event = JSON.parse(rawBody.toString('utf8')) as StripeEvent;
    } catch {
      throw new BadRequestException({
        code: 'STRIPE_BAD_PAYLOAD',
        message: 'Charge utile Stripe illisible.',
      });
    }

    const object = event.data?.object;
    const metadata = object?.metadata ?? {};
    const planKey = typeof metadata.planKey === 'string' ? metadata.planKey : null;
    const plan = planKey ? getCommercialPlan(planKey) : undefined;

    if (event.type === 'checkout.session.completed') {
      await this.audit.log({
        actorId: metadata.userId ?? null,
        actorLabel: 'stripe',
        action: 'billing.checkout.completed',
        targetType: 'billing',
        targetId: object?.id ?? event.id ?? null,
        metadata: {
          planKey: plan?.key ?? planKey,
          termsVersion: metadata.termsVersion ?? null,
          mode: object?.mode ?? null,
          paymentStatus: object?.payment_status ?? null,
          amountTotal: object?.amount_total ?? null,
          currency: object?.currency ?? null,
          subscription: object?.subscription ?? null,
          customer: object?.customer ?? null,
        },
      });
    } else if (event.type === 'invoice.payment_failed' || event.type === 'customer.subscription.deleted') {
      await this.audit.log({
        actorId: metadata.userId ?? null,
        actorLabel: 'stripe',
        action: `billing.${event.type ?? 'event'}`,
        targetType: 'billing',
        targetId: object?.id ?? event.id ?? null,
        metadata: { planKey: plan?.key ?? planKey },
      });
    }

    return { received: true };
  }

  private checkoutConfigured(): boolean {
    return Boolean(
      env.stripeSecretKey &&
        env.stripeWebhookSecret &&
        env.stripePriceEssentiel &&
        env.stripePricePro &&
        env.stripePriceReseau,
    );
  }

  private verifySignature(rawBody: Buffer, header: string, secret: string): boolean {
    const fields = new Map<string, string[]>();
    for (const part of header.split(',')) {
      const separator = part.indexOf('=');
      if (separator <= 0) continue;
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      const current = fields.get(key) ?? [];
      current.push(value);
      fields.set(key, current);
    }

    const timestamp = fields.get('t')?.[0];
    const signatures = fields.get('v1') ?? [];
    if (!timestamp || signatures.length === 0 || !/^\d+$/.test(timestamp)) return false;

    const timestampSeconds = Number.parseInt(timestamp, 10);
    if (!Number.isFinite(timestampSeconds)) return false;
    if (Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) > STRIPE_SIGNATURE_TOLERANCE_SEC) {
      return false;
    }

    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest();
    return signatures.some((signature) => {
      if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
      const provided = Buffer.from(signature, 'hex');
      return provided.length === expected.length && timingSafeEqual(provided, expected);
    });
  }
}
