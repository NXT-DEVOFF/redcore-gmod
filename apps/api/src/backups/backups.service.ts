import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';

const MAX_SNAPSHOT_BYTES = 12 * 1024 * 1024;
const DEFAULT_SCHEDULE = { enabled: false, intervalHours: 24, keep: 14 };

interface SnapshotDarkrpJob {
  key: string;
  name: string;
  description: string | null;
  category: string | null;
  salary: number;
  maxPlayers: number;
  model: string | null;
  color: string | null;
  weapons: unknown;
  commands: unknown;
  status: string;
  serverId: string | null;
}

interface SnapshotModuleState {
  moduleKey: string;
  enabled: boolean;
  settings: unknown;
}

interface SnapshotAnticheatRule {
  key: string;
  label: string;
  description: string | null;
  category: string;
  enabled: boolean;
  weight: number;
  threshold: number;
  action: string;
  settings: unknown;
}

interface Snapshot {
  format: string;
  version: number;
  createdAt: string;
  branding: Record<string, unknown> | null;
  modules: SnapshotModuleState[];
  darkrpJobs: SnapshotDarkrpJob[];
  anticheatRules: SnapshotAnticheatRule[];
  snippets: Array<{ name: string; description: string | null; content: string; version: number }>;
  automations: Array<{ name: string; description: string | null; enabled: boolean; trigger: unknown; conditions: unknown; actions: unknown }>;
  servers: Array<{ name: string; slug: string; environment: string; mapName: string | null; gamemode: string | null; maxPlayers: number }>;
  apiKeys: Array<{ name: string; prefix: string; permissions: unknown; expiresAt: string | null; revoked: boolean }>;
}

