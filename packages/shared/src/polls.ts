/**
 * REDCORE — sondages internes du staff.
 *
 * Un sondage pose une question a choix unique avec 2 a 8 options. Chaque
 * compte peut voter une seule fois ; les resultats sont calcules a partir des
 * votes reels et le sondage peut etre cloture manuellement ou par date.
 */

export const POLL_STATUSES = ['OPEN', 'CLOSED'] as const;

export type PollStatus = (typeof POLL_STATUSES)[number];

export const POLL_STATUS_KEYS: readonly PollStatus[] = Object.freeze([...POLL_STATUSES]);

export const POLL_QUESTION_MIN = 5;
export const POLL_QUESTION_MAX = 200;
export const POLL_DESCRIPTION_MAX = 2000;
export const POLL_OPTION_MIN = 1;
export const POLL_OPTION_MAX = 120;
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 8;
export const POLL_MAX_POLLS = 200;

export function pollStatusLabel(value: string): string {
  if (value === 'OPEN') return 'Ouvert';
  if (value === 'CLOSED') return 'Fermé';
  return value;
}

export function pollOptionPercent(votes: number, total: number): number {
  if (!Number.isFinite(votes) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((votes / total) * 1000) / 10;
}

export interface PollOptionView {
  id: string;
  label: string;
  position: number;
  votes: number;
  percent: number;
}

export interface PollView {
  id: string;
  question: string;
  description: string | null;
  status: PollStatus;
  /** Libelle effectif : un sondage OPEN dont la date de cloture est passee est ferme. */
  statusLabel: string;
  isOpen: boolean;
  closesAt: string | null;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
  totalVotes: number;
  options: PollOptionView[];
  /** Option choisie par le compte courant, ou null s'il n'a pas vote. */
  userVoteOptionId: string | null;
}

export interface PollStats {
  total: number;
  open: number;
  closed: number;
  votes: number;
}

export interface PollsView {
  polls: PollView[];
  stats: PollStats;
}
