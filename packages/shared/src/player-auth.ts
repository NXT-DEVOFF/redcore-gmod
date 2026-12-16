/**
 * REDCORE — espace joueur Steam OpenID.
 *
 * Contrat partagé API / interface : normalisation du retour interne, lecture
 * de l'identité OpenID Steam, messages d'erreur et vues exposées au joueur.
 * Aucune donnée interne du staff (notes, preuves, IP, risque) n'entre dans ces vues.
 */

import type { SanctionAppealStatus } from './appeals';
import {
  parseSteamAccountId,
  steamAccountStatusLabel,
  type ParsedSteamAccountId,
  type SteamAccountStatus,
} from './steam-accounts';

export const PLAYER_AUTH_DEFAULT_RETURN_TO = '/compte';
export const PLAYER_AUTH_RETURN_TO_MAX = 512;
export const PLAYER_STEAM_STATE_TTL_MS = 10 * 60_000;
export const PLAYER_STEAM_IDENTIFIER_PREFIX = 'https://steamcommunity.com/openid/id/';
export const PLAYER_STEAM_OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';

export const PLAYER_STEAM_ERRORS = [
  'cancelled',
  'invalid_state',
  'verification_failed',
  'steam_unavailable',
  'account_suspended',
  'account_disabled',
  'unexpected',
] as const;

export type PlayerSteamError = (typeof PLAYER_STEAM_ERRORS)[number];

const PLAYER_STEAM_ERROR_MESSAGES: Record<PlayerSteamError, string> = {
  cancelled: 'Connexion Steam annulée. Vous pouvez réessayer à tout moment.',
  invalid_state:
    'La demande de connexion a expiré ou n’est pas valide. Relancez la connexion Steam.',
  verification_failed:
    'La réponse de Steam n’a pas pu être vérifiée. Relancez la connexion Steam.',
  steam_unavailable:
    'Steam est momentanément indisponible. Réessayez dans quelques instants.',
  account_suspended:
    'Ce compte Steam est suspendu : la connexion à l’espace joueur est bloquée. Contactez l’équipe si vous pensez qu’il s’agit d’une erreur.',
  account_disabled:
    'Ce compte Steam est désactivé : la connexion à l’espace joueur est bloquée. Contactez l’équipe pour plus d’informations.',
  unexpected: 'La connexion Steam a échoué de manière inattendue. Réessayez dans quelques instants.',
};

export function playerSteamErrorMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  if ((PLAYER_STEAM_ERRORS as readonly string[]).includes(code)) {
    return PLAYER_STEAM_ERROR_MESSAGES[code as PlayerSteamError];
  }
  return PLAYER_STEAM_ERROR_MESSAGES.unexpected;
}

/**
 * N'accepte qu'un chemin interne absolu (ex. `/compte`), sans schéma, hôte ni
 * barre oblique inversée. Toute valeur suspecte retombe sur `/compte`.
 */
export function normalizePlayerReturnTo(value: unknown): string {
  if (typeof value !== 'string') return PLAYER_AUTH_DEFAULT_RETURN_TO;
  const raw = value.trim();
  if (!raw || raw.length > PLAYER_AUTH_RETURN_TO_MAX) return PLAYER_AUTH_DEFAULT_RETURN_TO;
  if (raw[0] !== '/' || raw[1] === '/') return PLAYER_AUTH_DEFAULT_RETURN_TO;
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return PLAYER_AUTH_DEFAULT_RETURN_TO;
  const pathPart = raw.split(/[?#]/, 1)[0] ?? '';
  if (/%2f|%5c/i.test(pathPart)) return PLAYER_AUTH_DEFAULT_RETURN_TO;
  try {
    const base = 'http://redcore.internal';
    const parsed = new URL(raw, base);
    if (parsed.origin !== base) return PLAYER_AUTH_DEFAULT_RETURN_TO;
    const result = `${parsed.pathname}${parsed.search}`;
    if (!result.startsWith('/') || result.startsWith('//')) return PLAYER_AUTH_DEFAULT_RETURN_TO;
    return result;
  } catch {
    return PLAYER_AUTH_DEFAULT_RETURN_TO;
  }
}

/** Valide une identité OpenID Steam (`https://steamcommunity.com/openid/id/<64>`). */
export function parseSteamOpenIdIdentifier(value: unknown): ParsedSteamAccountId | null {
  if (typeof value !== 'string' || !value.startsWith(PLAYER_STEAM_IDENTIFIER_PREFIX)) return null;
  const raw = value.slice(PLAYER_STEAM_IDENTIFIER_PREFIX.length);
  if (!/^\d{17}$/.test(raw)) return null;
  return parseSteamAccountId(raw);
}

const PLAYER_SANCTION_TYPE_LABELS: Record<string, string> = {
  BAN: 'Bannissement définitif',
  TEMPBAN: 'Bannissement temporaire',
  MUTE: 'Mute vocal / chat',
  GAG: 'Gag chat',
  JAIL: 'Jail',
  WARN: 'Avertissement',
  KICK: 'Expulsion',
  BLACKLIST: 'Blacklist réseau',
};

export function playerSanctionTypeLabel(type: string): string {
  return PLAYER_SANCTION_TYPE_LABELS[type] ?? type;
}

export function playerSanctionScopeLabel(scope: string): string {
  if (scope === 'SERVER') return 'Serveur';
  if (scope === 'NETWORK') return 'Réseau';
  return scope;
}

export function sanctionAppealStatusLabel(status: string): string {
  if (status === 'PENDING') return 'En attente';
  if (status === 'ACCEPTED') return 'Acceptée';
  if (status === 'REJECTED') return 'Refusée';
  return status;
}

export interface PlayerSteamAccountView {
  steamId: string;
  steamId32: string;
  profileUrl: string;
  displayName: string;
  status: SteamAccountStatus;
  statusLabel: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PlayerGameProfileView {
  name: string;
  firstSeenAt: string;
  lastSeenAt: string;
  totalPlaytimeSec: number;
}

export interface PlayerSanctionView {
  id: string;
  type: string;
  typeLabel: string;
  scope: string;
  scopeLabel: string;
  serverName: string | null;
  reason: string;
  active: boolean;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
}

export interface PlayerAppealSanctionView {
  id: string;
  type: string;
  typeLabel: string;
  reason: string;
  active: boolean;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface PlayerAppealView {
  id: string;
  message: string;
  status: SanctionAppealStatus;
  statusLabel: string;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  sanction: PlayerAppealSanctionView | null;
}

export interface PlayerSpaceStats {
  activeSanctions: number;
  totalSanctions: number;
  pendingAppeals: number;
  totalAppeals: number;
}

export interface PlayerSpaceView {
  account: PlayerSteamAccountView;
  gameProfile: PlayerGameProfileView | null;
  sanctions: PlayerSanctionView[];
  appeals: PlayerAppealView[];
  stats: PlayerSpaceStats;
}

export { steamAccountStatusLabel };
