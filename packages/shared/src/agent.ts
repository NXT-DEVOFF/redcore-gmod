/** Version minimale de l'addon GMod requise par les fonctions recentes du site. */
export const MIN_AGENT_VERSION = '0.2.5';

function parseVersion(version: string | null | undefined): number[] | null {
  if (typeof version !== 'string') return null;
  const match = /^\s*v?(\d+(?:\.\d+)*)(?:[-+][0-9A-Za-z.-]+)?\s*$/i.exec(version);
  if (!match) return null;
  return match[1].split('.').map((part) => Number.parseInt(part, 10));
}

/** Compare deux versions numeriques (0.2.10 > 0.2.5). Retourne null si invalide. */
export function compareAgentVersions(
  left: string | null | undefined,
  right: string | null | undefined,
): number | null {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return null;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function isAgentVersionOutdated(
  version: string | null | undefined,
  minimum = MIN_AGENT_VERSION,
): boolean {
  const comparison = compareAgentVersions(version, minimum);
  return comparison !== null && comparison < 0;
}

export function isAgentVersionSupported(
  version: string | null | undefined,
  minimum = MIN_AGENT_VERSION,
): boolean {
  const comparison = compareAgentVersions(version, minimum);
  return comparison !== null && comparison >= 0;
}

export function agentVersionStatus(
  version: string | null | undefined,
  minimum = MIN_AGENT_VERSION,
): { minimumVersion: string; outdated: boolean; versionSupported: boolean } {
  return {
    minimumVersion: minimum,
    outdated: isAgentVersionOutdated(version, minimum),
    versionSupported: isAgentVersionSupported(version, minimum),
  };
}

export interface AgentPresenceSnapshot {
  online: boolean;
  version: string | null;
  minimumVersion: string;
  outdated: boolean;
  versionSupported: boolean;
  lastSeenAt: string | null;
}

/** Etat de l'agent GMod rattache au serveur du joueur (actuel ou dernier connu). */
export interface PlayerAgentStatus extends AgentPresenceSnapshot {
  serverId: string;
  serverName: string;
  offlineAfterSec: number;
}

export interface AgentPresenceEvent extends AgentPresenceSnapshot {
  serverId: string;
}
