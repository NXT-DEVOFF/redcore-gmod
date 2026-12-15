import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { API_KEY_PREFIX, hasPermission } from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { CryptoService } from '../common/crypto.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateApiKeyDto, UpdateApiKeyDto } from './dto';

@Injectable()
export class ApiKeysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const keys = await this.prisma.apiKey.findMany({
      orderBy: { createdAt: 'desc' },
      include: { createdBy: { select: { displayName: true, email: true } } },
      take: 100,
    });
    return {
      keys: keys.map((key) => ({
        id: key.id,
        name: key.name,
        prefix: key.prefix,
        permissions: key.permissions,
        createdBy: key.createdBy.displayName,
        createdAt: key.createdAt.toISOString(),
        lastUsedAt: key.lastUsedAt ? key.lastUsedAt.toISOString() : null,
        expiresAt: key.expiresAt ? key.expiresAt.toISOString() : null,
        revoked: key.revokedAt !== null,
        environment: key.environment === 'TEST' ? 'TEST' : 'LIVE',
        quotaPerHour: key.quotaPerHour,
        requestCount: key.requestCount,
        windowStartedAt: key.windowStartedAt ? key.windowStartedAt.toISOString() : null,
        usagePercent: key.quotaPerHour > 0 ? Math.min(100, Math.round((key.requestCount / key.quotaPerHour) * 100)) : 0,
      })),
    };
  }

  async create(dto: CreateApiKeyDto, actor: AuthUser) {
    if (dto.expiresAt && new Date(dto.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'API_KEY_EXPIRY_INVALID',
        message: "La date d'expiration doit etre dans le futur.",
      });
    }
    const permissions = [...new Set(dto.permissions)];
    const forbidden = permissions.filter(
      (permission) =>
        permission !== '*' && !hasPermission(actor.permissions, permission),
    );
    if (forbidden.length > 0) {
      throw new ForbiddenException({
        code: 'API_KEY_SCOPE',
        message: `Une cle ne peut pas depasser vos propres permissions : ${forbidden.join(', ')}.`,
      });
    }
    if (permissions.includes('*') && !actor.permissions.includes('*')) {
      throw new ForbiddenException('Seul un proprietaire peut creer une cle universelle.');
    }
    if (permissions.length === 0) {
      throw new BadRequestException('Au moins une permission est requise.');
    }

    const token = `${API_KEY_PREFIX}${this.crypto.randomToken(32)}`;
    const prefix = token.slice(0, API_KEY_PREFIX.length + 10);

    const key = await this.prisma.apiKey.create({
      data: {
        name: dto.name.trim(),
        prefix,
        hash: this.crypto.hashToken(token),
        permissions,
        createdById: actor.id,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        environment: dto.environment ?? 'LIVE',
        quotaPerHour: dto.quotaPerHour ?? 600,
        windowStartedAt: new Date(),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'api_key.created',
      targetType: 'api_key',
      targetId: key.id,
      metadata: { name: key.name, permissions },
    });

    return {
      id: key.id,
      name: key.name,
      prefix,
      token,
      permissions,
      environment: key.environment,
      quotaPerHour: key.quotaPerHour,
      expiresAt: key.expiresAt ? key.expiresAt.toISOString() : null,
      note: 'Ce jeton ne sera plus jamais affiche. Conservez-le dans un gestionnaire de secrets.',
    };
  }

  async update(id: string, dto: UpdateApiKeyDto, actor: AuthUser) {
    const key = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!key) throw new NotFoundException({ code: 'API_KEY_NOT_FOUND', message: 'Cle introuvable.' });
    if (key.revokedAt) {
      throw new BadRequestException({ code: 'API_KEY_REVOKED', message: 'Une cle revoquee ne peut plus etre modifiee.' });
    }
    const updated = await this.prisma.apiKey.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.environment ? { environment: dto.environment } : {}),
        ...(dto.quotaPerHour ? { quotaPerHour: dto.quotaPerHour } : {}),
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'api_key.updated',
      targetType: 'api_key',
      targetId: id,
      metadata: {
        name: updated.name,
        environment: updated.environment,
        quotaPerHour: updated.quotaPerHour,
      },
    });
    return {
      key: {
        id: updated.id,
        name: updated.name,
        prefix: updated.prefix,
        permissions: updated.permissions,
        environment: updated.environment,
        quotaPerHour: updated.quotaPerHour,
        requestCount: updated.requestCount,
      },
    };
  }

  async revoke(id: string, actor: AuthUser) {
    const key = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!key) throw new NotFoundException({ code: 'API_KEY_NOT_FOUND', message: 'Cle introuvable.' });
    if (key.revokedAt) return { success: true };

    await this.prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'api_key.revoked',
      targetType: 'api_key',
      targetId: id,
      metadata: { name: key.name },
    });
    return { success: true };
  }
}
