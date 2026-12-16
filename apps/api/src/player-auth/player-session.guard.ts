import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { steamAccountStatusLabel } from '@redcore/shared';
import { CryptoService } from '../common/crypto.service';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import {
  PLAYER_AUTH_COOKIE_PATH,
  PLAYER_SESSION_COOKIE,
} from './player-auth.constants';
import type { AuthenticatedPlayerRequest } from './player-auth.types';

/**
 * Garde dédiée à l'espace joueur : cookie distinct des sessions staff,
 * jeton opaque haché en base et statut du registre Steam vérifié à chaque requête.
 */
@Injectable()
export class PlayerSessionGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedPlayerRequest>();
    const response = http.getResponse<Response>();

    const raw = (request.cookies as Record<string, string> | undefined)?.[PLAYER_SESSION_COOKIE];
    if (!raw) {
      throw this.unauthorized(
        'PLAYER_SESSION_REQUIRED',
        'Connectez-vous avec Steam pour accéder à votre espace joueur.',
      );
    }

    const separator = raw.indexOf('.');
    if (separator <= 0 || separator >= raw.length - 1 || raw.length > 256) {
      this.clearCookie(response);
      throw this.unauthorized(
        'PLAYER_SESSION_REQUIRED',
        'Session joueur invalide. Reconnectez-vous avec Steam.',
      );
    }
    const sessionId = raw.slice(0, separator);
    const secret = raw.slice(separator + 1);
    if (
      !/^[A-Za-z0-9_-]{8,64}$/.test(sessionId) ||
      !/^[A-Za-z0-9_-]{20,128}$/.test(secret)
    ) {
      this.clearCookie(response);
      throw this.unauthorized(
        'PLAYER_SESSION_REQUIRED',
        'Session joueur invalide. Reconnectez-vous avec Steam.',
      );
    }

    // Selection minimale : les notes internes du compte Steam ne doivent pas etre
    // chargees a chaque requete joueur.
    const session = await this.prisma.playerAuthSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        tokenHash: true,
        revokedAt: true,
        expiresAt: true,
        lastUsedAt: true,
        steamAccount: { select: { id: true, steamId32: true, status: true } },
      },
    });
    if (
      !session ||
      !this.crypto.safeEqualHash(this.crypto.hashToken(secret), session.tokenHash)
    ) {
      this.clearCookie(response);
      throw this.unauthorized(
        'PLAYER_SESSION_REQUIRED',
        'Session joueur invalide. Reconnectez-vous avec Steam.',
      );
    }

    const { steamAccount: account } = session;
    if (account.status !== 'ACTIVE') {
      const now = new Date();
      await this.prisma.playerAuthSession
        .updateMany({
          where: { steamAccountId: account.id, revokedAt: null },
          data: { revokedAt: now },
        })
        .catch(() => undefined);
      this.clearCookie(response);
      throw this.unauthorized(
        account.status === 'SUSPENDED' ? 'STEAM_ACCOUNT_SUSPENDED' : 'STEAM_ACCOUNT_DISABLED',
        `Ce compte Steam est ${steamAccountStatusLabel(account.status).toLowerCase()} : l’accès à l’espace joueur est bloqué.`,
      );
    }

    if (session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      this.clearCookie(response);
      throw this.unauthorized(
        'PLAYER_SESSION_EXPIRED',
        'Votre session joueur a expiré. Reconnectez-vous avec Steam.',
      );
    }

    const now = new Date();
    if (now.getTime() - session.lastUsedAt.getTime() >= 60_000) {
      await this.prisma.playerAuthSession
        .update({ where: { id: session.id }, data: { lastUsedAt: now } })
        .catch(() => undefined);
    }

    request.playerAuth = {
      sessionId: session.id,
      accountId: account.id,
      steamId32: account.steamId32,
    };
    return true;
  }

  private clearCookie(response: Response): void {
    response.clearCookie(PLAYER_SESSION_COOKIE, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProd,
      path: PLAYER_AUTH_COOKIE_PATH,
    });
  }

  private unauthorized(code: string, message: string): UnauthorizedException {
    return new UnauthorizedException({ statusCode: 401, code, message });
  }
}
