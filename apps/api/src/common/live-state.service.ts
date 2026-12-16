import { Injectable } from '@nestjs/common';
import type { AgentMetrics, AgentSnapshot, LivePlayer } from '@redcore/shared';
import { env } from '../config/env';

const MAX_POSITION_SAMPLES = 180; // ~15 minutes a 5s d'intervalle
const METRIC_PERSIST_INTERVAL_MS = 60_000;

export interface PositionSample {
  at: number;
  x: number;
  y: number;
  z: number;
}

interface LiveServerState {
  agentVersion: string | null;
  lastSeenAt: number | null;
  map: string | null;
  gamemode: string | null;
  metrics: AgentMetrics | null;
  players: LivePlayer[];
  positions: Map<string, PositionSample[]>;
  lastMetricPersistedAt: number;
}

/**
 * Etat temps reel des agents. Volontairement en memoire : ce sont des donnees
 * ephemères dont la source de verite reste le serveur de jeu. Les donnees
 * durables (metriques, sessions, console) sont ecrites en base.
 */
@Injectable()
export class LiveStateService {
  private readonly states = new Map<string, LiveServerState>();

  private state(serverId: string): LiveServerState {
    let state = this.states.get(serverId);
    if (!state) {
      state = {
        agentVersion: null,
        lastSeenAt: null,
        map: null,
        gamemode: null,
        metrics: null,
        players: [],
        positions: new Map(),
        lastMetricPersistedAt: 0,
      };
      this.states.set(serverId, state);
    }
    return state;
  }

  recordHeartbeat(
    serverId: string,
    input: {
      agentVersion: string | null;
      map: string | null;
      gamemode: string | null;
      metrics: AgentMetrics;
    },
  ): { shouldPersistMetric: boolean } {
    const state = this.state(serverId);
    state.agentVersion = input.agentVersion;
    state.lastSeenAt = Date.now();
    state.map = input.map;
    state.gamemode = input.gamemode;
    state.metrics = input.metrics;
    state.players = state.players.map((player) => player);

    const now = Date.now();
    const shouldPersistMetric = now - state.lastMetricPersistedAt >= METRIC_PERSIST_INTERVAL_MS;
    if (shouldPersistMetric) state.lastMetricPersistedAt = now;
    return { shouldPersistMetric };
  }

  setPlayers(serverId: string, players: LivePlayer[]): void {
    const state = this.state(serverId);
    state.players = players;
    state.lastSeenAt = Date.now();

    const now = Date.now();
    const seen = new Set<string>();
    for (const player of players) {
      seen.add(player.steamId);
      if (!player.position) continue;
      const samples = state.positions.get(player.steamId) ?? [];
      samples.push({ at: now, ...player.position });
      if (samples.length > MAX_POSITION_SAMPLES) samples.splice(0, samples.length - MAX_POSITION_SAMPLES);
      state.positions.set(player.steamId, samples);
    }
    for (const steamId of state.positions.keys()) {
      if (!seen.has(steamId)) state.positions.delete(steamId);
    }
  }

  isAgentOnline(serverId: string, thresholdSec = env.agentOfflineAfterSec): boolean {
    const state = this.states.get(serverId);
    if (!state?.lastSeenAt) return false;
    return Date.now() - state.lastSeenAt < thresholdSec * 1000;
  }

  getSnapshot(serverId: string): AgentSnapshot {
    const state = this.states.get(serverId);
    return {
      serverId,
      connected: this.isAgentOnline(serverId),
      lastSeenAt: state?.lastSeenAt ? new Date(state.lastSeenAt).toISOString() : null,
      agentVersion: state?.agentVersion ?? null,
      players: state?.players ?? [],
      metrics: state?.metrics ?? null,
      map: state?.map ?? null,
      gamemode: state?.gamemode ?? null,
    };
  }

  getPlayers(serverId: string): LivePlayer[] {
    return this.states.get(serverId)?.players ?? [];
  }

  /** Retrouve le serveur en ligne sur lequel un joueur est actuellement connecte. */
  findPlayer(steamId: string): { serverId: string; player: LivePlayer } | null {
    for (const serverId of this.onlineAgents()) {
      const player = this.getPlayers(serverId).find((entry) => entry.steamId === steamId);
      if (player) return { serverId, player };
    }
    return null;
  }

  getPositions(serverId: string, steamId: string): PositionSample[] {
    return this.states.get(serverId)?.positions.get(steamId) ?? [];
  }

  forget(serverId: string): void {
    this.states.delete(serverId);
  }

  onlineAgents(): string[] {
    return [...this.states.entries()]
      .filter(([serverId]) => this.isAgentOnline(serverId))
      .map(([serverId]) => serverId);
  }

  /** A appeler periodiquement : nettoie les etats des serveurs muets. */
  prune(maxAgeMs = 1000 * 60 * 60 * 6): void {
    const now = Date.now();
    for (const [serverId, state] of this.states) {
      if (!state.lastSeenAt || now - state.lastSeenAt > maxAgeMs) {
        this.states.delete(serverId);
      }
    }
  }
}