@Injectable()
export class BackupsService {
  private readonly logger = new Logger('Backups');
  private scheduledRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.backup.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        label: true,
        scope: true,
        status: true,
        sizeMb: true,
        location: true,
        checksum: true,
        trigger: true,
        createdAt: true,
        completedAt: true,
        verifiedAt: true,
        error: true,
      },
    });
    return {
      backups: rows.map((row) => ({
        ...row,
        checksum: row.checksum ? `${row.checksum.slice(0, 12)}…` : null,
        createdAt: row.createdAt.toISOString(),
        completedAt: row.completedAt?.toISOString() ?? null,
        verifiedAt: row.verifiedAt?.toISOString() ?? null,
      })),
      stats: {
        total: rows.length,
        verified: rows.filter((row) => row.status === 'VERIFIED' || row.verifiedAt !== null).length,
        failed: rows.filter((row) => row.status === 'FAILED').length,
        lastAt: rows[0]?.createdAt.toISOString() ?? null,
      },
      schedule: await this.getSchedule(),
    };
  }

  async create(label: string, scope: 'CONFIG' | 'FULL', actor: AuthUser, trigger = 'MANUAL') {
    const snapshot = await this.collectSnapshot();
    const json = JSON.stringify(snapshot);
    const bytes = Buffer.byteLength(json, 'utf8');
    if (bytes > MAX_SNAPSHOT_BYTES) {
      throw new BadRequestException({
        code: 'BACKUP_TOO_LARGE',
        message: `La configuration depasse la limite de ${Math.round(MAX_SNAPSHOT_BYTES / 1024 / 1024)} Mo.`,
      });
    }
    const checksum = createHash('sha256').update(json).digest('hex');
    const payload = gzipSync(Buffer.from(json, 'utf8')).toString('base64');
    const sizeMb = Math.round((bytes / (1024 * 1024)) * 1000) / 1000;

    const backup = await this.prisma.backup.create({
      data: {
        label: label.trim().slice(0, 190),
        scope: scope === 'FULL' ? 'FULL' : 'CONFIG',
        status: 'VERIFIED',
        sizeMb,
        checksum,
        payload,
        trigger,
        encrypted: false,
        createdById: actor.id,
        completedAt: new Date(),
        verifiedAt: new Date(),
        location: 'database:redcore',
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'backup.created',
      targetType: 'backup',
      targetId: backup.id,
      metadata: { label: backup.label, scope: backup.scope, trigger, sizeMb, bytes },
    });

    return {
      backup: {
        id: backup.id,
        label: backup.label,
        scope: backup.scope,
        status: backup.status,
        sizeMb: backup.sizeMb,
        trigger: backup.trigger,
        createdAt: backup.createdAt.toISOString(),
        completedAt: backup.completedAt?.toISOString() ?? null,
        verifiedAt: backup.verifiedAt?.toISOString() ?? null,
      },
      summary: {
        modules: snapshot.modules.length,
        darkrpJobs: snapshot.darkrpJobs.length,
        anticheatRules: snapshot.anticheatRules.length,
        snippets: snapshot.snippets.length,
        automations: snapshot.automations.length,
        servers: snapshot.servers.length,
      },
    };
  }

  async verify(id: string, actor: AuthUser) {
    const backup = await this.prisma.backup.findUnique({ where: { id } });
    if (!backup?.payload || !backup.checksum) {
      throw new NotFoundException({ code: 'BACKUP_NOT_FOUND', message: 'Sauvegarde introuvable ou sans contenu.' });
    }
    const json = gunzipSync(Buffer.from(backup.payload, 'base64')).toString('utf8');
    const checksum = createHash('sha256').update(json).digest('hex');
    const valid = checksum === backup.checksum;
    await this.prisma.backup.update({
      where: { id },
      data: {
        status: valid ? 'VERIFIED' : 'FAILED',
        verifiedAt: valid ? new Date() : backup.verifiedAt,
        error: valid ? null : 'Empreinte SHA-256 non conforme : archive corrompue.',
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'backup.verified',
      targetType: 'backup',
      targetId: id,
      metadata: { valid },
    });
    return { valid, checksum, expected: backup.checksum };
  }

  async restore(id: string, confirm: string, actor: AuthUser) {
    const backup = await this.prisma.backup.findUnique({ where: { id } });
    if (!backup?.payload || !backup.checksum) {
      throw new NotFoundException({ code: 'BACKUP_NOT_FOUND', message: 'Sauvegarde introuvable ou sans contenu.' });
    }
    if (confirm !== backup.label) {
      throw new BadRequestException({
        code: 'BACKUP_CONFIRM_MISMATCH',
        message: 'Saisissez exactement le libelle de la sauvegarde pour confirmer la restauration.',
      });
    }

    const json = gunzipSync(Buffer.from(backup.payload, 'base64')).toString('utf8');
    if (createHash('sha256').update(json).digest('hex') !== backup.checksum) {
      throw new ConflictException({
        code: 'BACKUP_CHECKSUM_INVALID',
        message: 'Archive corrompue : restauration refusee. Restaurez une autre sauvegarde.',
      });
    }

    let snapshot: Snapshot;
    try {
      snapshot = JSON.parse(json) as Snapshot;
    } catch {
      throw new ConflictException({ code: 'BACKUP_UNREADABLE', message: 'Le contenu de la sauvegarde est illisible.' });
    }
    if (snapshot.format !== 'redcore-config' || !Array.isArray(snapshot.darkrpJobs)) {
      throw new ConflictException({ code: 'BACKUP_FORMAT_INVALID', message: 'Format de sauvegarde non reconnu.' });
    }

    const restored = { darkrpJobs: 0, modules: 0, anticheatRules: 0 };
    await this.prisma.$transaction(async (tx) => {
      for (const job of snapshot.darkrpJobs) {
        await tx.darkrpJob.upsert({
          where: { key: job.key },
          create: {
            key: job.key,
            name: job.name,
            description: job.description,
            category: job.category,
            salary: job.salary,
            maxPlayers: job.maxPlayers,
            model: job.model,
            color: job.color,
            weapons: (job.weapons ?? undefined) as Prisma.InputJsonValue | undefined,
            commands: (job.commands ?? undefined) as Prisma.InputJsonValue | undefined,
            status: job.status as 'DRAFT' | 'PENDING_REVIEW' | 'LIVE' | 'ARCHIVED',
            serverId: job.serverId,
          },
          update: {
            name: job.name,
            description: job.description,
            category: job.category,
            salary: job.salary,
            maxPlayers: job.maxPlayers,
            model: job.model,
            color: job.color,
            weapons: (job.weapons ?? undefined) as Prisma.InputJsonValue | undefined,
            commands: (job.commands ?? undefined) as Prisma.InputJsonValue | undefined,
            status: job.status as 'DRAFT' | 'PENDING_REVIEW' | 'LIVE' | 'ARCHIVED',
            serverId: job.serverId,
            version: { increment: 1 },
          },
        });
        restored.darkrpJobs += 1;
      }

      for (const state of snapshot.modules) {
        await tx.moduleState.upsert({
          where: { moduleKey: state.moduleKey },
          create: {
            moduleKey: state.moduleKey,
            enabled: state.enabled,
            settings: (state.settings ?? undefined) as Prisma.InputJsonValue | undefined,
          },
          update: {
            enabled: state.enabled,
            settings: (state.settings ?? undefined) as Prisma.InputJsonValue | undefined,
          },
        });
        restored.modules += 1;
      }

      for (const rule of snapshot.anticheatRules) {
        await tx.anticheatRule.upsert({
          where: { key: rule.key },
          create: {
            key: rule.key,
            label: rule.label,
            description: rule.description,
            category: rule.category,
            enabled: rule.enabled,
            weight: rule.weight,
            threshold: rule.threshold,
            action: rule.action as 'NONE' | 'KICK' | 'FREEZE' | 'SLAY',
            settings: (rule.settings ?? undefined) as Prisma.InputJsonValue | undefined,
          },
          update: {
            label: rule.label,
            description: rule.description,
            category: rule.category,
            enabled: rule.enabled,
            weight: rule.weight,
            threshold: rule.threshold,
            action: rule.action as 'NONE' | 'KICK' | 'FREEZE' | 'SLAY',
            settings: (rule.settings ?? undefined) as Prisma.InputJsonValue | undefined,
          },
        });
        restored.anticheatRules += 1;
      }
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'backup.restored',
      targetType: 'backup',
      targetId: id,
      metadata: { label: backup.label, ...restored },
    });

    return {
      restored,
      note: 'Restauration selective appliquee : metiers DarkRP, etats des modules et regles anticheat. Les comptes, secrets et historiques ne sont jamais restaures.',
    };
  }

  async remove(id: string, actor: AuthUser) {
    const backup = await this.prisma.backup.findUnique({ where: { id }, select: { id: true, label: true } });
    if (!backup) throw new NotFoundException({ code: 'BACKUP_NOT_FOUND', message: 'Sauvegarde introuvable.' });
    await this.prisma.backup.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'backup.deleted',
      targetType: 'backup',
      targetId: id,
      metadata: { label: backup.label },
    });
    return { success: true };
  }

  async getSchedule(): Promise<{ enabled: boolean; intervalHours: number; keep: number }> {
    const state = await this.prisma.moduleState.findUnique({ where: { moduleKey: 'backups' } });
    const settings = (state?.settings as Record<string, unknown> | null) ?? {};
    return {
      enabled: typeof settings.enabled === 'boolean' ? settings.enabled : DEFAULT_SCHEDULE.enabled,
      intervalHours:
        typeof settings.intervalHours === 'number'
          ? Math.min(Math.max(settings.intervalHours, 1), 168)
          : DEFAULT_SCHEDULE.intervalHours,
      keep:
        typeof settings.keep === 'number' ? Math.min(Math.max(settings.keep, 1), 90) : DEFAULT_SCHEDULE.keep,
    };
  }

  async updateSchedule(input: { enabled: boolean; intervalHours: number; keep: number }, actor: AuthUser) {
    await this.prisma.moduleState.upsert({
      where: { moduleKey: 'backups' },
      create: { moduleKey: 'backups', enabled: true, settings: input as unknown as Prisma.InputJsonValue },
      update: { settings: input as unknown as Prisma.InputJsonValue },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'backup.schedule_updated',
      targetType: 'module',
      targetId: 'backups',
      metadata: input,
    });
    return this.getSchedule();
  }

  @Cron(CronExpression.EVERY_HOUR)
  async scheduledTick(): Promise<void> {
    if (this.scheduledRunning) return;
    this.scheduledRunning = true;
    try {
      const schedule = await this.getSchedule();
      if (!schedule.enabled) return;
      const last = await this.prisma.backup.findFirst({
        where: { status: { in: ['SUCCEEDED', 'VERIFIED'] } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      if (last && Date.now() - last.createdAt.getTime() < schedule.intervalHours * 3_600_000) return;

      const actor = await this.prisma.user.findFirst({
        where: { status: 'ACTIVE' },
        orderBy: { createdAt: 'asc' },
        select: { id: true, email: true, displayName: true, username: true, avatarUrl: true, role: { select: { key: true, name: true, priority: true, permissions: { select: { permission: true } } } } },
      });
      if (!actor) return;
      await this.create(
        `Sauvegarde planifiee ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
        'CONFIG',
        {
          id: actor.id,
          email: actor.email,
          username: actor.username,
          displayName: actor.displayName,
          avatarUrl: actor.avatarUrl,
          roleKey: actor.role.key,
          roleName: actor.role.name,
          rolePriority: actor.role.priority,
          permissions: actor.role.permissions.map((entry) => entry.permission),
          sessionId: null,
          via: 'session',
          totpEnabled: false,
          mustChangePassword: false,
          lastLoginAt: null,
        },
        'SCHEDULED',
      );

      const stale = await this.prisma.backup.findMany({
        where: { trigger: 'SCHEDULED' },
        orderBy: { createdAt: 'desc' },
        skip: schedule.keep,
        select: { id: true },
      });
      if (stale.length > 0) {
        await this.prisma.backup.deleteMany({ where: { id: { in: stale.map((entry) => entry.id) } } });
      }
    } catch (error) {
      this.logger.warn(`Sauvegarde planifiee impossible : ${String(error)}`);
    } finally {
      this.scheduledRunning = false;
    }
  }

  // --------------------------------------------------------------- snapshot

  private async collectSnapshot(): Promise<Snapshot> {
    const [branding, modules, jobs, rules, snippets, automations, servers, apiKeys] = await Promise.all([
      this.prisma.siteBranding.findUnique({ where: { id: 'primary' } }),
      this.prisma.moduleState.findMany(),
      this.prisma.darkrpJob.findMany({ orderBy: { key: 'asc' } }),
      this.prisma.anticheatRule.findMany({ orderBy: { key: 'asc' } }),
      this.prisma.luaSnippet.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 200,
        select: { name: true, description: true, content: true, version: true },
      }),
      this.prisma.automation.findMany({
        orderBy: { createdAt: 'asc' },
        take: 100,
        select: { name: true, description: true, enabled: true, trigger: true, conditions: true, actions: true },
      }),
      this.prisma.gameServer.findMany({
        orderBy: { name: 'asc' },
        select: { name: true, slug: true, environment: true, mapName: true, gamemode: true, maxPlayers: true },
      }),
      this.prisma.apiKey.findMany({
        orderBy: { createdAt: 'asc' },
        take: 200,
        select: { name: true, prefix: true, permissions: true, expiresAt: true, revokedAt: true },
      }),
    ]);

    return {
      format: 'redcore-config',
      version: 1,
      createdAt: new Date().toISOString(),
      branding: branding
        ? {
            name: branding.name,
            shortName: branding.shortName,
            tagline: branding.tagline,
            description: branding.description,
            hasLogo: Boolean(branding.logoDataUrl),
          }
        : null,
      modules: modules.map((state) => ({
        moduleKey: state.moduleKey,
        enabled: state.enabled,
        settings: state.settings,
      })),
      darkrpJobs: jobs.map((job) => ({
        key: job.key,
        name: job.name,
        description: job.description,
        category: job.category,
        salary: job.salary,
        maxPlayers: job.maxPlayers,
        model: job.model,
        color: job.color,
        weapons: job.weapons,
        commands: job.commands,
        status: job.status,
        serverId: job.serverId,
      })),
      anticheatRules: rules.map((rule) => ({
        key: rule.key,
        label: rule.label,
        description: rule.description,
        category: rule.category,
        enabled: rule.enabled,
        weight: rule.weight,
        threshold: rule.threshold,
        action: rule.action,
        settings: rule.settings,
      })),
      snippets,
      automations: automations.map((automation) => ({
        name: automation.name,
        description: automation.description,
        enabled: automation.enabled,
        trigger: automation.trigger,
        conditions: automation.conditions,
        actions: automation.actions,
      })),
      servers,
      apiKeys: apiKeys.map((key) => ({
        name: key.name,
        prefix: key.prefix,
        permissions: key.permissions,
        expiresAt: key.expiresAt?.toISOString() ?? null,
        revoked: key.revokedAt !== null,
      })),
    };
  }
}
