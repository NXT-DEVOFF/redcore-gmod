import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type SanctionAppeal, type SanctionAppealStatus } from '@prisma/client';
import {
  APPEAL_MESSAGE_MAX,
  APPEAL_MESSAGE_MIN,
  APPEAL_NOTE_MAX,
  APPEAL_NOTE_MIN,
  SANCTION_APPEAL_STATUSES,
  hasPermission,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SanctionsService } from '../sanctions/sanctions.service';
import type { CreateSanctionAppealDto, DecideSanctionAppealDto } from './dto';

export interface SanctionAppealSanctionView {
  id: string;
  type: string;
  reason: string;
  active: boolean;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
}

export interface SanctionAppealView {
  id: string;
  steamId: string;
  playerName: string | null;
  message: string;
  status: SanctionAppealStatus;
  reviewNote: string | null;
  reviewedByLabel: string | null;
  createdAt: string;
  reviewedAt: string | null;
  /** Une sanction etait liee au depot (les details peuvent etre masques sans sanctions.view). */
  sanctionLinked: boolean;
  sanction: SanctionAppealSanctionView | null;
}

export interface AppealsOverview {
  appeals: SanctionAppealView[];
  stats: { total: number; pending: number; accepted: number; rejected: number };
  state: 'ALL' | SanctionAppealStatus;
  page: number;
  pageSize: number;
  total: number;
  pages: number;
}

/**
 * Appels de sanctions : depot public sans compte (reponse generique, aucune
 * donnee de sanction divulguee), examen staff et decision auditee. La
 * derniere sanction active du SteamID est liee a la creation de l'appel.
 */
