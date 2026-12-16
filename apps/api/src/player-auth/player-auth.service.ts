import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, Response as ExpressResponse } from 'express';
import {
  PLAYER_AUTH_DEFAULT_RETURN_TO,
  normalizePlayerReturnTo,
  parseSteamAccountId,
  parseSteamOpenIdIdentifier,
  playerSanctionScopeLabel,
  playerSanctionTypeLabel,
  sanctionAppealStatusLabel,
  steamAccountStatusLabel,
  type ParsedSteamAccountId,
  type PlayerAppealView,
  type PlayerSanctionView,
  type PlayerSpaceView,
  type PlayerSteamError,
  type SteamAccountStatus,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { clientIp } from '../common/client-ip';
import { CryptoService } from '../common/crypto.service';
import { fetchWithTimeout, readTextLimited } from '../common/http';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { SteamAccountsService } from '../steam-accounts/steam-accounts.service';
import {
  PLAYER_AUTH_COOKIE_PATH,
  PLAYER_STATE_COOKIE_MAX_AGE_MS,
  PLAYER_STEAM_STATE_COOKIE,
  PLAYER_STEAM_STATE_COOKIE_PATH,
  PLAYER_SESSION_COOKIE,
  STEAM_OPENID_IDENTIFIER_SELECT,
  STEAM_OPENID_NS,
  STEAM_OPENID_OP_ENDPOINT,
} from './player-auth.constants';
import type { PlayerAuthContext } from './player-auth.types';

const STEAM_VERIFY_TIMEOUT_MS = 10_000;
const STATE_MAX_LENGTH = 2048;
const OPENID_VALUE_MAX_LENGTH = 4096;
const OPENID_MAX_PARAMS = 32;
const REQUIRED_SIGNED_FIELDS = [
  'op_endpoint',
  'claimed_id',
  'identity',
  'return_to',
  'response_nonce',
] as const;

type AssertionResult =
  | { ok: true; identity: ParsedSteamAccountId }
  | { ok: false; error: Extract<PlayerSteamError, 'verification_failed' | 'steam_unavailable'> };

/**
 * Connexion Steam OpenID 2.0 et espace joueur en lecture seule.
 *
 * Le compte `SteamAccount` est la référence : un compte inconnu est provisionné
 * au statut Actif (sans plafond), puis son statut est contrôlé à chaque connexion.
 * Suspendu ou Désactivé bloque l'accès à l'espace joueur, pas la connexion au
 * serveur de jeu.
 */
@Injectable()
export class PlayerAuthService {
  private readonly logger = new Logger('PlayerAuth');

  constructor(
    private readonly prisma: PrismaService,
    private readonly steamAccounts: SteamAccountsService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------ login start

  startSteamLogin(returnToInput: unknown, response: ExpressResponse): void {
    const returnTo = normalizePlayerReturnTo(returnToInput);
    const state = this.signState(returnTo);
    const baseCookie = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: env.isProd,
    };
    response.cookie(PLAYER_STEAM_STATE_COOKIE, state, {
      ...baseCookie,
      path: PLAYER_STEAM_STATE_COOKIE_PATH,
      maxAge: PLAYER_STATE_COOKIE_MAX_AGE_MS,
    });

    const callbackUrl = `${env.appOrigin}/api/player-auth/steam/callback?state=${encodeURIComponent(state)}`;
    const target = new URL(env.steamOpenIdEndpoint);
    target.searchParams.set('openid.ns', STEAM_OPENID_NS);
    target.searchParams.set('openid.mode', 'checkid_setup');
    target.searchParams.set('openid.return_to', callbackUrl);
    target.searchParams.set('openid.realm', env.appOrigin);
    target.searchParams.set('openid.identity', STEAM_OPENID_IDENTIFIER_SELECT);
    target.searchParams.set('openid.claimed_id', STEAM_OPENID_IDENTIFIER_SELECT);
    response.redirect(302, target.toString());
  }

  // ---------------------------------------------------------------- callback

  async handleCallback(request: Request, response: ExpressResponse): Promise<void> {
    let returnTo = PLAYER_AUTH_DEFAULT_RETURN_TO;
    this.clearStateCookie(response);

    try {
      const query = request.query as Record<string, unknown>;
      const stateRaw = this.singleQuery(query, 'state');
      const cookieState = (request.cookies as Record<string, string> | undefined)?.[
        PLAYER_STEAM_STATE_COOKIE
      ];
      if (
        typeof stateRaw !== 'string' ||
        typeof cookieState !== 'string' ||
        !this.safeEqualText(stateRaw, cookieState)
      ) {
        await this.auditFailure(request, 'invalid_state');
        this.redirectError(response, returnTo, 'invalid_state');
        return;
      }
      const state = this.verifyState(stateRaw);
      if (!state) {
        await this.auditFailure(request, 'invalid_state');
        this.redirectError(response, returnTo, 'invalid_state');
        return;
      }
      returnTo = state.returnTo;

      const mode = this.singleQuery(query, 'openid.mode');
      if (mode === 'cancel') {
        await this.auditFailure(request, 'cancelled');
        this.redirectError(response, returnTo, 'cancelled');
        return;
      }
      if (mode !== 'id_res') {
        await this.auditFailure(request, 'verification_failed');
        this.redirectError(response, returnTo, 'verification_failed');
        return;
      }

      const assertion = await this.verifyAssertion(query, stateRaw);
      if (!assertion.ok) {
        await this.auditFailure(request, assertion.error);
        this.redirectError(response, returnTo, assertion.error);
        return;
      }

      const now = new Date();
      const { account, provisioned } = await this.steamAccounts.findOrProvisionForPlayerLogin(
        assertion.identity,
        now,
      );
      if (account.status !== 'ACTIVE') {
        await this.prisma.playerAuthSession
          .updateMany({
            where: { steamAccountId: account.id, revokedAt: null },
            data: { revokedAt: now },
          })
          .catch(() => undefined);
        this.clearPlayerCookie(response);
        const code = account.status === 'SUSPENDED' ? 'account_suspended' : 'account_disabled';
        await this.audit.log({
          actorId: null,
          actorLabel: `Steam ${account.steamId32}`,
          action: 'player.login.blocked',
          targetType: 'steam-account',
          targetId: account.id,
          metadata: { steamId32: account.steamId32, status: account.status },
          ...AuditService.context(request),
        });
        this.redirectError(response, returnTo, code);
        return;
      }

      const secret = this.crypto.randomToken(32);
      const expiresAt = new Date(now.getTime() + env.playerSessionTtlSec * 1000);
      // La mise a jour du compte passe avant l'insertion de la session : avec
      // l'ordre inverse, deux connexions simultanees au meme compte prennent un
      // verrou partage (cle etrangere) puis attendent chacune le verrou exclusif
      // de l'autre, ce qui provoque un interblocage (P2034).
      const [, session] = await this.prisma.$transaction([
        this.prisma.steamAccount.update({
          where: { id: account.id },
          data: { lastLoginAt: now },
          select: { id: true },
        }),
        this.prisma.playerAuthSession.create({
          data: {
            steamAccountId: account.id,
            tokenHash: this.crypto.hashToken(secret),
            ip: clientIp(request) === 'unknown' ? null : clientIp(request),
            userAgent: (request.headers['user-agent'] ?? '').slice(0, 512) || null,
            lastUsedAt: now,
            expiresAt,
          },
          select: { id: true },
        }),
      ]);

      this.setPlayerCookie(response, `${session.id}.${secret}`);
      await this.audit.log({
        actorId: null,
        actorLabel: `Steam ${account.steamId32}`,
        action: 'player.login',
        targetType: 'steam-account',
        targetId: account.id,
        metadata: {
          steamId32: account.steamId32,
          status: 'ACTIVE',
          provisioned,
        },
        ...AuditService.context(request),
      });
      response.redirect(302, `${env.appOrigin}${returnTo}`);
    } catch (error) {
      const detail =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? `${error.name} ${error.code}`
          : error instanceof Error
            ? error.name
            : 'erreur';
      this.logger.error(`Connexion joueur Steam impossible : ${detail}`);
      await this.auditFailure(request, 'unexpected');
      if (!response.headersSent) {
        this.redirectError(response, returnTo, 'unexpected');
      }
    }
  }

  // ------------------------------------------------------------ player space

  async getPlayerSpace(player: PlayerAuthContext): Promise<PlayerSpaceView> {
    const now = new Date();
    const row = await this.prisma.steamAccount.findUnique({
      where: { id: player.accountId },
      select: {
        id: true,
        steamId: true,
        steamId32: true,
        displayName: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    if (!row) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'PLAYER_SESSION_REQUIRED',
        message: 'Session joueur invalide. Reconnectez-vous avec Steam.',
      });
    }
    if (row.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        statusCode: 401,
        code: row.status === 'SUSPENDED' ? 'STEAM_ACCOUNT_SUSPENDED' : 'STEAM_ACCOUNT_DISABLED',
        message: `Ce compte Steam est ${steamAccountStatusLabel(row.status).toLowerCase()} : l’accès à l’espace joueur est bloqué.`,
      });
    }

    const activeSanctionWhere: Prisma.SanctionWhereInput = {
      steamId: row.steamId,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    };
    const [gameProfileRow, sanctionRows, appealRows, totalSanctions, activeSanctions, totalAppeals, pendingAppeals] =
      await Promise.all([
        this.prisma.player.findUnique({
          where: { steamId: row.steamId },
          select: { name: true, firstSeenAt: true, lastSeenAt: true, totalPlaytimeSec: true },
        }),
        this.prisma.sanction.findMany({
          where: { steamId: row.steamId },
          orderBy: { createdAt: 'desc' },
          take: 100,
          select: {
            id: true,
            type: true,
            scope: true,
            serverId: true,
            reason: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
            revokedReason: true,
          },
        }),
        this.prisma.sanctionAppeal.findMany({
          where: { steamId: row.steamId },
          orderBy: { createdAt: 'desc' },
          take: 100,
          select: {
            id: true,
            message: true,
            status: true,
            reviewNote: true,
            createdAt: true,
            reviewedAt: true,
            sanction: {
              select: {
                id: true,
                type: true,
                reason: true,
                createdAt: true,
                expiresAt: true,
                revokedAt: true,
              },
            },
          },
        }),
        this.prisma.sanction.count({ where: { steamId: row.steamId } }),
        this.prisma.sanction.count({ where: activeSanctionWhere }),
        this.prisma.sanctionAppeal.count({ where: { steamId: row.steamId } }),
        this.prisma.sanctionAppeal.count({ where: { steamId: row.steamId, status: 'PENDING' } }),
      ]);

    const serverIds = [
      ...new Set(sanctionRows.map((sanction) => sanction.serverId).filter((id): id is string => Boolean(id))),
    ];
    const servers = serverIds.length
      ? await this.prisma.gameServer.findMany({
          where: { id: { in: serverIds } },
          select: { id: true, name: true },
        })
      : [];
    const serverNames = new Map(servers.map((server) => [server.id, server.name]));
    const nowMs = now.getTime();

    const sanctions: PlayerSanctionView[] = sanctionRows.map((sanction) => ({
      id: sanction.id,
      type: sanction.type,
      typeLabel: playerSanctionTypeLabel(sanction.type),
      scope: sanction.scope,
      scopeLabel: playerSanctionScopeLabel(sanction.scope),
      serverName: sanction.serverId
        ? serverNames.get(sanction.serverId) ?? 'Serveur supprimé'
        : null,
      reason: sanction.reason,
      active:
        !sanction.revokedAt &&
        (sanction.expiresAt === null || sanction.expiresAt.getTime() > nowMs),
      createdAt: sanction.createdAt.toISOString(),
      expiresAt: sanction.expiresAt ? sanction.expiresAt.toISOString() : null,
      revokedAt: sanction.revokedAt ? sanction.revokedAt.toISOString() : null,
      revokedReason: sanction.revokedReason,
    }));

    const appeals: PlayerAppealView[] = appealRows.map((appeal) => {
      const linked = appeal.sanction;
      return {
        id: appeal.id,
        message: appeal.message,
        status: appeal.status,
        statusLabel: sanctionAppealStatusLabel(appeal.status),
        reviewNote: appeal.reviewNote,
        createdAt: appeal.createdAt.toISOString(),
        reviewedAt: appeal.reviewedAt ? appeal.reviewedAt.toISOString() : null,
        sanction: linked
          ? {
              id: linked.id,
              type: linked.type,
              typeLabel: playerSanctionTypeLabel(linked.type),
              reason: linked.reason,
              active:
                !linked.revokedAt &&
                (linked.expiresAt === null || linked.expiresAt.getTime() > nowMs),
              createdAt: linked.createdAt.toISOString(),
              expiresAt: linked.expiresAt ? linked.expiresAt.toISOString() : null,
              revokedAt: linked.revokedAt ? linked.revokedAt.toISOString() : null,
            }
          : null,
      };
    });

    const status = row.status as SteamAccountStatus;
    return {
      account: {
        steamId: row.steamId,
        steamId32: row.steamId32,
        profileUrl:
          parseSteamAccountId(row.steamId)?.profileUrl ??
          `https://steamcommunity.com/profiles/${row.steamId}`,
        displayName: row.displayName,
        status,
        statusLabel: steamAccountStatusLabel(status),
        createdAt: row.createdAt.toISOString(),
        lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      },
      gameProfile: gameProfileRow
        ? {
            name: gameProfileRow.name,
            firstSeenAt: gameProfileRow.firstSeenAt.toISOString(),
            lastSeenAt: gameProfileRow.lastSeenAt.toISOString(),
            totalPlaytimeSec: gameProfileRow.totalPlaytimeSec,
          }
        : null,
      sanctions,
      appeals,
      stats: {
        activeSanctions,
        totalSanctions,
        pendingAppeals,
        totalAppeals,
      },
    };
  }

  async logout(
    player: PlayerAuthContext,
    request: Request,
    response: ExpressResponse,
  ): Promise<{ success: true }> {
    await this.prisma.playerAuthSession.updateMany({
      where: { id: player.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.clearPlayerCookie(response);
    await this.audit.log({
      actorId: null,
      actorLabel: `Steam ${player.steamId32}`,
      action: 'player.logout',
      targetType: 'steam-account',
      targetId: player.accountId,
      metadata: { steamId32: player.steamId32 },
      ...AuditService.context(request),
    });
    return { success: true };
  }

  // ------------------------------------------------------------- assertions

  private async verifyAssertion(
    query: Record<string, unknown>,
    state: string,
  ): Promise<AssertionResult> {
    const openid = new Map<string, string>();
    for (const [key, value] of Object.entries(query)) {
      if (!key.startsWith('openid.')) continue;
      if (typeof value !== 'string' || value.length > OPENID_VALUE_MAX_LENGTH) {
        return { ok: false, error: 'verification_failed' };
      }
      openid.set(key, value);
      if (openid.size > OPENID_MAX_PARAMS) return { ok: false, error: 'verification_failed' };
    }

    const expectedReturnTo = `${env.appOrigin}/api/player-auth/steam/callback?state=${encodeURIComponent(state)}`;
    if (
      openid.get('openid.ns') !== STEAM_OPENID_NS ||
      openid.get('openid.op_endpoint') !== STEAM_OPENID_OP_ENDPOINT ||
      openid.get('openid.return_to') !== expectedReturnTo
    ) {
      return { ok: false, error: 'verification_failed' };
    }

    const claimed = parseSteamOpenIdIdentifier(openid.get('openid.claimed_id'));
    const identity = parseSteamOpenIdIdentifier(openid.get('openid.identity'));
    if (!claimed || !identity || claimed.steamId !== identity.steamId) {
      return { ok: false, error: 'verification_failed' };
    }

    const nonce = openid.get('openid.response_nonce') ?? '';
    if (!/^[\x21-\x7e]{1,256}$/.test(nonce)) {
      return { ok: false, error: 'verification_failed' };
    }

    const signed = (openid.get('openid.signed') ?? '')
      .split(',')
      .map((field) => field.trim())
      .filter(Boolean);
    if (
      signed.length === 0 ||
      signed.length > 50 ||
      REQUIRED_SIGNED_FIELDS.some((field) => !signed.includes(field))
    ) {
      return { ok: false, error: 'verification_failed' };
    }

    const body = new URLSearchParams();
    for (const [key, value] of openid) body.set(key, value);
    body.set('openid.mode', 'check_authentication');

    let verificationResponse: Response;
    try {
      verificationResponse = await fetchWithTimeout(
        env.steamOpenIdEndpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'text/plain',
          },
          body: body.toString(),
        },
        STEAM_VERIFY_TIMEOUT_MS,
      );
    } catch (error) {
      this.logger.warn(
        `Verification OpenID Steam impossible (${error instanceof Error ? error.name : 'reseau'}).`,
      );
      return { ok: false, error: 'steam_unavailable' };
    }

    if (!verificationResponse.ok) {
      const unavailable =
        verificationResponse.status >= 500 ||
        verificationResponse.status === 408 ||
        verificationResponse.status === 429;
      return { ok: false, error: unavailable ? 'steam_unavailable' : 'verification_failed' };
    }

    let text: string;
    try {
      text = await readTextLimited(verificationResponse, 8192);
    } catch {
      return { ok: false, error: 'verification_failed' };
    }
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const valid = lines.includes('is_valid:true') && !lines.includes('is_valid:false');
    if (!valid) return { ok: false, error: 'verification_failed' };

    return { ok: true, identity: claimed };
  }

  // --------------------------------------------------------------- state

  private stateKey(): Buffer {
    return createHmac('sha256', env.jwtSecret)
      .update('redcore:player-steam-openid-state')
      .digest();
  }

  private signState(returnTo: string): string {
    const payload = Buffer.from(
      JSON.stringify({
        n: this.crypto.randomToken(18),
        r: returnTo,
        e: Date.now() + PLAYER_STATE_COOKIE_MAX_AGE_MS,
      }),
    ).toString('base64url');
    const signature = createHmac('sha256', this.stateKey()).update(payload).digest('base64url');
    return `${payload}.${signature}`;
  }

  private verifyState(state: string): { returnTo: string } | null {
    if (state.length > STATE_MAX_LENGTH) return null;
    const [payload, signature, extra] = state.split('.');
    if (!payload || !signature || extra !== undefined) return null;
    const expected = createHmac('sha256', this.stateKey()).update(payload).digest();
    const received = Buffer.from(signature, 'base64url');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;

    let parsed: { n?: unknown; r?: unknown; e?: unknown };
    try {
      parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        n?: unknown;
        r?: unknown;
        e?: unknown;
      };
    } catch {
      return null;
    }
    if (
      typeof parsed.n !== 'string' ||
      parsed.n.length < 16 ||
      parsed.n.length > 64 ||
      typeof parsed.r !== 'string' ||
      typeof parsed.e !== 'number' ||
      !Number.isFinite(parsed.e) ||
      parsed.e <= Date.now() ||
      parsed.e > Date.now() + PLAYER_STATE_COOKIE_MAX_AGE_MS + 5000
    ) {
      return null;
    }
    return { returnTo: normalizePlayerReturnTo(parsed.r) };
  }

  // -------------------------------------------------------------- helpers

  private singleQuery(query: Record<string, unknown>, key: string): string | null {
    const value = query[key];
    return typeof value === 'string' ? value : null;
  }

  private safeEqualText(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    if (left.length !== right.length || left.length === 0) return false;
    return timingSafeEqual(left, right);
  }

  private setPlayerCookie(response: ExpressResponse, value: string): void {
    response.cookie(PLAYER_SESSION_COOKIE, value, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProd,
      path: PLAYER_AUTH_COOKIE_PATH,
      maxAge: env.playerSessionTtlSec * 1000,
    });
  }

  private clearPlayerCookie(response: ExpressResponse): void {
    response.clearCookie(PLAYER_SESSION_COOKIE, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProd,
      path: PLAYER_AUTH_COOKIE_PATH,
    });
  }

  private clearStateCookie(response: ExpressResponse): void {
    response.clearCookie(PLAYER_STEAM_STATE_COOKIE, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProd,
      path: PLAYER_STEAM_STATE_COOKIE_PATH,
    });
  }

  private redirectError(response: ExpressResponse, returnTo: string, code: PlayerSteamError): void {
    const target = new URL(returnTo, env.appOrigin);
    target.searchParams.set('steam_error', code);
    response.redirect(302, target.toString());
  }

  private async auditFailure(request: Request, reason: string): Promise<void> {
    await this.audit.log({
      actorId: null,
      actorLabel: 'Portail joueur',
      action: 'player.login.failed',
      targetType: 'steam-account',
      metadata: { reason },
      ...AuditService.context(request),
    });
  }
}
