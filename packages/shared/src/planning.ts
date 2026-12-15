/**
 * REDCORE — planning staff.
 *
 * Créneaux de garde de l'équipe : membre assigné, période début/fin et notes.
 * Le statut d'un créneau est dérivé des horaires (À venir, En cours, Passé) et
 * n'est jamais stocké ni modifié à la main.
 */

export const PLANNING_STATUSES = ['UPCOMING', 'ONGOING', 'PAST'] as const;

export type PlanningShiftStatus = (typeof PLANNING_STATUSES)[number];

export const PLANNING_STATUS_KEYS: readonly PlanningShiftStatus[] = Object.freeze([
  ...PLANNING_STATUSES,
]);

export function planningStatusLabel(value: string): string {
  if (value === 'UPCOMING') return 'À venir';
  if (value === 'ONGOING') return 'En cours';
  if (value === 'PAST') return 'Passé';
  return value;
}

export const PLANNING_SCOPES = ['all', 'upcoming', 'ongoing', 'past'] as const;

export type PlanningScope = (typeof PLANNING_SCOPES)[number];

export const PLANNING_SCOPE_KEYS: readonly PlanningScope[] = Object.freeze([...PLANNING_SCOPES]);

export const PLANNING_TITLE_MIN = 3;
export const PLANNING_TITLE_MAX = 100;
export const PLANNING_ASSIGNEE_MIN = 3;
export const PLANNING_ASSIGNEE_MAX = 80;
export const PLANNING_NOTES_MAX = 1000;
export const PLANNING_QUERY_MAX = 100;
export const PLANNING_MAX_SHIFTS = 300;

/**
 * Statut d'un créneau à un instant donné.
 * - `UPCOMING` avant le début ;
 * - `ONGOING` du début inclus jusqu'à la fin exclue ;
 * - `PAST` à partir de la fin incluse.
 */
export function planningShiftStatus(
  startsAt: string | number | Date,
  endsAt: string | number | Date,
  now: number = Date.now(),
): PlanningShiftStatus {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  if (now < start) return 'UPCOMING';
  if (now < end) return 'ONGOING';
  return 'PAST';
}

export interface StaffShiftView {
  id: string;
  title: string;
  assignee: string;
  startsAt: string;
  endsAt: string;
  notes: string | null;
  status: PlanningShiftStatus;
  statusLabel: string;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlanningStats {
  total: number;
  upcoming: number;
  ongoing: number;
  past: number;
}

export interface PlanningView {
  shifts: StaffShiftView[];
  stats: PlanningStats;
}
