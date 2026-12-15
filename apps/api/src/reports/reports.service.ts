import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type SavedReport } from '@prisma/client';
import {
  REPORT_MAX_SAVED,
  REPORT_NAME_MAX,
  REPORT_NAME_MIN,
  REPORT_PERIOD_DAYS_DEFAULT,
  REPORT_PERIOD_DAYS_MAX,
  REPORT_PERIOD_DAYS_MIN,
  REPORT_ROW_LIMIT_DEFAULT,
  REPORT_ROW_LIMIT_MAX,
  REPORT_ROW_LIMIT_MIN,
  anticheatRuleLabel,
  csvCell,
  hasPermission,
  reportColumnLabel,
  reportGroupByLabel,
  reportKind,
  reportKindLabel,
  type ReportKind,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateReportDto, UpdateReportDto } from './dto';

const DAY_MS = 86_400_000;

interface ReportConfig {
  name: string;
  kind: ReportKind;
  groupBy: string;
  periodDays: number;
  rowLimit: number;
}

interface GroupedSource {
  table: string;
  columns: Record<string, string>;
}

/** Tables et colonnes interrogees : liste blanche stricte, jamais de saisie libre. */
const GROUPED_SOURCES: Record<Exclude<ReportKind, 'SESSIONS'>, GroupedSource> = {
  SANCTIONS: { table: 'Sanction', columns: { TYPE: 'type', SCOPE: 'scope' } },
  TICKETS: { table: 'Ticket', columns: { STATUS: 'status', PRIORITY: 'priority', CATEGORY: 'category' } },
  ANTICHEAT: { table: 'AnticheatDetection', columns: { RULE: 'ruleKey', SEVERITY: 'severity', STATUS: 'status' } },
  STAFF_ACTIVITY: { table: 'AuditLog', columns: { ACTION: 'action' } },
};

const VALUE_LABELS: Record<string, Record<string, string>> = {
  SANCTIONS: {
    BAN: 'Bannissement définitif',
    TEMPBAN: 'Bannissement temporaire',
    MUTE: 'Mute',
    GAG: 'Gag',
    JAIL: 'Jail',
    WARN: 'Avertissement',
    KICK: 'Expulsion',
    BLACKLIST: 'Blacklist réseau',
    SERVER: 'Serveur',
    NETWORK: 'Réseau',
  },
  TICKETS: {
    OPEN: 'Ouvert',
    IN_PROGRESS: 'En cours',
    WAITING: 'En attente',
    RESOLVED: 'Résolu',
    CLOSED: 'Fermé',
    LOW: 'Basse',
    NORMAL: 'Normale',
    HIGH: 'Haute',
    URGENT: 'Urgente',
  },
  ANTICHEAT: {
    LOW: 'Faible',
    MEDIUM: 'Moyenne',
    HIGH: 'Élevée',
    CRITICAL: 'Critique',
    OPEN: 'Ouverte',
    CONFIRMED: 'Confirmée',
    DISMISSED: 'Écartée',
  },
};

export interface ReportView {
  id: string;
  name: string;
  kind: ReportKind;
  kindLabel: string;
  groupBy: string;
  groupByLabel: string;
  periodDays: number;
  rowLimit: number;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportColumn {
  key: string;
  label: string;
}

export interface ReportRunResult {
  report: ReportView;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number>>;
  /** Somme des lignes affichées (le rapport est plafonné par rowLimit). */
  total: number;
  rowCount: number;
  truncated: boolean;
  since: string;
  until: string;
  generatedAt: string;
}

function integer(value: unknown): number {
  if (typeof value === 'bigint') return Number(value);
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

function dayKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? '').slice(0, 10);
}

function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'rapport';
}