@Injectable()
export class AppealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sanctions: SanctionsService,
    private readonly notifications: NotificationsService,
  ) {}

  async submit(input: CreateSanctionAppealDto): Promise<{ received: true }> {
    const message = input.message.trim();
    if (message.length < APPEAL_MESSAGE_MIN || message.length > APPEAL_MESSAGE_MAX) {
      throw new BadRequestException({
        code: 'APPEAL_MESSAGE_INVALID',
        message: `Le message doit contenir entre ${APPEAL_MESSAGE_MIN} et ${APPEAL_MESSAGE_MAX} caracteres.`,
      });
    }

    const now = new Date();
    const sanction = await this.prisma.sanction.findFirst({
      where: {
        steamId: input.steamId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    const appeal = await this.prisma.sanctionAppeal.create({
      data: {
        steamId: input.steamId,
        message,
        sanctionId: sanction?.id ?? null,
      },
    });

    await this.audit.log({
      actorLabel: 'Portail public',
      action: 'appeal.submitted',
      targetType: 'sanction_appeal',
      targetId: appeal.id,
      metadata: { linkedSanction: Boolean(sanction) },
    });

    await this.notifications.notifyPermission('appeals.view', {
      level: 'INFO',
      title: 'Nouvel appel de sanction',
      body: sanction
        ? 'Un appel a ete depose sur le portail public (sanction active liee).'
        : 'Un appel a ete depose sur le portail public.',
      link: '/modules/appeals',
    });

    return { received: true };
  }

  async list(
    stateInput: string | undefined,
    qInput: string | undefined,
    pageInput: string | undefined,
    pageSizeInput: string | undefined,
    actor: AuthUser,
  ): Promise<AppealsOverview> {
    const rawState = (stateInput ?? 'ALL').trim().toUpperCase();
    if (rawState !== 'ALL' && !SANCTION_APPEAL_STATUSES.includes(rawState as SanctionAppealStatus)) {
      throw new BadRequestException({
        code: 'APPEAL_STATE_INVALID',
        message: "Etat d'appel invalide (ALL, PENDING, ACCEPTED ou REJECTED).",
      });
    }
    const state = rawState as 'ALL' | SanctionAppealStatus;
    const q = qInput?.trim().slice(0, 100) ?? '';
    const page = this.parsePositiveInt(pageInput, 1, 'APPEAL_PAGE_INVALID', 'Page invalide.');
    const pageSize = this.parsePositiveInt(
      pageSizeInput,
      25,
      'APPEAL_PAGE_SIZE_INVALID',
      'Taille de page invalide (1 a 100).',
    );
    if (pageSize > 100) {
      throw new BadRequestException({
        code: 'APPEAL_PAGE_SIZE_INVALID',
        message: 'Taille de page invalide (1 a 100).',
      });
    }

    const where: Prisma.SanctionAppealWhereInput = {
      ...(state !== 'ALL' ? { status: state } : {}),
      ...(q
        ? {
            OR: [{ steamId: { contains: q } }, { message: { contains: q } }],
          }
        : {}),
    };

    const [rows, filteredTotal, total, pending, accepted, rejected] = await Promise.all([
      this.prisma.sanctionAppeal.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.sanctionAppeal.count({ where }),
      this.prisma.sanctionAppeal.count(),
      this.prisma.sanctionAppeal.count({ where: { status: 'PENDING' } }),
      this.prisma.sanctionAppeal.count({ where: { status: 'ACCEPTED' } }),
      this.prisma.sanctionAppeal.count({ where: { status: 'REJECTED' } }),
    ]);

    return {
      appeals: await this.buildViews(rows, hasPermission(actor.permissions, 'sanctions.view')),
      stats: { total, pending, accepted, rejected },
      state,
      page,
      pageSize,
      total: filteredTotal,
      pages: Math.max(1, Math.ceil(filteredTotal / pageSize)),
    };
  }

  async decide(
    id: string,
    input: DecideSanctionAppealDto,
    actor: AuthUser,
  ): Promise<{ appeal: SanctionAppealView; sanctionRevoked: boolean }> {
    const existing = await this.prisma.sanctionAppeal.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'APPEAL_NOT_FOUND', message: 'Appel introuvable.' });
    }
    if (existing.status !== 'PENDING') {
      throw new ConflictException({
        code: 'APPEAL_ALREADY_DECIDED',
        message: 'Cet appel a deja ete traite.',
      });
    }

    const note = input.note.trim();
    if (note.length < APPEAL_NOTE_MIN || note.length > APPEAL_NOTE_MAX) {
      throw new BadRequestException({
        code: 'APPEAL_NOTE_INVALID',
        message: `La note doit contenir entre ${APPEAL_NOTE_MIN} et ${APPEAL_NOTE_MAX} caracteres.`,
      });
    }

    // Verifie la sanction cible et la permission AVANT de revendiquer la decision.
    let sanctionToRevoke: string | null = null;
    if (input.status === 'ACCEPTED' && input.revokeSanction && existing.sanctionId) {
      const sanction = await this.prisma.sanction.findUnique({ where: { id: existing.sanctionId } });
      const active = Boolean(
        sanction &&
          !sanction.revokedAt &&
          (sanction.expiresAt === null || sanction.expiresAt.getTime() > Date.now()),
      );
      if (active && sanction) {
        if (!hasPermission(actor.permissions, 'sanctions.manage')) {
          throw new ForbiddenException({
            code: 'APPEAL_REVOKE_FORBIDDEN',
            message: 'La permission sanctions.manage est requise pour lever la sanction liee.',
          });
        }
        sanctionToRevoke = sanction.id;
      }
    }

    const now = new Date();
    const reviewerLabel = (actor.displayName.trim() || actor.email).slice(0, 190);
    // Transition conditionnelle : un seul traitement concurrent peut passer PENDING -> decide.
    const claimed = await this.prisma.sanctionAppeal.updateMany({
      where: { id: existing.id, status: 'PENDING' },
      data: {
        status: input.status,
        reviewNote: note,
        reviewedById: actor.id,
        reviewedByLabel: reviewerLabel,
        reviewedAt: now,
      },
    });
    if (claimed.count === 0) {
      throw new ConflictException({
        code: 'APPEAL_ALREADY_DECIDED',
        message: 'Cet appel a deja ete traite.',
      });
    }

    let sanctionRevoked = false;
    if (sanctionToRevoke) {
      try {
        await this.sanctions.revoke(
          sanctionToRevoke,
          { reason: `Appel accepte : ${note}`.slice(0, 500) },
          actor,
        );
        sanctionRevoked = true;
      } catch (error) {
        const code =
          error instanceof BadRequestException
            ? (error.getResponse() as { code?: string } | undefined)?.code
            : undefined;
        if (code !== 'SANCTION_ALREADY_REVOKED') {
          const current = await this.prisma.sanction.findUnique({
            where: { id: sanctionToRevoke },
            select: { revokedAt: true },
          });
          if (!current?.revokedAt) {
            // Echec reel de la levee : la decision est annulee pour permettre une nouvelle tentative.
            await this.prisma.sanctionAppeal.updateMany({
              where: { id: existing.id, status: input.status, reviewedAt: now },
              data: {
                status: 'PENDING',
                reviewNote: null,
                reviewedById: null,
                reviewedByLabel: null,
                reviewedAt: null,
              },
            });
            throw error;
          }
          sanctionRevoked = true;
        }
      }
    }

    const updated = await this.prisma.sanctionAppeal.findUnique({ where: { id: existing.id } });
    if (!updated) {
      throw new NotFoundException({ code: 'APPEAL_NOT_FOUND', message: 'Appel introuvable.' });
    }

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: input.status === 'ACCEPTED' ? 'appeal.accepted' : 'appeal.rejected',
      targetType: 'sanction_appeal',
      targetId: updated.id,
      metadata: {
        steamId: existing.steamId,
        sanctionId: existing.sanctionId,
        sanctionRevoked,
        note,
      },
    });

    const [appeal] = await this.buildViews([updated], hasPermission(actor.permissions, 'sanctions.view'));
    return { appeal, sanctionRevoked };
  }

  private parsePositiveInt(
    input: string | undefined,
    fallback: number,
    code: string,
    message: string,
  ): number {
    if (input === undefined || input === '') return fallback;
    const trimmed = input.trim();
    if (!/^\d+$/.test(trimmed)) {
      throw new BadRequestException({ code, message });
    }
    const value = Number.parseInt(trimmed, 10);
    if (!Number.isInteger(value) || value < 1) {
      throw new BadRequestException({ code, message });
    }
    return value;
  }

  private async buildViews(
    rows: SanctionAppeal[],
    includeSanctionDetails: boolean,
  ): Promise<SanctionAppealView[]> {
    if (rows.length === 0) return [];
    const sanctionIds = includeSanctionDetails
      ? [...new Set(rows.map((row) => row.sanctionId).filter((id): id is string => Boolean(id)))]
      : [];
    const steamIds = [...new Set(rows.map((row) => row.steamId))];

    const sanctions = sanctionIds.length
      ? await this.prisma.sanction.findMany({
          where: { id: { in: sanctionIds } },
          select: {
            id: true,
            type: true,
            reason: true,
            expiresAt: true,
            revokedAt: true,
            revokedReason: true,
            createdAt: true,
          },
        })
      : [];
    const players = steamIds.length
      ? await this.prisma.player.findMany({
          where: { steamId: { in: steamIds } },
          select: { steamId: true, name: true },
        })
      : [];

    const now = Date.now();
    const sanctionMap = new Map(sanctions.map((sanction) => [sanction.id, sanction]));
    const playerMap = new Map(players.map((player) => [player.steamId, player.name]));

    return rows.map((row) => {
      const sanction = includeSanctionDetails && row.sanctionId ? sanctionMap.get(row.sanctionId) : undefined;
      return {
        id: row.id,
        steamId: row.steamId,
        playerName: playerMap.get(row.steamId) ?? null,
        message: row.message,
        status: row.status,
        reviewNote: row.reviewNote,
        reviewedByLabel: row.reviewedByLabel,
        createdAt: row.createdAt.toISOString(),
        reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
        sanctionLinked: Boolean(row.sanctionId),
        sanction: sanction
          ? {
              id: sanction.id,
              type: sanction.type,
              reason: sanction.reason,
              active:
                !sanction.revokedAt &&
                (sanction.expiresAt === null || sanction.expiresAt.getTime() > now),
              createdAt: sanction.createdAt.toISOString(),
              expiresAt: sanction.expiresAt ? sanction.expiresAt.toISOString() : null,
              revokedAt: sanction.revokedAt ? sanction.revokedAt.toISOString() : null,
              revokedReason: sanction.revokedReason,
            }
          : null,
      };
    });
  }
}
