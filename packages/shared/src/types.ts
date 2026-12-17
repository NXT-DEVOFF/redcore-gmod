/**
 * REDCORE — types partages entre le backend, le frontend et la documentation.
 * Aucune dependance externe : ce package doit rester importable partout.
 */

export type ServerEnvironment = 'DEV' | 'TEST' | 'STAGING' | 'PRODUCTION';
export type ServerStatus = 'UNKNOWN' | 'ONLINE' | 'OFFLINE' | 'STARTING' | 'STOPPING' | 'MAINTENANCE';
export type PowerAction = 'start' | 'stop' | 'restart' | 'kill';

export type ConsoleStream = 'SERVER' | 'AGENT' | 'SYSTEM' | 'COMMAND' | 'ERROR';

export type AgentCommandType =
  | 'console'
  | 'lua'
  | 'kick'
  | 'message'
  | 'announce'
  | 'teleport'
  | 'slay'
  | 'freeze'
  | 'unfreeze'
  | 'set_job'
  | 'give_money'
  | 'sync_sanctions';

export type AgentCommandStatus = 'PENDING' | 'DELIVERED' | 'DONE' | 'FAILED' | 'EXPIRED';

/** Identite renvoyee par /auth/me — jamais de secret. */
export interface SessionUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: { key: string; name: string; priority: number };
  permissions: string[];
  totpEnabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

/** Etat temps reel d'un agent, non persiste. */
export interface AgentSnapshot {
  serverId: string;
  connected: boolean;
  lastSeenAt: string | null;
  agentVersion: string | null;
  players: LivePlayer[];
  metrics: AgentMetrics | null;
  map: string | null;
  gamemode: string | null;
}

export interface AgentMetrics {
  cpuPercent: number | null;
  ramMb: number | null;
  players: number;
  maxPlayers: number;
  fps: number | null;
  tickrate: number | null;
  uptimeSec: number | null;
  luaErrors: number;
}

export interface LivePlayer {
  steamId: string;
  name: string;
  job: string | null;
  team: string | null;
  ping: number | null;
  money: number | null;
  health: number | null;
  armor: number | null;
  position: { x: number; y: number; z: number } | null;
  connectedAt: string | null;
  userId: string | null;
  isStaff: boolean;
  isBanned: boolean;
}

export interface ServerView {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  environment: ServerEnvironment;
  status: ServerStatus;
  ip: string | null;
  port: number | null;
  region: string | null;
  maxPlayers: number;
  mapName: string | null;
  maintenance: boolean;
  agent: {
    configured: boolean;
    tokenPrefix: string | null;
    lastSeenAt: string | null;
    online: boolean;
    offlineAfterSec: number;
    version: string | null;
  };
  pterodactyl: {
    linked: boolean;
    serverId: string | null;
    identifier: string | null;
  };
  live: {
    players: number;
    maxPlayers: number;
    cpuPercent: number | null;
    ramMb: number | null;
    fps: number | null;
    uptimeSec: number | null;
  };
  createdAt: string;
}

export interface ChartPoint {
  at: string;
  value: number;
}

/** Evenements Socket.IO diffuses vers l'interface. */
export const SOCKET_EVENTS = {
  connect: 'connect',
  serverUpdated: 'server:updated',
  serverMetrics: 'server:metrics',
  agentPresence: 'agent:presence',
  playersUpdated: 'players:updated',
  consoleLine: 'console:line',
  notification: 'notification',
  commandResult: 'command:result',
  anticheatDetection: 'anticheat:detection',
  sanctionsUpdated: 'sanctions:updated',
} as const;

export interface ConsoleLineEvent {
  serverId: string;
  stream: ConsoleStream;
  line: string;
  at: string;
}

export interface NotificationEvent {
  id: string;
  level: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
}

export interface PlayersUpdatedEvent {
  serverId: string;
  players: LivePlayer[];
  agentVersion?: string | null;
  at?: string;
}

export interface SanctionsUpdatedEvent {
  steamId: string;
  playerId: string | null;
  at: string;
}

export const API_KEY_PREFIX = 'rc_live_';
export const AGENT_TOKEN_PREFIX = 'rcag_';
