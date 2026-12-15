import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ANTICHEAT_RULE_BY_KEY,
  ANTICHEAT_SEVERITY_LABELS,
  anticheatRuleLabel,
  detectionRisk,
  type AnticheatSeverity,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { LiveStateService } from '../common/live-state.service';
import type { AgentContext, AuthUser } from '../common/types';
import { env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type {
  AgentDetectionDto,
  AgentDetectionsDto,
  AnticheatListQueryDto,
  DetectionActionDto,
  ManualPlayerActionDto,
  TriageDetectionDto,
  UpdateAnticheatRuleDto,
} from './dto';

const DEDUPE_WINDOW_MS = 5 * 60_000;
const AUTO_ACTION_WINDOW_MS = 10 * 60_000;
const RISK_MAX = 100;

type DetectionWithRule = Prisma.AnticheatDetectionGetPayload<{ include: { rule: true } }>;

@Injectable()
export class AnticheatService {
  private readonly logger = new Logger('Anticheat');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly liveState: LiveStateService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  // ------------------------------------------------------------------ vues

  async overview() {
    const since24h = new Date(Date.now() - 24 * 3_600_000);
    const [open, critical, total24h, confirmed24h, dismissed24h, playersFlagged, rules, bySeverity, byRule, byServer, topPlayers, recent, lastDetection] =
      await Promise.all([
        this.prisma.anticheatDetection.count({ where: { status: 'OPEN' } }),
        this.prisma.anticheatDetection.count({
          where: { status: 'OPEN', severity: 'CRITICAL' },
        }),
        this.prisma.anticheatDetection.count({ where: { createdAt: { gte: since24h } } }),
        this.prisma.anticheatDetection.count({
          where: { status: 'CONFIRMED', createdAt: { gte: since24h } },
        }),
        this.prisma.anticheatDetection.count({
          where: { status: 'DISMISSED', createdAt: { gte: since24h } },
        }),
        this.prisma.player.count({ where: { riskScore: { gt: 0 } } }),
        this.prisma.anticheatRule.findMany({ orderBy: { key: 'asc' } }),
        this.prisma.anticheatDetection.groupBy({
          by: ['severity'],
          where: { createdAt: { gte: since24h } },
          _count: { _all: true },
        }),
        this.prisma.anticheatDetection.groupBy({
          by: ['ruleKey'],
          where: { createdAt: { gte: since24h } },
          _count: { _all: true },
          orderBy: { _count: { ruleKey: 'desc' } },
          take: 8,
        }),
        this.prisma.anticheatDetection.groupBy({
          by: ['serverId'],
          where: { createdAt: { gte: since24h } },
          _count: { _all: true },
        }),
        this.prisma.player.findMany({
          where: { riskScore: { gt: 0 } },
          orderBy: [{ riskScore: 'desc' }, { lastSeenAt: 'desc' }],
          take: 8,
          select: { id: true, name: true, steamId: true, riskScore: true, lastSeenAt: true },
        }),
        this.prisma.anticheatDetection.findMany({
          orderBy: { createdAt: 'desc' },
          take: 12,
          include: { rule: true },
        }),
        this.prisma.anticheatDetection.findFirst({ orderBy: { createdAt: 'desc' } }),
      ]);

    const serverIds = [...new Set([...recent.map((row) => row.serverId), ...byServer.map((row) => row.serverId)])];
    const serverNames = await this.serverNameMap(serverIds);

    const severityCounts: Record<AnticheatSeverity, number> = {
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
      CRITICAL: 0,
    };
    for (const row of bySeverity) severityCounts[row.severity] = row._count._all;

    const ruleLabels = new Map(rules.map((rule) => [rule.key, rule.label]));

    return {
      kpis: {
        open,
        criticalOpen: critical,
        total24h,
        confirmed24h,
        dismissed24h,
        playersFlagged,
        rulesEnabled: rules.filter((rule) => rule.enabled).length,
        rulesTotal: rules.length,
        averageRisk:
          topPlayers.length > 0
            ? Math.round(topPlayers.reduce((sum, player) => sum + player.riskScore, 0) / topPlayers.length)
            : 0,
        lastDetectionAt: lastDetection ? lastDetection.createdAt.toISOString() : null,
      },
      severityCounts,
      categories: this.categoryCounts(byRule),
      topRules: byRule.map((row) => ({
        ruleKey: row.ruleKey,
        label: ruleLabels.get(row.ruleKey) ?? anticheatRuleLabel(row.ruleKey),
        count: row._count._all,
      })),
      topServers: byServer
        .map((row) => ({
          serverId: row.serverId,
          serverName: serverNames.get(row.serverId) ?? 'Serveur supprime',
          count: row._count._all,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      topPlayers: topPlayers.map((player) => ({
        id: player.id,
        name: player.name,
        steamId: player.steamId,
        riskScore: player.riskScore,
        lastSeenAt: player.lastSeenAt.toISOString(),
      })),
      recent: recent.map((detection) => this.toView(detection, serverNames)),
      rules: rules.map((rule) => this.toRuleView(rule)),
      detectionWindowHours: 24,
    };
  }

  async list(query: AnticheatListQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(query.pageSize ?? 25, 1), 100);

    const where: Prisma.AnticheatDetectionWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.severity) where.severity = query.severity;
    if (query.ruleKey) where.ruleKey = query.ruleKey;
    if (query.serverId) where.serverId = query.serverId;
    if (query.steamId) where.steamId = query.steamId;
    if (query.q) {
      where.OR = [
        { playerName: { contains: query.q } },
        { steamId: { contains: query.q } },
        { message: { contains: query.q } },
        { ruleKey: { contains: query.q } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.anticheatDetection.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { rule: true },
      }),
      this.prisma.anticheatDetection.count({ where }),
    ]);

    const serverNames = await this.serverNameMap([...new Set(rows.map((row) => row.serverId))]);

    return {
      total,
      page,
      pageSize,
      detections: rows.map((row) => this.toView(row, serverNames)),
    };
  }

  async detail(id: string) {
    const detection = await this.prisma.anticheatDetection.findUnique({
      where: { id },
      include: { rule: true },
    });
    if (!detection) {
      throw new NotFoundException({ code: 'DETECTION_NOT_FOUND', message: 'Detection introuvable.' });
    }

    const [player, related, sanctions, server] = await Promise.all([
      this.prisma.player.findUnique({ where: { steamId: detection.steamId } }),
      this.prisma.anticheatDetection.findMany({
        where: { steamId: detection.steamId, id: { not: detection.id } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { rule: true },
      }),
      this.prisma.sanction.findMany({
        where: { steamId: detection.steamId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.gameServer.findUnique({
        where: { id: detection.serverId },
        select: { id: true, name: true, agentLastSeenAt: true },
      }),
    ]);

    const serverNames = new Map<string, string>([[detection.serverId, server?.name ?? 'Serveur supprime']]);

    return {
      detection: this.toView(detection, serverNames),
      player: player
        ? {
            id: player.id,
            name: player.name,
            steamId: player.steamId,
            riskScore: player.riskScore,
            totalPlaytimeSec: player.totalPlaytimeSec,
            firstSeenAt: player.firstSeenAt.toISOString(),
            lastSeenAt: player.lastSeenAt.toISOString(),
            online: this.liveState.getPlayers(detection.serverId).some((entry) => entry.steamId === detection.steamId),
          }
        : null,
      related: related.map((row) => this.toView(row, serverNames)),
      sanctions: sanctions.map((sanction) => ({
        id: sanction.id,
        type: sanction.type,
        reason: sanction.reason,
        createdAt: sanction.createdAt.toISOString(),
        revokedAt: sanction.revokedAt ? sanction.revokedAt.toISOString() : null,
      })),
      server: {
        id: detection.serverId,
        name: server?.name ?? 'Serveur supprime',
        agentOnline: this.isAgentReachable(server?.agentLastSeenAt ?? null, detection.serverId),
      },
    };
  }

  async triage(id: string, dto: TriageDetectionDto, actor: AuthUser, request?: { ip?: string | null }) {
    const detection = await this.prisma.anticheatDetection.findUnique({ where: { id } });
    if (!detection) {
      throw new NotFoundException({ code: 'DETECTION_NOT_FOUND', message: 'Detection introuvable.' });
    }

    const updated = await this.prisma.anticheatDetection.update({
      where: { id },
      data: {
        status: dto.status,
        reviewedById: actor.id,
        reviewedByLabel: actor.displayName || actor.email,
        reviewedAt: new Date(),
        reviewNote: dto.note?.trim() || null,
      },
      include: { rule: true },
    });

    // Une detection confirmee pese davantage sur le score de risque.
    if (dto.status === 'CONFIRMED') {
      await this.bumpRisk(detection.steamId, 5, detection.playerName);
    }

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: `anticheat.detection.${dto.status === 'CONFIRMED' ? 'confirmed' : 'dismissed'}`,
      targetType: 'anticheat_detection',
      targetId: id,
      metadata: { steamId: detection.steamId, ruleKey: detection.ruleKey, note: dto.note ?? null },
      ip: request?.ip ?? null,
    });

    const serverNames = await this.serverNameMap([updated.serverId]);
    return { detection: this.toView(updated, serverNames) };
  }

  async manualAction(id: string, dto: DetectionActionDto, actor: AuthUser) {
    const detection = await this.prisma.anticheatDetection.findUnique({ where: { id } });
    if (!detection) {
      throw new NotFoundException({ code: 'DETECTION_NOT_FOUND', message: 'Detection introuvable.' });
    }

    const server = await this.prisma.gameServer.findUnique({
      where: { id: detection.serverId },
      select: { id: true, name: true, agentLastSeenAt: true },
    });
    if (!server) {
      throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur de la detection introuvable.' });
    }
    if (!this.isAgentReachable(server.agentLastSeenAt, server.id)) {
      throw new ConflictException({
        code: 'AGENT_OFFLINE',
        message: "L'agent de ce serveur est hors ligne : l'action ne peut pas etre delivree.",
      });
    }

    const payload: Record<string, unknown> = { steamId: detection.steamId };
    if (dto.action === 'KICK') {
      payload.reason = dto.reason?.trim() || 'Sanction anticheat confirmee';
    }

    const command = await this.prisma.agentCommand.create({
      data: {
        serverId: server.id,
        type: dto.action,
        payload: payload as Prisma.InputJsonValue,
        requestedById: actor.id,
      },
    });

    await this.prisma.anticheatDetection.update({
      where: { id },
      data: {
        status: 'CONFIRMED',
        reviewedById: actor.id,
        reviewedByLabel: actor.displayName || actor.email,
        reviewedAt: new Date(),
        reviewNote: `${dto.action}${dto.reason ? ` — ${dto.reason}` : ''}`,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: `anticheat.action.${dto.action.toLowerCase()}`,
      targetType: 'anticheat_detection',
      targetId: id,
      metadata: {
        steamId: detection.steamId,
        serverId: server.id,
        commandId: command.id,
        reason: dto.reason ?? null,
      },
    });

    this.realtime.emitCommandResult(server.id, command.id, true, `${dto.action} prepare par ${actor.email}`);
    return { commandId: command.id, status: command.status, action: dto.action };
  }

  async operatorActionOnPlayer(steamId: string, dto: ManualPlayerActionDto, actor: AuthUser) {
    const player = await this.prisma.player.findUnique({ where: { steamId } });
    if (!player) {
      throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Joueur introuvable.' });
    }

    const onlineServerIds = this.liveState.onlineAgents();
    const target = onlineServerIds
      .map((serverId) => ({
        serverId,
        player: this.liveState.getPlayers(serverId).find((entry) => entry.steamId === steamId),
      }))
      .find((entry) => Boolean(entry.player));
    if (!target) {
      throw new ConflictException({
        code: 'PLAYER_OFFLINE',
        message: "Ce joueur n'est connecte sur aucun agent en ligne.",
      });
    }

    const payload: Record<string, unknown> = { steamId };
    if (dto.action === 'KICK') {
      payload.reason = dto.reason?.trim() || 'Decision anticheat';
    }

    const command = await this.prisma.agentCommand.create({
      data: {
        serverId: target.serverId,
        type: dto.action,
        payload: payload as Prisma.InputJsonValue,
        requestedById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: `anticheat.player.${dto.action.toLowerCase()}`,
      targetType: 'player',
      targetId: player.id,
      metadata: { steamId, commandId: command.id, reason: dto.reason ?? null },
    });

    return { commandId: command.id, serverId: target.serverId, action: dto.action };
  }

  async resetRisk(steamId: string, actor: AuthUser) {
    const player = await this.prisma.player.findUnique({ where: { steamId } });
    if (!player) {
      throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Joueur introuvable.' });
    }
    await this.prisma.player.update({ where: { id: player.id }, data: { riskScore: 0 } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'anticheat.risk.reset',
      targetType: 'player',
      targetId: player.id,
      metadata: { steamId, previousRisk: player.riskScore },
    });
    return { success: true, steamId, riskScore: 0 };
  }

  async rules() {
    const rules = await this.prisma.anticheatRule.findMany({ orderBy: { key: 'asc' } });
    return { rules: rules.map((rule) => this.toRuleView(rule)) };
  }

  async updateRule(key: string, dto: UpdateAnticheatRuleDto, actor: AuthUser) {
    const existing = await this.prisma.anticheatRule.findUnique({ where: { key } });
    const definition = ANTICHEAT_RULE_BY_KEY[key];
    if (!existing && !definition) {
      throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Regle anticheat inconnue.' });
    }

    const base = definition
      ? {
          key: definition.key,
          label: definition.label,
          description: definition.description,
          category: definition.category,
          weight: definition.defaultWeight,
          threshold: definition.defaultThreshold,
          action: definition.defaultAction,
          severity: definition.defaultSeverity,
        }
      : null;

    const updated = await this.prisma.anticheatRule.upsert({
      where: { key },
      create: {
        key,
        label: base?.label ?? key,
        description: base?.description ?? null,
        category: base?.category ?? 'exploit',
        weight: dto.weight ?? base?.weight ?? 10,
        threshold: dto.threshold ?? base?.threshold ?? 3,
        action: dto.action ?? base?.action ?? 'NONE',
        enabled: dto.enabled ?? true,
        settings: (dto.settings ?? undefined) as Prisma.InputJsonValue | undefined,
      },
      update: {
        ...(dto.enabled === undefined ? {} : { enabled: dto.enabled }),
        ...(dto.weight === undefined ? {} : { weight: dto.weight }),
        ...(dto.threshold === undefined ? {} : { threshold: dto.threshold }),
        ...(dto.action === undefined ? {} : { action: dto.action }),
        ...(dto.settings === undefined ? {} : { settings: dto.settings as Prisma.InputJsonValue }),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'anticheat.rule.updated',
      targetType: 'anticheat_rule',
      targetId: key,
      metadata: { ...dto },
    });

    return { rule: this.toRuleView(updated) };
  }

  // --------------------------------------------------------------- ingestion

  async ingest(agent: AgentContext, dto: AgentDetectionsDto) {
    let accepted = 0;
    let duplicates = 0;
    let ignored = 0;

    for (const detection of dto.detections) {
      const result = await this.ingestOne(agent, detection);
      if (result === 'ignored') ignored += 1;
      else if (result === 'duplicate') duplicates += 1;
      else accepted += 1;
    }

    return { ok: true, accepted, duplicates, ignored };
  }

  private async ingestOne(agent: AgentContext, dto: AgentDetectionDto): Promise<'accepted' | 'duplicate' | 'ignored'> {
    const definition = ANTICHEAT_RULE_BY_KEY[dto.ruleKey];
    let rule = await this.prisma.anticheatRule.findUnique({ where: { key: dto.ruleKey } });

    // Le catalogue partage fait foi : on cree la regle si le seed n'a pas encore tourne.
    if (!rule && definition) {
      rule = await this.prisma.anticheatRule.create({
        data: {
          key: definition.key,
          label: definition.label,
          description: definition.description,
          category: definition.category,
          weight: definition.defaultWeight,
          threshold: definition.defaultThreshold,
          action: definition.defaultAction,
          enabled: true,
        },
      });
    }
    if (!rule || !rule.enabled) return 'ignored';

    const now = new Date();
    const risk = detectionRisk(dto.severity, rule.weight);
    const evidence = {
      ...(dto.evidence ?? {}),
      ...(dto.ip ? { reportedIp: dto.ip } : {}),
      ...(dto.occurredAt ? { occurredAt: dto.occurredAt } : {}),
      reportedAt: now.toISOString(),
      serverSlug: agent.slug,
    };

    const windowStart = new Date(now.getTime() - DEDUPE_WINDOW_MS);
    const duplicate = await this.prisma.anticheatDetection.findFirst({
      where: {
        ruleKey: dto.ruleKey,
        steamId: dto.steamId,
        message: dto.message.slice(0, 2000),
        lastSeenAt: { gte: windowStart },
      },
      orderBy: { lastSeenAt: 'desc' },
    });

    const player = await this.prisma.player.upsert({
      where: { steamId: dto.steamId },
      create: {
        steamId: dto.steamId,
        name: dto.playerName,
        riskScore: 0,
        lastServerId: agent.id,
        lastSeenAt: now,
      },
      update: {
        name: dto.playerName,
        lastServerId: agent.id,
        lastSeenAt: now,
      },
      select: { id: true, riskScore: true },
    });

    const nextRisk = Math.min(RISK_MAX, player.riskScore + (duplicate ? 1 : risk));
    await this.prisma.player.update({ where: { id: player.id }, data: { riskScore: nextRisk } });

    let record: DetectionWithRule;
    let isDuplicate = false;

    if (duplicate) {
      isDuplicate = true;
      record = await this.prisma.anticheatDetection.update({
        where: { id: duplicate.id },
        data: {
          occurrences: { increment: 1 },
          lastSeenAt: now,
          playerId: player.id,
          playerName: dto.playerName,
          evidence: evidence as Prisma.InputJsonValue,
        },
        include: { rule: true },
      });
    } else {
      record = await this.prisma.anticheatDetection.create({
        data: {
          ruleKey: dto.ruleKey,
          serverId: agent.id,
          playerId: player.id,
          steamId: dto.steamId,
          playerName: dto.playerName,
          severity: dto.severity,
          score: risk,
          message: dto.message.slice(0, 2000),
          evidence: evidence as Prisma.InputJsonValue,
          ip: dto.ip?.slice(0, 64) ?? null,
        },
        include: { rule: true },
      });
    }

    const serverNames = new Map<string, string>([[agent.id, agent.name]]);
    this.realtime.emitAnticheat(this.toView(record, serverNames));

    if (!isDuplicate && (dto.severity === 'HIGH' || dto.severity === 'CRITICAL')) {
      await this.notifications.notifyPermission('anticheat.view', {
        level: dto.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        title: `${ANTICHEAT_SEVERITY_LABELS[dto.severity]} — ${rule.label}`,
        body: `${dto.playerName} (${dto.steamId}) sur ${agent.name} : ${dto.message.slice(0, 500)}`,
        link: `/modules/anticheat?detection=${record.id}`,
      });
    }

    await this.maybeAutoAction(agent, record);

    return isDuplicate ? 'duplicate' : 'accepted';
  }

  /**
   * Action automatique optionnelle : uniquement si l'administrateur a choisi une
   * action sur la regle et que le seuil de detections recentes est atteint.
   * Toutes les regles sont livrees avec `NONE` : rien n'est automatique par defaut.
   */
  private async maybeAutoAction(agent: AgentContext, record: DetectionWithRule): Promise<void> {
    if (record.rule.action === 'NONE') return;

    const since = new Date(Date.now() - AUTO_ACTION_WINDOW_MS);
    const recent = await this.prisma.anticheatDetection.aggregate({
      where: { ruleKey: record.ruleKey, steamId: record.steamId, createdAt: { gte: since } },
      _sum: { occurrences: true },
    });
    const total = recent._sum.occurrences ?? 0;
    if (total < record.rule.threshold) return;

    // Anti-rebond : une seule action automatique par joueur, regle et fenetre.
    const pending = await this.prisma.agentCommand.findMany({
      where: {
        serverId: agent.id,
        type: record.rule.action,
        createdAt: { gte: since },
        status: { in: ['PENDING', 'DELIVERED'] },
      },
      select: { payload: true },
      take: 50,
    });
    const alreadyQueued = pending.some(
      (command) =>
        command.payload &&
        typeof command.payload === 'object' &&
        (command.payload as Record<string, unknown>).steamId === record.steamId,
    );
    if (alreadyQueued) return;

    const payload =
      record.rule.action === 'KICK'
        ? { steamId: record.steamId, reason: `Anticheat — ${record.rule.label}` }
        : { steamId: record.steamId };

    const command = await this.prisma.agentCommand.create({
      data: {
        serverId: agent.id,
        type: record.rule.action,
        payload: payload as Prisma.InputJsonValue,
      },
    });

    await this.audit.log({
      actorId: null,
      actorLabel: 'anticheat-automatique',
      action: `anticheat.auto.${record.rule.action.toLowerCase()}`,
      targetType: 'anticheat_detection',
      targetId: record.id,
      metadata: {
        steamId: record.steamId,
        ruleKey: record.ruleKey,
        threshold: record.rule.threshold,
        occurrences: total,
        commandId: command.id,
      },
    });

    this.logger.warn(
      `Action automatique ${record.rule.action} pour ${record.steamId} (${record.ruleKey}, ${total} occurrences).`,
    );
  }

  private async bumpRisk(steamId: string, delta: number, fallbackName: string): Promise<void> {
    const player = await this.prisma.player.findUnique({ where: { steamId }, select: { id: true, riskScore: true } });
    if (!player) {
      await this.prisma.player.create({
        data: { steamId, name: fallbackName.slice(0, 120), riskScore: Math.min(RISK_MAX, delta) },
      });
      return;
    }
    await this.prisma.player.update({
      where: { id: player.id },
      data: { riskScore: Math.min(RISK_MAX, player.riskScore + delta) },
    });
  }

  // ---------------------------------------------------------------- helpers

  private toView(detection: DetectionWithRule, serverNames: Map<string, string>) {
    return {
      id: detection.id,
      ruleKey: detection.ruleKey,
      ruleLabel: detection.rule?.label ?? anticheatRuleLabel(detection.ruleKey),
      category: detection.rule?.category ?? ANTICHEAT_RULE_BY_KEY[detection.ruleKey]?.category ?? 'exploit',
      severity: detection.severity,
      severityLabel: ANTICHEAT_SEVERITY_LABELS[detection.severity],
      score: detection.score,
      status: detection.status,
      occurrences: detection.occurrences,
      message: detection.message,
      evidence: detection.evidence,
      steamId: detection.steamId,
      playerName: detection.playerName,
      playerId: detection.playerId,
      serverId: detection.serverId,
      serverName: serverNames.get(detection.serverId) ?? 'Serveur inconnu',
      reviewedByLabel: detection.reviewedByLabel,
      reviewedAt: detection.reviewedAt ? detection.reviewedAt.toISOString() : null,
      reviewNote: detection.reviewNote,
      firstSeenAt: detection.firstSeenAt.toISOString(),
      lastSeenAt: detection.lastSeenAt.toISOString(),
      createdAt: detection.createdAt.toISOString(),
    };
  }

  private toRuleView(rule: {
    key: string;
    label: string;
    description: string | null;
    category: string;
    enabled: boolean;
    weight: number;
    threshold: number;
    action: string;
    settings: unknown;
    updatedAt: Date;
  }) {
    return {
      key: rule.key,
      label: rule.label,
      description: rule.description,
      category: rule.category,
      enabled: rule.enabled,
      weight: rule.weight,
      threshold: rule.threshold,
      action: rule.action,
      settings: rule.settings,
      updatedAt: rule.updatedAt.toISOString(),
    };
  }

  private categoryCounts(
    rows: { ruleKey: string; _count: { _all: number } }[],
  ): { category: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const rule = ANTICHEAT_RULE_BY_KEY[row.ruleKey];
      const category = rule?.category ?? 'exploit';
      counts.set(category, (counts.get(category) ?? 0) + row._count._all);
    }
    return [...counts.entries()].map(([category, count]) => ({ category, count }));
  }

  private async serverNameMap(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const servers = await this.prisma.gameServer.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(servers.map((server) => [server.id, server.name]));
  }

  private isAgentReachable(lastSeenAt: Date | null, serverId: string): boolean {
    if (this.liveState.isAgentOnline(serverId)) return true;
    if (!lastSeenAt) return false;
    return Date.now() - lastSeenAt.getTime() < env.agentOfflineAfterSec * 1000;
  }
}
