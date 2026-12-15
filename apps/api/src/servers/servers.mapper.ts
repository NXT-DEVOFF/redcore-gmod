import type { GameServer } from '@prisma/client';
import type { AgentSnapshot, ServerView } from '@redcore/shared';
import { env } from '../config/env';

export function isAgentOnline(lastSeenAt: Date | null): boolean {
  if (!lastSeenAt) return false;
  return Date.now() - lastSeenAt.getTime() < env.agentOfflineAfterSec * 1000;
}

export type ServerViewSource = Pick<
  GameServer,
  | 'id'
  | 'name'
  | 'slug'
  | 'description'
  | 'environment'
  | 'status'
  | 'ip'
  | 'port'
  | 'region'
  | 'maxPlayers'
  | 'mapName'
  | 'maintenance'
  | 'agentTokenHash'
  | 'agentTokenPrefix'
  | 'agentLastSeenAt'
  | 'agentVersion'
  | 'pterodactylServerId'
  | 'pterodactylIdentifier'
  | 'createdAt'
>;

export function livePlayerCount(live: AgentSnapshot): number {
  return live.metrics?.players ?? live.players.length;
}

export function toServerView(
  server: ServerViewSource,
  live: AgentSnapshot,
  online: boolean,
): ServerView {
  const metrics = live.metrics;
  return {
    id: server.id,
    name: server.name,
    slug: server.slug,
    description: server.description,
    environment: server.environment,
    status: server.maintenance ? 'MAINTENANCE' : server.status,
    ip: server.ip,
    port: server.port,
    region: server.region,
    maxPlayers: server.maxPlayers,
    mapName: live.map ?? server.mapName,
    maintenance: server.maintenance,
    agent: {
      configured: Boolean(server.agentTokenHash),
      tokenPrefix: server.agentTokenPrefix,
      lastSeenAt: server.agentLastSeenAt ? server.agentLastSeenAt.toISOString() : null,
      online,
      offlineAfterSec: env.agentOfflineAfterSec,
      version: live.agentVersion ?? server.agentVersion,
    },
    pterodactyl: {
      linked: Boolean(server.pterodactylIdentifier),
      serverId: server.pterodactylServerId,
      identifier: server.pterodactylIdentifier,
    },
    live: {
      players: livePlayerCount(live),
      maxPlayers: metrics?.maxPlayers ?? server.maxPlayers,
      cpuPercent: metrics?.cpuPercent ?? null,
      ramMb: metrics?.ramMb ?? null,
      fps: metrics?.fps ?? null,
      uptimeSec: metrics?.uptimeSec ?? null,
    },
    createdAt: server.createdAt.toISOString(),
  };
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}
