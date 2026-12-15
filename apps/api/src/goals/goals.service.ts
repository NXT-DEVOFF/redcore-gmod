import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type TeamGoal } from '@prisma/client';
import {
  GOAL_MAX_GOALS,
  GOAL_PROGRESS_MAX,
  GOAL_QUERY_MAX,
  GOAL_SCOPE_KEYS,
  goalDueDateError,
  goalStatusLabel,
  resolveGoalProgress,
  type GoalDueDateError,
  type GoalScope,
  type GoalStats,
  type GoalStatus,
  type GoalsView,
  type TeamGoalView,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateTeamGoalDto, UpdateTeamGoalDto } from './dto';

export interface GoalSnapshot {
  title: string;
  description: string | null;
  owner: string;
  dueDate: string | null;
  status: GoalStatus;
  progress: number;
}

export interface GoalUpdateResult {
  goal: TeamGoalView;
  changed: boolean;
  changedFields: string[];
  before: GoalSnapshot;
  after: GoalSnapshot;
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
export class GoalsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: unknown, scopeRaw: unknown): Promise<GoalsView> {
    const query = queryText(q, 'q');
    if (query.length > GOAL_QUERY_MAX) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: `La recherche est limitée à ${GOAL_QUERY_MAX} caractères.`,
      });
    }

    const scopeValue = queryText(scopeRaw, 'scope').toLowerCase() || 'all';
    if (!GOAL_SCOPE_KEYS.includes(scopeValue as GoalScope)) {
      throw new BadRequestException({
        code: 'INVALID_SCOPE',
        message: 'Filtre d’objectifs invalide.',
      });
    }
    const scope = scopeValue as GoalScope;

    const rows = await this.prisma.teamGoal.findMany({
      orderBy: { createdAt: 'desc' },
      take: GOAL_MAX_GOALS,
    });

    const allViews = rows.map((goal) => this.toView(goal));
    const counts: Record<GoalStatus, number> = { ACTIVE: 0, DONE: 0, CANCELLED: 0 };
    let progressSum = 0;
    for (const goal of allViews) {
      counts[goal.status] += 1;
      progressSum += goal.progress;
    }
    const total = counts.ACTIVE + counts.DONE + counts.CANCELLED;
    const stats: GoalStats = {
      total,
      active: counts.ACTIVE,
      done: counts.DONE,
      cancelled: counts.CANCELLED,
      averageProgress: total === 0 ? 0 : Math.round(progressSum / total),
    };

    const needle = foldSearch(query);
    const goals = allViews
      .filter((goal) => {
        if (
          needle &&
          !foldSearch(goal.title).includes(needle) &&
          !foldSearch(goal.owner).includes(needle) &&
          !foldSearch(goal.description ?? '').includes(needle)
        ) {
          return false;
        }
        if (scope === 'all') return true;
        if (scope === 'active') return goal.status === 'ACTIVE';
        if (scope === 'done') return goal.status === 'DONE';
        return goal.status === 'CANCELLED';
      })
      .sort((a, b) => this.compareGoals(a, b));

    return { goals, stats };
  }

  async create(dto: CreateTeamGoalDto, actor: AuthUser): Promise<TeamGoalView> {
    const count = await this.prisma.teamGoal.count();
    if (count >= GOAL_MAX_GOALS) {
      throw new BadRequestException({
        code: 'GOALS_LIMIT',
        message: `Limite de ${GOAL_MAX_GOALS} objectifs atteinte : supprimez un objectif avant d’en créer un nouveau.`,
      });
    }

    const progress = dto.progress ?? 0;
    if (progress === GOAL_PROGRESS_MAX) {
      throw new BadRequestException({
        code: 'GOAL_PROGRESS_CONFLICT',
        message:
          'Un objectif En cours ne peut pas être à 100 % : créez-le puis passez son statut à Atteint.',
      });
    }

    let dueDate: string | null = null;
    if (dto.dueDate !== undefined && dto.dueDate !== null) {
      const error = goalDueDateError(null, dto.dueDate);
      if (error) this.throwDueDateError(error);
      dueDate = dto.dueDate;
    }

    const goal = await this.prisma.teamGoal.create({
      data: {
        title: dto.title,
        description: dto.description?.trim() || null,
        owner: dto.owner,
        dueDate,
        status: 'ACTIVE',
        progress,
        createdById: actor.id,
        createdByLabel: this.authorLabel(actor),
      },
    });
    return this.toView(goal);
  }

  async update(id: string, dto: UpdateTeamGoalDto): Promise<GoalUpdateResult> {
    const existing = await this.prisma.teamGoal.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'GOAL_NOT_FOUND',
        message: 'Objectif introuvable.',
      });
    }

    const nextTitle = dto.title ?? existing.title;
    const nextOwner = dto.owner ?? existing.owner;
    const nextDescription =
      dto.description === undefined ? existing.description : dto.description?.trim() || null;

    let nextDueDate = existing.dueDate;
    if (dto.dueDate !== undefined) {
      const error = goalDueDateError(existing.dueDate, dto.dueDate);
      if (error) this.throwDueDateError(error);
      nextDueDate = dto.dueDate;
    }

    const transition = resolveGoalProgress(
      { status: existing.status as GoalStatus, progress: existing.progress },
      { status: dto.status, progress: dto.progress },
    );
    if (!transition.ok) {
      throw new BadRequestException({ code: transition.code, message: transition.message });
    }
    const nextStatus = transition.status;
    const nextProgress = transition.progress;

    const changedFields: string[] = [];
    if (nextTitle !== existing.title) changedFields.push('title');
    if (nextDescription !== existing.description) changedFields.push('description');
    if (nextOwner !== existing.owner) changedFields.push('owner');
    if (nextDueDate !== existing.dueDate) changedFields.push('dueDate');
    if (nextStatus !== existing.status) changedFields.push('status');
    if (nextProgress !== existing.progress) changedFields.push('progress');

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      return {
        goal: this.toView(existing),
        changed: false,
        changedFields,
        before,
        after: before,
      };
    }

    let updated: TeamGoal;
    try {
      updated = await this.prisma.teamGoal.update({
        where: { id },
        data: {
          title: nextTitle,
          description: nextDescription,
          owner: nextOwner,
          dueDate: nextDueDate,
          status: nextStatus,
          progress: nextProgress,
        },
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'GOAL_NOT_FOUND',
          message: 'Objectif introuvable.',
        });
      }
      throw error;
    }

    return {
      goal: this.toView(updated),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  async remove(id: string): Promise<TeamGoalView> {
    const existing = await this.prisma.teamGoal.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'GOAL_NOT_FOUND',
        message: 'Objectif introuvable.',
      });
    }
    try {
      await this.prisma.teamGoal.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'GOAL_NOT_FOUND',
          message: 'Objectif introuvable.',
        });
      }
      throw error;
    }
    return this.toView(existing);
  }

  private compareGoals(a: TeamGoalView, b: TeamGoalView): number {
    const aActive = a.status === 'ACTIVE';
    const bActive = b.status === 'ACTIVE';
    if (aActive !== bActive) return aActive ? -1 : 1;
    if (aActive) {
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
    }
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  }

  private throwDueDateError(error: GoalDueDateError): never {
    throw new BadRequestException({
      code: 'INVALID_DUE_DATE',
      message:
        error === 'PAST'
          ? 'La date d’échéance ne peut pas être passée.'
          : 'Date d’échéance invalide : format AAAA-MM-JJ et date calendaire réelle requis.',
    });
  }

  private snapshot(goal: TeamGoal): GoalSnapshot {
    return {
      title: goal.title,
      description: goal.description,
      owner: goal.owner,
      dueDate: goal.dueDate,
      status: goal.status as GoalStatus,
      progress: goal.progress,
    };
  }

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return label || 'Équipe';
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private toView(goal: TeamGoal): TeamGoalView {
    const status = goal.status as GoalStatus;
    return {
      id: goal.id,
      title: goal.title,
      description: goal.description,
      owner: goal.owner,
      dueDate: goal.dueDate,
      status,
      statusLabel: goalStatusLabel(status),
      progress: goal.progress,
      createdById: goal.createdById,
      createdByLabel: goal.createdByLabel,
      createdAt: goal.createdAt.toISOString(),
      updatedAt: goal.updatedAt.toISOString(),
    };
  }
}
