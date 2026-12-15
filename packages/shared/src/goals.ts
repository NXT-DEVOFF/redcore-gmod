/**
 * REDCORE — objectifs d'équipe.
 *
 * Objectifs internes du staff : responsable, échéance facultative (date
 * calendaire AAAA-MM-JJ) et progression en pourcentage. Statut explicite :
 * En cours, Atteint (progression 100 %) ou Abandonné.
 */

export const GOAL_STATUSES = ['ACTIVE', 'DONE', 'CANCELLED'] as const;

export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const GOAL_STATUS_KEYS: readonly GoalStatus[] = Object.freeze([...GOAL_STATUSES]);

export function goalStatusLabel(value: string): string {
  if (value === 'ACTIVE') return 'En cours';
  if (value === 'DONE') return 'Atteint';
  if (value === 'CANCELLED') return 'Abandonné';
  return value;
}

export const GOAL_SCOPES = ['all', 'active', 'done', 'cancelled'] as const;

export type GoalScope = (typeof GOAL_SCOPES)[number];

export const GOAL_SCOPE_KEYS: readonly GoalScope[] = Object.freeze([...GOAL_SCOPES]);

export const GOAL_TITLE_MIN = 3;
export const GOAL_TITLE_MAX = 120;
export const GOAL_DESCRIPTION_MAX = 1000;
export const GOAL_OWNER_MIN = 3;
export const GOAL_OWNER_MAX = 80;
export const GOAL_PROGRESS_MIN = 0;
export const GOAL_PROGRESS_MAX = 100;
export const GOAL_QUERY_MAX = 100;
export const GOAL_MAX_GOALS = 200;

const GOAL_DUE_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Valide une date calendaire `AAAA-MM-JJ` (année 2000 à 2999, mois et jour
 * réels, années bissextiles comprises).
 */
export function isValidGoalDueDate(value: string): boolean {
  const match = GOAL_DUE_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2999) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/**
 * Vérifie une échéance proposée. Une échéance inchangée (même déjà passée) est
 * toujours acceptée : modifier un objectif en retard ne doit pas être bloqué.
 * Toute nouvelle échéance doit être une date réelle aujourd'hui ou plus tard.
 */
export type GoalDueDateError = 'INVALID' | 'PAST';

export function goalDueDateError(
  previous: string | null,
  next: string | null,
  today: string = new Date().toISOString().slice(0, 10),
): GoalDueDateError | null {
  if (next === null) return null;
  if (!isValidGoalDueDate(next)) return 'INVALID';
  if (previous !== null && next === previous) return null;
  return next < today ? 'PAST' : null;
}

export const GOAL_PROGRESS_MESSAGES = {
  DONE_NOT_FULL: 'Un objectif Atteint doit être à 100 %.',
  ACTIVE_FULL:
    'Un objectif En cours ne peut pas être à 100 % : passez son statut à Atteint ou baissez la progression.',
} as const;

/** Cohérence progression/statut : En cours 0–99, Atteint exactement 100, Abandonné libre. */
export function isGoalProgressConsistent(status: GoalStatus, progress: number): boolean {
  if (!Number.isInteger(progress) || progress < GOAL_PROGRESS_MIN || progress > GOAL_PROGRESS_MAX) {
    return false;
  }
  if (status === 'DONE') return progress === 100;
  if (status === 'ACTIVE') return progress < 100;
  return true;
}

export type GoalTransitionResult =
  | { ok: true; status: GoalStatus; progress: number; autoProgress: boolean }
  | { ok: false; code: 'GOAL_PROGRESS_CONFLICT'; message: string };

/**
 * Applique une modification partielle de statut/progression. Passer à Atteint
 * sans préciser de progression la fixe à 100 %.
 */
export function resolveGoalProgress(
  current: { status: GoalStatus; progress: number },
  patch: { status?: GoalStatus; progress?: number },
): GoalTransitionResult {
  const status = patch.status ?? current.status;
  const autoProgress =
    status === 'DONE' && patch.status === 'DONE' && patch.progress === undefined;
  const progress = autoProgress ? GOAL_PROGRESS_MAX : (patch.progress ?? current.progress);
  if (!isGoalProgressConsistent(status, progress)) {
    return {
      ok: false,
      code: 'GOAL_PROGRESS_CONFLICT',
      message:
        status === 'DONE' ? GOAL_PROGRESS_MESSAGES.DONE_NOT_FULL : GOAL_PROGRESS_MESSAGES.ACTIVE_FULL,
    };
  }
  return { ok: true, status, progress, autoProgress };
}

/**
 * Un objectif est en retard lorsqu'il est encore En cours et que son échéance
 * (date calendaire) est strictement antérieure à la date du jour UTC.
 */
export function goalIsOverdue(
  status: GoalStatus,
  dueDate: string | null,
  today: string = new Date().toISOString().slice(0, 10),
): boolean {
  return status === 'ACTIVE' && dueDate !== null && dueDate < today;
}

export interface TeamGoalView {
  id: string;
  title: string;
  description: string | null;
  owner: string;
  dueDate: string | null;
  status: GoalStatus;
  statusLabel: string;
  progress: number;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalStats {
  total: number;
  active: number;
  done: number;
  cancelled: number;
  /** Moyenne arrondie de la progression de tous les objectifs (0 si aucun). */
  averageProgress: number;
}

export interface GoalsView {
  goals: TeamGoalView[];
  stats: GoalStats;
}
