/**
 * REDCORE — appels de sanctions : limites partagees API / interface.
 */

export const APPEAL_MESSAGE_MIN = 10;
export const APPEAL_MESSAGE_MAX = 2000;
export const APPEAL_NOTE_MIN = 3;
export const APPEAL_NOTE_MAX = 400;

export const SANCTION_APPEAL_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED'] as const;
export type SanctionAppealStatus = (typeof SANCTION_APPEAL_STATUSES)[number];
export type SanctionAppealDecision = Exclude<SanctionAppealStatus, 'PENDING'>;
