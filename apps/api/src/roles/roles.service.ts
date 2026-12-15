import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ALL_PERMISSIONS, WILDCARD_PERMISSION } from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { hasPermission } from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRoleDto, UpdateRoleDto } from './dto';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const roles = await this.prisma.role.findMany({
      include: {
        permissions: true,
        _count: { select: { users: true } },
      },
      orderBy: [{ priority: 'desc' }, { name: 'asc' }],
    });

    return {
      roles: roles.map((role) => ({
        id: role.id,
        key: role.key,
        name: role.name,
        description: role.description,
        priority: role.priority,
        isSystem: role.isSystem,
        userCount: role._count.users,
        permissions: role.permissions.map((permission) => permission.permission).sort(),
      })),
      catalogue: ALL_PERMISSIONS,
    };
  }

  async create(dto: CreateRoleDto, actor: AuthUser) {
    const permissions = this.validatePermissions(dto.permissions, actor);
    const key = await this.uniqueKey(dto.name);

    const role = await this.prisma.role.create({
      data: {
        key,
        name: dto.name.trim(),
        description: dto.description.trim(),
        priority: dto.priority ?? 10,
        isSystem: false,
        permissions: { create: permissions.map((permission) => ({ permission })) },
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'role.created',
      targetType: 'role',
      targetId: role.id,
      metadata: { key: role.key, permissions },
    });

    return { id: role.id, key: role.key };
  }

  async update(id: string, dto: UpdateRoleDto, actor: AuthUser) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { permissions: true },
    });
    if (!role) throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Role introuvable.' });

    if (role.key === 'OWNER' && !actor.permissions.includes(WILDCARD_PERMISSION)) {
      throw new ForbiddenException({
        code: 'OWNER_ROLE_PROTECTED',
        message: 'Seul un proprietaire peut modifier le role Proprietaire.',
      });
    }
    if (!actor.permissions.includes(WILDCARD_PERMISSION) && role.priority >= actor.rolePriority) {
      throw new ForbiddenException({
        code: 'ROLE_HIERARCHY',
        message: 'Vous ne pouvez pas modifier un role de priorite egale ou superieure au votre.',
      });
    }

    const permissions = dto.permissions
      ? this.validatePermissions(dto.permissions, actor)
      : undefined;

    if (role.key === 'OWNER' && permissions && !permissions.includes(WILDCARD_PERMISSION)) {
      throw new BadRequestException({
        code: 'OWNER_WILDCARD_REQUIRED',
        message: 'Le role Proprietaire doit conserver la permission "*" pour eviter tout verrouillage.',
      });
    }

    await this.prisma.role.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        description: dto.description?.trim(),
        ...(permissions
          ? {
              permissions: {
                deleteMany: {},
                create: permissions.map((permission) => ({ permission })),
              },
            }
          : {}),
      },
    });

    if (permissions) {
      // Les permissions sont relues a chaque requete : revocation immediate.
      await this.prisma.session.updateMany({
        where: { user: { roleId: id }, revokedAt: null },
        data: { lastUsedAt: new Date() },
      });
    }

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'role.updated',
      targetType: 'role',
      targetId: id,
      metadata: {
        key: role.key,
        fields: Object.keys(dto),
        ...(permissions ? { permissions } : {}),
      },
    });

    return { success: true };
  }

  async remove(id: string, actor: AuthUser) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!role) throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Role introuvable.' });
    if (role.isSystem) {
      throw new BadRequestException({
        code: 'SYSTEM_ROLE',
        message: 'Un role systeme ne peut pas etre supprime.',
      });
    }
    if (role._count.users > 0) {
      throw new ConflictException({
        code: 'ROLE_IN_USE',
        message: `Ce role est attribue a ${role._count.users} compte(s). Reaffectez-les avant suppression.`,
      });
    }

    await this.prisma.role.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'role.deleted',
      targetType: 'role',
      targetId: id,
      metadata: { key: role.key },
    });
    return { success: true };
  }

  private validatePermissions(requested: string[], actor: AuthUser): string[] {
    const unique = [...new Set(requested.map((permission) => permission.trim()).filter(Boolean))];
    const unknown = unique.filter(
      (permission) => permission !== WILDCARD_PERMISSION && !ALL_PERMISSIONS.includes(permission),
    );
    if (unknown.length > 0) {
      throw new BadRequestException({
        code: 'UNKNOWN_PERMISSION',
        message: `Permissions inconnues : ${unknown.join(', ')}.`,
      });
    }
    if (unique.includes(WILDCARD_PERMISSION) && !actor.permissions.includes(WILDCARD_PERMISSION)) {
      throw new ForbiddenException({
        code: 'WILDCARD_FORBIDDEN',
        message: 'Seul un proprietaire peut attribuer la permission universelle.',
      });
    }
    const forbidden = unique.filter(
      (permission) =>
        permission !== WILDCARD_PERMISSION && !hasPermission(actor.permissions, permission),
    );
    if (forbidden.length > 0) {
      throw new ForbiddenException({
        code: 'PERMISSION_ESCALATION',
        message: `Vous ne pouvez pas attribuer des permissions que vous ne possedez pas : ${forbidden.join(', ')}.`,
      });
    }
    return unique;
  }

  private async uniqueKey(name: string): Promise<string> {
    const base =
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'ROLE';
    let candidate = base;
    let counter = 2;
    while (await this.prisma.role.findUnique({ where: { key: candidate }, select: { id: true } })) {
      candidate = `${base}_${counter}`;
      counter += 1;
    }
    return candidate;
  }
}
