import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuditService } from '../common/audit.service';
import { CryptoService } from '../common/crypto.service';
import { fetchWithTimeout, readJsonLimited } from '../common/http';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { DiscordApplicationService } from './discord-application.service';

const DISCORD_TIMEOUT_MS = 12_000;
const DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com']);

function isValidDiscordWebhook(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' &&
      DISCORD_HOSTS.has(parsed.hostname.toLowerCase()) &&
      /^\/api\/webhooks\/\d{10,25}\/[A-Za-z0-9_-]{20,200}\/?$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

/**
 * Envoi de messages administratifs vers le webhook Discord configure et
 * exposition de l'etat reel de l'application Discord (OAuth + interactions).
 * Aucune capacite n'est annoncee disponible sans configuration verifiee.
 */
@Injectable()
export class DiscordService {
  private readonly logger = new Logger('Discord');

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly application: DiscordApplicationService,
  ) {}

  async status(actorId?: string) {
    const config = await this.prisma.patchNotesIntegration.findFirst();
    let masked: string | null = null;
    let readable = false;
    if (config) {
      try {
        const url = this.crypto.decrypt(config.encryptedDiscordWebhook);
        masked = url.replace(/\/api\/webhooks\/(\d+)\/[A-Za-z0-9_-]+/, '/api/webhooks/$1/••••••••');
        readable = isValidDiscordWebhook(url);
      } catch {
        masked = '•••••••• (illisible)';
      }
    }

    const application = await this.application.summary(actorId);
    return {
      configured: Boolean(config),
      enabled: config?.enabled ?? false,
      webhookMasked: masked,
      webhookValid: readable,
      updatedAt: config?.updatedAt.toISOString() ?? null,
      application: application.application,
      account: application.account,
      capabilities: [
        { key: 'patch-notes', label: 'Publication des patch notes', available: Boolean(config?.enabled) },
        { key: 'admin-messages', label: 'Messages et alertes staff', available: Boolean(config?.enabled) },
        { key: 'automation-webhook', label: 'Action webhook des automatisations', available: Boolean(config?.enabled) },
        {
          key: 'account-linking',
          label: 'Liaison de comptes Discord / Steam',
          available: application.capabilities.accountLinking,
          requires: application.capabilities.accountLinking
            ? undefined
            : 'Application Discord active (client ID + secret)',
        },
        {
          key: 'slash-commands',
          label: 'Commandes slash Discord',
          available: application.capabilities.slashCommands,
          requires: application.capabilities.slashCommands
            ? undefined
            : 'Bot connecte et commandes enregistrees',
        },
      ],
    };
  }

  async sendTest(actor: AuthUser) {
    const config = await this.prisma.patchNotesIntegration.findFirst();
    if (!config) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_NOT_CONFIGURED',
        message: 'Configurez un webhook Discord dans Parametres > Patch notes.',
      });
    }
    if (!config.enabled) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_DISABLED',
        message: "L'integration Discord est desactivee.",
      });
    }
    const url = this.crypto.decrypt(config.encryptedDiscordWebhook);
    if (!isValidDiscordWebhook(url)) {
      throw new BadRequestException({
        code: 'DISCORD_WEBHOOK_INVALID',
        message: 'Le webhook enregistre ne correspond plus a une URL Discord valide. Reenregistrez-le.',
      });
    }

    const result = await this.post(url, {
      content: [
        '**REDCORE — test de connexion**',
        `Webhook operationnel depuis le panel. Test demande par ${actor.displayName || actor.email}.`,
        `Horodatage : ${new Date().toISOString()}`,
      ].join('\n'),
      allowed_mentions: { parse: [] },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'discord.test_sent',
      targetType: 'integration',
      targetId: 'discord',
      metadata: { messageId: result.messageId },
    });

    return { sent: true, messageId: result.messageId, status: result.status };
  }

  async sendMessage(content: string, actor: AuthUser) {
    const message = content.trim();
    if (!message) {
      throw new BadRequestException({ code: 'DISCORD_MESSAGE_EMPTY', message: 'Le message est vide.' });
    }
    if (message.length > 1900) {
      throw new BadRequestException({
        code: 'DISCORD_MESSAGE_TOO_LONG',
        message: 'Le message depasse la limite Discord de 1900 caracteres.',
      });
    }

    const config = await this.prisma.patchNotesIntegration.findFirst();
    if (!config?.enabled) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_NOT_CONFIGURED',
        message: 'Aucun webhook Discord actif. Configurez-le dans Parametres > Patch notes.',
      });
    }
    const url = this.crypto.decrypt(config.encryptedDiscordWebhook);
    if (!isValidDiscordWebhook(url)) {
      throw new BadRequestException({
        code: 'DISCORD_WEBHOOK_INVALID',
        message: 'Le webhook enregistre est invalide. Reenregistrez-le dans les parametres.',
      });
    }

    const result = await this.post(url, {
      content: message,
      allowed_mentions: { parse: [] },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'discord.message_sent',
      targetType: 'integration',
      targetId: 'discord',
      metadata: { messageId: result.messageId, length: message.length },
    });

    return { sent: true, messageId: result.messageId, status: result.status };
  }

  private async post(
    url: string,
    body: Record<string, unknown>,
  ): Promise<{ messageId: string | null; status: number }> {
    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${url}?wait=true`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(body),
        },
        DISCORD_TIMEOUT_MS,
      );
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Discord ne repond pas dans le delai imparti.'
          : 'Impossible de joindre Discord.';
      this.logger.warn(`Envoi Discord echoue : ${message}`);
      throw new ServiceUnavailableException({ code: 'DISCORD_UNREACHABLE', message });
    }

    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? 'Le webhook Discord refuse la publication (401/403).'
          : response.status === 404
            ? 'Le webhook Discord est introuvable ou a ete supprime.'
            : response.status === 429
              ? 'Discord limite les envois. Reessayez dans quelques instants.'
              : `Discord a repondu HTTP ${response.status}.`;
      throw new BadGatewayException({ code: 'DISCORD_WEBHOOK_FAILED', message });
    }

    let messageId: string | null = null;
    if (response.status !== 204) {
      const payload = await readJsonLimited<{ id?: unknown }>(response, 256_000).catch(() => null);
      messageId = typeof payload?.id === 'string' ? payload.id : null;
    }
    return { messageId, status: response.status };
  }
}
