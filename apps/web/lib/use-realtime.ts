'use client';

import * as React from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  AgentMetrics,
  AgentPresenceEvent,
  NotificationEvent,
  PlayersUpdatedEvent,
  SanctionsUpdatedEvent,
} from '@redcore/shared';
import { api } from './api';
import { useSession } from './session';

export interface RealtimeHandlers {
  onNotification?: (notification: NotificationEvent) => void;
  onServerUpdated?: (payload: { serverId?: string; status?: string; reason?: string }) => void;
  onMetrics?: (payload: { serverId: string; metrics: AgentMetrics }) => void;
  onPlayers?: (payload: PlayersUpdatedEvent) => void;
  onSanctionsUpdated?: (payload: SanctionsUpdatedEvent) => void;
  onAgentPresence?: (payload: AgentPresenceEvent) => void;
  onConsoleLine?: (payload: {
    serverId: string;
    stream: string;
    line: string;
    at: string;
  }) => void;
  onCommandResult?: (payload: {
    serverId: string;
    commandId: string;
    ok: boolean;
    output: string | null;
  }) => void;
  onAnticheat?: (payload: {
    id: string;
    severity: string;
    ruleLabel: string;
    playerName: string;
    serverId: string;
  }) => void;
  onReady?: (socket: Socket) => void;
}

/**
 * Ouvre une WebSocket de staff avec un ticket ephemere (60 s) : le cookie de
 * session httpOnly n'est jamais expose au JavaScript.
 *
 * Le ticket est redemande a chaque tentative de connexion. Le serveur ferme la
 * socket au bout de 15 minutes pour forcer une revalidation de la session et
 * des permissions ; l'evenement `session:refresh` declenche une reconnexion
 * avec un nouveau ticket.
 */
export function useRealtime(
  handlers: RealtimeHandlers,
  options: { serverId?: string } = {},
): { connected: boolean } {
  const { realtimeUrl, user } = useSession();
  const [connected, setConnected] = React.useState(false);
  const handlersRef = React.useRef(handlers);
  handlersRef.current = handlers;
  const serverIdRef = React.useRef(options.serverId);
  serverIdRef.current = options.serverId;

  React.useEffect(() => {
    if (!realtimeUrl || !user) return undefined;

    let socket: Socket | null = null;
    let cancelled = false;
    let refreshing = false;

    const connect = async () => {
      try {
        const ticket = await api<{ url: string; token: string }>('/realtime/ticket', { method: 'POST' });
        if (cancelled) return;
        // Le premier handshake reutilise le ticket deja obtenu. Les tentatives
        // suivantes en demandent un neuf, car un ticket est a usage unique.
        let initialToken: string | null = ticket.token;

        socket = io(`${ticket.url}/ws`, {
          // Appele a chaque connexion/reconnexion : le ticket precedent a une
          // duree de vie de 60 secondes et ne doit jamais etre reutilise.
          auth: (callback) => {
            if (initialToken) {
              const token = initialToken;
              initialToken = null;
              callback({ token });
              return;
            }
            void api<{ token: string }>('/realtime/ticket', { method: 'POST' })
              .then((fresh) => callback({ token: fresh.token }))
              .catch(() => callback({}));
          },
          transports: ['websocket', 'polling'],
          reconnectionAttempts: 10,
          reconnectionDelay: 1200,
          timeout: 12000,
        });

        socket.on('connect', () => {
          setConnected(true);
          if (serverIdRef.current) socket?.emit('server:subscribe', { serverId: serverIdRef.current });
        });
        socket.on('disconnect', () => setConnected(false));
        socket.on('connect_error', () => setConnected(false));
        socket.on('session:refresh', () => {
          if (cancelled || refreshing) return;
          refreshing = true;
          socket?.disconnect();
          socket = null;
          setConnected(false);
          void connect().finally(() => {
            refreshing = false;
          });
        });
        socket.on('notification', (payload: NotificationEvent) => handlersRef.current.onNotification?.(payload));
        socket.on('server:updated', (payload: { serverId?: string; status?: string; reason?: string }) =>
          handlersRef.current.onServerUpdated?.(payload),
        );
        socket.on('server:metrics', (payload: { serverId: string; metrics: AgentMetrics }) =>
          handlersRef.current.onMetrics?.(payload),
        );
        socket.on('players:updated', (payload: PlayersUpdatedEvent) =>
          handlersRef.current.onPlayers?.(payload),
        );
        socket.on('sanctions:updated', (payload: SanctionsUpdatedEvent) =>
          handlersRef.current.onSanctionsUpdated?.(payload),
        );
        socket.on('agent:presence', (payload: AgentPresenceEvent) =>
          handlersRef.current.onAgentPresence?.(payload),
        );
        socket.on(
          'console:line',
          (payload: { serverId: string; stream: string; line: string; at: string }) =>
            handlersRef.current.onConsoleLine?.(payload),
        );
        socket.on(
          'command:result',
          (payload: { serverId: string; commandId: string; ok: boolean; output: string | null }) =>
            handlersRef.current.onCommandResult?.(payload),
        );
        socket.on(
          'anticheat:detection',
          (payload: { id: string; severity: string; ruleLabel: string; playerName: string; serverId: string }) =>
            handlersRef.current.onAnticheat?.(payload),
        );
        handlersRef.current.onReady?.(socket);
      } catch {
        setConnected(false);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      socket?.disconnect();
      setConnected(false);
    };
  }, [realtimeUrl, user]);

  return { connected };
}
