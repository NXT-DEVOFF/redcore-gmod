import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Reward, type RewardGrant } from '@prisma/client';
import {
  REWARD_AMOUNT_MAX,
  REWARD_AMOUNT_MIN,
  REWARD_DESCRIPTION_MAX,
  REWARD_NAME_MAX,
  REWARD_NAME_MIN,
  REWARD_REASON_MAX,
  type RewardGrantStatus,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { LiveStateService } from '../common/live-state.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRewardDto, CreateRewardGrantDto, UpdateRewardDto } from './dto';

export interface RewardView {
  id: string;
  name: string;
  description: string | null;
  amount: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RewardGrantView {
  id: string;
  rewardId: string | null;
  rewardName: string;
  amount: number;
  steamId: string;
  playerName: string;
  serverId: string | null;
  serverName: string | null;
  reason: string;
  status: RewardGrantStatus;
  error: string | null;
  grantedByLabel: string;
  createdAt: string;
  completedAt: string | null;
}

export interface RewardOnlinePlayer {
  steamId: string;
  name: string;
  serverId: string;
  serverName: string;
}

export interface RewardsOverview {
  rewards: RewardView[];
  grants: RewardGrantView[];
  onlinePlayers: RewardOnlinePlayer[];
  stats: {
    rewards: number;
    enabledRewards: number;
    grants: number;
    pending: number;
    completed: number;
    failed: number;
    completedAmount: number;
  };
}

/**
 * Recompenses en jeu : catalogue de primes et attribution controlee via une
 * commande agent GIVE_MONEY. L'argent n'est modifie en jeu que lorsque l'agent
 * du serveur cible accuse la commande ; le statut est alors COMPLETED ou FAILED.
 */
@Injectable()
export class RewardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly audit: AuditService,
  ) {}

  async overview(): Promise<RewardsOverview> {
    const [rewards, grants, totalGrants, pending, completed, failed, completedSum] = await Promise.all([
      this.prisma.reward.findMany({ orderBy: [{ enabled: 'desc' }, { name: 'asc' }] }),
      this.prisma.rewardGrant.findMany({ orderBy: { createdAt: 'desc' }, take: 80 }),
      this.prisma.rewardGrant.count(),
      this.prisma.rewardGrant.count({ where: { status: 'PENDING' } }),
      this.prisma.rewardGrant.count({ where: { status: 'COMPLETED' } }),
      this.prisma.rewardGrant.count({ where: { status: 'FAILED' } }),
      this.prisma.rewardGrant.aggregate({ where: { status: 'COMPLETED' }, _sum: { amount: true } }),
    ]);
    const onlineServerIds = this.liveState.onlineAgents();
    const onlineServers = onlineServerIds.length
      ? await this.prisma.gameServer.findMany({
          where: { id: { in: onlineServerIds } },
          select: { id: true, name: true },
        })
      : [];
    const serverNames = new Map(onlineServers.map((server) => [server.id, server.name]));
    const onlinePlayers: RewardOnlinePlayer[] = [];
    for (const serverId of onlineServerIds) {
      for (const player of this.liveState.getPlayers(serverId)) {
        onlinePlayers.push({
          steamId: player.steamId,
          name: player.name,
          serverId,
          serverName: serverNames.get(serverId) ?? 'Serveur inconnu',
        });
      }
    }
    onlinePlayers.sort((a, b) => a.name.localeCompare(b.name) || a.steamId.localeCompare(b.steamId));

    return {
      rewards: rewards.map((reward) => this.toView(reward)),
      grants: grants.map((grant) => this.toGrantView(grant)),
      onlinePlayers,
      stats: {
        rewards: rewards.length,
        enabledRewards: rewards.filter((reward) => reward.enabled).length,
        grants: totalGrants,
        pending,
        completed,
        failed,
        completedAmount: completedSum._sum.amount ?? 0,
      },
    };
  }

  async createReward(input: CreateRewardDto, actor: AuthUser): Promise<RewardView> {
    const name = this.cleanName(input.name);
    const description = this.cleanDescription(input.description ?? null);
    const amount = this.cleanAmount(input.amount);
    const reward = await this.prisma.reward.create({
      data: {
        name,
        description,
        amount,
        enabled: input.enabled ?? true,
        createdById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'reward.catalog.created',
      targetType: 'reward',
      targetId: reward.id,
      metadata: { name: reward.name, amount: reward.amount, enabled: reward.enabled },
    });
    return this.toView(reward);
  }

  async updateReward(id: string, input: UpdateRewardDto, actor: AuthUser): Promise<RewardView> {
    const existing = await this.prisma.reward.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'REWARD_NOT_FOUND', message: 'Recompense introuvable.' });
    }
    const data: Prisma.RewardUpdateInput = {};
    if (input.name !== undefined) data.name = this.cleanName(input.name);
    if (input.description !== undefined) data.description = this.cleanDescription(input.description);
    if (input.amount !== undefined) data.amount = this.cleanAmount(input.amount);
    if (input.enabled !== undefined) data.enabled = input.enabled;
    const reward = await this.prisma.reward.update({ where: { id: existing.id }, data });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'reward.catalog.updated',
      targetType: 'reward',
      targetId: reward.id,
      metadata: { name: reward.name, amount: reward.amount, enabled: reward.enabled },
    });
    return this.toView(reward);
  }

  async deleteReward(id: string, actor: AuthUser): Promise<{ success: true; id: string }> {
    const existing = await this.prisma.reward.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!existing) {
      throw new NotFoundException({ code: 'REWARD_NOT_FOUND', message: 'Recompense introuvable.' });
    }
    await this.prisma.reward.delete({ where: { id: existing.id } });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'reward.catalog.deleted',
      targetType: 'reward',
      targetId: existing.id,
      metadata: { name: existing.name },
    });
    return { success: true, id: existing.id };
  }

  async grantReward(input: CreateRewardGrantDto, actor: AuthUser): Promise<RewardGrantView> {
    const reward = await this.prisma.reward.findUnique({ where: { id: input.rewardId } });
    if (!reward) {
      throw new NotFoundException({ code: 'REWARD_NOT_FOUND', message: 'Recompense introuvable.' });
    }
    if (!reward.enabled) {
      throw new BadRequestException({
        code: 'REWARD_DISABLED',
        message: 'Cette recompense est desactivee.',
      });
    }
    const server = await this.prisma.gameServer.findUnique({
      where: { id: input.serverId },
      select: { id: true, name: true },
    });
    if (!server) {
      throw new NotFoundException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    }
    if (!this.liveState.isAgentOnline(server.id)) {
      throw new ConflictException({
        code: 'REWARD_AGENT_OFFLINE',
        message: "L'agent du serveur est hors ligne : recompense non envoyee.",
      });
    }
    const target = this.liveState.getPlayers(server.id).find((player) => player.steamId === input.steamId);
    if (!target) {
      throw new BadRequestException({
        code: 'REWARD_PLAYER_OFFLINE',
        message: 'Le joueur doit etre connecte sur le serveur choisi pour recevoir la recompense.',
      });
    }

    const reason = this.cleanReason(input.reason);
    const actorLabel = (actor.displayName.trim() || actor.email).slice(0, 190);
    const playerName = (target.name || input.steamId).slice(0, 120);
    const commandReason = `${reward.name} : ${reason}`.slice(0, REWARD_REASON_MAX);

    const created = await this.prisma.$transaction(async (tx) => {
      const grant = await tx.rewardGrant.create({
        data: {
          rewardId: reward.id,
          rewardName: reward.name,
          amount: reward.amount,
          steamId: input.steamId,
          playerName,
          serverId: server.id,
          serverName: server.name,
          reason,
          grantedById: actor.id,
          grantedByLabel: actorLabel,
        },
      });
      const command = await tx.agentCommand.create({
        data: {
          serverId: server.id,
          type: 'GIVE_MONEY',
          payload: {
            grantId: grant.id,
            steamId: input.steamId,
            amount: reward.amount,
            reason: commandReason,
          } as Prisma.InputJsonValue,
          requestedById: actor.id,
        },
      });
      return tx.rewardGrant.update({
        where: { id: grant.id },
        data: { commandId: command.id },
      });
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'reward.granted',
      targetType: 'reward_grant',
      targetId: created.id,
      metadata: {
        rewardId: reward.id,
        rewardName: reward.name,
        amount: reward.amount,
        steamId: input.steamId,
        playerName,
        serverId: server.id,
        commandId: created.commandId,
        reason,
      },
    });
    return this.toGrantView(created);
  }

  private cleanName(value: string): string {
    const name = value.trim();
    if (name.length < REWARD_NAME_MIN || name.length > REWARD_NAME_MAX) {
      throw new BadRequestException({
        code: 'REWARD_NAME_INVALID',
        message: `Le nom doit contenir entre ${REWARD_NAME_MIN} et ${REWARD_NAME_MAX} caracteres.`,
      });
    }
    return name;
  }

  private cleanDescription(value: string | null): string | null {
    if (value === null) return null;
    const description = value.trim();
    if (description.length > REWARD_DESCRIPTION_MAX) {
      throw new BadRequestException({
        code: 'REWARD_DESCRIPTION_TOO_LONG',
        message: `La description ne doit pas depasser ${REWARD_DESCRIPTION_MAX} caracteres.`,
      });
    }
    return description || null;
  }

  private cleanAmount(value: number): number {
    if (!Number.isInteger(value) || value < REWARD_AMOUNT_MIN || value > REWARD_AMOUNT_MAX) {
      throw new BadRequestException({
        code: 'REWARD_AMOUNT_INVALID',
        message: `Le montant doit etre un entier entre ${REWARD_AMOUNT_MIN} et ${REWARD_AMOUNT_MAX}.`,
      });
    }
    return value;
  }

  private cleanReason(value: string): string {
    const reason = value.trim();
    if (reason.length < 3 || reason.length > REWARD_REASON_MAX) {
      throw new BadRequestException({
        code: 'REWARD_REASON_INVALID',
        message: `Le motif doit contenir entre 3 et ${REWARD_REASON_MAX} caracteres.`,
      });
    }
    return reason;
  }

  private toView(reward: Reward): RewardView {
    return {
      id: reward.id,
      name: reward.name,
      description: reward.description,
      amount: reward.amount,
      enabled: reward.enabled,
      createdAt: reward.createdAt.toISOString(),
      updatedAt: reward.updatedAt.toISOString(),
    };
  }

  private toGrantView(grant: RewardGrant): RewardGrantView {
    return {
      id: grant.id,
      rewardId: grant.rewardId,
      rewardName: grant.rewardName,
      amount: grant.amount,
      steamId: grant.steamId,
      playerName: grant.playerName,
      serverId: grant.serverId,
      serverName: grant.serverName,
      reason: grant.reason,
      status: grant.status,
      error: grant.error,
      grantedByLabel: grant.grantedByLabel,
      createdAt: grant.createdAt.toISOString(),
      completedAt: grant.completedAt ? grant.completedAt.toISOString() : null,
    };
  }
}
