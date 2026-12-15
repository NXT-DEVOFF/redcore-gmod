/**
 * REDCORE — recompenses : limites partagees API / interface.
 */

export const REWARD_NAME_MIN = 2;
export const REWARD_NAME_MAX = 80;
export const REWARD_DESCRIPTION_MAX = 400;
export const REWARD_REASON_MAX = 240;
export const REWARD_AMOUNT_MIN = 1;
export const REWARD_AMOUNT_MAX = 10_000_000;

export const REWARD_GRANT_STATUSES = ['PENDING', 'COMPLETED', 'FAILED'] as const;
export type RewardGrantStatus = (typeof REWARD_GRANT_STATUSES)[number];
