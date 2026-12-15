import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type StaffShift } from '@prisma/client';
import {
  PLANNING_MAX_SHIFTS,
  PLANNING_QUERY_MAX,
  PLANNING_SCOPES,
  parseIsoInstant,
  planningShiftStatus,
  planningStatusLabel,
  type PlanningScope,
  type PlanningShiftStatus,
  type PlanningStats,
  type PlanningView,
  type StaffShiftView,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateStaffShiftDto, UpdateStaffShiftDto } from './dto';

export interface StaffShiftSnapshot {
  title: string;
  assignee: string;
  startsAt: string;
  endsAt: string;
  notes: string | null;
}

export interface StaffShiftUpdateResult {
  shift: StaffShiftView;
  changed: boolean;
  changedFields: string[];
  before: StaffShiftSnapshot | null;
  after: StaffShiftSnapshot;
}

// Recherche insensible a la casse et aux accents (coherente avec la collation
// MariaDB utilisee par les modules voisins).
function foldSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr');
}

function queryText(value: unknown, field: string): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') {
    throw new BadRequestException({
      code: 'INVALID_QUERY',
      message: `Le paramètre ${field} doit être une seule valeur texte.`,
    });
  }
  return value.trim();
}

@Injectable()
export class PlanningService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: unknown, scopeRaw: unknown): Promise<PlanningView> {
    const query = queryText(q, 'q');
    if (query.length > PLANNING_QUERY_MAX) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: `La recherche est limitée à ${PLANNING_QUERY_MAX} caractères.`,
      });
    }

    const scopeValue = queryText(scopeRaw, 'scope').toLowerCase() || 'all';
    if (!PLANNING_SCOPES.includes(scopeValue as PlanningScope)) {
      throw new BadRequestException({
        code: 'INVALID_SCOPE',
        message: 'Filtre de planning invalide.',
      });
    }
    const scope = scopeValue as PlanningScope;

    const rows = await this.prisma.staffShift.findMany({
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
      take: PLANNING_MAX_SHIFTS,
    });

    const now = Date.now();
    const allViews = rows.map((shift) => this.toView(shift, now));
    const counts: Record<PlanningShiftStatus, number> = {
      UPCOMING: 0,
      ONGOING: 0,
      PAST: 0,
    };
    for (const shift of allViews) counts[shift.status] += 1;
    const stats: PlanningStats = {
      total: counts.UPCOMING + counts.ONGOING + counts.PAST,
      upcoming: counts.UPCOMING,
      ongoing: counts.ONGOING,
      past: counts.PAST,
    };

    const needle = foldSearch(query);
    const shifts = allViews
      .filter((shift) => {
        if (
          needle &&
          !foldSearch(shift.title).includes(needle) &&
          !foldSearch(shift.assignee).includes(needle)
        ) {
          return false;
        }
        if (scope === 'all') return true;
        if (scope === 'upcoming') return shift.status === 'UPCOMING';
        if (scope === 'ongoing') return shift.status === 'ONGOING';
        return shift.status === 'PAST';
      })
      .sort((a, b) => this.compareShifts(a, b));

    return { shifts, stats };
  }

  async create(dto: CreateStaffShiftDto, actor: AuthUser): Promise<StaffShiftView> {
    const count = await this.prisma.staffShift.count();
    if (count >= PLANNING_MAX_SHIFTS) {
      throw new BadRequestException({
        code: 'PLANNING_LIMIT',
        message: `Limite de ${PLANNING_MAX_SHIFTS} créneaux atteinte : supprimez un créneau avant d’en créer un nouveau.`,
      });
    }

    const startsAt = this.parseDate(dto.startsAt, 'startsAt');
    const endsAt = this.parseDate(dto.endsAt, 'endsAt');
    if (startsAt.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'INVALID_STARTS_AT',
        message: 'La date de début doit être dans le futur.',
      });
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_PERIOD',
        message: 'La date de fin doit être après la date de début.',
      });
    }

    const shift = await this.prisma.staffShift.create({
      data: {
        title: dto.title,
        assignee: dto.assignee,
        startsAt,
        endsAt,
        notes: dto.notes?.trim() || null,
        createdById: actor.id,
        createdByLabel: this.authorLabel(actor),
      },
    });
    return this.toView(shift);
  }

  async update(id: string, dto: UpdateStaffShiftDto): Promise<StaffShiftUpdateResult> {
    const existing = await this.prisma.staffShift.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PLANNING_SHIFT_NOT_FOUND',
        message: 'Créneau introuvable.',
      });
    }

    const nextTitle = dto.title ?? existing.title;
    const nextAssignee = dto.assignee ?? existing.assignee;
    const nextNotes =
      dto.notes === undefined ? existing.notes : dto.notes?.trim() || null;

    // Une date inchangee (au millieme pres) reste acceptee meme si elle est
    // passee : modifier le titre d'un creneau passe ne doit pas etre bloque.
    let nextStartsAt = existing.startsAt;
    if (dto.startsAt !== undefined) {
      const parsed = this.parseDate(dto.startsAt, 'startsAt');
      if (parsed.getTime() !== existing.startsAt.getTime() && parsed.getTime() <= Date.now()) {
        throw new BadRequestException({
          code: 'INVALID_STARTS_AT',
          message: 'La date de début doit être dans le futur.',
        });
      }
      nextStartsAt = parsed;
    }
    let nextEndsAt = existing.endsAt;
    if (dto.endsAt !== undefined) {
      nextEndsAt = this.parseDate(dto.endsAt, 'endsAt');
    }
    if (nextEndsAt.getTime() <= nextStartsAt.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_PERIOD',
        message: 'La date de fin doit être après la date de début.',
      });
    }

    const changedFields: string[] = [];
    if (nextTitle !== existing.title) changedFields.push('title');
    if (nextAssignee !== existing.assignee) changedFields.push('assignee');
    if (nextStartsAt.getTime() !== existing.startsAt.getTime()) changedFields.push('startsAt');
    if (nextEndsAt.getTime() !== existing.endsAt.getTime()) changedFields.push('endsAt');
    if (nextNotes !== existing.notes) changedFields.push('notes');

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      return {
        shift: this.toView(existing),
        changed: false,
        changedFields,
        before: null,
        after: before,
      };
    }

    let updated: StaffShift;
    try {
      updated = await this.prisma.staffShift.update({
        where: { id },
        data: {
          title: nextTitle,
          assignee: nextAssignee,
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          notes: nextNotes,
        },
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'PLANNING_SHIFT_NOT_FOUND',
          message: 'Créneau introuvable.',
        });
      }
      throw error;
    }

    return {
      shift: this.toView(updated),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  async remove(id: string): Promise<StaffShiftView> {
    const existing = await this.prisma.staffShift.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'PLANNING_SHIFT_NOT_FOUND',
        message: 'Créneau introuvable.',
      });
    }
    try {
      await this.prisma.staffShift.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'PLANNING_SHIFT_NOT_FOUND',
          message: 'Créneau introuvable.',
        });
      }
      throw error;
    }
    return this.toView(existing);
  }

  private compareShifts(a: StaffShiftView, b: StaffShiftView): number {
    const aUpcoming = a.status !== 'PAST';
    const bUpcoming = b.status !== 'PAST';
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    const diff = new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    return aUpcoming ? diff : -diff;
  }

  private parseDate(value: string, field: 'startsAt' | 'endsAt'): Date {
    const parsed = parseIsoInstant(value);
    if (!parsed) {
      throw new BadRequestException({
        code: field === 'startsAt' ? 'INVALID_STARTS_AT' : 'INVALID_ENDS_AT',
        message:
          field === 'startsAt'
            ? 'Date de début invalide : format ISO 8601 complet avec fuseau requis.'
            : 'Date de fin invalide : format ISO 8601 complet avec fuseau requis.',
      });
    }
    return parsed;
  }

  private snapshot(shift: StaffShift): StaffShiftSnapshot {
    return {
      title: shift.title,
      assignee: shift.assignee,
      startsAt: shift.startsAt.toISOString(),
      endsAt: shift.endsAt.toISOString(),
      notes: shift.notes,
    };
  }

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return label || 'Équipe';
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private toView(shift: StaffShift, now: number = Date.now()): StaffShiftView {
    const status = planningShiftStatus(shift.startsAt, shift.endsAt, now);
    return {
      id: shift.id,
      title: shift.title,
      assignee: shift.assignee,
      startsAt: shift.startsAt.toISOString(),
      endsAt: shift.endsAt.toISOString(),
      notes: shift.notes,
      status,
      statusLabel: planningStatusLabel(status),
      createdById: shift.createdById,
      createdByLabel: shift.createdByLabel,
      createdAt: shift.createdAt.toISOString(),
      updatedAt: shift.updatedAt.toISOString(),
    };
  }
}
