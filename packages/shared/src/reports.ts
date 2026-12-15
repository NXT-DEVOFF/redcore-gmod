/**
 * REDCORE — rapports personnalisés : catalogue d'indicateurs et limites
 * partagées entre l'API et l'interface.
 *
 * Chaque indicateur est calculé à la demande depuis les données réelles et
 * exige la permission de lecture de son domaine (en plus de reports.view).
 */

export type ReportKind = 'SANCTIONS' | 'TICKETS' | 'ANTICHEAT' | 'STAFF_ACTIVITY' | 'SESSIONS';

export interface ReportGroupOption {
  key: string;
  label: string;
}

export interface ReportKindDefinition {
  key: ReportKind;
  label: string;
  description: string;
  /** Permission de données requise pour consulter et exécuter ce type de rapport. */
  permission: string;
  defaultGroupBy: string;
  groupBy: ReportGroupOption[];
}

export const REPORT_KINDS: ReportKindDefinition[] = [
  {
    key: 'SANCTIONS',
    label: 'Sanctions',
    description: 'Volume de sanctions prononcées sur la période, par type ou par portée.',
    permission: 'sanctions.view',
    defaultGroupBy: 'TYPE',
    groupBy: [
      { key: 'TYPE', label: 'Par type' },
      { key: 'SCOPE', label: 'Par portée' },
    ],
  },
  {
    key: 'TICKETS',
    label: 'Tickets',
    description: 'Tickets créés sur la période, par statut, priorité ou catégorie.',
    permission: 'tickets.view',
    defaultGroupBy: 'STATUS',
    groupBy: [
      { key: 'STATUS', label: 'Par statut' },
      { key: 'PRIORITY', label: 'Par priorité' },
      { key: 'CATEGORY', label: 'Par catégorie' },
    ],
  },
  {
    key: 'ANTICHEAT',
    label: 'Détections anticheat',
    description: 'Détections enregistrées sur la période, par règle, gravité ou état.',
    permission: 'anticheat.view',
    defaultGroupBy: 'RULE',
    groupBy: [
      { key: 'RULE', label: 'Par règle' },
      { key: 'SEVERITY', label: 'Par gravité' },
      { key: 'STATUS', label: 'Par état' },
    ],
  },
  {
    key: 'STAFF_ACTIVITY',
    label: 'Activité staff',
    description: 'Actions tracées dans le journal d’audit sur la période, par action.',
    permission: 'audit.view',
    defaultGroupBy: 'ACTION',
    groupBy: [{ key: 'ACTION', label: 'Par action' }],
  },
  {
    key: 'SESSIONS',
    label: 'Sessions joueurs',
    description: 'Sessions et joueurs uniques par jour sur la période.',
    permission: 'analytics.view',
    defaultGroupBy: 'DAY',
    groupBy: [{ key: 'DAY', label: 'Par jour' }],
  },
];

export const REPORT_KIND_KEYS: string[] = REPORT_KINDS.map((kind) => kind.key);

/** Tous les regroupements valides, dérivés du catalogue (validation DTO). */
export const REPORT_GROUP_KEYS: string[] = [
  ...new Set(REPORT_KINDS.flatMap((kind) => kind.groupBy.map((option) => option.key))),
];

export const REPORT_NAME_MIN = 3;
export const REPORT_NAME_MAX = 80;
export const REPORT_PERIOD_DAYS_MIN = 1;
export const REPORT_PERIOD_DAYS_MAX = 365;
export const REPORT_PERIOD_DAYS_DEFAULT = 30;
export const REPORT_ROW_LIMIT_MIN = 5;
export const REPORT_ROW_LIMIT_MAX = 100;
export const REPORT_ROW_LIMIT_DEFAULT = 25;
export const REPORT_MAX_SAVED = 200;

export function reportKind(key: string): ReportKindDefinition | null {
  return REPORT_KINDS.find((kind) => kind.key === key) ?? null;
}

export function reportKindLabel(key: string): string {
  return reportKind(key)?.label ?? key;
}

export function reportGroupByOptions(key: string): ReportGroupOption[] {
  return reportKind(key)?.groupBy ?? [];
}

export function reportGroupByLabel(key: string, groupBy: string): string {
  return reportGroupByOptions(key).find((option) => option.key === groupBy)?.label ?? groupBy;
}

/** En-tête de colonne lisible pour un regroupement (« Par type » → « Type »). */
export function reportColumnLabel(key: string, groupBy: string): string {
  const label = reportGroupByLabel(key, groupBy).replace(/^Par /, '');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Échappe une cellule CSV et neutralise les formules tableur, y compris
 * lorsqu'elles sont précédées d'espaces, contrôles ou BOM.
 */
export function csvCell(value: string | number): string {
  let text = String(value ?? '');
  if (/^[\s\u0000-\u001f\ufeff]*[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}
