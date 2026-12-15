import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHmac,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify as verifyEd25519,
} from 'node:crypto';
import { AuditService } from '../common/audit.service';
import { CryptoService } from '../common/crypto.service';
import { fetchWithTimeout, readJsonLimited } from '../common/http';
import type { AuthUser } from '../common/types';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateDiscordIntegrationDto } from './dto';

const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_TIMEOUT_MS = 12_000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const STAFF_PERMISSION_MASK = 0x8n | 0x20n; // ADMINISTRATOR | MANAGE_GUILD

const COMMANDS = [
  {
    name: 'redcore',
    description: 'Consulter les donnees du serveur REDCORE',
    options: [
      {
        type: 1,
        name: 'joueur',
        description: 'Fiche d un joueur et ses sanctions actives',
        options: [
          { type: 3, name: 'steamid', description: 'SteamID64 du joueur', required: true },
        ],
      },
      {
        type: 1,
        name: 'sanctions',
        description: 'Sanctions actives d un joueur',
        options: [
          { type: 3, name: 'steamid', description: 'SteamID64 du joueur', required: true },
        ],
      },
      { type: 1, name: 'serveur', description: 'Etat des serveurs et de l agent' },
      { type: 1, name: 'liaison', description: 'Etat de la liaison de votre compte Discord' },
    ],
  },
] as const;

interface DiscordOAuthUser {
  id?: unknown;
  username?: unknown;
  global_name?: unknown;
  avatar?: unknown;
}

interface DiscordInteraction {
  type?: number;
  data?: {
    name?: string;
    options?: Array<{
      name?: string;
      type?: number;
      value?: unknown;
      options?: Array<{ name?: string; value?: unknown }>;
    }>;
  };
  member?: { permissions?: string; roles?: string[] };
  user?: { id?: string; username?: string; global_name?: string | null };
}

interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

@Injectable()
export class DiscordApplicationService {
  private readonly logger = new Logger('DiscordApplication');

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  /** Etat public (mais authentifie) de l'application et du compte courant. */
  async summary(actorId?: string) {
    const config = await this.config();
    const account = actorId ? await this.account(actorId) : null;
    const appReady = Boolean(config?.enabled);
    return {
      application: {
        configured: Boolean(config),
        enabled: config?.enabled ?? false,
        clientId: config?.clientId ?? null,
        publicKeySet: Boolean(config?.publicKey),
        clientSecretSet: Boolean(config?.encryptedClientSecret),
        botTokenSet: Boolean(config?.encryptedBotToken),
        guildId: config?.guildId ?? null,
        commandsRegisteredAt: config?.commandsRegisteredAt?.toISOString() ?? null,
      },
      account,
      capabilities: {
        accountLinking: appReady && Boolean(config?.encryptedClientSecret),
        slashCommands: appReady && Boolean(config?.encryptedBotToken) && Boolean(config?.commandsRegisteredAt),
      },
    };
  }

  async view(actorId?: string) {
    const config = await this.config();
    const account = actorId ? await this.account(actorId) : null;
    return {
      configured: Boolean(config),
      enabled: config?.enabled ?? false,
      clientId: config?.clientId ?? null,
      publicKey: config?.publicKey ?? null,
      guildId: config?.guildId ?? null,
      clientSecretMasked: config?.encryptedClientSecret ? '••••••••' : null,
      botTokenMasked: config?.encryptedBotToken ? '••••••••' : null,
      botTokenSet: Boolean(config?.encryptedBotToken),
      commandsRegisteredAt: config?.commandsRegisteredAt?.toISOString() ?? null,
      updatedAt: config?.updatedAt.toISOString() ?? null,
      account,
    };
  }

