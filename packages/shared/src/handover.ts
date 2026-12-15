/**
 * REDCORE — journal de bord staff.
 *
 * Categories, limites et vues partagees entre l'API et l'interface. Les notes
 * sont redigees par l'equipe (passation, incident, information, decision) et
 * rattachees optionnellement a un serveur.
 */

export const HANDOVER_CATEGORIES = [
  { key: 'HANDOVER', label: 'Passation' },
  { key: 'INCIDENT', label: 'Incident' },
  { key: 'INFO', label: 'Information' },
  { key: 'DECISION', label: 'Décision' },
] as const;

export type HandoverCategory = (typeof HANDOVER_CATEGORIES)[number]['key'];

export const HANDOVER_CATEGORY_KEYS: readonly HandoverCategory[] = Object.freeze(
  HANDOVER_CATEGORIES.map((category) => category.key),
);

export const HANDOVER_TITLE_MIN = 3;
export const HANDOVER_TITLE_MAX = 120;
export const HANDOVER_CONTENT_MIN = 10;
export const HANDOVER_CONTENT_MAX = 4000;
export const HANDOVER_QUERY_MAX = 100;
export const HANDOVER_MAX_NOTES = 500;

export function handoverCategoryLabel(value: string): string {
  return HANDOVER_CATEGORIES.find((category) => category.key === value)?.label ?? value;
}

export interface HandoverNoteView {
  id: string;
  title: string;
  content: string;
  category: HandoverCategory;
  categoryLabel: string;
  pinned: boolean;
  serverId: string | null;
  serverName: string | null;
  authorId: string | null;
  authorLabel: string;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
}

export interface HandoverServerView {
  id: string;
  name: string;
}

export interface HandoverStats {
  total: number;
  pinned: number;
  byCategory: Record<HandoverCategory, number>;
}

export interface HandoverView {
  notes: HandoverNoteView[];
  servers: HandoverServerView[];
  stats: HandoverStats;
}
