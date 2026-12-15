import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { patchNoteAiProvider } from '@redcore/shared';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../common/audit.service';
import { CryptoService } from '../common/crypto.service';
import { fetchWithTimeout, readJsonLimited } from '../common/http';
import { LiveStateService } from '../common/live-state.service';
import { createPdf } from '../common/pdf';
import type { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AddonScanDto,
  AgentEconomyDto,
  AgentTicketReportDto,
  AnalyzeSnippetDto,
  AssistantChatDto,
  CaseListQueryDto,
  CreateCaseDto,
  CreateCaseEntryDto,
  CreateDarkrpJobDto,
  CreateDeploymentDto,
  CreateSnippetDto,
  CreateTicketDto,
  CreateTicketMessageDto,
  DarkrpJobListQueryDto,
  DeployDarkrpDto,
  EconomyCorrectionDto,
  EconomyListQueryDto,
  GrantCaseAccessDto,
  HeatmapQueryDto,
  SnippetListQueryDto,
  TicketListQueryDto,
  UpdateCaseDto,
  UpdateDarkrpJobDto,
  UpdateSnippetDto,
  UpdateTicketDto,
} from './dto';

const HEATMAP_GRID = 28;
const AI_TIMEOUT_MS = 60_000;

const LUA_RISK_PATTERNS: Array<{ label: string; pattern: RegExp; severity: 'high' | 'medium' }> = [
  { label: 'Execution de commande systeme', pattern: /\bos\s*\.\s*execute\b/i, severity: 'high' },
  { label: 'Acces processus / systeme', pattern: /\bos\s*\.\s*(exit|remove|rename|time)\b/i, severity: 'medium' },
  { label: 'Acces fichiers', pattern: /\b(file|io)\s*\.\s*(write|open|delete|remove|append)\b/i, severity: 'high' },
  { label: 'Execution de code dynamique', pattern: /\b(RunString|CompileString|loadstring|load)\s*\(/i, severity: 'high' },
  { label: 'Acces debug / FFI', pattern: /\b(debug|ffi|jit)\s*\./i, severity: 'high' },
  { label: 'Chargement de bibliotheque native', pattern: /\bpackage\s*\.\s*(loadlib|cpath|searchers)\b/i, severity: 'high' },
  { label: 'Requete HTTP', pattern: /\bhttp\s*\.\s*(Fetch|Post|Get)\b/i, severity: 'medium' },
];

@Injectable()
export class OperationsService {
  private readonly logger = new Logger('Operations');

  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly crypto: CryptoService,
  ) {}

  // ------------------------------------------------------------- monitor/map

  async monitor() {
    const servers = await this.prisma.gameServer.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        environment: true,
        mapName: true,
        status: true,
        maxPlayers: true,
        agentLastSeenAt: true,
      },
    });

    const liveServers = servers.map((server) => {
      const snapshot = this.liveState.getSnapshot(server.id);
      return {
        ...server,
        connected: snapshot.connected,
        agentVersion: snapshot.agentVersion,
        lastSeenAt: snapshot.lastSeenAt,
        map: snapshot.map ?? server.mapName,
        gamemode: snapshot.gamemode,
        metrics: snapshot.metrics,
        players: snapshot.players.map((player) => ({
          ...player,
          serverId: server.id,
          serverName: server.name,
          positionHistory: this.liveState.getPositions(server.id, player.steamId).slice(-20),
        })),
      };
    });

    const events = await this.prisma.serverEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: { server: { select: { id: true, name: true } } },
    });

    const players = liveServers.flatMap((server) => server.players);
    return {
      servers: liveServers,
      players,
      events: events.map((event) => ({
        id: event.id,
        serverId: event.serverId,
        serverName: event.server.name,
        type: event.type,
        severity: event.severity,
        message: event.message,
        createdAt: event.createdAt.toISOString(),
      })),
      stats: {
        serversOnline: liveServers.filter((server) => server.connected).length,
        playersOnline: players.length,
        staffOnline: players.filter((player) => player.isStaff).length,
        maxPlayers: liveServers.reduce((total, server) => total + server.maxPlayers, 0),
        map: liveServers.find((server) => server.connected)?.map ?? null,
      },
    };
  }

  async map() {
    const servers = await this.prisma.gameServer.findMany({
      where: { status: { not: 'OFFLINE' } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, mapName: true, status: true, maxPlayers: true },
    });

    return {
      servers: servers.map((server) => {
        const snapshot = this.liveState.getSnapshot(server.id);
        return {
          ...server,
          connected: snapshot.connected,
          map: snapshot.map ?? server.mapName,
          players: snapshot.players
            .filter((player) => player.position)
            .map((player) => ({
              steamId: player.steamId,
              name: player.name,
              job: player.job ?? null,
              isStaff: player.isStaff ?? false,
              health: player.health ?? null,
              position: player.position ?? null,
              track: this.liveState.getPositions(server.id, player.steamId).slice(-10),
            })),
        };
      }),
      generatedAt: new Date().toISOString(),
    };
  }

  async heatmap(query: HeatmapQueryDto) {
    const hours = Math.min(Math.max(query.hours ?? 24, 1), 168);
    const since = new Date(Date.now() - hours * 3_600_000);
    const where: Prisma.PlayerPositionSampleWhereInput = { sampledAt: { gte: since } };
    if (query.serverId) where.serverId = query.serverId;
    if (query.map) where.map = query.map;

    const samples = await this.prisma.playerPositionSample.findMany({
      where,
      orderBy: { sampledAt: 'desc' },
      take: 30_000,
      select: { serverId: true, map: true, x: true, y: true, sampledAt: true },
    });

    const serverIds = [...new Set(samples.map((sample) => sample.serverId))];
    const serverNames = serverIds.length
      ? new Map(
          (
            await this.prisma.gameServer.findMany({
              where: { id: { in: serverIds } },
              select: { id: true, name: true },
            })
          ).map((server) => [server.id, server.name]),
        )
      : new Map<string, string>();

    const groups = new Map<
      string,
      { serverId: string; map: string | null; points: Array<{ x: number; y: number; at: Date }> }
    >();
    for (const sample of samples) {
      const key = `${sample.serverId}|${sample.map ?? ''}`;
      const group = groups.get(key) ?? { serverId: sample.serverId, map: sample.map, points: [] };
      group.points.push({ x: sample.x, y: sample.y, at: sample.sampledAt });
      groups.set(key, group);
    }

    const maps = [...groups.values()].map((group) => {
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const point of group.points) {
        if (point.x < minX) minX = point.x;
        if (point.x > maxX) maxX = point.x;
        if (point.y < minY) minY = point.y;
        if (point.y > maxY) maxY = point.y;
      }
      const paddingX = Math.max((maxX - minX) * 0.04, 16);
      const paddingY = Math.max((maxY - minY) * 0.04, 16);
      const bounds = {
        minX: minX - paddingX,
        maxX: maxX + paddingX,
        minY: minY - paddingY,
        maxY: maxY + paddingY,
      };
      const spanX = bounds.maxX - bounds.minX || 1;
      const spanY = bounds.maxY - bounds.minY || 1;
      const cells = new Map<string, { row: number; col: number; count: number }>();
      for (const point of group.points) {
        const col = Math.min(HEATMAP_GRID - 1, Math.max(0, Math.floor(((point.x - bounds.minX) / spanX) * HEATMAP_GRID)));
        const row = Math.min(HEATMAP_GRID - 1, Math.max(0, Math.floor(((point.y - bounds.minY) / spanY) * HEATMAP_GRID)));
        const key = `${row}:${col}`;
        const cell = cells.get(key) ?? { row, col, count: 0 };
        cell.count += 1;
        cells.set(key, cell);
      }
      return {
        serverId: group.serverId,
        serverName: serverNames.get(group.serverId) ?? 'Serveur supprime',
        map: group.map,
        sampleCount: group.points.length,
        bounds,
        grid: HEATMAP_GRID,
        cells: [...cells.values()].sort((a, b) => b.count - a.count),
        latestAt: group.points[0]?.at.toISOString() ?? null,
      };
    });

    return {
      hours,
      since: since.toISOString(),
      sampleCount: samples.length,
      maps: maps.sort((a, b) => b.sampleCount - a.sampleCount),
    };
  }

  // ---------------------------------------------------------------- tickets

  async tickets(query: TicketListQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(query.pageSize ?? 30, 1), 100);
    const where: Prisma.TicketWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.category) where.category = query.category;
    if (query.q) {
      where.OR = [
        { subject: { contains: query.q } },
        { createdByLabel: { contains: query.q } },
      ];
    }

    const [rows, total, statusCounts] = await Promise.all([
      this.prisma.ticket.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
          _count: { select: { messages: true } },
        },
      }),
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const serverIds = [...new Set(rows.map((row) => row.serverId).filter((id): id is string => Boolean(id)))];
    const servers = serverIds.length
      ? await this.prisma.gameServer.findMany({ where: { id: { in: serverIds } }, select: { id: true, name: true } })
      : [];
    const serverNames = new Map(servers.map((server) => [server.id, server.name]));

    return {
      total,
      page,
      pageSize,
      tickets: rows.map((ticket) => ({
        ...this.ticketView(ticket),
        serverName: ticket.serverId ? serverNames.get(ticket.serverId) ?? 'Serveur supprime' : null,
        lastMessage: ticket.messages[0]?.body ?? null,
        messageCount: ticket._count.messages,
      })),
      stats: {
        total: statusCounts.reduce((sum, entry) => sum + entry._count._all, 0),
        open: statusCounts.find((entry) => entry.status === 'OPEN')?._count._all ?? 0,
        inProgress: statusCounts.find((entry) => entry.status === 'IN_PROGRESS')?._count._all ?? 0,
        waiting: statusCounts.find((entry) => entry.status === 'WAITING')?._count._all ?? 0,
        resolved: statusCounts.find((entry) => entry.status === 'RESOLVED')?._count._all ?? 0,
      },
    };
  }

  async ticket(id: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!ticket) throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Ticket introuvable.' });

    const [server, player, assignee] = await Promise.all([
      ticket.serverId
        ? this.prisma.gameServer.findUnique({ where: { id: ticket.serverId }, select: { id: true, name: true } })
        : null,
      ticket.playerId
        ? this.prisma.player.findUnique({ where: { id: ticket.playerId }, select: { id: true, steamId: true, name: true } })
        : null,
      ticket.assignedToId
        ? this.prisma.user.findUnique({ where: { id: ticket.assignedToId }, select: { id: true, displayName: true } })
        : null,
    ]);

    return {
      ticket: {
        ...this.ticketView(ticket),
        serverName: server?.name ?? null,
        player,
        assignee: assignee ? { id: assignee.id, displayName: assignee.displayName } : null,
        messages: ticket.messages.map((message) => ({
          id: message.id,
          authorId: message.authorId,
          authorLabel: message.authorLabel,
          body: message.body,
          internal: message.internal,
          createdAt: message.createdAt.toISOString(),
        })),
      },
    };
  }

  async createTicket(dto: CreateTicketDto, actor: AuthUser) {
    if (dto.serverId) {
      const server = await this.prisma.gameServer.findUnique({ where: { id: dto.serverId }, select: { id: true } });
      if (!server) throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    }
    if (dto.playerId) {
      const player = await this.prisma.player.findUnique({ where: { id: dto.playerId }, select: { id: true } });
      if (!player) throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Joueur introuvable.' });
    }

    const ticket = await this.prisma.ticket.create({
      data: {
        subject: dto.subject.trim(),
        category: dto.category,
        priority: dto.priority ?? 'NORMAL',
        playerId: dto.playerId ?? null,
        serverId: dto.serverId ?? null,
        createdById: actor.id,
        createdByLabel: actor.displayName || actor.email,
        ...(dto.body?.trim()
          ? {
              messages: {
                create: {
                  authorId: actor.id,
                  authorLabel: actor.displayName || actor.email,
                  body: dto.body.trim(),
                  internal: false,
                },
              },
            }
          : {}),
      },
      include: { messages: true },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'ticket.created',
      targetType: 'ticket',
      targetId: ticket.id,
      metadata: { number: ticket.number, category: ticket.category, priority: ticket.priority },
    });
    await this.notifications.notifyPermission('tickets.view', {
      level: ticket.priority === 'URGENT' ? 'CRITICAL' : 'INFO',
      title: `Nouveau ticket #${ticket.number}`,
      body: ticket.subject,
      link: '/modules/tickets',
    });

    return { ticket: { ...this.ticketView(ticket), messageCount: ticket.messages.length } };
  }

  async updateTicket(id: string, dto: UpdateTicketDto, actor: AuthUser) {
    const current = await this.prisma.ticket.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Ticket introuvable.' });

    const closed = dto.status ? dto.status === 'CLOSED' || dto.status === 'RESOLVED' : undefined;
    const ticket = await this.prisma.ticket.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.priority ? { priority: dto.priority } : {}),
        ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId || null } : {}),
        ...(closed === true ? { closedAt: new Date() } : {}),
        ...(closed === false ? { closedAt: null } : {}),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'ticket.updated',
      targetType: 'ticket',
      targetId: id,
      metadata: { from: current.status, to: ticket.status, priority: dto.priority ?? null },
    });
    return { ticket: this.ticketView(ticket) };
  }

  async addTicketMessage(id: string, dto: CreateTicketMessageDto, actor: AuthUser) {
    const ticket = await this.prisma.ticket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Ticket introuvable.' });

    const message = await this.prisma.ticketMessage.create({
      data: {
        ticketId: id,
        authorId: actor.id,
        authorLabel: actor.displayName || actor.email,
        body: dto.body.trim(),
        internal: dto.internal ?? false,
      },
    });
    if (ticket.status === 'OPEN' || ticket.status === 'WAITING') {
      await this.prisma.ticket.update({ where: { id }, data: { status: 'IN_PROGRESS' } });
    }

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: dto.internal ? 'ticket.internal_note' : 'ticket.replied',
      targetType: 'ticket',
      targetId: id,
      metadata: { messageId: message.id },
    });

    return {
      message: {
        id: message.id,
        authorId: message.authorId,
        authorLabel: message.authorLabel,
        body: message.body,
        internal: message.internal,
        createdAt: message.createdAt.toISOString(),
      },
    };
  }

  // ----------------------------------------------------------- investigations

  async cases(query: CaseListQueryDto, actor: AuthUser) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(query.pageSize ?? 30, 1), 100);
    const where: Prisma.InvestigationCaseWhereInput = { ...this.caseScope(actor) };
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.q) {
      where.OR = [
        { title: { contains: query.q } },
        { reference: { contains: query.q } },
        { summary: { contains: query.q } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.investigationCase.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          entries: { orderBy: { createdAt: 'desc' }, take: 1 },
          _count: { select: { entries: true } },
        },
      }),
      this.prisma.investigationCase.count({ where }),
    ]);

    return {
      total,
      page,
      pageSize,
      cases: rows.map((entry) => ({
        ...this.caseView(entry),
        entryCount: entry._count.entries,
        lastEntry: entry.entries[0]?.body ?? null,
        lastEntryAt: entry.entries[0]?.createdAt.toISOString() ?? null,
      })),
    };
  }

  async case(id: string, actor: AuthUser) {
    const entry = await this.prisma.investigationCase.findFirst({
      where: { id, ...this.caseScope(actor) },
      include: { entries: { orderBy: { createdAt: 'asc' } }, access: true },
    });
    if (!entry) throw new NotFoundException({ code: 'CASE_NOT_FOUND', message: "Dossier d'investigation introuvable ou non autorise." });

    const userIds = [
      ...new Set(
        [entry.createdById, entry.assignedToId, ...entry.entries.map((item) => item.authorId)].filter(
          (value): value is string => Boolean(value),
        ),
      ),
    ];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, displayName: true, email: true },
        })
      : [];
    const userNames = new Map(users.map((user) => [user.id, user.displayName || user.email]));

    return {
      case: {
        ...this.caseView(entry),
        createdBy: entry.createdById ? userNames.get(entry.createdById) ?? null : null,
        assignedTo: entry.assignedToId ? userNames.get(entry.assignedToId) ?? null : null,
        entries: entry.entries.map((item) => ({
          id: item.id,
          kind: item.kind,
          body: item.body,
          url: item.url,
          internal: item.internal,
          authorId: item.authorId,
          author: item.authorId ? userNames.get(item.authorId) ?? null : null,
          createdAt: item.createdAt.toISOString(),
        })),
      },
    };
  }

  async createCase(dto: CreateCaseDto, actor: AuthUser) {
    const reference = await this.uniqueCaseReference();
    const entry = await this.prisma.investigationCase.create({
      data: {
        reference,
        title: dto.title.trim(),
        summary: dto.summary.trim(),
        priority: dto.priority ?? 'NORMAL',
        createdById: actor.id,
        assignedToId: dto.assignedToId ?? actor.id,
        entries: {
          create: {
            kind: 'NOTE',
            authorId: actor.id,
            body: dto.summary.trim(),
          },
        },
      },
    });

    if (entry.assignedToId && entry.assignedToId !== actor.id) {
      await this.prisma.caseAccess
        .upsert({
          where: { caseId_userId: { caseId: entry.id, userId: entry.assignedToId } },
          create: { caseId: entry.id, userId: entry.assignedToId, level: 'EDIT' },
          update: { level: 'EDIT' },
        })
        .catch(() => undefined);
      await this.notifications.notify({
        userIds: [entry.assignedToId],
        level: 'INFO',
        title: `Dossier ${reference} assigne`,
        body: entry.title,
        link: '/modules/investigations',
      });
    }

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'investigation.created',
      targetType: 'investigation',
      targetId: entry.id,
      metadata: { reference, priority: entry.priority },
    });
    return { case: this.caseView(entry) };
  }

  async updateCase(id: string, dto: UpdateCaseDto, actor: AuthUser) {
    const current = await this.assertCaseAccess(id, actor, true);
    const nextStatus = dto.status ?? current.status;
    const entry = await this.prisma.investigationCase.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.priority ? { priority: dto.priority } : {}),
        ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId || null } : {}),
        ...(dto.status && ['RESOLVED', 'ARCHIVED'].includes(nextStatus) ? { closedAt: new Date() } : {}),
        ...(dto.status && ['OPEN', 'IN_PROGRESS', 'WAITING'].includes(nextStatus) ? { closedAt: null } : {}),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'investigation.updated',
      targetType: 'investigation',
      targetId: id,
      metadata: { from: current.status, to: entry.status, priority: dto.priority ?? null },
    });
    return { case: this.caseView(entry) };
  }

  async addCaseEntry(id: string, dto: CreateCaseEntryDto, actor: AuthUser) {
    await this.assertCaseAccess(id, actor, true);

    const entry = await this.prisma.caseEntry.create({
      data: {
        caseId: id,
        kind: dto.kind,
        authorId: actor.id,
        body: dto.body.trim(),
        url: dto.url?.trim() || null,
        internal: dto.internal ?? true,
      },
    });
    await this.prisma.investigationCase.update({ where: { id }, data: { updatedAt: new Date() } });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'investigation.entry_created',
      targetType: 'investigation',
      targetId: id,
      metadata: { kind: entry.kind, entryId: entry.id },
    });
    return {
      entry: {
        id: entry.id,
        kind: entry.kind,
        body: entry.body,
        url: entry.url,
        internal: entry.internal,
        authorId: entry.authorId,
        author: actor.displayName || actor.email,
        createdAt: entry.createdAt.toISOString(),
      },
    };
  }

  async caseAccessList(id: string, actor: AuthUser) {
    await this.assertCaseAccess(id, actor, false);
    const dossier = await this.prisma.investigationCase.findUnique({
      where: { id },
      select: {
        createdById: true,
        assignedToId: true,
        access: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!dossier) throw new NotFoundException({ code: 'CASE_NOT_FOUND', message: 'Dossier introuvable.' });

    const userIds = [
      ...new Set(
        [dossier.createdById, dossier.assignedToId, ...dossier.access.map((entry) => entry.userId)].filter(
          (value): value is string => Boolean(value),
        ),
      ),
    ];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, displayName: true, email: true, status: true },
        })
      : [];
    const names = new Map(users.map((user) => [user.id, user]));
    const access = new Map<string, { userId: string; label: string; email: string; level: string; source: string }>();
    if (dossier.createdById) {
      const user = names.get(dossier.createdById);
      access.set(dossier.createdById, {
        userId: dossier.createdById,
        label: user?.displayName || user?.email || 'Createur',
        email: user?.email ?? '',
        level: 'EDIT',
        source: 'CREATOR',
      });
    }
    if (dossier.assignedToId) {
      const user = names.get(dossier.assignedToId);
      access.set(dossier.assignedToId, {
        userId: dossier.assignedToId,
        label: user?.displayName || user?.email || 'Responsable',
        email: user?.email ?? '',
        level: 'EDIT',
        source: 'ASSIGNEE',
      });
    }
    for (const grant of dossier.access) {
      if (access.has(grant.userId)) continue;
      const user = names.get(grant.userId);
      access.set(grant.userId, {
        userId: grant.userId,
        label: user?.displayName || user?.email || grant.userId,
        email: user?.email ?? '',
        level: grant.level,
        source: 'GRANT',
      });
    }

    const candidates = await this.prisma.user.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { displayName: 'asc' },
      take: 200,
      select: { id: true, displayName: true, email: true },
    });

    return {
      access: [...access.values()],
      users: candidates.map((user) => ({
        id: user.id,
        label: user.displayName || user.email,
        email: user.email,
      })),
    };
  }

  async grantCaseAccess(id: string, dto: GrantCaseAccessDto, actor: AuthUser) {
    await this.assertCaseAccess(id, actor, true);
    const user = await this.prisma.user.findUnique({
      where: { id: dto.userId },
      select: { id: true, displayName: true, email: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Compte actif introuvable.' });
    }
    const level = dto.level === 'EDIT' ? 'EDIT' : 'VIEW';
    await this.prisma.caseAccess.upsert({
      where: { caseId_userId: { caseId: id, userId: user.id } },
      create: { caseId: id, userId: user.id, level },
      update: { level },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'investigation.access_granted',
      targetType: 'investigation',
      targetId: id,
      metadata: { userId: user.id, level },
    });
    await this.notifications.notify({
      userIds: [user.id],
      level: 'INFO',
      title: 'Acces a un dossier d investigation',
      body: `Vous disposez desormais d un acces ${level} a un dossier.`,
      link: '/modules/investigations',
    });
    return { success: true, userId: user.id, level };
  }

  async revokeCaseAccess(id: string, userId: string, actor: AuthUser) {
    const dossier = await this.assertCaseAccess(id, actor, true);
    if (dossier.createdById === userId || dossier.assignedToId === userId) {
      throw new BadRequestException({
        code: 'CASE_ACCESS_PROTECTED',
        message: 'Le createur et le responsable conservent toujours acces au dossier.',
      });
    }
    await this.prisma.caseAccess.deleteMany({ where: { caseId: id, userId } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'investigation.access_revoked',
      targetType: 'investigation',
      targetId: id,
      metadata: { userId },
    });
    return { success: true };
  }

  async exportCasePdf(id: string, actor: AuthUser) {
    const dossier = await this.assertCaseAccess(id, actor, false);
    const full = await this.prisma.investigationCase.findUnique({
      where: { id },
      include: { entries: { orderBy: { createdAt: 'asc' } } },
    });
    if (!full) throw new NotFoundException({ code: 'CASE_NOT_FOUND', message: 'Dossier introuvable.' });

    const authorIds = [...new Set(full.entries.map((entry) => entry.authorId).filter((value): value is string => Boolean(value)))];
    const authors = authorIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, displayName: true, email: true } })
      : [];
    const authorNames = new Map(authors.map((user) => [user.id, user.displayName || user.email]));

    const timeline: string[] = [];
    for (const entry of full.entries) {
      timeline.push(
        `[${entry.createdAt.toISOString().slice(0, 16).replace('T', ' ')}] ${entry.kind} — ${
          entry.authorId ? authorNames.get(entry.authorId) ?? 'staff' : 'systeme'
        }${entry.internal ? ' (note interne)' : ''}`,
      );
      timeline.push(...entry.body.split(/\r?\n/));
      if (entry.url) timeline.push(`Piece jointe : ${entry.url}`);
      timeline.push('');
    }

    const pdf = createPdf(`Dossier ${full.reference}`, full.title, [
      {
        heading: 'Informations',
        lines: [
          `Statut : ${full.status}`,
          `Priorite : ${full.priority}`,
          `Cree le : ${full.createdAt.toISOString().slice(0, 16).replace('T', ' ')}`,
          `Mis a jour : ${full.updatedAt.toISOString().slice(0, 16).replace('T', ' ')}`,
          ...(full.closedAt ? [`Clos le : ${full.closedAt.toISOString().slice(0, 16).replace('T', ' ')}`] : []),
        ],
      },
      { heading: 'Resume', lines: [full.summary] },
      { heading: `Chronologie (${full.entries.length} entree(s))`, lines: timeline.length ? timeline : ['Aucune entree.'] },
      {
        heading: 'Mentions',
        lines: [
          `Export demande par ${actor.displayName || actor.email} le ${new Date().toISOString().slice(0, 16).replace('T', ' ')}.`,
          'Document interne REDCORE — diffusion restreinte aux personnes autorisees.',
        ],
      },
    ]);

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'investigation.exported_pdf',
      targetType: 'investigation',
      targetId: id,
      metadata: { reference: full.reference, entries: full.entries.length },
    });

    return {
      buffer: pdf,
      filename: `${full.reference}.pdf`,
    };
  }

  // ---------------------------------------------------------------- economy

  async economy(query: EconomyListQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(query.pageSize ?? 50, 1), 100);
    const hours = Math.min(Math.max(query.hours ?? 24, 1), 720);
    const since = new Date(Date.now() - hours * 3_600_000);
    const where: Prisma.EconomyTransactionWhereInput = { occurredAt: { gte: since } };
    if (query.kind) where.kind = query.kind;
    if (query.steamId) where.steamId = query.steamId;
    if (query.q) where.OR = [{ playerName: { contains: query.q } }, { reason: { contains: query.q } }];

    const [rows, total, windowRows] = await Promise.all([
      this.prisma.economyTransaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.economyTransaction.count({ where }),
      this.prisma.economyTransaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        take: 10_000,
        select: {
          amount: true,
          kind: true,
          steamId: true,
          playerName: true,
          balanceAfter: true,
          occurredAt: true,
          reason: true,
        },
      }),
    ]);

    let inflow = 0;
    let outflow = 0;
    const byKind = new Map<string, { amount: number; count: number }>();
    const byPlayer = new Map<string, { steamId: string; playerName: string; amount: number; count: number }>();
    for (const row of windowRows) {
      if (row.amount >= 0) inflow += row.amount;
      else outflow += Math.abs(row.amount);
      const kind = byKind.get(row.kind) ?? { amount: 0, count: 0 };
      kind.amount += row.amount;
      kind.count += 1;
      byKind.set(row.kind, kind);
      const player = byPlayer.get(row.steamId) ?? {
        steamId: row.steamId,
        playerName: row.playerName,
        amount: 0,
        count: 0,
      };
      player.amount += row.amount;
      player.count += 1;
      byPlayer.set(row.steamId, player);
    }

    const balances = new Map<string, { steamId: string; playerName: string; balance: number }>();
    for (const row of windowRows) {
      if (balances.has(row.steamId) || row.balanceAfter === null) continue;
      balances.set(row.steamId, {
        steamId: row.steamId,
        playerName: row.playerName,
        balance: row.balanceAfter,
      });
    }

    const wealthClasses = [
      { key: 'DEBT', label: 'Dette', min: Number.NEGATIVE_INFINITY, max: 0 },
      { key: 'LOW', label: '0 - 1 000 $', min: 0, max: 1_000 },
      { key: 'MID', label: '1 000 - 10 000 $', min: 1_000, max: 10_000 },
      { key: 'HIGH', label: '10 000 - 100 000 $', min: 10_000, max: 100_000 },
      { key: 'ELITE', label: '100 000 $ et plus', min: 100_000, max: Number.POSITIVE_INFINITY },
    ].map((definition) => ({ ...definition, players: 0, total: 0 }));
    for (const entry of balances.values()) {
      const bucket = wealthClasses.find((definition) =>
        definition.key === 'DEBT' ? entry.balance < 0 : entry.balance >= definition.min && entry.balance < definition.max,
      );
      if (!bucket) continue;
      bucket.players += 1;
      bucket.total += entry.balance;
    }

    const anomalies: Array<{
      type: string;
      severity: 'warning' | 'critical';
      steamId: string;
      playerName: string;
      amount: number;
      reason: string | null;
      occurredAt: string;
    }> = [];
    const bursts = new Map<string, { steamId: string; playerName: string; count: number; amount: number; at: Date }>();
    for (const row of windowRows) {
      const at = row.occurredAt.toISOString();
      if (Math.abs(row.amount) >= 50_000) {
        anomalies.push({
          type: 'LARGE_TRANSACTION',
          severity: Math.abs(row.amount) >= 250_000 ? 'critical' : 'warning',
          steamId: row.steamId,
          playerName: row.playerName,
          amount: row.amount,
          reason: row.reason,
          occurredAt: at,
        });
      } else if (row.kind === 'OBSERVED' && !row.reason && Math.abs(row.amount) >= 10_000) {
        anomalies.push({
          type: 'UNEXPLAINED',
          severity: 'warning',
          steamId: row.steamId,
          playerName: row.playerName,
          amount: row.amount,
          reason: null,
          occurredAt: at,
        });
      }
      if (row.balanceAfter !== null && row.balanceAfter < 0) {
        anomalies.push({
          type: 'NEGATIVE_BALANCE',
          severity: 'critical',
          steamId: row.steamId,
          playerName: row.playerName,
          amount: row.balanceAfter,
          reason: row.reason,
          occurredAt: at,
        });
      }
      const bucketKey = `${row.steamId}:${Math.floor(row.occurredAt.getTime() / 600_000)}`;
      const burst = bursts.get(bucketKey) ?? {
        steamId: row.steamId,
        playerName: row.playerName,
        count: 0,
        amount: 0,
        at: row.occurredAt,
      };
      burst.count += 1;
      burst.amount += row.amount;
      bursts.set(bucketKey, burst);
    }
    for (const burst of bursts.values()) {
      if (burst.count < 6) continue;
      anomalies.push({
        type: 'BURST',
        severity: 'warning',
        steamId: burst.steamId,
        playerName: burst.playerName,
        amount: burst.amount,
        reason: `${burst.count} transactions en moins de 10 minutes.`,
        occurredAt: burst.at.toISOString(),
      });
    }

    const serverIds = [...new Set(rows.map((row) => row.serverId))];
    const servers = serverIds.length
      ? await this.prisma.gameServer.findMany({ where: { id: { in: serverIds } }, select: { id: true, name: true } })
      : [];
    const names = new Map(servers.map((server) => [server.id, server.name]));

    return {
      total,
      page,
      pageSize,
      hours,
      transactions: rows.map((row) => ({
        id: row.id,
        serverId: row.serverId,
        serverName: names.get(row.serverId) ?? 'Serveur supprime',
        steamId: row.steamId,
        playerName: row.playerName,
        amount: row.amount,
        balanceAfter: row.balanceAfter,
        kind: row.kind,
        reason: row.reason,
        occurredAt: row.occurredAt.toISOString(),
      })),
      summary: {
        transactions: total,
        inflow,
        outflow,
        net: inflow - outflow,
        byKind: [...byKind.entries()]
          .map(([kind, value]) => ({ kind, amount: value.amount, count: value.count }))
          .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)),
        topPlayers: [...byPlayer.values()].sort((a, b) => b.amount - a.amount).slice(0, 8),
        sampled: windowRows.length,
        corrections: windowRows.filter((row) => row.kind === 'CORRECTION').length,
        trackedBalances: balances.size,
        wealth: wealthClasses.map((definition) => ({
          key: definition.key,
          label: definition.label,
          players: definition.players,
          total: definition.total,
        })),
        anomalies: anomalies.slice(0, 40),
      },
    };
  }

  /**
   * Correction comptable controlee : elle cree une ecriture signee de type
   * CORRECTION dans le grand livre REDCORE. Elle ne modifie pas la monnaie en
   * jeu tant que l'agent n'a pas applique une commande dediee.
   */
  async correctEconomy(dto: EconomyCorrectionDto, actor: AuthUser) {
    if (dto.amount === 0) {
      throw new BadRequestException({ code: 'ECONOMY_AMOUNT_ZERO', message: 'Le montant de la correction ne peut pas etre nul.' });
    }
    if (dto.serverId) {
      const server = await this.prisma.gameServer.findUnique({ where: { id: dto.serverId }, select: { id: true } });
      if (!server) throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    }
    const latest = await this.prisma.economyTransaction.findFirst({
      where: { steamId: dto.steamId },
      orderBy: { occurredAt: 'desc' },
      select: { serverId: true, playerName: true, balanceAfter: true },
    });
    const player = dto.playerName?.trim()
      ? null
      : await this.prisma.player.findUnique({ where: { steamId: dto.steamId }, select: { name: true } });
    const serverId = dto.serverId ?? latest?.serverId ?? 'network';
    const playerName = dto.playerName?.trim() || latest?.playerName || player?.name || dto.steamId;

    const transaction = await this.prisma.economyTransaction.create({
      data: {
        serverId,
        steamId: dto.steamId,
        playerName: playerName.slice(0, 120),
        amount: dto.amount,
        balanceAfter:
          latest?.balanceAfter === null || latest?.balanceAfter === undefined
            ? null
            : latest.balanceAfter + dto.amount,
        kind: 'CORRECTION',
        reason: dto.reason.trim().slice(0, 500),
        externalId: `corr-${randomBytes(8).toString('hex')}`,
        occurredAt: new Date(),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'economy.corrected',
      targetType: 'economy_transaction',
      targetId: transaction.id,
      metadata: { steamId: dto.steamId, amount: dto.amount, serverId, reason: dto.reason },
    });

    return {
      transaction: {
        id: transaction.id,
        steamId: transaction.steamId,
        playerName: transaction.playerName,
        amount: transaction.amount,
        balanceAfter: transaction.balanceAfter,
        kind: transaction.kind,
        reason: transaction.reason,
        occurredAt: transaction.occurredAt.toISOString(),
      },
      note: 'Ecriture comptable enregistree. La monnaie en jeu n est modifiee que par une action agent dediee.',
    };
  }

  async ingestEconomy(serverId: string, dto: AgentEconomyDto) {
    if (dto.transactions.length === 0) return { ok: true, stored: 0 };
    const sanitized = dto.transactions.map((entry) => {
      const occurredAt = entry.occurredAt ? new Date(entry.occurredAt) : new Date();
      return {
        serverId,
        steamId: entry.steamId,
        playerName: entry.playerName.slice(0, 120),
        amount: Math.trunc(entry.amount),
        balanceAfter: entry.balanceAfter === undefined ? null : Math.trunc(entry.balanceAfter),
        kind: (entry.kind ?? 'OBSERVED').toUpperCase().slice(0, 40),
        reason: entry.reason?.slice(0, 500) ?? null,
        externalId: entry.externalId?.slice(0, 120) ?? null,
        occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
      };
    });
    const result = await this.prisma.economyTransaction.createMany({
      data: sanitized,
      skipDuplicates: true,
    });
    return { ok: true, stored: result.count };
  }

  // ---------------------------------------------------------------- darkrp

  async darkrpJobs(query: DarkrpJobListQueryDto) {
    const where: Prisma.DarkrpJobWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.q) {
      where.OR = [{ name: { contains: query.q } }, { key: { contains: query.q } }, { category: { contains: query.q } }];
    }
    const jobs = await this.prisma.darkrpJob.findMany({ where, orderBy: [{ status: 'asc' }, { name: 'asc' }] });
    return {
      jobs: jobs.map((job) => ({
        ...job,
        weapons: Array.isArray(job.weapons) ? job.weapons : [],
        commands: Array.isArray(job.commands) ? job.commands : [],
        createdAt: job.createdAt.toISOString(),
        updatedAt: job.updatedAt.toISOString(),
      })),
      stats: {
        total: jobs.length,
        live: jobs.filter((job) => job.status === 'LIVE').length,
        draft: jobs.filter((job) => job.status === 'DRAFT').length,
        review: jobs.filter((job) => job.status === 'PENDING_REVIEW').length,
        archived: jobs.filter((job) => job.status === 'ARCHIVED').length,
      },
    };
  }

  async createDarkrpJob(dto: CreateDarkrpJobDto, actor: AuthUser) {
    const key = dto.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(key)) {
      throw new BadRequestException({
        code: 'DARKRP_KEY_INVALID',
        message: 'La cle doit commencer par une lettre et ne contenir que a-z, 0-9 et _.',
      });
    }
    const existing = await this.prisma.darkrpJob.findUnique({ where: { key }, select: { id: true } });
    if (existing) throw new ConflictException({ code: 'DARKRP_KEY_EXISTS', message: 'Cette cle de metier existe deja.' });

    const job = await this.prisma.darkrpJob.create({
      data: {
        key,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        category: dto.category?.trim() || null,
        salary: dto.salary ?? 0,
        maxPlayers: dto.maxPlayers ?? 0,
        model: dto.model?.trim() || null,
        color: dto.color?.trim() || null,
        weapons: dto.weapons ?? undefined,
        commands: dto.commands ?? undefined,
        status: 'DRAFT',
        serverId: dto.serverId ?? null,
        createdById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'darkrp.job_created',
      targetType: 'darkrp_job',
      targetId: job.id,
      metadata: { key, salary: job.salary, maxPlayers: job.maxPlayers },
    });
    return { job: { ...job, weapons: job.weapons ?? [], commands: job.commands ?? [] } };
  }

  async updateDarkrpJob(id: string, dto: UpdateDarkrpJobDto, actor: AuthUser) {
    const current = await this.prisma.darkrpJob.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'DARKRP_JOB_NOT_FOUND', message: 'Metier introuvable.' });

    const job = await this.prisma.darkrpJob.update({
      where: { id },
      data: {
        ...(dto.key ? { key: dto.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') } : {}),
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.category !== undefined ? { category: dto.category?.trim() || null } : {}),
        ...(dto.salary !== undefined ? { salary: dto.salary } : {}),
        ...(dto.maxPlayers !== undefined ? { maxPlayers: dto.maxPlayers } : {}),
        ...(dto.model !== undefined ? { model: dto.model?.trim() || null } : {}),
        ...(dto.color !== undefined ? { color: dto.color?.trim() || null } : {}),
        ...(dto.weapons !== undefined ? { weapons: dto.weapons } : {}),
        ...(dto.commands !== undefined ? { commands: dto.commands } : {}),
        ...(dto.serverId !== undefined ? { serverId: dto.serverId || null } : {}),
        version: { increment: 1 },
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'darkrp.job_updated',
      targetType: 'darkrp_job',
      targetId: id,
      metadata: { key: job.key, version: job.version },
    });
    return { job: { ...job, weapons: job.weapons ?? [], commands: job.commands ?? [] } };
  }

  async deployDarkrpJobs(dto: DeployDarkrpDto, actor: AuthUser) {
    const server = await this.prisma.gameServer.findUnique({
      where: { id: dto.serverId },
      select: { id: true, name: true, environment: true },
    });
    if (!server) throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    if (!this.liveState.isAgentOnline(server.id)) {
      throw new ConflictException({
        code: 'DARKRP_AGENT_OFFLINE',
        message: "L'agent du serveur cible est hors ligne : deploiement impossible.",
      });
    }

    const jobs = await this.prisma.darkrpJob.findMany({
      where: dto.jobIds?.length
        ? { id: { in: dto.jobIds } }
        : { status: 'LIVE', OR: [{ serverId: server.id }, { serverId: null }] },
      orderBy: { name: 'asc' },
    });
    if (jobs.length === 0) {
      throw new BadRequestException({
        code: 'DARKRP_NO_JOBS',
        message: 'Aucun metier publie a deployer. Passez les metiers en statut LIVE.',
      });
    }

    const code = this.buildDarkrpLua(jobs, server.name);
    if (code.length > 180_000) {
      throw new BadRequestException({
        code: 'DARKRP_CONFIG_TOO_LARGE',
        message: 'La configuration generee depasse la limite agent de 180 000 caracteres.',
      });
    }
    const version = `darkrp-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;
    const command = await this.prisma.agentCommand.create({
      data: {
        serverId: server.id,
        type: 'LUA',
        payload: {
          code,
          kind: 'darkrp-config',
          version,
          jobs: jobs.map((job) => job.key),
        },
        requestedById: actor.id,
      },
    });
    const deployment = await this.prisma.deployment.create({
      data: {
        serverId: server.id,
        environment: server.environment,
        version,
        status: 'DEPLOYING',
        notes: `Synchronisation DarkRP de ${jobs.length} metier(s).`,
        artifactRef: 'darkrp:jobs',
        commandId: command.id,
        createdById: actor.id,
        approvedById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'darkrp.deployed',
      targetType: 'deployment',
      targetId: deployment.id,
      metadata: { serverId: server.id, jobs: jobs.length, commandId: command.id, version },
    });

    return {
      deployment: {
        id: deployment.id,
        version: deployment.version,
        status: deployment.status,
        serverId: deployment.serverId,
        commandId: command.id,
      },
      jobs: jobs.length,
      note: "L'agent applique la configuration si redcore_allow_lua est active. Le resultat reel remonte dans Deploiements.",
    };
  }

  async setDarkrpJobStatus(id: string, status: 'DRAFT' | 'PENDING_REVIEW' | 'LIVE' | 'ARCHIVED', actor: AuthUser) {
    const current = await this.prisma.darkrpJob.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'DARKRP_JOB_NOT_FOUND', message: 'Metier introuvable.' });
    const job = await this.prisma.darkrpJob.update({ where: { id }, data: { status } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'darkrp.job_status',
      targetType: 'darkrp_job',
      targetId: id,
      metadata: { from: current.status, to: status },
    });
    return { job: { ...job, weapons: job.weapons ?? [], commands: job.commands ?? [] } };
  }

  // ---------------------------------------------------------------- addons

  async addons(q?: string) {
    const where: Prisma.ServerAddonWhereInput = q
      ? { OR: [{ name: { contains: q } }, { workshopId: { contains: q } }] }
      : {};
    const addons = await this.prisma.serverAddon.findMany({
      where,
      orderBy: [{ detectedAt: 'desc' }, { name: 'asc' }],
      take: 1000,
      include: { server: { select: { id: true, name: true, environment: true } } },
    });

    const byName = new Map<string, typeof addons>();
    const byWorkshop = new Map<string, typeof addons>();
    for (const addon of addons) {
      const nameKey = addon.name.trim().toLowerCase();
      const sameName = byName.get(nameKey);
      if (sameName) sameName.push(addon);
      else byName.set(nameKey, [addon]);
      if (addon.workshopId) {
        const sameWorkshop = byWorkshop.get(addon.workshopId);
        if (sameWorkshop) sameWorkshop.push(addon);
        else byWorkshop.set(addon.workshopId, [addon]);
      }
    }

    const conflicts: Array<{
      key: string;
      type: 'WORKSHOP_MISMATCH' | 'VERSION_MISMATCH';
      label: string;
      detail: string;
      entries: Array<{ server: string; version: string | null; workshopId: string | null }>;
    }> = [];
    for (const [name, entries] of byName) {
      if (entries.length < 2) continue;
      const workshops = new Set(entries.map((entry) => entry.workshopId ?? 'aucun'));
      if (workshops.size < 2) continue;
      conflicts.push({
        key: `name:${name}`,
        type: 'WORKSHOP_MISMATCH',
        label: entries[0].name,
        detail: 'Le meme addon porte des identifiants Workshop differents selon les serveurs.',
        entries: entries.map((entry) => ({
          server: entry.server.name,
          version: entry.version,
          workshopId: entry.workshopId,
        })),
      });
    }
    for (const [workshopId, entries] of byWorkshop) {
      if (entries.length < 2) continue;
      const versions = new Set(entries.map((entry) => entry.version ?? 'inconnue'));
      if (versions.size < 2) continue;
      conflicts.push({
        key: `workshop:${workshopId}`,
        type: 'VERSION_MISMATCH',
        label: entries[0].name,
        detail: 'Le meme atelier Workshop est charge dans des versions differentes.',
        entries: entries.map((entry) => ({
          server: entry.server.name,
          version: entry.version,
          workshopId: entry.workshopId,
        })),
      });
    }

    return {
      addons: addons.map((addon) => ({
        id: addon.id,
        name: addon.name,
        version: addon.version,
        workshopId: addon.workshopId,
        enabled: addon.enabled,
        detectedAt: addon.detectedAt.toISOString(),
        server: addon.server,
      })),
      conflicts: conflicts.slice(0, 100),
      stats: {
        total: addons.length,
        withWorkshop: addons.filter((addon) => Boolean(addon.workshopId)).length,
        servers: new Set(addons.map((addon) => addon.serverId)).size,
        conflicts: conflicts.length,
      },
    };
  }

  async scanAddonFiles(dto: AddonScanDto, actor: AuthUser) {
    const server = await this.prisma.gameServer.findUnique({
      where: { id: dto.serverId },
      select: { id: true, name: true },
    });
    if (!server) throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    if (!this.liveState.isAgentOnline(server.id)) {
      throw new ConflictException({
        code: 'ADDON_AGENT_OFFLINE',
        message: "L'agent du serveur est hors ligne : exploration impossible.",
      });
    }
    const command = await this.prisma.agentCommand.create({
      data: {
        serverId: server.id,
        type: 'FILES',
        payload: { path: 'addons' },
        requestedById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'addons.scan_requested',
      targetType: 'server',
      targetId: server.id,
      metadata: { commandId: command.id },
    });
    return { commandId: command.id, serverId: server.id, status: 'PENDING' };
  }

  async addonFiles(serverId: string) {
    if (!serverId) throw new BadRequestException({ code: 'SERVER_REQUIRED', message: 'Serveur requis.' });
    const command = await this.prisma.agentCommand.findFirst({
      where: { serverId, type: 'FILES' },
      orderBy: { createdAt: 'desc' },
    });
    return {
      scan: command
        ? {
            id: command.id,
            status: command.status,
            output: command.output,
            error: command.error,
            createdAt: command.createdAt.toISOString(),
            completedAt: command.completedAt?.toISOString() ?? null,
          }
        : null,
    };
  }

  // ---------------------------------------------------------------- studio

  async snippets(query: SnippetListQueryDto) {
    const where: Prisma.LuaSnippetWhereInput = query.q
      ? { OR: [{ name: { contains: query.q } }, { description: { contains: query.q } }] }
      : {};
    const snippets = await this.prisma.luaSnippet.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        name: true,
        description: true,
        version: true,
        analysis: true,
        createdByLabel: true,
        createdAt: true,
        updatedAt: true,
        content: true,
      },
    });
    return {
      snippets: snippets.map((snippet) => ({
        ...snippet,
        createdAt: snippet.createdAt.toISOString(),
        updatedAt: snippet.updatedAt.toISOString(),
        size: snippet.content.length,
        lines: snippet.content.split(/\r?\n/).length,
      })),
      stats: {
        total: snippets.length,
        flagged: snippets.filter((snippet) => this.analysisFindingCount(snippet.analysis) > 0).length,
      },
    };
  }

  async createSnippet(dto: CreateSnippetDto, actor: AuthUser) {
    const analysis = this.analyzeLua(dto.content);
    const snippet = await this.prisma.luaSnippet.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        content: dto.content,
        analysis: analysis as unknown as Prisma.InputJsonValue,
        createdById: actor.id,
        createdByLabel: actor.displayName || actor.email,
        updatedById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'studio.snippet_created',
      targetType: 'lua_snippet',
      targetId: snippet.id,
      metadata: { name: snippet.name, findings: analysis.findings.length },
    });
    return { snippet: this.snippetView(snippet) };
  }

  async updateSnippet(id: string, dto: UpdateSnippetDto, actor: AuthUser) {
    const current = await this.prisma.luaSnippet.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'SNIPPET_NOT_FOUND', message: 'Extrait Lua introuvable.' });
    const content = dto.content ?? current.content;
    const analysis = dto.content !== undefined ? this.analyzeLua(content) : this.analysisOrNull(current.analysis);
    const snippet = await this.prisma.luaSnippet.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.content !== undefined ? { content: dto.content } : {}),
        ...(analysis ? { analysis: analysis as unknown as Prisma.InputJsonValue } : {}),
        version: { increment: 1 },
        updatedById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'studio.snippet_updated',
      targetType: 'lua_snippet',
      targetId: id,
      metadata: { version: snippet.version, findings: analysis?.findings.length ?? null },
    });
    return { snippet: this.snippetView(snippet) };
  }

  async deleteSnippet(id: string, actor: AuthUser) {
    const snippet = await this.prisma.luaSnippet.findUnique({ where: { id } });
    if (!snippet) throw new NotFoundException({ code: 'SNIPPET_NOT_FOUND', message: 'Extrait Lua introuvable.' });
    await this.prisma.luaSnippet.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'studio.snippet_deleted',
      targetType: 'lua_snippet',
      targetId: id,
      metadata: { name: snippet.name, version: snippet.version },
    });
    return { success: true };
  }

  async analyzeSnippet(dto: AnalyzeSnippetDto) {
    return { analysis: this.analyzeLua(dto.content) };
  }

  async analyzeSavedSnippet(id: string) {
    const snippet = await this.prisma.luaSnippet.findUnique({ where: { id } });
    if (!snippet) throw new NotFoundException({ code: 'SNIPPET_NOT_FOUND', message: 'Extrait Lua introuvable.' });
    const analysis = this.analyzeLua(snippet.content);
    await this.prisma.luaSnippet.update({
      where: { id },
      data: { analysis: analysis as unknown as Prisma.InputJsonValue },
    });
    return { analysis };
  }

  // --------------------------------------------------------------- assistant

  async assistantStatus() {
    const config = await this.prisma.patchNotesIntegration.findFirst();
    if (!config) {
      return {
        configured: false,
        enabled: false,
        provider: null,
        model: null,
        message: 'Configurez la cle IA dans Parametres > Patch notes pour activer l’assistant.',
      };
    }
    return {
      configured: true,
      enabled: config.enabled,
      provider: config.aiProvider === 'OPENAI' ? 'openai' : 'zai',
      model: config.aiModel,
      message: config.enabled ? null : "L'integration IA est desactivee dans les parametres.",
    };
  }

  async assistantChat(dto: AssistantChatDto) {
    const config = await this.prisma.patchNotesIntegration.findFirst();
    if (!config || !config.enabled) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'Configurez et activez la cle IA dans Parametres > Patch notes.',
      });
    }
    const provider = patchNoteAiProvider(config.aiProvider === 'OPENAI' ? 'openai' : 'zai');
    if (!provider) {
      throw new ServiceUnavailableException({ code: 'AI_PROVIDER_INVALID', message: 'Fournisseur IA inconnu.' });
    }
    const messages = dto.messages.slice(-12);
    if (!messages.some((message) => message.role === 'user')) {
      throw new BadRequestException({ code: 'AI_EMPTY_MESSAGE', message: 'Envoyez au moins un message.' });
    }
    if (messages.reduce((total, message) => total + message.content.length, 0) > 24_000) {
      throw new BadRequestException({ code: 'AI_CONTEXT_TOO_LARGE', message: 'La conversation est trop longue.' });
    }

    const system = [
      'Tu es REDCORE Assistant, un expert Garry’s Mod, Lua et DarkRP.',
      'Tu aides uniquement pour le code, l’administration et le diagnostic de serveurs Garry’s Mod.',
      'Tu ne pretends jamais avoir execute du code ou deploye un fichier.',
      'Tu signales les operations destructrices et tu recommandes une sauvegarde avant deploiement.',
      'Tu reponds en francais, avec des blocs de code Lua complets et prudents.',
      'Tu ne révèles jamais de secrets, de jetons ni de donnees personnelles.',
      dto.snippetContent
        ? `Extrait fourni par l’operateur (${dto.snippetName ?? 'sans nom'}):\n---\n${dto.snippetContent.slice(0, 12000)}\n---`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${provider.baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.crypto.decrypt(config.encryptedAiApiKey)}`,
          },
          body: JSON.stringify({
            model: config.aiModel,
            temperature: 0.25,
            max_tokens: 1400,
            messages: [{ role: 'system', content: system }, ...messages],
          }),
        },
        AI_TIMEOUT_MS,
      );
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'TimeoutError'
          ? 'Le fournisseur IA ne repond pas dans le delai imparti.'
          : 'Impossible de joindre le fournisseur IA.';
      this.logger.warn(`Assistant IA indisponible : ${message}`);
      throw new ServiceUnavailableException({ code: 'AI_UNREACHABLE', message });
    }

    if (!response.ok) {
      const message =
        response.status === 401 || response.status === 403
          ? 'La cle API du fournisseur IA est refusee.'
          : response.status === 429
            ? 'Le fournisseur IA limite les requetes. Reessayez dans quelques instants.'
            : `Le fournisseur IA a repondu HTTP ${response.status}.`;
      throw new BadGatewayException({ code: 'AI_PROVIDER_ERROR', message });
    }

    const payload = await readJsonLimited<{
      choices?: Array<{ message?: { content?: unknown } }>;
    }>(response).catch(() => null);
    const raw = payload?.choices?.[0]?.message?.content;
    const content =
      typeof raw === 'string'
        ? raw.trim()
        : Array.isArray(raw)
          ? raw.map((part) => (typeof part === 'object' && part && 'text' in part ? String((part as { text?: unknown }).text ?? '') : '')).join('').trim()
          : '';
    if (!content) {
      throw new BadGatewayException({ code: 'AI_EMPTY_RESPONSE', message: 'Le fournisseur IA a renvoye une reponse vide.' });
    }
    return { reply: content, provider: config.aiProvider.toLowerCase(), model: config.aiModel };
  }

  // -------------------------------------------------------------- deployments

  async deployments() {
    const rows = await this.prisma.deployment.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    const serverIds = [...new Set(rows.map((row) => row.serverId).filter((id): id is string => Boolean(id)))];
    const servers = serverIds.length
      ? await this.prisma.gameServer.findMany({ where: { id: { in: serverIds } }, select: { id: true, name: true } })
      : [];
    const names = new Map(servers.map((server) => [server.id, server.name]));
    return {
      deployments: rows.map((row) => ({
        ...row,
        serverName: row.serverId ? names.get(row.serverId) ?? 'Serveur supprime' : null,
        createdAt: row.createdAt.toISOString(),
        completedAt: row.completedAt?.toISOString() ?? null,
        execution: 'agent',
        canExecute: row.status === 'APPROVED' && Boolean(row.serverId && row.artifactRef?.startsWith('snippet:')),
        canRollback: row.status === 'SUCCEEDED' && Boolean(row.serverId),
      })),
      stats: {
        total: rows.length,
        pending: rows.filter((row) => row.status === 'PENDING').length,
        approved: rows.filter((row) => row.status === 'APPROVED').length,
        succeeded: rows.filter((row) => row.status === 'SUCCEEDED').length,
        failed: rows.filter((row) => row.status === 'FAILED').length,
      },
    };
  }

  async createDeployment(dto: CreateDeploymentDto, actor: AuthUser) {
    let artifactRef = dto.artifactRef?.trim() || null;
    if (dto.snippetId) {
      const snippet = await this.prisma.luaSnippet.findUnique({ where: { id: dto.snippetId } });
      if (!snippet) throw new NotFoundException({ code: 'SNIPPET_NOT_FOUND', message: 'Extrait Lua introuvable.' });
      artifactRef = `snippet:${snippet.id}`;
    }
    if (dto.serverId) {
      const server = await this.prisma.gameServer.findUnique({ where: { id: dto.serverId }, select: { id: true } });
      if (!server) throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    }
    const deployment = await this.prisma.deployment.create({
      data: {
        environment: dto.environment,
        version: dto.version.trim(),
        notes: dto.notes?.trim() || null,
        artifactRef,
        serverId: dto.serverId ?? null,
        createdById: actor.id,
        status: 'PENDING',
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'deployment.created',
      targetType: 'deployment',
      targetId: deployment.id,
      metadata: { environment: deployment.environment, version: deployment.version, artifactRef },
    });
    return { deployment: { ...deployment, createdAt: deployment.createdAt.toISOString() } };
  }

  async approveDeployment(id: string, actor: AuthUser) {
    const deployment = await this.prisma.deployment.findUnique({ where: { id } });
    if (!deployment) throw new NotFoundException({ code: 'DEPLOYMENT_NOT_FOUND', message: 'Deploiement introuvable.' });
    if (!['PENDING', 'VALIDATED'].includes(deployment.status)) {
      throw new ConflictException({
        code: 'DEPLOYMENT_NOT_APPROVABLE',
        message: 'Seul un deploiement en attente ou valide peut etre approuve.',
      });
    }
    const updated = await this.prisma.deployment.update({
      where: { id },
      data: { status: 'APPROVED', approvedById: actor.id },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'deployment.approved',
      targetType: 'deployment',
      targetId: id,
      metadata: { environment: deployment.environment, version: deployment.version },
    });
    return { deployment: { ...updated, createdAt: updated.createdAt.toISOString() } };
  }

  async executeDeployment(id: string, actor: AuthUser) {
    const deployment = await this.prisma.deployment.findUnique({ where: { id } });
    if (!deployment) throw new NotFoundException({ code: 'DEPLOYMENT_NOT_FOUND', message: 'Deploiement introuvable.' });
    if (deployment.status !== 'APPROVED') {
      throw new ConflictException({
        code: 'DEPLOYMENT_NOT_APPROVED',
        message: 'Le deploiement doit etre approuve avant execution.',
      });
    }
    if (!deployment.serverId) {
      throw new BadRequestException({ code: 'DEPLOYMENT_SERVER_REQUIRED', message: 'Selectionnez un serveur cible.' });
    }
    const match = /^snippet:(.+)$/.exec(deployment.artifactRef ?? '');
    if (!match?.[1]) {
      throw new BadRequestException({ code: 'DEPLOYMENT_ARTIFACT_INVALID', message: 'Le deploiement doit referencer un extrait Lua.' });
    }
    if (!this.liveState.isAgentOnline(deployment.serverId)) {
      throw new ConflictException({
        code: 'DEPLOYMENT_AGENT_OFFLINE',
        message: "L'agent du serveur cible est hors ligne : execution impossible.",
      });
    }
    const snippet = await this.prisma.luaSnippet.findUnique({ where: { id: match[1] } });
    if (!snippet) throw new NotFoundException({ code: 'SNIPPET_NOT_FOUND', message: 'Extrait Lua source introuvable.' });
    if (snippet.content.length > 180_000) {
      throw new BadRequestException({ code: 'DEPLOYMENT_CODE_TOO_LARGE', message: 'Le code depasse la limite agent de 180 000 caracteres.' });
    }

    const command = await this.prisma.agentCommand.create({
      data: {
        serverId: deployment.serverId,
        type: 'LUA',
        payload: {
          code: snippet.content,
          deploymentId: deployment.id,
          snippetId: snippet.id,
          version: deployment.version,
        },
        requestedById: actor.id,
      },
    });
    const updated = await this.prisma.deployment.update({
      where: { id },
      data: { status: 'DEPLOYING', commandId: command.id, error: null },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'deployment.executed',
      targetType: 'deployment',
      targetId: id,
      metadata: { commandId: command.id, serverId: deployment.serverId, snippetId: snippet.id },
    });
    return { deployment: { ...updated, createdAt: updated.createdAt.toISOString() }, commandId: command.id };
  }

  async rollbackDeployment(id: string, actor: AuthUser) {
    const current = await this.prisma.deployment.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'DEPLOYMENT_NOT_FOUND', message: 'Deploiement introuvable.' });
    if (current.status !== 'SUCCEEDED' || !current.serverId) {
      throw new ConflictException({
        code: 'DEPLOYMENT_NOT_ROLLBACKABLE',
        message: 'Seul un deploiement reussi sur un serveur peut etre annule par rollback.',
      });
    }
    const previous = await this.prisma.deployment.findFirst({
      where: {
        id: { not: current.id },
        serverId: current.serverId,
        environment: current.environment,
        status: 'SUCCEEDED',
        artifactRef: { startsWith: 'snippet:' },
        createdAt: { lt: current.createdAt },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!previous) {
      throw new ConflictException({
        code: 'NO_ROLLBACK_TARGET',
        message: 'Aucun deploiement reussi anterieur sur ce serveur et cet environnement.',
      });
    }
    const rollback = await this.prisma.deployment.create({
      data: {
        serverId: current.serverId,
        environment: current.environment,
        version: `${current.version}-rb-${Date.now().toString(36)}`.slice(0, 64),
        status: 'APPROVED',
        notes: `Rollback automatique de ${current.version} vers ${previous.version}`,
        artifactRef: previous.artifactRef,
        rollbackOfId: current.id,
        createdById: actor.id,
        approvedById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'deployment.rollback_requested',
      targetType: 'deployment',
      targetId: rollback.id,
      metadata: { rollsBack: current.id, targetVersion: previous.version, serverId: current.serverId },
    });
    try {
      return await this.executeDeployment(rollback.id, actor);
    } catch (error) {
      await this.prisma.deployment.update({
        where: { id: rollback.id },
        data: { status: 'FAILED', error: error instanceof Error ? error.message : 'Rollback impossible.', completedAt: new Date() },
      });
      throw error;
    }
  }

  async completeDeploymentCommand(commandId: string, ok: boolean, output: string | null, error: string | null) {
    const deployment = await this.prisma.deployment.findFirst({ where: { commandId } });
    if (!deployment || deployment.status !== 'DEPLOYING') return;
    const completedAt = new Date();
    const status = ok ? 'SUCCEEDED' : 'FAILED';
    const errorText = ok ? null : (error ?? 'Execution agent en echec.').slice(0, 2000);

    await this.prisma.deployment.update({
      where: { id: deployment.id },
      data: { status, completedAt, error: errorText },
    });
    if (ok && deployment.rollbackOfId) {
      await this.prisma.deployment.update({
        where: { id: deployment.rollbackOfId },
        data: { status: 'ROLLED_BACK', completedAt },
      });
    }
    await this.audit.log({
      actorId: null,
      actorLabel: 'agent',
      action: ok ? 'deployment.succeeded' : 'deployment.failed',
      targetType: 'deployment',
      targetId: deployment.id,
      metadata: { commandId, output: output?.slice(0, 500) ?? null, error: errorText },
    });
  }

  async cancelDeployment(id: string, actor: AuthUser) {
    const deployment = await this.prisma.deployment.findUnique({ where: { id } });
    if (!deployment) throw new NotFoundException({ code: 'DEPLOYMENT_NOT_FOUND', message: 'Deploiement introuvable.' });
    if (['SUCCEEDED', 'FAILED', 'ROLLED_BACK', 'CANCELLED'].includes(deployment.status)) {
      throw new ConflictException({ code: 'DEPLOYMENT_ALREADY_CLOSED', message: 'Ce deploiement est deja termine.' });
    }
    const updated = await this.prisma.deployment.update({
      where: { id },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'deployment.cancelled',
      targetType: 'deployment',
      targetId: id,
    });
    return { deployment: { ...updated, createdAt: updated.createdAt.toISOString() } };
  }

  // ----------------------------------------------------------- agent tickets

  async ingestAgentTicket(serverId: string, dto: AgentTicketReportDto) {
    const player = await this.prisma.player.findUnique({
      where: { steamId: dto.steamId },
      select: { id: true, name: true },
    });
    const ticket = await this.prisma.ticket.create({
      data: {
        subject: `[En jeu] ${dto.message.slice(0, 150)}`,
        category: 'IN_GAME',
        priority: 'NORMAL',
        playerId: player?.id ?? null,
        serverId,
        createdByLabel: dto.playerName.slice(0, 190),
        messages: {
          create: {
            authorLabel: dto.playerName.slice(0, 190),
            body: dto.message,
            internal: false,
          },
        },
      },
    });
    await this.notifications.notifyPermission('tickets.view', {
      level: 'INFO',
      title: `Nouveau report en jeu #${ticket.number}`,
      body: `${dto.playerName} : ${dto.message.slice(0, 500)}`,
      link: '/modules/tickets',
    });
    return { ok: true, ticketId: ticket.id, number: ticket.number };
  }

  // ---------------------------------------------------------------- helpers

  private caseScope(actor: AuthUser): Prisma.InvestigationCaseWhereInput {
    if (actor.permissions.includes('*')) return {};
    return {
      OR: [
        { createdById: actor.id },
        { assignedToId: actor.id },
        { access: { some: { userId: actor.id } } },
      ],
    };
  }

  private async assertCaseAccess(id: string, actor: AuthUser, edit: boolean) {
    const dossier = await this.prisma.investigationCase.findFirst({
      where: { id, ...this.caseScope(actor) },
      include: { access: { where: { userId: actor.id } } },
    });
    if (!dossier) {
      throw new NotFoundException({
        code: 'CASE_NOT_FOUND',
        message: "Dossier d'investigation introuvable ou non autorise.",
      });
    }
    const access = dossier.access[0];
    const owner = dossier.createdById === actor.id || dossier.assignedToId === actor.id;
    const canEdit =
      actor.permissions.includes('*') || owner || access?.level === 'EDIT';
    if (edit && !canEdit) {
      throw new ForbiddenException({
        code: 'CASE_ACCESS_READ_ONLY',
        message: 'Vous disposez seulement d un acces en lecture sur ce dossier.',
      });
    }
    return dossier;
  }

  private buildDarkrpLua(
    jobs: Array<{
      key: string;
      name: string;
      description: string | null;
      category: string | null;
      salary: number;
      maxPlayers: number;
      model: string | null;
      color: string | null;
      weapons: unknown;
      commands: unknown;
    }>,
    serverName: string,
  ): string {
    const color = (value: string | null): [number, number, number] => {
      const match = /^#?([0-9a-f]{6})$/i.exec(value ?? '');
      if (!match?.[1]) return [255, 255, 255];
      const hex = match[1];
      return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
    };
    const luaString = (value: string): string =>
      `"${value
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, '\\n')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')}"`;
    const luaList = (value: unknown): string => {
      const entries = Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
      return `{ ${entries.map((entry) => luaString(entry)).join(', ')} }`;
    };

    const definitions = jobs.map((job) => {
      const [red, green, blue] = color(job.color);
      return `  { command = ${luaString(job.key)}, name = ${luaString(job.name)}, description = ${luaString(
        job.description ?? '',
      )}, category = ${luaString(job.category ?? 'Citoyen')}, salary = ${Math.max(0, Math.trunc(job.salary))}, maxPlayers = ${Math.max(
        0,
        Math.trunc(job.maxPlayers),
      )}, model = ${luaString(job.model ?? 'models/player/group01/male_07.mdl')}, color = { ${red}, ${green}, ${blue} }, weapons = ${luaList(
        job.weapons,
      )} }`;
    });

    return [
      `-- REDCORE — configuration DarkRP generee pour ${serverName.replace(/[\r\n]+/g, ' ').slice(0, 120)}`,
      `-- ${new Date().toISOString()} — ${jobs.length} metier(s)`,
      'assert(DarkRP and DarkRP.createJob, "DarkRP absent : configuration refusee.")',
      'local definitions = {',
      definitions.join(',\n'),
      '}',
      'local applied, created = 0, 0',
      'for _, def in ipairs(definitions) do',
      '  local existing = DarkRP.getJobByCommand and DarkRP.getJobByCommand(def.command) or nil',
      '  local jobColor = Color(def.color[1], def.color[2], def.color[3])',
      '  if existing then',
      '    existing.name = def.name',
      '    existing.description = def.description',
      '    existing.category = def.category',
      '    existing.salary = def.salary',
      '    existing.max = def.maxPlayers',
      '    existing.model = def.model',
      '    existing.color = jobColor',
      '    existing.weapons = def.weapons',
      '    if existing.teamID and team and team.SetUp then team.SetUp(existing.teamID, def.name, jobColor) end',
      '    applied = applied + 1',
      '  else',
      '    DarkRP.createJob(def.command, {',
      '      name = def.name,',
      '      description = def.description,',
      '      category = def.category,',
      '      salary = def.salary,',
      '      max = def.maxPlayers,',
      '      model = def.model,',
      '      color = jobColor,',
      '      weapons = def.weapons,',
      '    })',
      '    created = created + 1',
      '  end',
      'end',
      'print(string.format("[REDCORE] DarkRP synchronise : %d mis a jour, %d crees.", applied, created))',
      'return true',
    ].join('\n');
  }

  private ticketView(ticket: {
    id: string;
    number: number;
    subject: string;
    category: string;
    status: string;
    priority: string;
    playerId: string | null;
    serverId: string | null;
    createdById: string | null;
    createdByLabel: string;
    assignedToId: string | null;
    createdAt: Date;
    updatedAt: Date;
    closedAt: Date | null;
  }) {
    return {
      id: ticket.id,
      number: ticket.number,
      subject: ticket.subject,
      category: ticket.category,
      status: ticket.status,
      priority: ticket.priority,
      playerId: ticket.playerId,
      serverId: ticket.serverId,
      createdById: ticket.createdById,
      createdByLabel: ticket.createdByLabel,
      assignedToId: ticket.assignedToId,
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
      closedAt: ticket.closedAt?.toISOString() ?? null,
    };
  }

  private caseView(entry: {
    id: string;
    reference: string;
    title: string;
    summary: string;
    status: string;
    priority: string;
    createdById: string | null;
    assignedToId: string | null;
    createdAt: Date;
    updatedAt: Date;
    closedAt: Date | null;
  }) {
    return {
      id: entry.id,
      reference: entry.reference,
      title: entry.title,
      summary: entry.summary,
      status: entry.status,
      priority: entry.priority,
      createdById: entry.createdById,
      assignedToId: entry.assignedToId,
      createdAt: entry.createdAt.toISOString(),
      updatedAt: entry.updatedAt.toISOString(),
      closedAt: entry.closedAt?.toISOString() ?? null,
    };
  }

  private snippetView(snippet: {
    id: string;
    name: string;
    description: string | null;
    content: string;
    analysis: unknown;
    version: number;
    createdById: string | null;
    createdByLabel: string;
    updatedById: string | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      ...snippet,
      createdAt: snippet.createdAt.toISOString(),
      updatedAt: snippet.updatedAt.toISOString(),
      size: snippet.content.length,
      lines: snippet.content.split(/\r?\n/).length,
    };
  }

  private async uniqueCaseReference(): Promise<string> {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const reference = `CASE-${date}-${randomBytes(3).toString('hex').toUpperCase()}`;
      const existing = await this.prisma.investigationCase.findUnique({ where: { reference }, select: { id: true } });
      if (!existing) return reference;
    }
    throw new BadRequestException({ code: 'CASE_REFERENCE_FAILED', message: 'Impossible de generer une reference unique.' });
  }

  private analysisOrNull(value: unknown): { ok: boolean; findings: Array<{ severity: string; label: string }> } | null {
    if (value && typeof value === 'object' && 'findings' in value && Array.isArray((value as { findings?: unknown }).findings)) {
      return value as { ok: boolean; findings: Array<{ severity: string; label: string }> };
    }
    return null;
  }

  private analysisFindingCount(value: unknown): number {
    return this.analysisOrNull(value)?.findings.length ?? 0;
  }

  private analyzeLua(content: string) {
    const lines = content.split(/\r?\n/).length;
    const findings: Array<{ severity: 'high' | 'medium' | 'low'; label: string; detail: string }> = [];
    for (const rule of LUA_RISK_PATTERNS) {
      const matches = content.match(rule.pattern);
      if (matches) {
        findings.push({
          severity: rule.severity,
          label: rule.label,
          detail: `${matches.length} occurrence(s) detectee(s).`,
        });
      }
    }
    const opens = (content.match(/\{/g) ?? []).length;
    const closes = (content.match(/\}/g) ?? []).length;
    if (opens !== closes) {
      findings.push({
        severity: 'medium',
        label: 'Accolades desequilibrees',
        detail: `${opens} ouvrante(s) pour ${closes} fermante(s) : verifiez les tables et fonctions anonymes.`,
      });
    }
    if (content.length > 150_000) {
      findings.push({
        severity: 'low',
        label: 'Extrait volumineux',
        detail: 'Au-dela de 150 000 caracteres, decoupez l’extrait pour faciliter la revue.',
      });
    }
    if (!content.trim()) {
      findings.push({ severity: 'high', label: 'Contenu vide', detail: 'Aucun code a analyser.' });
    }
    return {
      ok: findings.every((finding) => finding.severity === 'low'),
      engine: 'lexical',
      note: 'Analyse lexicale : elle ne remplace pas le compilateur Lua ni une revue humaine.',
      findings,
      metrics: {
        lines,
        characters: content.length,
        functions: (content.match(/\bfunction\b/g) ?? []).length,
        comments: (content.match(/--/g) ?? []).length,
      },
    };
  }

}
