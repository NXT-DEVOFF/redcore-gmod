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
  REWARD_ITEM_CLASS_MAX,
  REWARD_ITEM_CLASS_REGEX,
  REWARD_ITEM_QUANTITY_MAX,
  REWARD_ITEM_QUANTITY_MIN,
  REWARD_NAME_MAX,
  REWARD_NAME_MIN,
  REWARD_REASON_MAX,
  type RewardGrantStatus,
  type RewardKind,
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
  kind: RewardKind;
  amount: number;
  itemClass: string | null;
  quantity: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RewardGrantView {
  id: string;
  rewardId: string | null;
  rewardName: string;
  kind: RewardKind;
  amount: number;
  itemClass: string | null;
  quantity: number;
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
    completedItems: number;
    completedVehicles: number;
  };
}

/**
 * Recompenses en jeu : catalogue de primes (argent, objet ou vehicule) et
 * attribution controlee via une commande agent. Le statut n'est COMPLETED
 * qu'apres l'accuse de l'agent du serveur cible.
 */
@Injectable()
export class RewardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly liveState: LiveStateService,
    private readonly audit: AuditService,
  ) {}

  async overview(): Promise<RewardsOverview> {
    const [
      rewards,
      grants,
      totalGrants,
      pending,
      completed,
      failed,
      completedSum,
      completedItemsSum,
      completedVehicles,
    ] = await Promise.all([
      this.prisma.reward.findMany({ orderBy: [{ enabled: 'desc' }, { name: 'asc' }] }),
      this.prisma.rewardGrant.findMany({ orderBy: { createdAt: 'desc' }, take: 80 }),
      this.prisma.rewardGrant.count(),
      this.prisma.rewardGrant.count({ where: { status: 'PENDING' } }),
      this.prisma.rewardGrant.count({ where: { status: 'COMPLETED' } }),
      this.prisma.rewardGrant.count({ where: { status: 'FAILED' } }),
      this.prisma.rewardGrant.aggregate({
        where: { status: 'COMPLETED', kind: 'MONEY' },
        _sum: { amount: true },
      }),
      this.prisma.rewardGrant.aggregate({
        where: { status: 'COMPLETED', kind: 'ITEM' },
        _sum: { quantity: true },
      }),
      this.prisma.rewardGrant.count({ where: { status: 'COMPLETED', kind: 'VEHICLE' } }),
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
        completedItems: completedItemsSum._sum.quantity ?? 0,
        completedVehicles,
      },
    };
  }

  async createReward(input: CreateRewardDto, actor: AuthUser): Promise<RewardView> {
    const name = this.cleanName(input.name);
    const description = this.cleanDescription(input.description ?? null);
    const kind = input.kind ?? 'MONEY';
    const itemClass = this.cleanItemClass(input.itemClass ?? null, kind);
    const quantity = this.cleanQuantity(input.quantity, kind);
    const amount = this.cleanAmountForKind(input.amount, kind);
    const reward = await this.prisma.reward.create({
      data: {
        name,
        description,
        kind,
        amount,
        itemClass,
        quantity,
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
      metadata: {
        name: reward.name,
        kind: reward.kind,
        amount: reward.amount,
        itemClass: reward.itemClass,
        quantity: reward.quantity,
        enabled: reward.enabled,
      },
    });
    return this.toView(reward);
  }

  async updateReward(id: string, input: UpdateRewardDto, actor: AuthUser): Promise<RewardView> {
    const existing = await this.prisma.reward.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'REWARD_NOT_FOUND', message: 'Recompense introuvable.' });
    }
    const nextKind = input.kind ?? existing.kind;
    const sameKind = nextKind === existing.kind;
    const rawItemClass =
      input.itemClass !== undefined ? input.itemClass : sameKind ? existing.itemClass : null;
    const rawQuantity =
      input.quantity !== undefined ? input.quantity : sameKind ? existing.quantity : undefined;
    const rawAmount =
      input.amount !== undefined ? input.amount : sameKind ? existing.amount : undefined;
    const itemClass = this.cleanItemClass(rawItemClass, nextKind);
    const quantity = this.cleanQuantity(rawQuantity, nextKind);
    const amount = this.cleanAmountForKind(rawAmount, nextKind);

    const data: Prisma.RewardUpdateInput = { kind: nextKind, itemClass, quantity, amount };
    if (input.name !== undefined) data.name = this.cleanName(input.name);
    if (input.description !== undefined) data.description = this.cleanDescription(input.description);
    if (input.enabled !== undefined) data.enabled = input.enabled;

    const reward = await this.prisma.reward.update({ where: { id: existing.id }, data });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'reward.catalog.updated',
      targetType: 'reward',
      targetId: reward.id,
      metadata: {
        name: reward.name,
        kind: reward.kind,
        amount: reward.amount,
        itemClass: reward.itemClass,
        quantity: reward.quantity,
        enabled: reward.enabled,
      },
    });
    return this.toView(reward);
  }

  async deleteReward(id: string, actor: AuthUser): Promise<{ success: true; id: string }> {
    const existing = await this.prisma.reward.findUnique({
      where: { id },
      select: { id: true, name: true, kind: true, itemClass: true, quantity: true, amount: true },
    });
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
      metadata: {
        name: existing.name,
        kind: existing.kind,
        itemClass: existing.itemClass,
        quantity: existing.quantity,
        amount: existing.amount,
      },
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
    if (reward.kind !== 'MONEY' && !reward.itemClass) {
      throw new BadRequestException({
        code: 'REWARD_ITEM_CLASS_MISSING',
        message: 'Cette recompense ne contient aucune classe GMod.',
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
    const steamAccount = await this.prisma.steamAccount.findUnique({
      where: { steamId: input.steamId },
      select: { status: true },
    });
    if (steamAccount && steamAccount.status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'STEAM_ACCOUNT_INACTIVE',
        message: 'Le compte joueur Steam est suspendu ou desactive : recompense refusee.',
      });
    }

    const reason = this.cleanReason(input.reason);
    const actorLabel = (actor.displayName.trim() || actor.email).slice(0, 190);
    const playerName = (target.name || input.steamId).slice(0, 120);
    const commandReason = `${reward.name} : ${reason}`.slice(0, REWARD_REASON_MAX);
    const commandType =
      reward.kind === 'MONEY' ? 'GIVE_MONEY' : reward.kind === 'ITEM' ? 'GIVE_ITEM' : 'GIVE_VEHICLE';

    const created = await this.prisma.$transaction(async (tx) => {
      const grant = await tx.rewardGrant.create({
        data: {
          rewardId: reward.id,
          rewardName: reward.name,
          kind: reward.kind,
          amount: reward.amount,
          itemClass: reward.itemClass,
          quantity: reward.quantity,
          steamId: input.steamId,
          playerName,
          serverId: server.id,
          serverName: server.name,
          reason,
          grantedById: actor.id,
          grantedByLabel: actorLabel,
        },
      });
      const payload =
        reward.kind === 'MONEY'
          ? {
              grantId: grant.id,
              steamId: input.steamId,
              amount: reward.amount,
              reason: commandReason,
            }
          : {
              grantId: grant.id,
              steamId: input.steamId,
              itemClass: reward.itemClass,
              quantity: reward.quantity,
              reason: commandReason,
            };
      const command = await tx.agentCommand.create({
        data: {
          serverId: server.id,
          type: commandType,
          payload: payload as Prisma.InputJsonValue,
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
        kind: reward.kind,
        amount: reward.amount,
        itemClass: reward.itemClass,
        quantity: reward.quantity,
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

  private cleanAmount(value: number | undefined): number {
    if (
      value === undefined ||
      !Number.isInteger(value) ||
      value < REWARD_AMOUNT_MIN ||
      value > REWARD_AMOUNT_MAX
    ) {
      throw new BadRequestException({
        code: 'REWARD_AMOUNT_INVALID',
        message: `Le montant doit etre un entier entre ${REWARD_AMOUNT_MIN} et ${REWARD_AMOUNT_MAX}.`,
      });
    }
    return value;
  }

  private cleanAmountForKind(value: number | undefined, kind: RewardKind): number {
    if (kind !== 'MONEY') {
      if (value !== undefined && value !== 0) {
        throw new BadRequestException({
          code: 'REWARD_AMOUNT_NOT_ALLOWED',
          message: 'Une recompense en objet ou vehicule ne doit pas avoir de montant.',
        });
      }
      return 0;
    }
    return this.cleanAmount(value);
  }

  private cleanItemClass(value: string | null, kind: RewardKind): string | null {
    if (kind === 'MONEY') {
      if (value !== null && value.trim() !== '') {
        throw new BadRequestException({
          code: 'REWARD_ITEM_CLASS_NOT_ALLOWED',
          message: 'Une recompense en argent ne doit pas avoir de classe GMod.',
        });
      }
      return null;
    }
    if (typeof value !== 'string') {
      throw new BadRequestException({
        code: 'REWARD_ITEM_CLASS_REQUIRED',
        message: 'La classe GMod est obligatoire pour un objet ou un vehicule.',
      });
    }
    const itemClass = value.trim();
    if (
      itemClass.length === 0 ||
      itemClass.length > REWARD_ITEM_CLASS_MAX ||
      !REWARD_ITEM_CLASS_REGEX.test(itemClass)
    ) {
      throw new BadRequestException({
        code: 'REWARD_ITEM_CLASS_INVALID',
        message: `Classe GMod invalide : ${REWARD_ITEM_CLASS_MAX} caracteres maximum, lettres, chiffres, tirets et underscores.`,
      });
    }
    return itemClass;
  }

  private cleanQuantity(value: number | undefined, kind: RewardKind): number {
    if (kind === 'MONEY') {
      if (value !== undefined && value !== 1) {
        throw new BadRequestException({
          code: 'REWARD_QUANTITY_NOT_ALLOWED',
          message: 'Une recompense en argent ne doit pas avoir de quantite.',
        });
      }
      return 1;
    }
    if (kind === 'VEHICLE') {
      if (value !== undefined && value !== 1) {
        throw new BadRequestException({
          code: 'REWARD_VEHICLE_QUANTITY_INVALID',
          message: 'Un vehicule se remet toujours a l’unite.',
        });
      }
      return 1;
    }
    const quantity = value ?? 1;
    if (
      !Number.isInteger(quantity) ||
      quantity < REWARD_ITEM_QUANTITY_MIN ||
      quantity > REWARD_ITEM_QUANTITY_MAX
    ) {
      throw new BadRequestException({
        code: 'REWARD_QUANTITY_INVALID',
        message: `La quantite doit etre un entier entre ${REWARD_ITEM_QUANTITY_MIN} et ${REWARD_ITEM_QUANTITY_MAX}.`,
      });
    }
    return quantity;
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
      kind: reward.kind,
      amount: reward.amount,
      itemClass: reward.itemClass,
      quantity: reward.quantity,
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
      kind: grant.kind,
      amount: grant.amount,
      itemClass: grant.itemClass,
      quantity: grant.quantity,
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
