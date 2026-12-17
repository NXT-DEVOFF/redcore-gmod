import type { ModerationLogEntry, PlayerAgentStatus, PlayerSteamAccountSummary } from '@redcore/shared';

export type {
  ModerationActionLogEntry,
  ModerationLogEntry,
  ModerationSanctionLogEntry,
  ModerationScreenLogEntry,
  PlayerAgentStatus,
} from '@redcore/shared';

export interface LivePlayerInfo {
  serverId: string;
  serverName: string;
  job: string | null;
  ping: number | null;
  position?: { x: number; y: number; z: number } | null;
}

export interface PlayerDetail {
  player: {
    id: string;
    steamId: string;
    steamId32: string | null;
    name: string;
    firstSeenAt: string;
    lastSeenAt: string;
    totalPlaytimeSec: number;
    riskScore: number;
    notes: string | null;
    online: boolean;
    live: LivePlayerInfo | null;
  };
  agent: PlayerAgentStatus | null;
  identities: { name: string; firstSeenAt: string; lastSeenAt: string }[];
  sessions: {
    id: string;
    serverId?: string;
    serverName: string;
    startedAt: string;
    endedAt: string | null;
    durationSec: number | null;
  }[];
  jobStats: { job: string; seconds: number }[];
  steamAccount: PlayerSteamAccountSummary | null;
  sanctions: {
    id: string;
    type: string;
    reason: string;
    createdByLabel: string | null;
    createdAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
    revokedByLabel: string | null;
    revokedReason: string | null;
  }[];
  moderationLog: ModerationLogEntry[];
}

export type PlayerActionsTarget = Pick<PlayerDetail['player'], 'name' | 'steamId' | 'online' | 'live'>;
