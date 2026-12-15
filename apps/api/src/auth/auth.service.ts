import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import type { SessionUser } from '@redcore/shared';
import { compare, hash, hashSync } from 'bcryptjs';
import type { Request, Response } from 'express';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { AuditService } from '../common/audit.service';
import { clientIp } from '../common/client-ip';
import { CryptoService } from '../common/crypto.service';
import { env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { publicRealtimeUrl } from '../realtime/realtime.util';
import type { ChangePasswordDto, DisableTotpDto, EnableTotpDto, LoginDto, SetupTotpDto } from './dto';

export const ACCESS_COOKIE = 'rc_at';
export const REFRESH_COOKIE = 'rc_rt';
const REFRESH_COOKIE_PATH = '/api/auth';
const BCRYPT_ROUNDS = 12;

// Anti-bruteforce : 5 echecs par e-mail ou 25 par IP sur 15 minutes verrouillent
// la connexion pendant 15 minutes. Les deux compteurs sont verifies ensemble.
const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_LOCK_MS = 15 * 60_000;
const MAX_EMAIL_FAILURES = 5;
const MAX_IP_FAILURES = 25;
// Hash factice valide : garde un temps de reponse comparable quand l'e-mail
// est inconnu (un hash invalide ferait echouer bcrypt immediatement).
const DUMMY_HASH = hashSync('redcore-invalid-password-placeholder', BCRYPT_ROUNDS);

const FULL_INCLUDE = {
  role: { include: { permissions: true } },
} as const;

type UserWithRole = {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  passwordHash: string;
  totpEnabled: boolean;
  totpSecret: string | null;
  totpRecoveryHashes: unknown;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  status: string;
  role: { key: string; name: string; priority: number; permissions: { permission: string }[] };
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {
    authenticator.options = { window: 1, step: 30 };
  }

  // ---------------------------------------------------------------- login

  async login(dto: LoginDto, request: Request, response: Response): Promise<AuthResult> {
    const email = dto.email.trim().toLowerCase();
    const ip = clientIp(request);
    await this.assertLoginAllowed(email, ip);

    const user = (await this.prisma.user.findUnique({
      where: { email },
      include: FULL_INCLUDE,
    })) as UserWithRole | null;

    if (!user) {
      await compare(dto.password, DUMMY_HASH).catch(() => false);
      await this.recordLoginFailure(email, ip);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Adresse e-mail ou mot de passe incorrect.',
      });
    }

    const passwordMatches = await compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      await this.audit.log({
        actorId: null,
        actorLabel: user.email,
        action: 'auth.login.failed',
        metadata: { reason: 'bad_password' },
        ...AuditService.context(request),
      });
      await this.recordLoginFailure(email, ip);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Adresse e-mail ou mot de passe incorrect.',
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: "Ce compte est desactive. Contactez le proprietaire du reseau.",
      });
    }

    if (user.totpEnabled) {
      if (!dto.totpCode) {
        throw new UnauthorizedException({
          code: 'TOTP_REQUIRED',
          message: 'Code de verification a deux facteurs requis.',
        });
      }
      const valid = await this.verifySecondFactor(user, dto.totpCode);
      if (!valid) {
        await this.audit.log({
          actorId: user.id,
          actorLabel: user.email,
          action: 'auth.2fa.failed',
          ...AuditService.context(request),
        });
        await this.recordLoginFailure(email, ip);
        throw new UnauthorizedException({
          code: 'INVALID_TOTP',
          message: 'Code de verification invalide.',
        });
      }
    }

    await this.clearLoginFailures(email, ip);
    const session = await this.createSession(user.id, request);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await this.issueAccessAndRefresh(user.id, session.id, response);

    await this.audit.log({
      actorId: user.id,
      actorLabel: user.email,
      action: 'auth.login',
      targetType: 'session',
      targetId: session.id,
      ...AuditService.context(request),
    });

    return {
      user: this.toSessionUser(user),
      permissions: user.role.permissions.map((permission) => permission.permission),
      realtimeUrl: publicRealtimeUrl(),
    };
  }

  async refresh(request: Request, response: Response): Promise<AuthResult> {
    const raw = (request.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (!raw || !raw.includes('.')) {
      this.clearCookies(response);
      throw new UnauthorizedException({ code: 'NO_SESSION', message: 'Aucune session active.' });
    }

    const [sessionId, secret] = raw.split('.', 2) as [string, string];
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: { user: { include: FULL_INCLUDE } },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() < Date.now() ||
      session.user.status !== 'ACTIVE' ||
      !this.crypto.safeEqualHash(this.crypto.hashToken(raw), session.tokenHash)
    ) {
      if (session) {
        await this.prisma.session
          .update({ where: { id: session.id }, data: { revokedAt: new Date() } })
          .catch(() => undefined);
      }
      this.clearCookies(response);
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Session expiree.' });
    }

    // Rotation du refresh token a chaque utilisation.
    await this.rotateRefreshToken(session.id, session.userId, response);
    void secret;

    const user = session.user as unknown as UserWithRole;
    return {
      user: this.toSessionUser(user),
      permissions: user.role.permissions.map((permission) => permission.permission),
      realtimeUrl: publicRealtimeUrl(),
    };
  }

  async logout(request: Request, response: Response): Promise<{ success: true }> {
    const raw = (request.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (raw?.includes('.')) {
      const [sessionId] = raw.split('.', 2);
      if (sessionId) {
        await this.prisma.session
          .update({ where: { id: sessionId }, data: { revokedAt: new Date() } })
          .catch(() => undefined);
      }
    }
    this.clearCookies(response);
    return { success: true };
  }

  async me(userId: string): Promise<AuthResult> {
    const user = (await this.prisma.user.findUnique({
      where: { id: userId },
      include: FULL_INCLUDE,
    })) as UserWithRole | null;
    if (!user) throw new UnauthorizedException({ code: 'ACCOUNT_MISSING', message: 'Compte introuvable.' });
    return {
      user: this.toSessionUser(user),
      permissions: user.role.permissions.map((permission) => permission.permission),
      realtimeUrl: publicRealtimeUrl(),
    };
  }

  // ------------------------------------------------------------- sessions

  async listSessions(userId: string, currentSessionId: string | null): Promise<SessionView[]> {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      take: 50,
    });
    return sessions.map((session) => ({
      id: session.id,
      ip: session.ip,
      userAgent: session.userAgent,
      createdAt: session.createdAt.toISOString(),
      lastUsedAt: session.lastUsedAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      current: session.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string, actorLabel: string): Promise<{ success: true }> {
    const session = await this.prisma.session.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session introuvable.' });
    await this.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
    await this.audit.log({
      actorId: userId,
      actorLabel,
      action: 'auth.session.revoked',
      targetType: 'session',
      targetId: sessionId,
    });
    return { success: true };
  }

  async changePassword(userId: string, dto: ChangePasswordDto, request: Request): Promise<{ success: true }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Compte introuvable.');

    const valid = await compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException({
        code: 'CURRENT_PASSWORD_INVALID',
        message: 'Mot de passe actuel incorrect.',
      });
    }
    if (await compare(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException({
        code: 'PASSWORD_UNCHANGED',
        message: "Le nouveau mot de passe doit etre different de l'ancien.",
      });
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hash(dto.newPassword, BCRYPT_ROUNDS), mustChangePassword: false },
    });

    // Toutes les autres sessions sont revoquees apres un changement de mot de passe.
    const currentSessionId = request.cookies?.[REFRESH_COOKIE]?.split('.', 2)[0];
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(currentSessionId ? { id: { not: currentSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });

    await this.audit.log({
      actorId: userId,
      actorLabel: user.email,
      action: 'auth.password.changed',
      targetType: 'user',
      targetId: userId,
      ...AuditService.context(request),
    });
    return { success: true };
  }

  // ------------------------------------------------------------------ 2FA

  async startTotpSetup(userId: string, dto: SetupTotpDto): Promise<TotpSetupResult> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Compte introuvable.');
    if (!(await compare(dto.password, user.passwordHash))) {
      throw new BadRequestException({ code: 'PASSWORD_INVALID', message: 'Mot de passe incorrect.' });
    }
    if (user.totpEnabled) {
      throw new BadRequestException({
        code: 'TOTP_ALREADY_ENABLED',
        message: 'La double authentification est deja active.',
      });
    }

    const secret = authenticator.generateSecret(20);
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecret: this.crypto.encrypt(secret), totpEnabled: false },
    });

    const otpauth = authenticator.keyuri(user.email, 'REDCORE', secret);
    const qrDataUrl = await QRCode.toDataURL(otpauth, {
      margin: 1,
      width: 260,
      color: { dark: '#0b0c0f', light: '#f5f6f8' },
    });
    return { secret, otpauth, qrDataUrl };
  }

  async enableTotp(userId: string, dto: EnableTotpDto, request: Request): Promise<{ recoveryCodes: string[] }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Compte introuvable.');
    if (user.totpEnabled) {
      throw new BadRequestException({ code: 'TOTP_ALREADY_ENABLED', message: 'Deja active.' });
    }
    if (!user.totpSecret) {
      throw new BadRequestException({
        code: 'TOTP_NOT_STARTED',
        message: "Demarrez d'abord la configuration de la double authentification.",
      });
    }

    const secret = this.crypto.decrypt(user.totpSecret);
    if (!authenticator.check(dto.code, secret)) {
      throw new BadRequestException({ code: 'INVALID_TOTP', message: 'Code invalide ou expire.' });
    }

    const recoveryCodes = Array.from({ length: 10 }, () => this.crypto.randomNumericCode(10));
    const hashes = await Promise.all(recoveryCodes.map((code) => hash(code, 10)));

    await this.prisma.user.update({
      where: { id: userId },
      data: { totpEnabled: true, totpRecoveryHashes: hashes },
    });
    await this.audit.log({
      actorId: userId,
      actorLabel: user.email,
      action: 'auth.2fa.enabled',
      targetType: 'user',
      targetId: userId,
      ...AuditService.context(request),
    });
    return { recoveryCodes };
  }

  async disableTotp(userId: string, dto: DisableTotpDto, request: Request): Promise<{ success: true }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Compte introuvable.');
    if (!(await compare(dto.password, user.passwordHash))) {
      throw new BadRequestException({ code: 'PASSWORD_INVALID', message: 'Mot de passe incorrect.' });
    }
    if (!user.totpEnabled) {
      throw new BadRequestException({ code: 'TOTP_DISABLED', message: 'La double authentification est inactive.' });
    }
    if (!dto.code || !(await this.verifySecondFactor(user, dto.code))) {
      throw new BadRequestException({ code: 'INVALID_TOTP', message: 'Code de verification invalide.' });
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { totpEnabled: false, totpSecret: null, totpRecoveryHashes: Prisma.DbNull },
    });
    await this.audit.log({
      actorId: userId,
      actorLabel: user.email,
      action: 'auth.2fa.disabled',
      targetType: 'user',
      targetId: userId,
      ...AuditService.context(request),
    });
    return { success: true };
  }

  private async verifySecondFactor(
    user: Pick<UserWithRole, 'id' | 'totpSecret' | 'totpRecoveryHashes'>,
    code: string,
  ): Promise<boolean> {
    if (!user.totpSecret) return false;
    const secret = this.crypto.decrypt(user.totpSecret);
    if (/^\d{6}$/.test(code) && authenticator.check(code, secret)) return true;

    const stored = Array.isArray(user.totpRecoveryHashes)
      ? (user.totpRecoveryHashes as unknown[]).filter((item): item is string => typeof item === 'string')
      : [];
    for (let index = 0; index < stored.length; index += 1) {
      if (await compare(code, stored[index] as string)) {
        const remaining = stored.filter((_, position) => position !== index);
        await this.prisma.user.update({
          where: { id: user.id },
          data: { totpRecoveryHashes: remaining },
        });
        return true;
      }
    }
    return false;
  }

  // -------------------------------------------------------------- helpers

  private async createSession(userId: string, request: Request): Promise<{ id: string }> {
    return this.prisma.session.create({
      data: {
        userId,
        tokenHash: 'pending',
        ip: clientIp(request) === 'unknown' ? null : clientIp(request),
        userAgent: (request.headers['user-agent'] ?? '').slice(0, 512) || null,
        expiresAt: new Date(Date.now() + env.refreshTtlSec * 1000),
      },
      select: { id: true },
    });
  }

  private async issueAccessAndRefresh(userId: string, sessionId: string, response: Response): Promise<void> {
    await this.rotateRefreshToken(sessionId, userId, response);
  }

  private async rotateRefreshToken(sessionId: string, userId: string, response: Response): Promise<void> {
    const refreshToken = `${sessionId}.${this.crypto.randomToken(32)}`;
    await this.prisma.session.update({
      where: { id: sessionId },
      data: {
        tokenHash: this.crypto.hashToken(refreshToken),
        lastUsedAt: new Date(),
        expiresAt: new Date(Date.now() + env.refreshTtlSec * 1000),
      },
    });

    const accessToken = await this.jwt.signAsync(
      { sub: userId, sid: sessionId, type: 'access' },
      { expiresIn: env.accessTtlSec },
    );

    const base = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: env.isProd,
    };
    response.cookie(ACCESS_COOKIE, accessToken, {
      ...base,
      path: '/',
      maxAge: env.accessTtlSec * 1000,
    });
    response.cookie(REFRESH_COOKIE, refreshToken, {
      ...base,
      path: REFRESH_COOKIE_PATH,
      maxAge: env.refreshTtlSec * 1000,
    });
  }

  private clearCookies(response: Response): void {
    const base = { httpOnly: true, sameSite: 'lax' as const, secure: env.isProd };
    response.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
    response.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_COOKIE_PATH });
  }

  // ------------------------------------------------- anti-bruteforce helper

  private async assertLoginAllowed(email: string, ip: string): Promise<void> {
    const now = new Date();
    const attempts = await this.prisma.loginAttempt.findMany({
      where: { OR: [{ kind: 'email', key: email }, { kind: 'ip', key: ip }] },
      select: { kind: true, lockedUntil: true },
    });
    const locked = attempts.find(
      (attempt) => attempt.lockedUntil !== null && attempt.lockedUntil.getTime() > now.getTime(),
    );
    if (!locked?.lockedUntil) return;

    const retryAfterSec = Math.max(
      1,
      Math.ceil((locked.lockedUntil.getTime() - now.getTime()) / 1000),
    );
    throw new HttpException(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: 'LOGIN_LOCKED',
        message: `Trop de tentatives de connexion. Reessayez dans ${Math.ceil(retryAfterSec / 60)} minute(s).`,
        details: { retryAfterSec },
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private async recordLoginFailure(email: string, ip: string): Promise<void> {
    const now = new Date();
    const results = await Promise.all([
      this.bumpAttempt('email', email, MAX_EMAIL_FAILURES, now),
      ip !== 'unknown' ? this.bumpAttempt('ip', ip, MAX_IP_FAILURES, now) : Promise.resolve(null),
    ]);

    if (results.some((result) => result?.locked)) {
      await this.audit.log({
        actorId: null,
        actorLabel: email,
        action: 'auth.login.locked',
        metadata: {
          ip,
          emailLocked: Boolean(results[0]?.locked),
          ipLocked: Boolean(results[1]?.locked),
        },
      });
    }
  }

  private async bumpAttempt(
    kind: 'email' | 'ip',
    key: string,
    limit: number,
    now: Date,
  ): Promise<{ locked: boolean; lockedUntil: Date | null }> {
    const row = await this.prisma.loginAttempt.upsert({
      where: { kind_key: { kind, key } },
      create: { kind, key, attempts: 0, firstAttemptAt: now, lastAttemptAt: now },
      update: {},
    });

    const windowExpired = now.getTime() - row.lastAttemptAt.getTime() > LOGIN_WINDOW_MS;
    const attempts = (windowExpired ? 0 : row.attempts) + 1;
    const lockedUntil = attempts >= limit ? new Date(now.getTime() + LOGIN_LOCK_MS) : null;

    await this.prisma.loginAttempt.update({
      where: { id: row.id },
      data: {
        attempts,
        lastAttemptAt: now,
        lockedUntil,
        ...(windowExpired ? { firstAttemptAt: now } : {}),
      },
    });
    return { locked: Boolean(lockedUntil), lockedUntil };
  }

  private async clearLoginFailures(email: string, ip: string): Promise<void> {
    await this.prisma.loginAttempt.deleteMany({
      where: { OR: [{ kind: 'email', key: email }, { kind: 'ip', key: ip }] },
    });
  }

  private toSessionUser(user: UserWithRole): SessionUser {
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      role: { key: user.role.key, name: user.role.name, priority: user.role.priority },
      permissions: user.role.permissions.map((permission) => permission.permission),
      totpEnabled: user.totpEnabled,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }
}

export interface AuthResult {
  user: SessionUser;
  permissions: string[];
  realtimeUrl: string | null;
}

export interface SessionView {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface TotpSetupResult {
  secret: string;
  otpauth: string;
  qrDataUrl: string;
}
