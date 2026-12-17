/** Nombre maximal d'evenements renvoyes par le journal de moderation d'un joueur. */
export const MODERATION_LOG_LIMIT = 60;

export interface ModerationActionLogEntry {
  id: string;
  kind: 'ACTION';
  at: string;
  completedAt: string | null;
  authorLabel: string;
  commandId: string;
  title: string;
  detail: string | null;
  status: string;
  statusLabel: string;
  result: string;
  serverName: string;
}

export interface ModerationSanctionLogEntry {
  id: string;
  kind: 'SANCTION';
  at: string;
  authorLabel: string;
  title: string;
  reason: string;
  scope: 'SERVER' | 'NETWORK';
  serverName: string | null;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  statusLabel: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedByLabel: string | null;
  revokedReason: string | null;
}

export interface ModerationScreenLogEntry {
  id: string;
  kind: 'SCREEN';
  at: string;
  authorLabel: string;
  title: string;
  detail: string;
  status: 'WATCH' | 'STOPPED' | 'EXPIRED';
  statusLabel: string;
  serverName: string | null;
}

export type ModerationLogEntry =
  | ModerationActionLogEntry
  | ModerationSanctionLogEntry
  | ModerationScreenLogEntry;
