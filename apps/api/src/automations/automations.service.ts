import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Automation, Prisma } from '@prisma/client';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AuditService } from '../common/audit.service';
import { fetchWithTimeout } from '../common/http';
import { CryptoService } from '../common/crypto.service';
import type { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateAutomationDto, UpdateAutomationDto } from './dto';

type TriggerType = 'INTERVAL' | 'EVENT' | 'METRIC';
type ActionType = 'NOTIFY' | 'CONSOLE' | 'WEBHOOK';

interface TriggerDefinition {
  type: TriggerType;
  everyMinutes?: number;
  eventType?: string;
  severity?: string;
  metric?: 'players' | 'luaErrors' | 'cpuPercent';
  operator?: '>' | '>=' | '<' | '<=';
  value?: number;
}

interface ActionsDefinition {
  type: ActionType;
  title?: string;
  body?: string;
  level?: 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
  command?: string;
  serverId?: string;
  message?: string;
}

interface ConditionsDefinition {
  serverId?: string;
  minPlayers?: number;
}

export interface AutomationContext {
  serverId?: string;
  serverName?: string;
  players?: number;
  luaErrors?: number;
  cpuPercent?: number;
  eventType?: string;
  severity?: string;
  message?: string;
  source?: string;
}

const EVENT_TYPES = [
  'ONLINE',
  'OFFLINE',
  'CRASH',
  'AGENT_ERROR',
  'LUA_ERROR',
  'MAINTENANCE',
  'CONFIG',
  'DEPLOYMENT',
];
const SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'];
const NOTIFICATION_LEVELS = ['INFO', 'SUCCESS', 'WARNING', 'CRITICAL'];
const DISCORD_TIMEOUT_MS = 10_000;
const METRIC_COOLDOWN_MS = 60_000;

