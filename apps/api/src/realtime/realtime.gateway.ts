import { Logger, Injectable, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import type {
  AgentMetrics,
  AgentPresenceEvent,
  AgentPresenceSnapshot,
  ConsoleStream,
  LivePlayer,
  PlayersUpdatedEvent,
  SanctionsUpdatedEvent,
  ServerStatus,
} from '@redcore/shared';
import { hasPermission, SOCKET_EVENTS } from '@redcore/shared';
import type { Server, Socket } from 'socket.io';
import { RedisService } from '../common/redis.service';
import { PrismaService } from '../prisma/prisma.service';
import { env } from '../config/env';

interface WsPayload {
  sub: string;
  sid: string;
  scope: 'ws';
}

interface WsUser {
  sub: string;
  sid: string;
  perms: string[];
  name: string;
}

interface WsSocket extends Socket {
  data: { user?: WsUser; disconnectTimer?: NodeJS.Timeout; authReady?: Promise<void> };
}

/** Duree maximale d'une socket : force une revalidation de session/permissions. */
const WS_MAX_CONNECTION_MS = 15 * 60_000;

/**
 * Diffusion temps reel vers l'interface. La WebSocket ne transporte que des
 * notifications et des instantanes : toute action passe par l'API REST.
 *
 * Les rooms sont derivees des permissions lues en base au moment de la
 * connexion, jamais du contenu du ticket. Un role revoque perd donc ses acces
 * au plus tard a la reconnexion (forcee apres 15 minutes).
 */
@WebSocketGateway({
  namespace: '/ws',
  cors: { origin: [env.appOrigin], credentials: true },
  transports: ['websocket', 'polling'],
})
@Injectable()
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  private readonly logger = new Logger('Realtime');

  @WebSocketServer() server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  onModuleInit(): void {
    this.logger.log('Passerelle temps reel initialisee (namespace /ws).');
  }

  async handleConnection(client: WsSocket): Promise<void> {
    const authReady = (async () => {
      const raw =
        (client.handshake.auth as { token?: string } | undefined)?.token ??
        (typeof client.handshake.headers.authorization === 'string'
          ? client.handshake.headers.authorization.replace('Bearer ', '')
          : undefined);
      if (!raw) throw new Error('missing token');

      const payload = await this.jwt.verifyAsync<WsPayload>(raw, {
        algorithms: ['HS256'],
        issuer: 'redcore',
      });
      if (payload.scope !== 'ws' || typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
        throw new Error('invalid scope');
      }

      // Le ticket ne porte que l'identite. Les permissions sont relues en base
      // et la session doit toujours etre active (revocation immediate).
      const session = await this.prisma.session.findUnique({
        where: { id: payload.sid },
        include: { user: { include: { role: { include: { permissions: true } } } } },
      });
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt.getTime() < Date.now() ||
        session.userId !== payload.sub ||
        session.user.status !== 'ACTIVE'
      ) {
        throw new Error('invalid session');
      }

      const perms = session.user.role.permissions.map((permission) => permission.permission);
      client.data.user = {
        sub: payload.sub,
        sid: payload.sid,
        name: session.user.displayName,
        perms,
      };

      await client.join(`user:${payload.sub}`);
      for (const permission of perms) {
        await client.join(`perm:${permission}`);
      }

      client.data.disconnectTimer = setTimeout(() => {
        client.emit('session:refresh', { reason: 'expired' });
        client.disconnect(true);
      }, WS_MAX_CONNECTION_MS);
    })();
    client.data.authReady = authReady;

    try {
      await authReady;
    } catch {
      client.emit('unauthorized', { message: 'Jeton temps reel invalide ou expire.' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: WsSocket): void {
    if (client.data.disconnectTimer) {
      clearTimeout(client.data.disconnectTimer);
      client.data.disconnectTimer = undefined;
    }
  }

  @SubscribeMessage('server:subscribe')
  async subscribeServer(
    @ConnectedSocket() client: WsSocket,
    @MessageBody() body: { serverId?: string },
  ): Promise<{ ok: boolean }> {
    // Le client emet `server:subscribe` des l'evenement `connect`, qui peut
    // arriver avant la fin de la validation asynchrone de la session.
    if (client.data.authReady) {
      try {
        await client.data.authReady;
      } catch {
        return { ok: false };
      }
    }
    const user = client.data.user;
    if (!user || !body?.serverId || typeof body.serverId !== 'string') return { ok: false };
    if (!hasPermission(user.perms, 'servers.view')) return { ok: false };

    const server = await this.prisma.gameServer.findUnique({
      where: { id: body.serverId },
      select: { id: true },
    });
    if (!server) return { ok: false };

    await client.join(`server:${server.id}`);
    // Les positions et l'argent ne sont diffuses qu'aux lecteurs de joueurs.
    if (hasPermission(user.perms, 'players.view')) {
      await client.join(`server:${server.id}:players`);
    }
    // La console (commandes et sorties) exige la permission console dediee.
    if (hasPermission(user.perms, 'servers.console')) {
      await client.join(`server:${server.id}:console`);
    }
    return { ok: true };
  }

  @SubscribeMessage('server:unsubscribe')
  async unsubscribeServer(
    @ConnectedSocket() client: WsSocket,
    @MessageBody() body: { serverId?: string },
  ): Promise<{ ok: boolean }> {
    if (!body?.serverId || typeof body.serverId !== 'string') return { ok: false };
    await client.leave(`server:${body.serverId}`);
    await client.leave(`server:${body.serverId}:players`);
    await client.leave(`server:${body.serverId}:console`);
    return { ok: true };
  }

  // ------------------------------------------------------------- diffusion

  private permissionRooms(permission: string): string[] {
    const domain = permission.split('.')[0];
    return [`perm:${permission}`, `perm:${domain}.*`, 'perm:*'];
  }

  private roomsFor(permissions: string[], extra: string[] = []): string[] {
    const rooms = new Set(extra);
    for (const permission of permissions) {
      for (const room of this.permissionRooms(permission)) rooms.add(room);
    }
    return [...rooms];
  }

  private emitToPermissions(
    event: string,
    permissions: string[],
    payload: unknown,
    extra: string[] = [],
  ): void {
    this.server?.to(this.roomsFor(permissions, extra)).emit(event, payload);
  }

  emitServersChanged(reason: string): void {
    this.emitToPermissions(SOCKET_EVENTS.serverUpdated, ['servers.view', 'dashboard.view'], {
      reason,
    });
  }

  emitServerStatus(serverId: string, status: ServerStatus): void {
    this.emitToPermissions(
      SOCKET_EVENTS.serverUpdated,
      ['servers.view', 'dashboard.view'],
      { serverId, status },
      [`server:${serverId}`],
    );
  }

  emitConsole(serverId: string, stream: ConsoleStream, line: string, at: Date): void {
    this.emitToPermissions(
      SOCKET_EVENTS.consoleLine,
      ['servers.console'],
      {
        serverId,
        stream,
        line,
        at: at.toISOString(),
      },
      [`server:${serverId}:console`],
    );
  }

  emitPlayers(serverId: string, players: LivePlayer[], agentVersion: string | null = null): void {
    const payload: PlayersUpdatedEvent = {
      serverId,
      players,
      agentVersion,
      at: new Date().toISOString(),
    };
    // Les pages joueurs n'ont pas toutes un serveur selectionne : l'evenement
    // est diffuse aux porteurs de players.view, en plus de la room serveur.
    this.emitToPermissions(
      SOCKET_EVENTS.playersUpdated,
      ['players.view'],
      payload,
      [`server:${serverId}:players`],
    );
  }

  emitSanctionsChanged(steamId: string, playerId: string | null = null): void {
    const payload: SanctionsUpdatedEvent = { steamId, playerId, at: new Date().toISOString() };
    this.emitToPermissions(SOCKET_EVENTS.sanctionsUpdated, ['players.view', 'sanctions.view'], payload);
  }

  emitAgentPresence(serverId: string, presence: AgentPresenceSnapshot): void {
    const payload: AgentPresenceEvent = { serverId, ...presence };
    this.emitToPermissions(SOCKET_EVENTS.agentPresence, ['players.view', 'servers.view'], payload);
  }

  emitMetrics(serverId: string, metrics: AgentMetrics): void {
    this.server?.to(`server:${serverId}`).emit(SOCKET_EVENTS.serverMetrics, { serverId, metrics });
  }

  emitAnticheat(detection: {
    id: string;
    severity: string;
    ruleLabel: string;
    playerName: string;
    serverId: string;
  }): void {
    this.emitToPermissions(SOCKET_EVENTS.anticheatDetection, ['anticheat.view'], detection);
  }

  emitCommandResult(serverId: string, commandId: string, ok: boolean, output: string | null): void {
    this.emitToPermissions(
      SOCKET_EVENTS.commandResult,
      ['servers.console'],
      { serverId, commandId, ok, output },
      [`server:${serverId}:console`],
    );
  }

  emitNotification(
    userId: string,
    notification: {
      id: string;
      level: string;
      title: string;
      body: string;
      link: string | null;
      createdAt: Date;
    },
  ): void {
    this.server?.to(`user:${userId}`).emit(SOCKET_EVENTS.notification, {
      ...notification,
      createdAt: notification.createdAt.toISOString(),
    });
  }
}
