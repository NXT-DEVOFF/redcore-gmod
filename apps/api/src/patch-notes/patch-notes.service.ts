import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PatchNote, PatchNoteAiProvider as PrismaPatchNoteAiProvider } from '@prisma/client';
import {
  DEFAULT_PATCH_NOTE_AI_PROVIDER,
  DEFAULT_PATCH_NOTE_TONE,
  PATCH_NOTE_CONTENT_MAX,
  PATCH_NOTE_TONES,
  patchNoteAiProvider,
  type PatchNoteAiProvider,
  type PatchNoteTone,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { CryptoService } from '../common/crypto.service';
import { fetchWithTimeout, readJsonLimited } from '../common/http';
import { PrismaService } from '../prisma/prisma.service';

const DISCORD_WEBHOOK_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);
const DISCORD_WEBHOOK_PATH = /^\/api\/webhooks\/(\d{10,25})\/([A-Za-z0-9_-]{20,200})\/?$/;
const AI_TIMEOUT_MS = 45_000;
const DISCORD_TIMEOUT_MS = 15_000;

interface DiscordWebhookConfig {
  webhookUrl: string;
  aiApiKey: string;
  aiProvider: PatchNoteAiProvider;
  aiModel: string;
}

export interface PatchNotesConfigView {
  configured: boolean;
  enabled: boolean;
  aiProvider: PatchNoteAiProvider;
  aiModel: string;
  discordWebhookMasked: string | null;
  aiApiKeyMasked: string | null;
  updatedAt: string | null;
}

