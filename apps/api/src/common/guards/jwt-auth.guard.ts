import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { API_KEY_PREFIX, hasPermission } from '@redcore/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../crypto.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthUser, RequestWithUser } from '../types';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  type: 'access';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractToken(request);

    // Une route publique reste accessible avec un jeton invalide (ex. login).
    if (isPublic) {
      if (token) await this.attachUserIfPossible(request, token).catch(() => undefined);
      return true;
    }

    if (!token) throw new UnauthorizedException('Authentification requise.');
    await this.attachUserIfPossible(request, token);

    const user = request.user;
    if (!user) throw new UnauthorizedException('Session invalide.');

    if (user.mustChangePassword) {
      const path = request.path ?? request.url ?? '';
      const allowed = path.startsWith('/api/auth/') || path.startsWith('/auth/');
      if (!allowed) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'PASSWORD_CHANGE_REQUIRED',
          message: 'Vous devez definir un nouveau mot de passe avant de continuer.',
        });
      }
    }

    return true;
  }

  private extractToken(request: RequestWithUser): string | null {
    const cookies = (request as RequestWithUser & { cookies?: Record<string, string> }).cookies;
    const cookieToken = cookies?.['rc_at'];
    if (cookieToken) return cookieToken;

    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7).trim();
    return null;
  }

  private async attachUserIfPossible(request: RequestWithUser, token: string): Promise<void> {
    if (token.startsWith(API_KEY_PREFIX)) {
      request.user = await this.authenticateApiKey(token, request);
      return;
    }
    request.user = await this.authenticateAccessToken(token);
  }

  private async authenticateAccessToken(token: string): Promise<AuthUser> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        algorithms: ['HS256'],
        issuer: 'redcore',
      });
    } catch {
      throw new UnauthorizedException('Session expiree ou invalide.');
    }
    if (payload.type !== 'access' || !payload.sid) {
      throw new UnauthorizedException('Jeton inutilisable sur cette route.');
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: {
        user: { include: { role: { include: { permissions: true } } } },
      },
    });

    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Session revoquee ou expiree.');
    }
    if (session.userId !== payload.sub) {
      throw new UnauthorizedException('Session incoherente.');
    }
    if (session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException("Ce compte n'est pas actif.");
    }

    const { user } = session;
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      roleKey: user.role.key,
      roleName: user.role.name,
      rolePriority: user.role.priority,
      permissions: user.role.permissions.map((permission) => permission.permission),
      sessionId: session.id,
      via: 'session',
      totpEnabled: user.totpEnabled,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt,
    };
  }

  private async authenticateApiKey(token: string, request: RequestWithUser): Promise<AuthUser> {
    const prefix = token.slice(0, API_KEY_PREFIX.length + 10);
    const record = await this.prisma.apiKey.findUnique({
      where: { prefix },
      include: { createdBy: { include: { role: { include: { permissions: true } } } } },
    });

    if (!record || record.revokedAt) throw new UnauthorizedException('Cle API invalide.');
    if (record.expiresAt && record.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Cle API expiree.');
    }
    if (!this.crypto.safeEqualHash(this.crypto.hashToken(token), record.hash)) {
      throw new UnauthorizedException('Cle API invalide.');
    }
    // Une cle appartient a un compte : si ce compte est desactive, la cle
    // cesse immediatement de fonctionner, comme ses sessions web.

    // Une cle de test est strictement en lecture seule : elle ne peut jamais
    // declencher une action, une sanction ou un deploiement.
    if (record.environment === 'TEST' && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'API_KEY_SANDBOX_READONLY',
        message: 'Une cle de test est en lecture seule. Utilisez une cle LIVE pour les ecritures.',
      });
    }

    if (record.createdBy.status !== 'ACTIVE') {
      throw new UnauthorizedException('Cle API invalide.');
    }

    const now = new Date();
    const quota = Math.max(1, record.quotaPerHour);
    const windowExpired =
      !record.windowStartedAt || now.getTime() - record.windowStartedAt.getTime() >= 3_600_000;
    if (windowExpired) {
      await this.prisma.apiKey.update({
        where: { id: record.id },
        data: { requestCount: 1, windowStartedAt: now, lastUsedAt: now },
      });
    } else {
      // Increment conditionnel atomique : deux requetes concurrentes ne peuvent
      // pas depasser le quota en lisant le meme compteur avant increment.
      const incremented = await this.prisma.apiKey.updateMany({
        where: {
          id: record.id,
          revokedAt: null,
          windowStartedAt: record.windowStartedAt as Date,
          requestCount: { lt: quota },
        },
        data: { requestCount: { increment: 1 }, lastUsedAt: now },
      });
      if (incremented.count === 0) {
        const fresh = await this.prisma.apiKey.findUnique({
          where: { id: record.id },
          select: { revokedAt: true, windowStartedAt: true },
        });
        if (!fresh || fresh.revokedAt) {
          throw new UnauthorizedException('Cle API invalide.');
        }
        if (
          !fresh.windowStartedAt ||
          now.getTime() - fresh.windowStartedAt.getTime() >= 3_600_000
        ) {
          await this.prisma.apiKey.update({
            where: { id: record.id },
            data: { requestCount: 1, windowStartedAt: now, lastUsedAt: now },
          });
        } else {
          throw new HttpException(
            {
              statusCode: 429,
              code: 'API_KEY_QUOTA_EXCEEDED',
              message: `Quota horaire atteint (${quota} requetes). Reessayez apres la prochaine fenetre.`,
            },
            429,
          );
        }
      }
    }

    const storedPermissions = Array.isArray(record.permissions)
      ? (record.permissions as unknown[]).filter((item): item is string => typeof item === 'string')
      : [];
    // Les permissions stockees ne peuvent jamais depasser celles du compte
    // createur a l'instant present : une revocation de role est immediate.
    const currentPermissions = record.createdBy.role.permissions.map(
      (permission) => permission.permission,
    );
    const permissions = storedPermissions.filter((permission) => {
      if (permission === '*') return currentPermissions.includes('*');
      if (permission.endsWith('.*')) {
        return currentPermissions.includes(permission) || currentPermissions.includes('*');
      }
      return hasPermission(currentPermissions, permission);
    });
    if (permissions.length === 0) {
      throw new UnauthorizedException('Cle API invalide.');
    }

    return {
      id: record.createdBy.id,
      email: record.createdBy.email,
      username: record.createdBy.username,
      displayName: `${record.createdBy.displayName} (cle API)`,
      avatarUrl: record.createdBy.avatarUrl,
      roleKey: 'API_KEY',
      roleName: `Cle API — ${record.name}`,
      rolePriority: 0,
      permissions,
      sessionId: null,
      via: 'api_key',
      totpEnabled: false,
      mustChangePassword: false,
      lastLoginAt: null,
    };
  }
}
