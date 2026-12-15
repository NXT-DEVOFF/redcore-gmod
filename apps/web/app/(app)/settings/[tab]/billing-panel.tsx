'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check, ExternalLink, ShieldCheck } from 'lucide-react';
import {
  COMMERCIAL_TERMS_VERSION,
  formatCommercialPrice,
  type CommercialPlan,
  type CommercialPlanKey,
} from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  InlineNotice,
  LoadingBlock,
} from '@/components/ui';

interface BillingPlanView extends CommercialPlan {
  available: boolean;
}

interface BillingStatus {
  configured: boolean;
  webhookConfigured: boolean;
  termsVersion: string;
  currency: string;
  plans: BillingPlanView[];
}

export function BillingPanel(): React.ReactElement {
  const { can } = useSession();
  const toast = useToast();
  const status = useAsync<BillingStatus>(() => api<BillingStatus>('/billing/status'));
  const [accepted, setAccepted] = React.useState(false);
  const [checkoutPlan, setCheckoutPlan] = React.useState<CommercialPlanKey | null>(null);
  const canManage = can('settings.manage');

  const startCheckout = async (plan: BillingPlanView) => {
    if (!accepted) {
      toast.error('CGU non acceptées', 'Cochez la case d’acceptation avant de souscrire.');
      return;
    }
    if (!canManage) {
      toast.error('Accès refusé', 'La permission settings.manage est requise pour souscrire.');
      return;
    }
    setCheckoutPlan(plan.key);
    try {
      const response = await api<{ url: string }>('/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ planKey: plan.key, acceptedTerms: true }),
      });
      if (!response.url) throw new Error('Stripe n’a pas renvoyé d’URL de paiement.');
      window.location.assign(response.url);
    } catch (caught) {
      toast.error('Paiement indisponible', errorMessage(caught));
      await status.reload(true);
    } finally {
      setCheckoutPlan(null);
    }
  };

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="Abonnement et paiement"
          subtitle="Une offre mensuelle par installation. Le paiement est traité par Stripe."
          action={
            <Badge tone={status.data?.configured ? 'success' : 'warning'}>
              {status.data?.configured ? 'Paiement configuré' : 'Paiement non configuré'}
            </Badge>
          }
        />
        <CardBody className="space-y-4">
          {status.loading && !status.data ? <LoadingBlock /> : null}
          {status.error ? (
            <InlineNotice tone="danger" title="État de facturation indisponible">
              {status.error}
            </InlineNotice>
          ) : null}

          {status.data ? (
            <>
              {!status.data.configured ? (
                <InlineNotice tone="warning" title="Checkout non configuré">
                  Le propriétaire doit renseigner les clés Stripe et les trois prix récurrents dans
                  la configuration serveur. Aucun achat ne peut être simulé depuis cette page.
                </InlineNotice>
              ) : null}

              <div className="flex items-start gap-2 rounded-lg border border-line bg-base/40 p-3">
                <input
                  id="billing-terms"
                  type="checkbox"
                  checked={accepted}
                  disabled={!canManage}
                  onChange={(event) => setAccepted(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                />
                <label htmlFor="billing-terms" className="text-[11.5px] leading-relaxed text-muted">
                  J’accepte les{' '}
                  <Link href="/legal/cgu" target="_blank" className="text-accent-bright underline">
                    CGU/CGV
                  </Link>{' '}
                  et la{' '}
                  <Link
                    href="/legal/confidentialite"
                    target="_blank"
                    className="text-accent-bright underline"
                  >
                    politique de confidentialité
                  </Link>{' '}
                  dans leur version <span className="font-mono text-[10.5px]">{COMMERCIAL_TERMS_VERSION}</span>.
                  Je comprends que l’abonnement est mensuel et se renouvelle automatiquement.
                </label>
              </div>

              <div className="grid gap-3 lg:grid-cols-3">
                {status.data.plans.map((plan) => (
                  <div
                    key={plan.key}
                    className={`flex flex-col rounded-xl border p-3.5 ${
                      plan.recommended ? 'border-accent/40 bg-accent-soft/20' : 'border-line bg-base/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold text-ink">{plan.name}</p>
                      {plan.recommended ? <Badge tone="accent">Recommandé</Badge> : null}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-faint">{plan.tagline}</p>
                    <p className="mt-3 text-[22px] font-semibold text-ink">
                      {formatCommercialPrice(plan.priceMonthlyCents, plan.currency)}
                      <span className="ml-1 text-[10px] font-normal text-faint">/ mois HT</span>
                    </p>
                    <p className="mt-0.5 text-[10px] text-faint">
                      {plan.limits.servers} serveur(s) · {plan.limits.staffSeats} comptes ·{' '}
                      {plan.limits.retentionDays} j
                    </p>
                    <ul className="mt-3 flex-1 space-y-1.5">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex gap-1.5 text-[11px] text-muted">
                          <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <Button
                      type="button"
                      size="sm"
                      variant={plan.recommended ? 'primary' : 'secondary'}
                      className="mt-3 w-full"
                      disabled={!canManage || !accepted || !plan.available || !status.data?.configured}
                      loading={checkoutPlan === plan.key}
                      onClick={() => void startCheckout(plan)}
                    >
                      {plan.available ? 'Souscrire' : 'Prix non configuré'}
                    </Button>
                  </div>
                ))}
              </div>

              <InlineNotice tone="info" title="Après le paiement">
                Le webhook Stripe est vérifié et journalisé. L’activation de l’offre reste une
                étape d’administration explicite tant que le provisionnement automatique n’est pas
                raccordé. Conservez l’identifiant de session et contactez le support si l’offre
                n’est pas active.
              </InlineNotice>
            </>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 text-accent-bright" />
            <p className="max-w-2xl text-[11px] leading-relaxed text-faint">
              REDCORE ne collecte aucune donnée de carte. Le checkout est hébergé par Stripe ;
              l’API vérifie la signature du webhook sur le corps brut et ne conserve que des
              métadonnées d’abonnement.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-muted hover:border-line-strong hover:text-ink"
            >
              Voir les offres <ExternalLink className="h-3 w-3" />
            </Link>
            <Link
              href="/legal/cgu"
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-muted hover:border-line-strong hover:text-ink"
            >
              CGU/CGV <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