/**
 * Rapports personnalises : configurations enregistrees, executees a la demande
 * sur les donnees reelles. Chaque indicateur exige sa permission de domaine.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser): Promise<{ reports: ReportView[] }> {
    const rows = await this.prisma.savedReport.findMany({
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      take: REPORT_MAX_SAVED,
    });
    return { reports: rows.filter((row) => this.canReadKind(actor, row.kind)).map((row) => this.view(row)) };
  }

  async create(input: CreateReportDto, actor: AuthUser): Promise<ReportView> {
    const config = this.parseConfig(input);
    this.ensureKindPermission(actor, config.kind);

    const count = await this.prisma.savedReport.count();
    if (count >= REPORT_MAX_SAVED) {
      throw new BadRequestException({
        code: 'REPORT_LIMIT_REACHED',
        message: `Limite de ${REPORT_MAX_SAVED} rapports enregistres atteinte.`,
      });
    }

    const row = await this.prisma.savedReport.create({
      data: {
        name: config.name,
        kind: config.kind,
        groupBy: config.groupBy,
        periodDays: config.periodDays,
        rowLimit: config.rowLimit,
        createdById: actor.id,
        createdByLabel: actor.email.slice(0, 190),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'report.created',
      targetType: 'report',
      targetId: row.id,
      metadata: { name: config.name, ...this.auditMetadata(config) },
    });

    return this.view(row);
  }

  async update(id: string, input: UpdateReportDto, actor: AuthUser): Promise<ReportView> {
    const current = await this.findOrThrow(id);
    this.ensureKindPermission(actor, current.kind);
    const before = this.configOf(current);
    const config = this.parseConfig(input, current);
    this.ensureKindPermission(actor, config.kind);

    const row = await this.prisma.savedReport.update({
      where: { id },
      data: {
        name: config.name,
        kind: config.kind,
        groupBy: config.groupBy,
        periodDays: config.periodDays,
        rowLimit: config.rowLimit,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'report.updated',
      targetType: 'report',
      targetId: id,
      metadata: {
        name: config.name,
        before: { name: before.name, ...this.auditMetadata(before) },
        after: { name: config.name, ...this.auditMetadata(config) },
      },
    });

    return this.view(row);
  }

  async remove(id: string, actor: AuthUser): Promise<{ success: true }> {
    const current = await this.findOrThrow(id);
    this.ensureKindPermission(actor, current.kind);
    await this.prisma.savedReport.delete({ where: { id } });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'report.deleted',
      targetType: 'report',
      targetId: id,
      metadata: { name: current.name, ...this.auditMetadata(this.configOf(current)) },
    });

    return { success: true };
  }

  async run(id: string, actor: AuthUser): Promise<ReportRunResult> {
    const row = await this.findOrThrow(id);
    this.ensureKindPermission(actor, row.kind);
    return this.execute(row);
  }

  async csv(id: string, actor: AuthUser): Promise<{ filename: string; content: string }> {
    const row = await this.findOrThrow(id);
    this.ensureKindPermission(actor, row.kind);
    const result = await this.execute(row);
    const lines = [result.columns.map((column) => csvCell(column.label)).join(',')];
    for (const entry of result.rows) {
      lines.push(result.columns.map((column) => csvCell(entry[column.key] ?? '')).join(','));
    }
    return {
      filename: `redcore-rapport-${slugify(row.name)}.csv`,
      content: `${lines.join('\n')}\n`,
    };
  }

  private async findOrThrow(id: string): Promise<SavedReport> {
    const row = await this.prisma.savedReport.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException({ code: 'REPORT_NOT_FOUND', message: 'Rapport introuvable.' });
    }
    return row;
  }

  private parseConfig(input: CreateReportDto | UpdateReportDto, base?: SavedReport): ReportConfig {
    const rawName = input.name !== undefined ? input.name : base?.name;
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (name.length < REPORT_NAME_MIN || name.length > REPORT_NAME_MAX) {
      throw new BadRequestException({
        code: 'REPORT_NAME_INVALID',
        message: `Le nom doit contenir entre ${REPORT_NAME_MIN} et ${REPORT_NAME_MAX} caracteres.`,
      });
    }

    const kindInput = input.kind !== undefined ? input.kind : (base?.kind as ReportKind | undefined);
    const def = kindInput ? reportKind(String(kindInput).toUpperCase()) : null;
    if (!def) {
      throw new BadRequestException({
        code: 'REPORT_KIND_INVALID',
        message: 'Type de rapport invalide.',
      });
    }

    const kindChanged = Boolean(base && def.key !== base.kind);
    const rawGroupBy =
      input.groupBy !== undefined ? input.groupBy : kindChanged ? def.defaultGroupBy : base?.groupBy ?? def.defaultGroupBy;
    const groupBy = String(rawGroupBy).trim().toUpperCase();
    if (!def.groupBy.some((option) => option.key === groupBy)) {
      throw new BadRequestException({
        code: 'REPORT_GROUP_INVALID',
        message: `Regroupement invalide pour « ${def.label} » (${def.groupBy.map((option) => option.key).join(', ')}).`,
      });
    }

    const periodDays = input.periodDays !== undefined ? input.periodDays : base?.periodDays ?? REPORT_PERIOD_DAYS_DEFAULT;
    if (
      !Number.isInteger(periodDays) ||
      periodDays < REPORT_PERIOD_DAYS_MIN ||
      periodDays > REPORT_PERIOD_DAYS_MAX
    ) {
      throw new BadRequestException({
        code: 'REPORT_PERIOD_INVALID',
        message: `La periode doit etre un entier entre ${REPORT_PERIOD_DAYS_MIN} et ${REPORT_PERIOD_DAYS_MAX} jours.`,
      });
    }

    const rowLimit = input.rowLimit !== undefined ? input.rowLimit : base?.rowLimit ?? REPORT_ROW_LIMIT_DEFAULT;
    if (!Number.isInteger(rowLimit) || rowLimit < REPORT_ROW_LIMIT_MIN || rowLimit > REPORT_ROW_LIMIT_MAX) {
      throw new BadRequestException({
        code: 'REPORT_LIMIT_INVALID',
        message: `La limite de lignes doit etre un entier entre ${REPORT_ROW_LIMIT_MIN} et ${REPORT_ROW_LIMIT_MAX}.`,
      });
    }

    return { name, kind: def.key, groupBy, periodDays, rowLimit };
  }

  private configOf(row: SavedReport): ReportConfig {
    return {
      name: row.name,
      kind: row.kind as ReportKind,
      groupBy: row.groupBy,
      periodDays: row.periodDays,
      rowLimit: row.rowLimit,
    };
  }

  private auditMetadata(config: ReportConfig): Record<string, unknown> {
    return {
      kind: config.kind,
      groupBy: config.groupBy,
      periodDays: config.periodDays,
      rowLimit: config.rowLimit,
    };
  }

  private canReadKind(actor: AuthUser, kind: string): boolean {
    const def = reportKind(kind);
    return Boolean(def && hasPermission(actor.permissions, def.permission));
  }

  private ensureKindPermission(actor: AuthUser, kind: ReportKind): void {
    const def = reportKind(kind);
    if (!def) {
      throw new BadRequestException({ code: 'REPORT_KIND_INVALID', message: 'Type de rapport invalide.' });
    }
    if (!hasPermission(actor.permissions, def.permission)) {
      throw new ForbiddenException({
        code: 'REPORT_KIND_FORBIDDEN',
        message: `Permission requise pour cet indicateur : ${def.permission}.`,
      });
    }
  }

  private view(row: SavedReport): ReportView {
    const kind = row.kind as ReportKind;
    return {
      id: row.id,
      name: row.name,
      kind,
      kindLabel: reportKindLabel(kind),
      groupBy: row.groupBy,
      groupByLabel: reportGroupByLabel(kind, row.groupBy),
      periodDays: row.periodDays,
      rowLimit: row.rowLimit,
      createdById: row.createdById,
      createdByLabel: row.createdByLabel,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private valueLabel(kind: ReportKind, groupBy: string, raw: string): string {
    if (kind === 'ANTICHEAT' && groupBy === 'RULE') return anticheatRuleLabel(raw);
    if (kind === 'STAFF_ACTIVITY' || (kind === 'TICKETS' && groupBy === 'CATEGORY')) return raw;
    return VALUE_LABELS[kind]?.[raw] ?? raw;
  }

  private async execute(row: SavedReport): Promise<ReportRunResult> {
    const config = this.configOf(row);
    const now = new Date();
    const since = new Date(now.getTime() - config.periodDays * DAY_MS);
    const take = config.rowLimit + 1;

    if (config.kind === 'SESSIONS') {
      const rawRows = await this.prisma.$queryRaw<
        Array<{ day: string | Date; sessions: number | bigint; uniquePlayers: number | bigint }>
      >(Prisma.sql`
        SELECT DATE_FORMAT(\`startedAt\`, '%Y-%m-%d') AS day,
               COUNT(*) AS sessions,
               COUNT(DISTINCT \`playerId\`) AS uniquePlayers
        FROM \`PlayerSession\`
        WHERE \`startedAt\` >= ${since}
        GROUP BY day
        ORDER BY day DESC
        LIMIT ${Prisma.raw(String(take))}
      `);

      const truncated = rawRows.length > config.rowLimit;
      const visible = rawRows.slice(0, config.rowLimit).reverse();
      const rows = visible.map((entry) => ({
        day: dayKey(entry.day),
        sessions: integer(entry.sessions),
        uniquePlayers: integer(entry.uniquePlayers),
      }));
      return {
        report: this.view(row),
        columns: [
          { key: 'day', label: 'Jour' },
          { key: 'sessions', label: 'Sessions' },
          { key: 'uniquePlayers', label: 'Joueurs uniques' },
        ],
        rows,
        total: rows.reduce((sum, entry) => sum + entry.sessions, 0),
        rowCount: rows.length,
        truncated,
        since: since.toISOString(),
        until: now.toISOString(),
        generatedAt: now.toISOString(),
      };
    }

    const source = GROUPED_SOURCES[config.kind];
    const column = source.columns[config.groupBy];
    if (!source || !column) {
      throw new BadRequestException({
        code: 'REPORT_GROUP_INVALID',
        message: 'Regroupement invalide pour ce type de rapport.',
      });
    }

    const rawRows = await this.prisma.$queryRaw<Array<{ label: string | null; count: number | bigint }>>(
      Prisma.sql`
        SELECT ${Prisma.raw(`\`${column}\``)} AS label, COUNT(*) AS count
        FROM ${Prisma.raw(`\`${source.table}\``)}
        WHERE \`createdAt\` >= ${since}
        GROUP BY ${Prisma.raw(`\`${column}\``)}
        ORDER BY count DESC, label ASC
        LIMIT ${Prisma.raw(String(take))}
      `,
    );

    const truncated = rawRows.length > config.rowLimit;
    const rows = rawRows.slice(0, config.rowLimit).map((entry) => {
      const raw = entry.label === null || entry.label === undefined ? 'Inconnu' : String(entry.label);
      return {
        label: this.valueLabel(config.kind, config.groupBy, raw),
        count: integer(entry.count),
      };
    });

    return {
      report: this.view(row),
      columns: [
        { key: 'label', label: reportColumnLabel(config.kind, config.groupBy) },
        { key: 'count', label: 'Volume' },
      ],
      rows,
      total: rows.reduce((sum, entry) => sum + entry.count, 0),
      rowCount: rows.length,
      truncated,
      since: since.toISOString(),
      until: now.toISOString(),
      generatedAt: now.toISOString(),
    };
  }
}
