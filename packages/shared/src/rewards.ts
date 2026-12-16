/**
 * REDCORE — recompenses : limites et types partages API / interface.
 */

export const REWARD_NAME_MIN = 2;
export const REWARD_NAME_MAX = 80;
export const REWARD_DESCRIPTION_MAX = 400;
export const REWARD_REASON_MAX = 240;
export const REWARD_AMOUNT_MIN = 1;
export const REWARD_AMOUNT_MAX = 10_000_000;

export const REWARD_KINDS = ['MONEY', 'ITEM', 'VEHICLE'] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export const REWARD_KIND_LABELS: Record<RewardKind, string> = {
  MONEY: 'Argent',
  ITEM: 'Objet',
  VEHICLE: 'Véhicule',
};

export const REWARD_ITEM_CLASS_MAX = 80;
export const REWARD_ITEM_CLASS_REGEX = /^[A-Za-z0-9_-]+$/;
export const REWARD_ITEM_QUANTITY_MIN = 1;
export const REWARD_ITEM_QUANTITY_MAX = 10;

export const REWARD_GRANT_STATUSES = ['PENDING', 'COMPLETED', 'FAILED'] as const;
export type RewardGrantStatus = (typeof REWARD_GRANT_STATUSES)[number];

export function isRewardKind(value: unknown): value is RewardKind {
  return typeof value === 'string' && (REWARD_KINDS as readonly string[]).includes(value);
}

export function rewardKindLabel(kind: RewardKind): string {
  return REWARD_KIND_LABELS[kind];
}
