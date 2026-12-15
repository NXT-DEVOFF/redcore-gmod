/**
 * REDCORE — événements RP du réseau.
 *
 * Agenda staff : chaque événement possède une catégorie, un statut explicite,
 * une période début/fin, un lieu facultatif, une capacité facultative et un
 * serveur facultatif (instantané du nom conservé).
 */

export const EVENT_STATUSES = ['PLANNED', 'ONGOING', 'COMPLETED', 'CANCELLED'] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_STATUS_KEYS: readonly EventStatus[] = Object.freeze([...EVENT_STATUSES]);

export const EVENT_CATEGORIES = [
  { key: 'ANIMATION', label: 'Animation' },
  { key: 'COMPETITION', label: 'Compétition' },
  { key: 'HISTORY', label: 'Histoire' },
  { key: 'TRAINING', label: 'Formation' },
  { key: 'OTHER', label: 'Autre' },
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number]['key'];

export const EVENT_CATEGORY_KEYS: readonly EventCategory[] = Object.freeze(
  EVENT_CATEGORIES.map((category) => category.key),
);

export function eventCategoryLabel(value: string): string {
  return EVENT_CATEGORIES.find((category) => category.key === value)?.label ?? value;
}

export function eventStatusLabel(value: string): string {
  if (value === 'PLANNED') return 'Planifié';
  if (value === 'ONGOING') return 'En cours';
  if (value === 'COMPLETED') return 'Terminé';
  if (value === 'CANCELLED') return 'Annulé';
  return value;
}

export const EVENT_SCOPES = ['all', 'upcoming', 'archived'] as const;

export type EventScope = (typeof EVENT_SCOPES)[number];

export const EVENT_SCOPE_KEYS: readonly EventScope[] = Object.freeze([...EVENT_SCOPES]);

export const EVENT_TITLE_MIN = 3;
export const EVENT_TITLE_MAX = 120;
export const EVENT_DESCRIPTION_MIN = 10;
export const EVENT_DESCRIPTION_MAX = 4000;
export const EVENT_LOCATION_MAX = 160;
export const EVENT_CAPACITY_MIN = 1;
export const EVENT_CAPACITY_MAX = 500;
export const EVENT_MAX_EVENTS = 300;

/** Les statuts actifs (Planifié, En cours) sont classés dans les événements actifs. */
export function isEventUpcomingStatus(status: EventStatus): boolean {
  return status === 'PLANNED' || status === 'ONGOING';
}

const ISO_INSTANT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Analyse une date ISO 8601 complete avec fuseau (`Z` ou `±HH:MM`).
 * Refuse les dates seules, l'absence de fuseau et les dates calendaires
 * impossibles (ex. 2027-02-30) que `new Date()` decalerait silencieusement.
 */
export function parseIsoInstant(value: string): Date | null {
  const match = ISO_INSTANT_PATTERN.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText = '0', , zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (year < 1970 || year > 2999) return null;
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  if (zone !== 'Z') {
    const offsetHours = Number(zone.slice(1, 3));
    const offsetMinutes = Number(zone.slice(4, 6));
    if (offsetHours > 14 || offsetMinutes > 59 || (offsetHours === 14 && offsetMinutes > 0)) return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface EventServerView {
  id: string;
  name: string;
}

export interface RpEventView {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  categoryLabel: string;
  status: EventStatus;
  statusLabel: string;
  startsAt: string;
  endsAt: string;
  location: string | null;
  serverId: string | null;
  serverName: string | null;
  capacity: number | null;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventStats {
  total: number;
  /** Événements au statut PLANIFIÉ. */
  upcoming: number;
  /** Événements au statut EN COURS. */
  ongoing: number;
  /** Événements terminés ou annulés. */
  archived: number;
}

export interface EventsView {
  events: RpEventView[];
  servers: EventServerView[];
  stats: EventStats;
}
