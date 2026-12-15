/**
 * REDCORE — recrutements staff.
 *
 * Suivi interne des candidatures : poste visé, contact, motivation, note
 * interne et statut d'avancement jusqu'à la décision finale.
 */

export const RECRUITMENT_STATUSES = [
  'NEW',
  'REVIEW',
  'INTERVIEW',
  'ACCEPTED',
  'REJECTED',
] as const;

export type RecruitmentStatus = (typeof RECRUITMENT_STATUSES)[number];

export const RECRUITMENT_STATUS_KEYS: readonly RecruitmentStatus[] = Object.freeze([
  ...RECRUITMENT_STATUSES,
]);

export function recruitmentStatusLabel(value: string): string {
  if (value === 'NEW') return 'Nouvelle';
  if (value === 'REVIEW') return 'En revue';
  if (value === 'INTERVIEW') return 'Entretien';
  if (value === 'ACCEPTED') return 'Accepté';
  if (value === 'REJECTED') return 'Refusé';
  return value;
}

export const RECRUITMENT_CANDIDATE_NAME_MIN = 3;
export const RECRUITMENT_CANDIDATE_NAME_MAX = 80;
export const RECRUITMENT_POSITION_MIN = 3;
export const RECRUITMENT_POSITION_MAX = 100;
export const RECRUITMENT_CONTACT_MIN = 3;
export const RECRUITMENT_CONTACT_MAX = 160;
export const RECRUITMENT_MOTIVATION_MIN = 20;
export const RECRUITMENT_MOTIVATION_MAX = 4000;
export const RECRUITMENT_NOTE_MAX = 2000;
export const RECRUITMENT_QUERY_MAX = 100;
export const RECRUITMENT_MAX_CANDIDATES = 300;

export interface RecruitmentCandidateView {
  id: string;
  candidateName: string;
  position: string;
  contact: string;
  motivation: string;
  internalNote: string | null;
  status: RecruitmentStatus;
  statusLabel: string;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecruitmentStats {
  total: number;
  new: number;
  review: number;
  interview: number;
  accepted: number;
  rejected: number;
}

export interface RecruitmentView {
  candidates: RecruitmentCandidateView[];
  stats: RecruitmentStats;
}