export interface PatchNoteView {
  id: string;
  version: string;
  title: string;
  source: string;
  content: string;
  status: 'DRAFT' | 'SENT' | 'FAILED';
  provider: PatchNoteAiProvider;
  model: string;
  discordMessageId: string | null;
  error: string | null;
  createdByLabel: string;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedPatchNote {
  content: string;
  title: string;
  version: string;
  provider: PatchNoteAiProvider;
  model: string;
}

interface GenerateInput {
  version: string;
  title?: string;
  source: string;
  tone?: PatchNoteTone;
}

interface CreateInput {
  version: string;
  title?: string;
  source: string;
  content: string;
  sendToDiscord?: boolean;
}

/**
 * Generation et publication des patch notes.
 *
 * Les cles Discord et IA sont chiffrees AES-256-GCM. Elles ne sont jamais
 * renvoyees au navigateur, et les URL de fournisseurs sont fixes dans le
 * catalogue partage pour interdire les appels SSRF arbitraires.
 */
@Injectable()
export class PatchNotesService {
  private readonly logger = new Logger('PatchNotes');

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  async getConfig(): Promise<PatchNotesConfigView> {
    const record = await this.prisma.patchNotesIntegration.findFirst();
    if (!record) {
      return {
        configured: false,
        enabled: false,
        aiProvider: DEFAULT_PATCH_NOTE_AI_PROVIDER,
        aiModel: patchNoteAiProvider(DEFAULT_PATCH_NOTE_AI_PROVIDER)?.defaultModel ?? 'glm-4-flash',
        discordWebhookMasked: null,
        aiApiKeyMasked: null,
        updatedAt: null,
      };
    }

    return {
      configured: true,
      enabled: record.enabled,
      aiProvider: this.providerFromDatabase(record.aiProvider),
      aiModel: record.aiModel,
      discordWebhookMasked: this.maskWebhook(record.encryptedDiscordWebhook),
      aiApiKeyMasked: this.maskApiKey(record.encryptedAiApiKey),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  async saveConfig(input: {
    aiProvider: PatchNoteAiProvider;
    aiModel: string;
    discordWebhook?: string;
    aiApiKey?: string;
    enabled: boolean;
    actor: AuthUser;
  }): Promise<PatchNotesConfigView> {
    const provider = patchNoteAiProvider(input.aiProvider);
    if (!provider) {
      throw new BadRequestException({
        code: 'PATCH_NOTES_PROVIDER_INVALID',
        message: 'Fournisseur IA inconnu.',
      });
    }

    const existing = await this.prisma.patchNotesIntegration.findFirst();
    const encryptedDiscordWebhook = input.discordWebhook?.trim()
      ? this.crypto.encrypt(this.normalizeDiscordWebhook(input.discordWebhook))
      : existing?.encryptedDiscordWebhook;
    const encryptedAiApiKey = input.aiApiKey?.trim()
      ? this.crypto.encrypt(input.aiApiKey.trim())
      : existing?.encryptedAiApiKey;

    if (!encryptedDiscordWebhook || !encryptedAiApiKey) {
      throw new BadRequestException({
        code: 'PATCH_NOTES_CONFIG_INCOMPLETE',
        message: 'Le webhook Discord et la cle API du fournisseur IA sont requis a la premiere configuration.',
      });
    }

    const data = {
      encryptedDiscordWebhook,
      encryptedAiApiKey,
      aiProvider: this.providerToDatabase(input.aiProvider),
      aiModel: input.aiModel.trim(),
      enabled: input.enabled,
      updatedById: input.actor.id,
    };

    if (existing) {
      await this.prisma.patchNotesIntegration.update({ where: { id: existing.id }, data });
    } else {
      await this.prisma.patchNotesIntegration.create({ data });
    }

    return this.getConfig();
  }

  async generate(input: GenerateInput): Promise<GeneratedPatchNote> {
    const config = await this.requireConfig(true);
    const brand = await this.prisma.siteBranding.findUnique({ where: { id: 'primary' } });
    const siteName = brand?.name?.trim() || 'REDCORE';
    const version = input.version.trim();
    const title = input.title?.trim() || `Patch ${version}`;
    const source = input.source.trim();
    const tone = PATCH_NOTE_TONES.find((entry) => entry.key === input.tone) ?? PATCH_NOTE_TONES.find((entry) => entry.key === DEFAULT_PATCH_NOTE_TONE)!;
    const provider = patchNoteAiProvider(config.aiProvider);
    if (!provider) {
      throw new ServiceUnavailableException({
        code: 'PATCH_NOTES_PROVIDER_INVALID',
        message: 'Le fournisseur IA configure est inconnu.',
      });
    }

    const response = await this.requestAi(provider.baseUrl, config.aiApiKey, config.aiModel, {
      siteName,
      version,
      title,
      source,
      toneInstruction: tone.instruction,
    });

    return {
      content: response,
      title,
      version,
      provider: config.aiProvider,
      model: config.aiModel,
    };
  }

  async list(): Promise<{ notes: PatchNoteView[] }> {
    const notes = await this.prisma.patchNote.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { notes: notes.map((note) => this.toView(note)) };
  }

  async create(input: CreateInput, actor: AuthUser): Promise<PatchNoteView> {
    const config = await this.requireConfig(true);
    const content = input.content.trim();
    if (!content) {
      throw new BadRequestException({
        code: 'PATCH_NOTE_EMPTY',
        message: 'Le contenu de la patch note est vide.',
      });
    }
    if (content.length > PATCH_NOTE_CONTENT_MAX) {
      throw new BadRequestException({
        code: 'PATCH_NOTE_TOO_LONG',
        message: `Le contenu depasse la limite Discord de ${PATCH_NOTE_CONTENT_MAX} caracteres.`,
      });
    }

    const version = input.version.trim();
    const title = input.title?.trim() || `Patch ${version}`;
    const note = await this.prisma.patchNote.create({
      data: {
        version,
        title,
        source: input.source.trim(),
        content,
        status: 'DRAFT',
        provider: this.providerToDatabase(config.aiProvider),
        model: config.aiModel,
        createdById: actor.id,
        createdByLabel: actor.email.slice(0, 190),
      },
    });

    if (input.sendToDiscord) {
      return this.sendNote(note.id);
    }
    return this.toView(note);
  }

  async sendNote(id: string): Promise<PatchNoteView> {
    const note = await this.prisma.patchNote.findUnique({ where: { id } });
    if (!note) {
      throw new NotFoundException({
        code: 'PATCH_NOTE_NOT_FOUND',
        message: 'Patch note introuvable.',
      });
    }
    if (note.status === 'SENT') {
      throw new ConflictException({
        code: 'PATCH_NOTE_ALREADY_SENT',
        message: 'Cette patch note a deja ete publiee sur Discord.',
      });
    }
    if (note.content.length > PATCH_NOTE_CONTENT_MAX) {
      throw new BadRequestException({
        code: 'PATCH_NOTE_TOO_LONG',
        message: `Le contenu depasse la limite Discord de ${PATCH_NOTE_CONTENT_MAX} caracteres.`,
      });
    }

    const config = await this.requireConfig(false);
    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${config.webhookUrl}?wait=true`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            content: note.content,
            allowed_mentions: { parse: [] },
          }),
        },
        DISCORD_TIMEOUT_MS,
      );
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Discord ne repond pas dans le delai imparti.'
          : 'Impossible de joindre Discord.';
      await this.markFailed(note.id, message);
      this.logger.warn(`Envoi Discord echoue (${note.id}) : ${message}`);
      throw new ServiceUnavailableException({
        code: 'DISCORD_UNREACHABLE',
        message,
      });
    }

    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? 'Le webhook Discord a refuse la publication (401/403).'
          : response.status === 404
            ? 'Le webhook Discord est introuvable ou a ete supprime.'
            : response.status === 429
              ? 'Discord limite les envois. Reessayez dans quelques instants.'
              : `Discord a repondu HTTP ${response.status}.`;
      await this.markFailed(note.id, message);
      this.logger.warn(`Envoi Discord echoue (${note.id}) : HTTP ${response.status}`);
      throw new BadGatewayException({
        code: 'DISCORD_WEBHOOK_FAILED',
        message,
      });
    }

    let discordMessageId: string | null = null;
    if (response.status !== 204) {
      try {
        const payload = await readJsonLimited<{ id?: unknown }>(response, 256_000);
        discordMessageId = typeof payload.id === 'string' ? payload.id : null;
      } catch {
        // Discord peut renvoyer 200 sans corps selon la configuration du webhook.
      }
    }

    const sent = await this.prisma.patchNote.update({
      where: { id: note.id },
      data: {
        status: 'SENT',
        sentAt: new Date(),
        discordMessageId,
        error: null,
      },
    });
    return this.toView(sent);
  }

  private async requireConfig(aiOnly: boolean): Promise<DiscordWebhookConfig> {
    const record = await this.prisma.patchNotesIntegration.findFirst();
    if (!record) {
      throw new ServiceUnavailableException({
        code: 'PATCH_NOTES_NOT_CONFIGURED',
        message: 'Configurez le webhook Discord et la cle IA dans Parametres > Patch notes.',
      });
    }
    if (!record.enabled) {
      throw new ServiceUnavailableException({
        code: 'PATCH_NOTES_DISABLED',
        message: "L'integration Patch notes est desactivee.",
      });
    }

    try {
      return {
        webhookUrl: this.crypto.decrypt(record.encryptedDiscordWebhook),
        aiApiKey: this.crypto.decrypt(record.encryptedAiApiKey),
        aiProvider: this.providerFromDatabase(record.aiProvider),
        aiModel: record.aiModel,
      };
    } catch (error) {
      this.logger.error(`Secrets Patch notes illisibles : ${String(error)}`);
      if (aiOnly) {
        throw new ServiceUnavailableException({
          code: 'PATCH_NOTES_SECRET_UNREADABLE',
          message: 'La cle IA ne peut pas etre dechiffree. Reenregistrez-la dans les parametres.',
        });
      }
      throw new ServiceUnavailableException({
        code: 'PATCH_NOTES_SECRET_UNREADABLE',
        message: 'Les secrets Patch notes ne peuvent pas etre dechiffres. Reenregistrez-les.',
      });
    }
  }

  private async requestAi(
    baseUrl: string,
    apiKey: string,
    model: string,
    input: {
      siteName: string;
      version: string;
      title: string;
      source: string;
      toneInstruction: string;
    },
  ): Promise<string> {
    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.35,
            max_tokens: 1200,
            messages: [
            {
              role: 'system',
              content: [
                `Tu es le responsable communication de ${input.siteName}, un reseau Garry's Mod / DarkRP.`,
                'Tu transformes des notes internes en patch note publique pour Discord.',
                'Tu ne dois jamais inventer de changement absent des notes fournies.',
                'Tu ne dois pas mentionner que tu es une IA, ni ajouter de preambule.',
                'Utilise un francais naturel, des accents corrects et du Markdown Discord lisible.',
                'Structure avec des titres en gras et des listes a puces. Regroupe les changements par Ajouts, Equilibrage, Corrections et Autres.',
                'Ne depasse pas 1800 caracteres. N utilise pas de mentions @everyone ou @here.',
                input.toneInstruction,
              ].join(' '),
            },
            {
              role: 'user',
              content: [
                `Version : ${input.version}`,
                `Titre : ${input.title}`,
                'Notes internes a transformer :',
                '---',
                input.source,
                '---',
                'Commence par une ligne avec le titre en gras, puis la version, puis les sections utiles.',
              ].join('\n'),
            },
            ],
          }),
        },
        AI_TIMEOUT_MS,
      );
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Le fournisseur IA ne repond pas dans le delai imparti.'
          : 'Impossible de joindre le fournisseur IA.';
      this.logger.warn(`Generation IA echouee : ${message}`);
      throw new ServiceUnavailableException({
        code: 'AI_PROVIDER_UNREACHABLE',
        message,
      });
    }

    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? 'La cle API du fournisseur IA est refusee (401/403).'
          : response.status === 404
            ? 'Le modele ou l URL du fournisseur IA est introuvable.'
            : response.status === 429
              ? 'Le fournisseur IA limite les requetes. Reessayez dans quelques instants.'
              : `Le fournisseur IA a repondu HTTP ${response.status}.`;
      this.logger.warn(`Generation IA refusee : HTTP ${response.status}`);
      throw new BadGatewayException({
        code: 'AI_PROVIDER_ERROR',
        message,
      });
    }

    let payload: unknown;
    try {
      payload = await readJsonLimited<unknown>(response);
    } catch {
      throw new BadGatewayException({
        code: 'AI_INVALID_RESPONSE',
        message: 'Le fournisseur IA a renvoye une reponse illisible.',
      });
    }

    const raw = this.extractContent(payload);
    const content = this.cleanContent(raw);
    if (!content) {
      throw new BadGatewayException({
        code: 'AI_EMPTY_RESPONSE',
        message: 'Le fournisseur IA a renvoye une patch note vide.',
      });
    }
    return content;
  }

  private extractContent(payload: unknown): string {
    if (!payload || typeof payload !== 'object') return '';
    const choices = (payload as { choices?: unknown }).choices;
    if (!Array.isArray(choices) || choices.length === 0) return '';
    const first = choices[0] as { message?: { content?: unknown } };
    const content = first.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => (typeof part === 'object' && part && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
        .join('');
    }
    return '';
  }

  private cleanContent(value: string): string {
    const trimmed = value.trim();
    return trimmed
      .replace(/^```(?:markdown|md|txt)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }

  private normalizeDiscordWebhook(raw: string): string {
    let parsed: URL;
    try {
      parsed = new URL(raw.trim());
    } catch {
      throw new BadRequestException({
        code: 'DISCORD_WEBHOOK_INVALID',
        message: 'Le webhook Discord doit etre une URL complete.',
      });
    }

    if (
      parsed.protocol !== 'https:' ||
      !DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase()) ||
      parsed.username ||
      parsed.password ||
      parsed.port
    ) {
      throw new BadRequestException({
        code: 'DISCORD_WEBHOOK_INVALID',
        message: 'Seuls les webhooks HTTPS officiels Discord sont acceptes.',
      });
    }

    const match = DISCORD_WEBHOOK_PATH.exec(parsed.pathname);
    if (!match) {
      throw new BadRequestException({
        code: 'DISCORD_WEBHOOK_INVALID',
        message: "L'URL ne ressemble pas a un webhook Discord valide.",
      });
    }

    return `https://discord.com/api/webhooks/${match[1]}/${match[2]}`;
  }

  private maskWebhook(encrypted: string): string {
    try {
      const parsed = new URL(this.crypto.decrypt(encrypted));
      const match = DISCORD_WEBHOOK_PATH.exec(parsed.pathname);
      return match
        ? `https://discord.com/api/webhooks/${match[1]}/••••••••`
        : '••••••••';
    } catch {
      return '••••••••';
    }
  }

  private maskApiKey(encrypted: string): string {
    try {
      const value = this.crypto.decrypt(encrypted);
      return value.length >= 12 ? `${value.slice(0, 4)}••••••••` : '••••••••';
    } catch {
      return '••••••••';
    }
  }

  private providerFromDatabase(value: string): PatchNoteAiProvider {
    return value === 'OPENAI' ? 'openai' : 'zai';
  }

  private providerToDatabase(value: PatchNoteAiProvider): PrismaPatchNoteAiProvider {
    return (value === 'openai' ? 'OPENAI' : 'ZAI') as PrismaPatchNoteAiProvider;
  }

  private async markFailed(id: string, error: string): Promise<void> {
    await this.prisma.patchNote.update({
      where: { id },
      data: { status: 'FAILED', error: error.slice(0, 1000) },
    });
  }

  private toView(note: PatchNote): PatchNoteView {
    return {
      id: note.id,
      version: note.version,
      title: note.title,
      source: note.source,
      content: note.content,
      status: note.status,
      provider: this.providerFromDatabase(note.provider),
      model: note.model,
      discordMessageId: note.discordMessageId,
      error: note.error,
      createdByLabel: note.createdByLabel,
      sentAt: note.sentAt?.toISOString() ?? null,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
    };
  }
}
