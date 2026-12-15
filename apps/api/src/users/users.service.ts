import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, User } from '@prisma/client';
import { hash } from 'bcryptjs';
import { randomBytes, randomInt } from 'node:crypto';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateUserDto, ResetPasswordDto, UpdateUserDto } from './dto';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query?: string) {
    const where: Prisma.UserWhereInput = query
      ? {
          OR: [
            { email: { contains: query } },
            { displayName: { contains: query } },
            { username: { contains: query } },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: { role: true },
        orderBy: [{ role: { priority: 'desc' } }, { displayName: 'asc' }],
        take: 200,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { total, users: users.map((user) => this.toView(user)) };
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    const role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
    if (!role) {
      throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Role introuvable.' });
    }
    this.assertCanManagePriority(actor, role.priority);
    if (role.key === 'OWNER' && !actor.permissions.includes('*')) {
      throw new ForbiddenException({
        code: 'OWNER_ROLE_PROTECTED',
        message: 'Seul un proprietaire peut attribuer le role Proprietaire.',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const exists = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (exists) {
      throw new ConflictException({
        code: 'EMAIL_TAKEN',
        message: 'Un compte utilise deja cette adresse e-mail.',
      });
    }

    const temporaryPassword = dto.password ?? this.generatePassword();
    const user = await this.prisma.user.create({
      data: {
        email,
        username: await this.uniqueUsername(email),
        displayName: dto.displayName.trim(),
        passwordHash: await hash(temporaryPassword, BCRYPT_ROUNDS),
        roleId: role.id,
        mustChangePassword: true,
        status: 'ACTIVE',
      },
      include: { role: true },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'staff.created',
      targetType: 'user',
      targetId: user.id,
      metadata: { email: user.email, role: role.key, passwordProvidedByAdmin: Boolean(dto.password) },
    });

    return {
      user: this.toView(user),
      temporaryPassword: dto.password ? undefined : temporaryPassword,
      note: 'Le compte doit changer son mot de passe a la premiere connexion.',
    };
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const target = await this.prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Compte introuvable.' });

    this.assertCanManagePriority(actor, target.role.priority);
    if (target.id === actor.id && (dto.roleId || (dto.status && dto.status !== 'ACTIVE'))) {
      throw new BadRequestException({
        code: 'SELF_ESCALATION_BLOCKED',
        message: 'Vous ne pouvez pas modifier votre propre role ni desactiver votre compte.',
      });
    }

    let roleId = target.roleId;
    if (dto.roleId && dto.roleId !== target.roleId) {
      const role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
      if (!role) throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Role introuvable.' });
      this.assertCanManagePriority(actor, role.priority);
      if (role.key === 'OWNER' && !actor.permissions.includes('*')) {
        throw new ForbiddenException({
          code: 'OWNER_ROLE_PROTECTED',
          message: 'Seul un proprietaire peut attribuer le role Proprietaire.',
        });
      }
      roleId = role.id;
    }

    if (target.role.key === 'OWNER' && (dto.roleId || dto.status === 'DISABLED') && !actor.permissions.includes('*')) {
      throw new ForbiddenException({
        code: 'OWNER_PROTECTED',
        message: 'Le compte proprietaire ne peut pas etre modifie par ce role.',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        displayName: dto.displayName?.trim(),
        roleId,
        status: dto.status,
      },
      include: { role: true },
    });

    if (dto.status && dto.status !== 'ACTIVE') {
      await this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'staff.updated',
      targetType: 'user',
      targetId: id,
      metadata: { fields: Object.keys(dto), role: updated.role.key, status: updated.status },
    });

    return { user: this.toView(updated) };
  }

  async resetPassword(id: string, dto: ResetPasswordDto, actor: AuthUser) {
    const target = await this.prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Compte introuvable.' });
    this.assertCanManagePriority(actor, target.role.priority);

    const password = dto.password ?? this.generatePassword();
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await hash(password, BCRYPT_ROUNDS), mustChangePassword: true },
    });
    await this.prisma.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'staff.password.reset',
      targetType: 'user',
      targetId: id,
    });

    return { password: dto.password ? undefined : password };
  }

  async disable(id: string, actor: AuthUser) {
    const target = await this.prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Compte introuvable.' });
    if (target.id === actor.id) {
      throw new BadRequestException({
        code: 'SELF_DISABLE_BLOCKED',
        message: 'Vous ne pouvez pas desactiver votre propre compte.',
      });
    }
    this.assertCanManagePriority(actor, target.role.priority);
    if (target.role.key === 'OWNER' && !actor.permissions.includes('*')) {
      throw new ForbiddenException('Le compte proprietaire est protege.');
    }

    await this.prisma.user.update({ where: { id }, data: { status: 'DISABLED' } });
    await this.prisma.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'staff.disabled',
      targetType: 'user',
      targetId: id,
    });
    return { success: true };
  }

  // ---------------------------------------------------------------- helpers

  private assertCanManagePriority(actor: AuthUser, targetPriority: number): void {
    if (actor.permissions.includes('*')) return;
    if (targetPriority >= actor.rolePriority) {
      throw new ForbiddenException({
        code: 'ROLE_HIERARCHY',
        message: 'Vous ne pouvez pas agir sur un compte de priorite egale ou superieure au votre.',
      });
    }
  }

  private async uniqueUsername(email: string): Promise<string> {
    const base =
      email
        .split('@')[0]
        ?.toLowerCase()
        .replace(/[^a-z0-9._-]/g, '') || 'staff';
    let candidate = base.slice(0, 24);
    let counter = 2;
    while (await this.prisma.user.findUnique({ where: { username: candidate }, select: { id: true } })) {
      candidate = `${base.slice(0, 20)}${counter}`;
      counter += 1;
    }
    return candidate;
  }

  private generatePassword(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%*_-+';
    let password = '';
    for (let index = 0; index < 16; index += 1) {
      password += alphabet[randomInt(0, alphabet.length)];
    }
    void randomBytes(1);
    return `Rc${password}9!`;
  }

  private toView(user: User & { role: { id: string; key: string; name: string; priority: number } }) {
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      totpEnabled: user.totpEnabled,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      createdAt: user.createdAt.toISOString(),
      role: {
        id: user.role.id,
        key: user.role.key,
        name: user.role.name,
        priority: user.role.priority,
      },
    };
  }
}
