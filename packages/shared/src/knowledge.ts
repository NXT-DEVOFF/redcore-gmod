/**
 * REDCORE — base de connaissances interne.
 *
 * Articles internes de l'équipe (procédures, règlement, tutoriels, FAQ) avec
 * statut de publication explicite, épinglage et recherche plein texte simple.
 */

export const KNOWLEDGE_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;

export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];

export const KNOWLEDGE_STATUS_KEYS: readonly KnowledgeStatus[] = Object.freeze([
  ...KNOWLEDGE_STATUSES,
]);

export const KNOWLEDGE_CATEGORIES = [
  { key: 'PROCEDURE', label: 'Procédure' },
  { key: 'RULE', label: 'Règlement' },
  { key: 'TUTORIAL', label: 'Tutoriel' },
  { key: 'FAQ', label: 'FAQ' },
  { key: 'OTHER', label: 'Autre' },
] as const;

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number]['key'];

export const KNOWLEDGE_CATEGORY_KEYS: readonly KnowledgeCategory[] = Object.freeze(
  KNOWLEDGE_CATEGORIES.map((category) => category.key),
);

export function knowledgeCategoryLabel(value: string): string {
  return KNOWLEDGE_CATEGORIES.find((category) => category.key === value)?.label ?? value;
}

export function knowledgeStatusLabel(value: string): string {
  if (value === 'DRAFT') return 'Brouillon';
  if (value === 'PUBLISHED') return 'Publié';
  if (value === 'ARCHIVED') return 'Archivé';
  return value;
}

export const KNOWLEDGE_TITLE_MIN = 3;
export const KNOWLEDGE_TITLE_MAX = 140;
export const KNOWLEDGE_CONTENT_MIN = 20;
export const KNOWLEDGE_CONTENT_MAX = 8000;
export const KNOWLEDGE_QUERY_MAX = 100;
export const KNOWLEDGE_MAX_ARTICLES = 300;

export interface KnowledgeArticleView {
  id: string;
  title: string;
  content: string;
  category: KnowledgeCategory;
  categoryLabel: string;
  status: KnowledgeStatus;
  statusLabel: string;
  pinned: boolean;
  authorId: string | null;
  authorLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeStats {
  /** Articles visibles pour le compte courant (brouillons compris pour knowledge.manage). */
  total: number;
  published: number;
  draft: number;
  archived: number;
}

export interface KnowledgeView {
  articles: KnowledgeArticleView[];
  stats: KnowledgeStats;
}