@Injectable()
export class AutomationsService {
  private readonly logger = new Logger('Automations');
  private scheduledRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly crypto: CryptoService,
  ) {}

  async list() {
    const [automations, runs] = await Promise.all([
      this.prisma.automation.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 }),
      this.prisma.automationRun.findMany({
        orderBy: { startedAt: 'desc' },
        take: 40,
        include: { automation: { select: { name: true } } },
      }),
    ]);

    return {
      automations: automations.map((automation) => this.view(automation)),
      runs: runs.map((run) => ({
        id: run.id,
        automationId: run.automationId,
        automationName: run.automation.name,
        status: run.status,
        trigger: run.triggerLabel,
        detail: run.detail,
        actionsRun: run.actionsRun,
        startedAt: run.startedAt.toISOString(),
        finishedAt: run.finishedAt?.toISOString() ?? null,
      })),
      stats: {
        total: automations.length,
        enabled: automations.filter((automation) => automation.enabled).length,
        failed: runs.filter((run) => run.status === 'FAILED').length,
      },
    };
  }

  async create(dto: CreateAutomationDto, actor: AuthUser) {
    const normalized = this.validate(dto.trigger, dto.actions, dto.conditions);
    const automation = await this.prisma.automation.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        enabled: dto.enabled ?? false,
        trigger: normalized.trigger as Prisma.InputJsonValue,
        conditions: normalized.conditions as unknown as Prisma.InputJsonValue,
        actions: normalized.actions as unknown as Prisma.InputJsonValue,
        createdById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'automation.created',
      targetType: 'automation',
      targetId: automation.id,
      metadata: { name: automation.name, enabled: automation.enabled, trigger: normalized.trigger.type },
    });
    return { automation: this.view(automation) };
  }

  async update(id: string, dto: UpdateAutomationDto, actor: AuthUser) {
    const current = await this.prisma.automation.findUnique({ where: { id } });
    if (!current) throw new NotFoundException({ code: 'AUTOMATION_NOT_FOUND', message: 'Automatisation introuvable.' });
    const trigger = dto.trigger ?? (current.trigger as Record<string, unknown>);
    const actions = dto.actions ?? (current.actions as Array<Record<string, unknown>>);
    const conditions = dto.conditions ?? (current.conditions as Record<string, unknown> | null) ?? {};
    const normalized = this.validate(trigger, actions, conditions);
    const automation = await this.prisma.automation.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
        ...(dto.trigger ? { trigger: normalized.trigger as Prisma.InputJsonValue } : {}),
        ...(dto.conditions ? { conditions: normalized.conditions as Prisma.InputJsonValue } : {}),
        ...(dto.actions ? { actions: normalized.actions as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'automation.updated',
      targetType: 'automation',
      targetId: id,
      metadata: { name: automation.name, enabled: automation.enabled },
    });
    return { automation: this.view(automation) };
  }

  async toggle(id: string, enabled: boolean, actor: AuthUser) {
    const automation = await this.prisma.automation.update({ where: { id }, data: { enabled } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'automation.toggled',
      targetType: 'automation',
      targetId: id,
      metadata: { enabled, name: automation.name },
    });
    return { automation: this.view(automation) };
  }

  async remove(id: string, actor: AuthUser) {
    const automation = await this.prisma.automation.findUnique({ where: { id } });
    if (!automation) throw new NotFoundException({ code: 'AUTOMATION_NOT_FOUND', message: 'Automatisation introuvable.' });
    await this.prisma.automation.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'automation.deleted',
      targetType: 'automation',
      targetId: id,
      metadata: { name: automation.name },
    });
    return { success: true };
  }

  async run(id: string, actor: AuthUser) {
    const automation = await this.prisma.automation.findUnique({ where: { id } });
    if (!automation) throw new NotFoundException({ code: 'AUTOMATION_NOT_FOUND', message: 'Automatisation introuvable.' });
    const run = await this.execute(automation, { source: 'MANUAL' }, `Manuel par ${actor.displayName || actor.email}`);
    return { run };
  }

  async detail(id: string) {
    const automation = await this.prisma.automation.findUnique({ where: { id } });
    if (!automation) throw new NotFoundException({ code: 'AUTOMATION_NOT_FOUND', message: 'Automatisation introuvable.' });
    const runs = await this.prisma.automationRun.findMany({
      where: { automationId: id },
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
    return {
      automation: this.view(automation),
      runs: runs.map((run) => ({
        id: run.id,
        status: run.status,
        trigger: run.triggerLabel,
        detail: run.detail,
        actionsRun: run.actionsRun,
        startedAt: run.startedAt.toISOString(),
        finishedAt: run.finishedAt?.toISOString() ?? null,
      })),
    };
  }

  // ------------------------------------------------------------- declencheurs

  @Cron(CronExpression.EVERY_MINUTE)
  async scheduledTick(): Promise<void> {
    if (this.scheduledRunning) return;
    this.scheduledRunning = true;
    try {
      const automations = await this.prisma.automation.findMany({ where: { enabled: true } });
      for (const automation of automations) {
        const trigger = automation.trigger as unknown as TriggerDefinition;
        if (trigger?.type !== 'INTERVAL') continue;
        const everyMinutes = Math.min(Math.max(Number(trigger.everyMinutes ?? 15), 1), 1440);
        if (automation.lastRunAt && Date.now() - automation.lastRunAt.getTime() < everyMinutes * 60_000) {
          continue;
        }
        await this.executeSafely(automation, { source: 'SCHEDULE' }, `Intervalle de ${everyMinutes} min`);
      }
    } catch (error) {
      this.logger.warn(
        `Planificateur d'automatisations en echec : ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.scheduledRunning = false;
    }
  }

  async onServerEvent(context: AutomationContext): Promise<void> {
    const automations = await this.prisma.automation.findMany({ where: { enabled: true } });
    for (const automation of automations) {
      const trigger = automation.trigger as unknown as TriggerDefinition;
      if (trigger?.type !== 'EVENT') continue;
      if (trigger.eventType && trigger.eventType !== context.eventType) continue;
      if (trigger.severity && trigger.severity !== context.severity) continue;
      if (!this.conditionsMatch(automation, context)) continue;
      if (automation.lastRunAt && Date.now() - automation.lastRunAt.getTime() < METRIC_COOLDOWN_MS) continue;
      await this.executeSafely(automation, context, `Evenement ${context.eventType ?? 'quelconque'}`);
    }
  }

  async onMetrics(context: AutomationContext): Promise<void> {
    const automations = await this.prisma.automation.findMany({ where: { enabled: true } });
    for (const automation of automations) {
      const trigger = automation.trigger as unknown as TriggerDefinition;
      if (trigger?.type !== 'METRIC') continue;
      if (!this.metricMatches(trigger, context)) continue;
      if (!this.conditionsMatch(automation, context)) continue;
      if (automation.lastRunAt && Date.now() - automation.lastRunAt.getTime() < METRIC_COOLDOWN_MS) continue;
      await this.executeSafely(
        automation,
        context,
        `${trigger.metric ?? 'metrique'} ${trigger.operator ?? '>'} ${trigger.value ?? 0}`,
      );
    }
  }

  // ---------------------------------------------------------------- execution

  private async executeSafely(
    automation: Automation,
    context: AutomationContext,
    triggerLabel: string,
  ): Promise<void> {
    try {
      await this.execute(automation, context, triggerLabel);
    } catch (error) {
      this.logger.warn(
        `Automatisation ${automation.id} en echec : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async execute(
    automation: Automation,
    context: AutomationContext,
    triggerLabel: string,
  ): Promise<{
    id: string;
    status: string;
    trigger: string;
    detail: string | null;
    actionsRun: number;
    startedAt: string;
    finishedAt: string | null;
  }> {
    const startedAt = new Date();
    const actions = (automation.actions as unknown as ActionsDefinition[]) ?? [];
    const details: string[] = [];
    let actionsRun = 0;
    let status: 'SUCCEEDED' | 'FAILED' = 'SUCCEEDED';

    for (const action of actions) {
      try {
        const result = await this.runAction(action, context);
        details.push(result);
        actionsRun += 1;
      } catch (error) {
        status = 'FAILED';
        const message = error instanceof Error ? error.message : String(error);
        details.push(`${action.type}: ${message}`);
        this.logger.warn(`Automatisation ${automation.id} — action ${action.type} en echec : ${message}`);
      }
    }

    const finishedAt = new Date();
    const [run] = await Promise.all([
      this.prisma.automationRun.create({
        data: {
          automationId: automation.id,
          status,
          triggerLabel: triggerLabel.slice(0, 120),
          detail: details.join('\n').slice(0, 4000) || null,
          actionsRun,
          startedAt,
          finishedAt,
        },
      }),
      this.prisma.automation.update({ where: { id: automation.id }, data: { lastRunAt: finishedAt } }),
    ]);
    await this.prisma.automationRun.deleteMany({
      where: {
        automationId: automation.id,
        id: { notIn: (await this.prisma.automationRun.findMany({
          where: { automationId: automation.id },
          orderBy: { startedAt: 'desc' },
          take: 200,
          select: { id: true },
        })).map((entry) => entry.id) },
      },
    }).catch(() => undefined);

    return {
      id: run.id,
      status: run.status,
      trigger: run.triggerLabel,
      detail: run.detail,
      actionsRun: run.actionsRun,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null,
    };
  }

  private async runAction(action: ActionsDefinition, context: AutomationContext): Promise<string> {
    if (action.type === 'NOTIFY') {
      const title = (action.title || `Automatisation — ${context.serverName ?? 'reseau'}`).slice(0, 190);
      const body = (action.body || context.message || 'Condition remplie.').slice(0, 4000);
      await this.notifications.notifyPermission('automations.view', {
        level: action.level && NOTIFICATION_LEVELS.includes(action.level) ? action.level : 'INFO',
        title,
        body,
        link: context.serverId ? `/servers/${context.serverId}` : '/modules/automations',
      });
      return `Notification envoyee : ${title}`;
    }

    if (action.type === 'CONSOLE') {
      const serverId = action.serverId || context.serverId;
      if (!serverId) throw new Error('Aucun serveur cible pour la commande console.');
      const command = (action.command || '').trim();
      if (!command) throw new Error('Commande console vide.');
      if (command.length > 500) throw new Error('Commande console trop longue (500 caracteres).');
      if (/^\s*(quit|exit)\b/i.test(command)) throw new Error('Commande interdite par la politique de securite.');
      await this.prisma.agentCommand.create({
        data: {
          serverId,
          type: 'CONSOLE',
          payload: { command },
        },
      });
      return `Commande console envoyee a ${context.serverName ?? serverId}.`;
    }

    if (action.type === 'WEBHOOK') {
      const message = (action.message || context.message || '').trim();
      if (!message) throw new Error('Message webhook vide.');
      await this.sendConfiguredWebhook(message.slice(0, 1900));
      return 'Message Discord envoye.';
    }

    throw new Error(`Action inconnue : ${String((action as { type?: unknown }).type)}`);
  }

  private async sendConfiguredWebhook(content: string): Promise<void> {
    const config = await this.prisma.patchNotesIntegration.findFirst();
    if (!config?.enabled) {
      throw new ServiceUnavailableException({
        code: 'DISCORD_NOT_CONFIGURED',
        message: 'Aucun webhook Discord actif. Configurez-le dans Parametres > Patch notes.',
      });
    }
    const url = this.crypto.decrypt(config.encryptedDiscordWebhook);
    const response = await fetchWithTimeout(
      `${url}?wait=true`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      },
      DISCORD_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw new Error(`Discord a repondu HTTP ${response.status}.`);
    }
  }

  // ---------------------------------------------------------------- validation

  private validate(
    triggerInput: Record<string, unknown>,
    actionsInput: Array<Record<string, unknown>>,
    conditionsInput: Record<string, unknown> | null | undefined,
  ): { trigger: Record<string, unknown>; actions: ActionsDefinition[]; conditions: ConditionsDefinition } {
    const type = String(triggerInput?.type ?? '').toUpperCase();
    if (!['INTERVAL', 'EVENT', 'METRIC'].includes(type)) {
      throw new BadRequestException({
        code: 'AUTOMATION_TRIGGER_INVALID',
        message: 'Le declencheur doit etre INTERVAL, EVENT ou METRIC.',
      });
    }
    const trigger: TriggerDefinition = { type: type as TriggerType };

    if (type === 'INTERVAL') {
      const everyMinutes = Number(triggerInput.everyMinutes ?? 15);
      if (!Number.isInteger(everyMinutes) || everyMinutes < 1 || everyMinutes > 1440) {
        throw new BadRequestException({ code: 'AUTOMATION_INTERVAL_INVALID', message: 'Intervalle entre 1 et 1440 minutes.' });
      }
      trigger.everyMinutes = everyMinutes;
    } else if (type === 'EVENT') {
      const eventType = String(triggerInput.eventType ?? '').toUpperCase();
      if (eventType && !EVENT_TYPES.includes(eventType)) {
        throw new BadRequestException({ code: 'AUTOMATION_EVENT_INVALID', message: 'Type d evenement inconnu.' });
      }
      const severity = String(triggerInput.severity ?? '').toUpperCase();
      if (severity && !SEVERITIES.includes(severity)) {
        throw new BadRequestException({ code: 'AUTOMATION_SEVERITY_INVALID', message: 'Severite inconnue.' });
      }
      trigger.eventType = eventType || undefined;
      trigger.severity = severity || undefined;
    } else {
      const metric = String(triggerInput.metric ?? 'players');
      if (!['players', 'luaErrors', 'cpuPercent'].includes(metric)) {
        throw new BadRequestException({ code: 'AUTOMATION_METRIC_INVALID', message: 'Metrique inconnue.' });
      }
      const operator = String(triggerInput.operator ?? '>');
      if (!['>', '>=', '<', '<='].includes(operator)) {
        throw new BadRequestException({ code: 'AUTOMATION_OPERATOR_INVALID', message: 'Comparateur inconnu.' });
      }
      const value = Number(triggerInput.value ?? 0);
      if (!Number.isFinite(value) || value < 0) {
        throw new BadRequestException({ code: 'AUTOMATION_VALUE_INVALID', message: 'Seuil invalide.' });
      }
      trigger.metric = metric as TriggerDefinition['metric'];
      trigger.operator = operator as TriggerDefinition['operator'];
      trigger.value = value;
    }

    if (!Array.isArray(actionsInput) || actionsInput.length === 0 || actionsInput.length > 8) {
      throw new BadRequestException({ code: 'AUTOMATION_ACTIONS_INVALID', message: 'Ajoutez entre 1 et 8 actions.' });
    }

    const actions: ActionsDefinition[] = actionsInput.map((entry) => {
      const actionType = String(entry?.type ?? '').toUpperCase();
      if (!['NOTIFY', 'CONSOLE', 'WEBHOOK'].includes(actionType)) {
        throw new BadRequestException({ code: 'AUTOMATION_ACTION_INVALID', message: 'Type d action inconnu.' });
      }
      const action: ActionsDefinition = { type: actionType as ActionType };
      if (actionType === 'NOTIFY') {
        const title = String(entry.title ?? '').trim();
        if (!title) throw new BadRequestException({ code: 'AUTOMATION_NOTIFY_TITLE', message: 'Le titre de la notification est requis.' });
        action.title = title.slice(0, 190);
        action.body = String(entry.body ?? '').trim().slice(0, 4000);
        const level = String(entry.level ?? 'INFO').toUpperCase();
        action.level = (NOTIFICATION_LEVELS.includes(level) ? level : 'INFO') as ActionsDefinition['level'];
      } else if (actionType === 'CONSOLE') {
        const command = String(entry.command ?? '').trim();
        if (!command) throw new BadRequestException({ code: 'AUTOMATION_COMMAND_EMPTY', message: 'La commande console est requise.' });
        if (command.length > 500) {
          throw new BadRequestException({ code: 'AUTOMATION_COMMAND_LONG', message: 'Commande console limitee a 500 caracteres.' });
        }
        action.command = command;
        if (entry.serverId) action.serverId = String(entry.serverId).slice(0, 32);
      } else {
        const message = String(entry.message ?? '').trim();
        if (!message) throw new BadRequestException({ code: 'AUTOMATION_WEBHOOK_EMPTY', message: 'Le message Discord est requis.' });
        action.message = message.slice(0, 1900);
      }
      return action;
    });

    const conditions: ConditionsDefinition = {};
    if (conditionsInput?.serverId) conditions.serverId = String(conditionsInput.serverId).slice(0, 32);
    if (conditionsInput?.minPlayers !== undefined) {
      const minPlayers = Number(conditionsInput.minPlayers);
      if (!Number.isFinite(minPlayers) || minPlayers < 0) {
        throw new BadRequestException({ code: 'AUTOMATION_CONDITION_INVALID', message: 'Seuil de joueurs invalide.' });
      }
      conditions.minPlayers = Math.round(minPlayers);
    }

    return {
      trigger: trigger as unknown as Record<string, unknown>,
      actions,
      conditions,
    };
  }

  private conditionsMatch(automation: Automation, context: AutomationContext): boolean {
    const conditions = (automation.conditions as unknown as ConditionsDefinition | null) ?? {};
    if (conditions.serverId && conditions.serverId !== context.serverId) return false;
    if (conditions.minPlayers !== undefined && (context.players ?? 0) < conditions.minPlayers) return false;
    return true;
  }

  private metricMatches(trigger: TriggerDefinition, context: AutomationContext): boolean {
    const actual =
      trigger.metric === 'players'
        ? context.players
        : trigger.metric === 'luaErrors'
          ? context.luaErrors
          : trigger.metric === 'cpuPercent'
            ? context.cpuPercent
            : undefined;
    if (actual === undefined || actual === null) return false;
    const expected = trigger.value ?? 0;
    switch (trigger.operator) {
      case '>=':
        return actual >= expected;
      case '<':
        return actual < expected;
      case '<=':
        return actual <= expected;
      default:
        return actual > expected;
    }
  }

  private view(automation: Automation) {
    return {
      id: automation.id,
      name: automation.name,
      description: automation.description,
      enabled: automation.enabled,
      trigger: automation.trigger,
      conditions: automation.conditions,
      actions: automation.actions,
      lastRunAt: automation.lastRunAt?.toISOString() ?? null,
      createdAt: automation.createdAt.toISOString(),
      updatedAt: automation.updatedAt.toISOString(),
    };
  }
}
