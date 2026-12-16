/**
 * REDCORE — comptes joueurs Steam.
 *
 * Comptes joueurs Steam alimentes par les dossiers joueurs (agents) et la
 * connexion Steam OpenID : SteamID64 valide, SteamID32 et URL derives sans appel
 * externe ; le staff gere le statut et les notes internes.
 */

export const STEAM_ACCOUNT_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED'] as const;

export type SteamAccountStatus = (typeof STEAM_ACCOUNT_STATUSES)[number];

export const STEAM_ACCOUNT_STATUS_KEYS: readonly SteamAccountStatus[] = Object.freeze([
  ...STEAM_ACCOUNT_STATUSES,
]);

export function steamAccountStatusLabel(value: string): string {
  if (value === 'ACTIVE') return 'Actif';
  if (value === 'SUSPENDED') return 'Suspendu';
  if (value === 'DISABLED') return 'Désactivé';
  return value;
}

export const STEAM_ACCOUNT_SCOPES = ['all', 'active', 'suspended', 'disabled'] as const;

export type SteamAccountScope = (typeof STEAM_ACCOUNT_SCOPES)[number];

export const STEAM_ACCOUNT_SCOPE_KEYS: readonly SteamAccountScope[] = Object.freeze([
  ...STEAM_ACCOUNT_SCOPES,
]);

export const STEAM_ACCOUNT_NAME_MIN = 3;
export const STEAM_ACCOUNT_NAME_MAX = 120;
export const STEAM_ACCOUNT_NOTES_MAX = 1000;
export const STEAM_ACCOUNT_QUERY_MAX = 100;

const STEAM_ID64_MIN = 76561197960265728n;
const STEAM_ID64_MAX = 76561202255233023n;
const STEAM_ID64_PATTERN = /^\d{17}$/;

export interface ParsedSteamAccountId {
  /** SteamID64 normalise (17 chiffres). */
  steamId: string;
  /** Identifiant de compte Steam 32 bits (SteamID32). */
  steamId32: string;
  /** URL publique du profil Steam, derivee sans appel reseau. */
  profileUrl: string;
}

/**
 * Valide un SteamID64 de compte individuel (compte 32 bits) et derive le
 * SteamID32 ainsi que l'URL publique du profil. Retourne null si le format ou
 * la plage sont invalides.
 */
export function parseSteamAccountId(value: string): ParsedSteamAccountId | null {
  if (typeof value !== 'string') return null;
  const steamId = value.trim();
  if (!STEAM_ID64_PATTERN.test(steamId)) return null;
  const numeric = BigInt(steamId);
  if (numeric < STEAM_ID64_MIN || numeric > STEAM_ID64_MAX) return null;
  const accountId = numeric - STEAM_ID64_MIN;
  return {
    steamId,
    steamId32: accountId.toString(),
    profileUrl: `https://steamcommunity.com/profiles/${steamId}`,
  };
}

export function isValidSteamId64(value: string): boolean {
  return parseSteamAccountId(value) !== null;
}

export function steamProfileUrl(steamId: string): string | null {
  return parseSteamAccountId(steamId)?.profileUrl ?? null;
}

export interface SteamLinkedPlayerSummary {
  id: string;
  name: string;
  lastSeenAt: string;
  totalPlaytimeSec: number;
  riskScore: number;
}

export interface SteamAccountView {
  id: string;
  steamId: string;
  steamId32: string;
  profileUrl: string;
  displayName: string;
  status: SteamAccountStatus;
  statusLabel: string;
  notes: string | null;
  linkedPlayer: SteamLinkedPlayerSummary | null;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
  /** Dernière connexion réussie à l'espace joueur via Steam OpenID. */
  lastLoginAt: string | null;
}

/** Résumé du compte Steam du registre staff lié à un dossier joueur. */
export interface PlayerSteamAccountSummary {
  id: string;
  steamId: string;
  displayName: string;
  status: SteamAccountStatus;
}

export interface SteamAccountStats {
  total: number;
  active: number;
  suspended: number;
  disabled: number;
  /** Comptes dont le SteamID possede deja un dossier joueur alimente par les agents. */
  linked: number;
}

export interface SteamAccountsView {
  accounts: SteamAccountView[];
  stats: SteamAccountStats;
}