  async save(dto: UpdateDiscordIntegrationDto, actor: AuthUser) {
    const existing = await this.config();
    const clientSecret = dto.clientSecret?.trim();
    const botToken = dto.botToken?.trim();
    if (!existing && (!clientSecret || !botToken)) {
      throw new BadRequestException({
        code: 'DISCORD_SECRETS_REQUIRED',
        message: "Le secret client et le token du bot sont obligatoires lors de la premiere configuration.",
      });
    }

    const clientId = dto.clientId.trim();
    const publicKey = dto.publicKey.trim().toLowerCase();
    const guildId = dto.guildId?.trim() || null;
    const commandsReset =
      !existing ||
      existing.clientId !== clientId ||
      existing.guildId !== guildId;

    const data = {
      clientId,
      encryptedClientSecret: clientSecret
        ? this.crypto.encrypt(clientSecret)
        : existing!.encryptedClientSecret,
      encryptedBotToken: botToken ? this.crypto.encrypt(botToken) : existing!.encryptedBotToken,
      publicKey,
      guildId,
      enabled: dto.enabled,
      updatedById: actor.id,
      commandsRegisteredAt: commandsReset ? null : existing!.commandsRegisteredAt,
    };

    const saved = existing
      ? await this.prisma.discordIntegration.update({ where: { id: existing.id }, data })
      : await this.prisma.discordIntegration.create({ data });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'integration.discord.updated',
      targetType: 'integration',
      targetId: saved.id,
      metadata: {
        clientId,
        guildId,
        enabled: dto.enabled,
        rotatedClientSecret: Boolean(clientSecret),
        rotatedBotToken: Boolean(botToken),
      },
    });

    return this.view(actor.id);
  }

  async oauthStart(actor: AuthUser) {
    const config = await this.requireConfig();
    if (!config.encryptedClientSecret) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_OAUTH_NOT_CONFIGURED',
        message: "Le secret client Discord n'est pas configure.",
      });
    }

    const state = this.signState(actor.id);
    const url = new URL('https://discord.com/oauth2/authorize');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', this.redirectUri());
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'identify');
    url.searchParams.set('state', state);
    return { url: url.toString() };
  }

  async oauthCallback(code: string, state: string, sessionUserId: string) {
    if (!code || !state) {
      throw new BadRequestException({ code: 'DISCORD_OAUTH_INVALID', message: 'Reponse OAuth incomplete.' });
    }
    const userId = this.verifyState(state);
    // L'Etat signe ne suffit pas : il doit appartenir a la session qui revient
    // de Discord. Sinon un Etat genere par un autre compte pourrait lier le
    // Discord de la victime au mauvais compte REDCORE.
    if (userId !== sessionUserId) {
      throw new BadRequestException({
        code: 'DISCORD_STATE_SESSION_MISMATCH',
        message: 'Etat OAuth lie a un autre compte.',
      });
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: 'DISCORD_OAUTH_ACCOUNT_INACTIVE',
        message: 'Le compte REDCORE associe est inactif.',
      });
    }
    const config = await this.requireConfig();
    if (!config.encryptedClientSecret) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_OAUTH_NOT_CONFIGURED',
        message: "Le secret client Discord n'est pas configure.",
      });
    }

    const tokenResponse = await this.discordFetch(
      `${DISCORD_API}/oauth2/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: this.crypto.decrypt(config.encryptedClientSecret),
          grant_type: 'authorization_code',
          code,
          redirect_uri: this.redirectUri(),
        }).toString(),
      },
      'DISCORD_OAUTH_FAILED',
    );
    if (!tokenResponse.ok) {
      this.logger.warn(`Echange OAuth Discord refuse (${tokenResponse.status}).`);
      throw new BadGatewayException({
        code: 'DISCORD_OAUTH_FAILED',
        message: 'Discord a refuse la liaison. Reessayez depuis le panel.',
      });
    }
    const tokens = await readJsonLimited<{ access_token?: unknown }>(tokenResponse, 128_000).catch(() => null);
    if (typeof tokens?.access_token !== 'string') {
      throw new BadGatewayException({
        code: 'DISCORD_OAUTH_FAILED',
        message: 'Discord a renvoye une reponse OAuth invalide.',
      });
    }

    const profileResponse = await this.discordFetch(
      `${DISCORD_API}/users/@me`,
      { headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/json' } },
      'DISCORD_PROFILE_FAILED',
    );
    if (!profileResponse.ok) {
      throw new BadGatewayException({
        code: 'DISCORD_PROFILE_FAILED',
        message: 'Impossible de lire le profil Discord.',
      });
    }
    const profile = await readJsonLimited<DiscordOAuthUser>(profileResponse, 128_000).catch(() => null);
    if (!profile || typeof profile.id !== 'string' || !/^\d{17,20}$/.test(profile.id)) {
      throw new BadGatewayException({
        code: 'DISCORD_PROFILE_FAILED',
        message: 'Profil Discord invalide.',
      });
    }

    const discordId = profile.id;
    const username = typeof profile.username === 'string' ? profile.username.slice(0, 64) : 'discord';
    const globalName =
      typeof profile.global_name === 'string' && profile.global_name.trim()
        ? profile.global_name.trim().slice(0, 120)
        : null;
    const avatarUrl =
      typeof profile.avatar === 'string' && /^[A-Za-z0-9_]{16,64}$/.test(profile.avatar)
        ? `https://cdn.discordapp.com/avatars/${discordId}/${profile.avatar}.png?size=128`
        : null;

    const alreadyLinked = await this.prisma.discordAccount.findUnique({ where: { discordId } });
    if (alreadyLinked && alreadyLinked.userId !== userId) {
      throw new ConflictException({
        code: 'DISCORD_ACCOUNT_ALREADY_LINKED',
        message: 'Ce compte Discord est deja lie a un autre compte REDCORE.',
      });
    }

    await this.prisma.discordAccount.upsert({
      where: { userId },
      create: { userId, discordId, username, globalName, avatarUrl },
      update: { discordId, username, globalName, avatarUrl },
    });
    await this.audit.log({
      actorId: userId,
      actorLabel: `discord:${username}`,
      action: 'discord.account.linked',
      targetType: 'user',
      targetId: userId,
      metadata: { discordId },
    });

    return `${env.appOrigin}/settings/integrations?discord=linked`;
  }

  async unlink(actor: AuthUser) {
    const account = await this.account(actor.id);
    if (!account) return { unlinked: false, account: null };
    await this.prisma.discordAccount.deleteMany({ where: { userId: actor.id } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'discord.account.unlinked',
      targetType: 'user',
      targetId: actor.id,
      metadata: { discordId: account.discordId },
    });
    return { unlinked: true, account: null };
  }

  async registerCommands(actor: AuthUser) {
    const config = await this.requireConfig();
    if (!config.encryptedBotToken) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_BOT_NOT_CONFIGURED',
        message: "Le token du bot Discord n'est pas configure.",
      });
    }
    const token = this.crypto.decrypt(config.encryptedBotToken);
    const scope = config.guildId ? 'guild' : 'global';
    const globalEndpoint = `${DISCORD_API}/applications/${config.clientId}/commands`;
    const endpoint = config.guildId
      ? `${DISCORD_API}/applications/${config.clientId}/guilds/${config.guildId}/commands`
      : globalEndpoint;
    const commandHeaders = {
      Authorization: `Bot ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    // Une application peut avoir des commandes globales et des commandes de
    // guilde en meme temps. Discord affiche alors chaque commande en double
    // dans l autocompletion. Lorsque la guilde est configuree, on vide donc la
    // portee globale avant de reinstaller le jeu de commandes de guilde.
    if (config.guildId) {
      const cleanup = await this.discordFetch(
        globalEndpoint,
        { method: 'PUT', headers: commandHeaders, body: '[]' },
        'DISCORD_COMMANDS_CLEANUP_FAILED',
      );
      if (!cleanup.ok) {
        this.logger.warn(`Nettoyage des commandes globales Discord refuse (${cleanup.status}).`);
        throw new BadGatewayException({
          code: 'DISCORD_COMMANDS_CLEANUP_FAILED',
          message:
            cleanup.status === 401 || cleanup.status === 403
              ? 'Le bot Discord refuse de nettoyer les commandes globales. Verifiez le token et les scopes.'
              : `Discord a refuse le nettoyage des commandes globales (HTTP ${cleanup.status}).`,
        });
      }
    }

    const response = await this.discordFetch(
      endpoint,
      {
        method: 'PUT',
        headers: commandHeaders,
        body: JSON.stringify(COMMANDS),
      },
      'DISCORD_COMMANDS_FAILED',
    );
    if (!response.ok) {
      this.logger.warn(`Enregistrement des commandes Discord refuse (${response.status}, ${scope}).`);
      throw new BadGatewayException({
        code: 'DISCORD_COMMANDS_FAILED',
        message:
          response.status === 401 || response.status === 403
            ? 'Le bot Discord refuse la modification des commandes. Verifiez le token et les scopes.'
            : `Discord a refuse l enregistrement des commandes (HTTP ${response.status}).`,
      });
    }

    const commands = await readJsonLimited<unknown[]>(response, 256_000).catch(() => null);
    const count = Array.isArray(commands) ? commands.length : COMMANDS.length;
    const clearedGlobal = Boolean(config.guildId);
    await this.prisma.discordIntegration.update({
      where: { id: config.id },
      data: { commandsRegisteredAt: new Date(), updatedById: actor.id },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'integration.discord.commands_registered',
      targetType: 'integration',
      targetId: config.id,
      metadata: { scope, count, clearedGlobal },
    });

    return {
      registered: true,
      scope,
      count,
      clearedGlobal,
    };
  }

  /**
   * Endpoint public Discord. La signature Ed25519 porte sur timestamp + corps
   * brut : le JSON parse ne suffit jamais pour authentifier un webhook Discord.
   */
  async handleInteraction(rawBody: string, signature: string, timestamp: string) {
    const config = await this.config();
    if (!config?.enabled || !config.publicKey) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_INTERACTIONS_NOT_CONFIGURED',
        message: "Les interactions Discord ne sont pas configurees.",
      });
    }
    if (!this.verifySignature(config.publicKey, signature, timestamp, rawBody)) {
      throw new UnauthorizedException({
        code: 'DISCORD_SIGNATURE_INVALID',
        message: 'Signature Discord invalide.',
      });
    }

    let interaction: DiscordInteraction;
    try {
      interaction = JSON.parse(rawBody) as DiscordInteraction;
    } catch {
      throw new BadRequestException({ code: 'DISCORD_BODY_INVALID', message: 'Corps JSON invalide.' });
    }

    if (interaction.type === 1) return { type: 1 };
    if (interaction.type !== 2) return this.ephemeral('Interaction non prise en charge.');
    if (interaction.data?.name !== 'redcore') return this.ephemeral('Commande inconnue.');

    const member = interaction.member;
    let permissions = 0n;
    try {
      permissions = BigInt(member?.permissions ?? '0');
    } catch {
      permissions = 0n;
    }
    if ((permissions & STAFF_PERMISSION_MASK) === 0n) {
      return this.ephemeral('Cette commande est reservee au staff du serveur Discord.');
    }

    const subcommand = interaction.data.options?.find((option) => option.type === 1);
    if (!subcommand?.name) return this.help();
    const steamId = this.optionValue(subcommand, 'steamid');

    switch (subcommand.name) {
      case 'joueur':
        return this.playerReply(steamId);
      case 'sanctions':
        return this.sanctionsReply(steamId);
      case 'serveur':
        return this.serversReply();
      case 'liaison':
        return this.linkReply(interaction.user?.id);
      default:
        return this.help();
    }
  }

  private async playerReply(steamId: string | null) {
    if (!steamId) return this.ephemeral('Indiquez un SteamID64.');
    const player = await this.prisma.player.findUnique({
      where: { steamId },
      select: {
        name: true,
        steamId: true,
        riskScore: true,
        totalPlaytimeSec: true,
        lastSeenAt: true,
        lastServerId: true,
      },
    });
    if (!player) return this.ephemeral('Aucun joueur connu avec ce SteamID64.');
    const server = player.lastServerId
      ? await this.prisma.gameServer.findUnique({
          where: { id: player.lastServerId },
          select: { name: true },
        })
      : null;
    const sanctions = await this.prisma.sanction.count({
      where: {
        steamId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });
    return this.embed(`Joueur — ${player.name}`, [
      { name: 'SteamID64', value: player.steamId, inline: true },
      { name: 'Risque', value: `${player.riskScore}/100`, inline: true },
      { name: 'Sanctions actives', value: String(sanctions), inline: true },
      { name: 'Temps de jeu', value: this.duration(player.totalPlaytimeSec), inline: true },
      { name: 'Dernier serveur', value: server?.name ?? 'inconnu', inline: true },
      { name: 'Derniere presence', value: this.date(player.lastSeenAt), inline: true },
    ]);
  }

  private async sanctionsReply(steamId: string | null) {
    if (!steamId) return this.ephemeral('Indiquez un SteamID64.');
    const sanctions = await this.prisma.sanction.findMany({
      where: {
        steamId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { type: true, reason: true, createdAt: true, expiresAt: true, createdByLabel: true },
    });
    if (sanctions.length === 0) {
      return this.embed('Sanctions actives', [{ name: 'Resultat', value: 'Aucune sanction active.' }]);
    }
    return this.embed(
      `Sanctions actives — ${sanctions.length}`,
      sanctions.map((sanction) => ({
        name: `${sanction.type} · ${this.date(sanction.createdAt)}`,
        value: this.truncate(
          `${sanction.reason}\nPar ${sanction.createdByLabel} · ${sanction.expiresAt ? `expire ${this.date(sanction.expiresAt)}` : 'permanente'}`,
        ),
      })),
    );
  }

  private async serversReply() {
    const servers = await this.prisma.gameServer.findMany({
      orderBy: { name: 'asc' },
      select: { name: true, status: true, agentLastSeenAt: true, agentVersion: true },
    });
    if (servers.length === 0) {
      return this.embed('Serveurs', [{ name: 'Resultat', value: 'Aucun serveur configure.' }]);
    }
    const threshold = Date.now() - env.agentOfflineAfterSec * 1000;
    return this.embed(
      'Etat des serveurs',
      servers.map((server) => {
        const online = Boolean(server.agentLastSeenAt && server.agentLastSeenAt.getTime() >= threshold);
        return {
          name: server.name,
          value: this.truncate(
            `${online ? 'Agent en ligne' : 'Agent hors ligne'} · ${server.status} · version ${server.agentVersion ?? 'inconnue'}`,
          ),
          inline: true,
        };
      }),
    );
  }

  private async linkReply(discordId: string | undefined) {
    if (!discordId || !/^\d{17,20}$/.test(discordId)) {
      return this.ephemeral('Compte Discord non identifiable.');
    }
    const account = await this.prisma.discordAccount.findUnique({
      where: { discordId },
      include: { user: { select: { displayName: true } } },
    });
    if (!account) {
      return this.ephemeral('Aucun compte REDCORE lie. Ouvrez le panel, Parametres > Integrations.');
    }
    return this.ephemeral(
      `Compte lie a ${account.user.displayName}. Liaison effectuee le ${this.date(account.linkedAt)}.`,
    );
  }

  private async config() {
    return this.prisma.discordIntegration.findFirst();
  }

  private async account(userId: string) {
    const account = await this.prisma.discordAccount.findUnique({ where: { userId } });
    if (!account) return null;
    return {
      discordId: account.discordId,
      username: account.username,
      globalName: account.globalName,
      avatarUrl: account.avatarUrl,
      linkedAt: account.linkedAt.toISOString(),
    };
  }

  private async requireConfig() {
    const config = await this.config();
    if (!config) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_NOT_CONFIGURED',
        message: "L'application Discord n'est pas configuree.",
      });
    }
    if (!config.enabled) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_DISABLED',
        message: "L'application Discord est desactivee.",
      });
    }
    return config;
  }

  private redirectUri(): string {
    return `${env.appOrigin}/api/discord/oauth/callback`;
  }

  private signState(userId: string): string {
    const payload = Buffer.from(
      JSON.stringify({ u: userId, e: Date.now() + OAUTH_STATE_TTL_MS, n: randomBytes(16).toString('hex') }),
    ).toString('base64url');
    const signature = createHmac('sha256', env.jwtSecret).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }

  private verifyState(state: string): string {
    if (state.length > 4096) {
      throw new BadRequestException({ code: 'DISCORD_STATE_INVALID', message: 'Etat OAuth invalide.' });
    }
    const [payload, signature] = state.split('.');
    if (!payload || !signature) {
      throw new BadRequestException({ code: 'DISCORD_STATE_INVALID', message: 'Etat OAuth invalide.' });
    }
    const expected = createHmac('sha256', env.jwtSecret).update(payload).digest('base64url');
    const receivedBuffer = Buffer.from(signature, 'base64url');
    const expectedBuffer = Buffer.from(expected, 'base64url');
    if (
      receivedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(receivedBuffer, expectedBuffer)
    ) {
      throw new BadRequestException({ code: 'DISCORD_STATE_INVALID', message: 'Etat OAuth invalide.' });
    }
    let parsed: { u?: unknown; e?: unknown };
    try {
      parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        u?: unknown;
        e?: unknown;
      };
    } catch {
      throw new BadRequestException({ code: 'DISCORD_STATE_INVALID', message: 'Etat OAuth invalide.' });
    }
    if (
      typeof parsed.u !== 'string' ||
      typeof parsed.e !== 'number' ||
      parsed.e < Date.now() ||
      !/^[A-Za-z0-9]{20,40}$/.test(parsed.u)
    ) {
      throw new BadRequestException({ code: 'DISCORD_STATE_INVALID', message: 'Etat OAuth expire ou invalide.' });
    }
    return parsed.u;
  }

  private verifySignature(
    publicKey: string,
    signature: string,
    timestamp: string,
    rawBody: string,
  ): boolean {
    try {
      if (!/^[a-f0-9]{64}$/i.test(publicKey) || !/^[a-f0-9]{128}$/i.test(signature)) return false;
      if (!/^\d{10,16}$/.test(timestamp)) return false;
      // Discord recommande de refuser les requetes trop anciennes : une
      // signature valide rejouee des heures plus tard ne doit pas passer.
      if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
      const key = createPublicKey({
        key: Buffer.concat([
          Buffer.from('302a300506032b6570032100', 'hex'),
          Buffer.from(publicKey, 'hex'),
        ]),
        format: 'der',
        type: 'spki',
      });
      return verifyEd25519(
        null,
        Buffer.from(`${timestamp}${rawBody}`, 'utf8'),
        key,
        Buffer.from(signature, 'hex'),
      );
    } catch {
      return false;
    }
  }

  private async discordFetch(url: string, init: RequestInit, code: string): Promise<Response> {
    try {
      return await fetchWithTimeout(url, init, DISCORD_TIMEOUT_MS);
    } catch (error) {
      const timeout = error instanceof Error && error.name === 'TimeoutError';
      this.logger.warn(`Appel Discord impossible (${code}) : ${timeout ? 'timeout' : 'reseau'}.`);
      throw new ServiceUnavailableException({
        code,
        message: timeout ? 'Discord ne repond pas dans le delai imparti.' : 'Impossible de joindre Discord.',
      });
    }
  }

  private optionValue(
    subcommand: { options?: Array<{ name?: string; value?: unknown }> },
    name: string,
  ): string | null {
    const option = subcommand.options?.find((entry) => entry.name === name);
    return typeof option?.value === 'string' ? option.value : null;
  }

  private embed(title: string, fields: DiscordEmbedField[], ephemeral = false) {
    return {
      type: 4,
      data: {
        embeds: [
          {
            title: this.truncate(title, 256),
            color: 0xe11d2e,
            fields: fields.map((field) => ({
              name: this.truncate(field.name, 256),
              value: this.truncate(field.value, 1024) || '—',
              inline: field.inline ?? false,
            })),
            footer: { text: 'REDCORE' },
            timestamp: new Date().toISOString(),
          },
        ],
        allowed_mentions: { parse: [] },
        ...(ephemeral ? { flags: 64 } : {}),
      },
    };
  }

  private ephemeral(text: string) {
    return {
      type: 4,
      data: {
        content: this.truncate(text, 1900),
        flags: 64,
        allowed_mentions: { parse: [] },
      },
    };
  }

  private help() {
    return this.ephemeral(
      'Commandes disponibles : /redcore joueur, /redcore sanctions, /redcore serveur, /redcore liaison.',
    );
  }

  private date(value: Date): string {
    return value.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  }

  private duration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${hours} h ${String(minutes).padStart(2, '0')} min`;
  }

  private truncate(value: string, max = 1024): string {
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }
}
