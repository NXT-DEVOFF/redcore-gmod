import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type RecruitmentCandidate } from '@prisma/client';
import {
  RECRUITMENT_MAX_CANDIDATES,
  RECRUITMENT_QUERY_MAX,
  RECRUITMENT_STATUS_KEYS,
  recruitmentStatusLabel,
  type RecruitmentCandidateView,
  type RecruitmentStatus,
  type RecruitmentView,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateRecruitmentCandidateDto,
  UpdateRecruitmentCandidateDto,
} from './dto';

export interface RecruitmentSnapshot {
  candidateName: string;
  position: string;
  contact: string;
  motivation: string;
  internalNote: string | null;
  status: RecruitmentStatus;
}

export interface RecruitmentUpdateResult {
  candidate: RecruitmentCandidateView;
  changed: boolean;
  changedFields: string[];
  before: RecruitmentSnapshot | null;
  after: RecruitmentSnapshot;
}

function queryText(value: unknown, field: string): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') {
    throw new BadRequestException({
      code: 'INVALID_QUERY',
      message: `Le paramètre ${field} doit être une seule valeur texte.`,
    });
  }
  return value.trim();
}

@Injectable()
export class RecruitmentService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: unknown, status: unknown): Promise<RecruitmentView> {
    const where: Prisma.RecruitmentCandidateWhereInput = {};

    const query = queryText(q, 'q');
    if (query.length > RECRUITMENT_QUERY_MAX) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: `La recherche est limitée à ${RECRUITMENT_QUERY_MAX} caractères.`,
      });
    }
    if (query) {
      where.OR = [
        { candidateName: { contains: query } },
        { position: { contains: query } },
        { contact: { contains: query } },
      ];
    }

    const statusFilter = queryText(status, 'status').toUpperCase();
    if (statusFilter) {
      if (!RECRUITMENT_STATUS_KEYS.includes(statusFilter as RecruitmentStatus)) {
        throw new BadRequestException({
          code: 'INVALID_STATUS',
          message: 'Statut de candidature invalide.',
        });
      }
      where.status = statusFilter as RecruitmentStatus;
    }

    const [candidates, grouped] = await Promise.all([
      this.prisma.recruitmentCandidate.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: RECRUITMENT_MAX_CANDIDATES,
      }),
      this.prisma.recruitmentCandidate.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const counts: Record<RecruitmentStatus, number> = {
      NEW: 0,
      REVIEW: 0,
      INTERVIEW: 0,
      ACCEPTED: 0,
      REJECTED: 0,
    };
    for (const row of grouped) {
      counts[row.status as RecruitmentStatus] = row._count._all;
    }

    return {
      candidates: candidates.map((candidate) => this.toView(candidate)),
      stats: {
        total: counts.NEW + counts.REVIEW + counts.INTERVIEW + counts.ACCEPTED + counts.REJECTED,
        new: counts.NEW,
        review: counts.REVIEW,
        interview: counts.INTERVIEW,
        accepted: counts.ACCEPTED,
        rejected: counts.REJECTED,
      },
    };
  }

  async create(
    dto: CreateRecruitmentCandidateDto,
    actor: AuthUser,
  ): Promise<RecruitmentCandidateView> {
    const count = await this.prisma.recruitmentCandidate.count();
    if (count >= RECRUITMENT_MAX_CANDIDATES) {
      throw new BadRequestException({
        code: 'RECRUITMENT_LIMIT',
        message: `Limite de ${RECRUITMENT_MAX_CANDIDATES} candidatures atteinte : supprimez une candidature avant d’en créer une nouvelle.`,
      });
    }

    const candidate = await this.prisma.recruitmentCandidate.create({
      data: {
        candidateName: dto.candidateName,
        position: dto.position,
        contact: dto.contact,
        motivation: dto.motivation,
        internalNote: dto.internalNote?.trim() || null,
        status: 'NEW',
        createdById: actor.id,
        createdByLabel: this.authorLabel(actor),
      },
    });
    return this.toView(candidate);
  }

  async update(
    id: string,
    dto: UpdateRecruitmentCandidateDto,
  ): Promise<RecruitmentUpdateResult> {
    const existing = await this.prisma.recruitmentCandidate.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'RECRUITMENT_CANDIDATE_NOT_FOUND',
        message: 'Candidature introuvable.',
      });
    }

    const nextCandidateName = dto.candidateName ?? existing.candidateName;
    const nextPosition = dto.position ?? existing.position;
    const nextContact = dto.contact ?? existing.contact;
    const nextMotivation = dto.motivation ?? existing.motivation;
    const nextInternalNote =
      dto.internalNote === undefined ? existing.internalNote : dto.internalNote?.trim() || null;
    const nextStatus = (dto.status ?? existing.status) as RecruitmentStatus;

    const changedFields: string[] = [];
    if (nextCandidateName !== existing.candidateName) changedFields.push('candidateName');
    if (nextPosition !== existing.position) changedFields.push('position');
    if (nextContact !== existing.contact) changedFields.push('contact');
    if (nextMotivation !== existing.motivation) changedFields.push('motivation');
    if (nextInternalNote !== existing.internalNote) changedFields.push('internalNote');
    if (nextStatus !== existing.status) changedFields.push('status');

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      return {
        candidate: this.toView(existing),
        changed: false,
        changedFields,
        before: null,
        after: before,
      };
    }

    let updated: RecruitmentCandidate;
    try {
      updated = await this.prisma.recruitmentCandidate.update({
        where: { id },
        data: {
          candidateName: nextCandidateName,
          position: nextPosition,
          contact: nextContact,
          motivation: nextMotivation,
          internalNote: nextInternalNote,
          status: nextStatus,
        },
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'RECRUITMENT_CANDIDATE_NOT_FOUND',
          message: 'Candidature introuvable.',
        });
      }
      throw error;
    }

    return {
      candidate: this.toView(updated),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  async remove(id: string): Promise<RecruitmentCandidateView> {
    const existing = await this.prisma.recruitmentCandidate.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'RECRUITMENT_CANDIDATE_NOT_FOUND',
        message: 'Candidature introuvable.',
      });
    }
    try {
      await this.prisma.recruitmentCandidate.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({
          code: 'RECRUITMENT_CANDIDATE_NOT_FOUND',
          message: 'Candidature introuvable.',
        });
      }
      throw error;
    }
    return this.toView(existing);
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return label || 'Équipe';
  }

  private snapshot(candidate: RecruitmentCandidate): RecruitmentSnapshot {
    return {
      candidateName: candidate.candidateName,
      position: candidate.position,
      contact: candidate.contact,
      motivation: candidate.motivation,
      internalNote: candidate.internalNote,
      status: candidate.status as RecruitmentStatus,
    };
  }

  private toView(candidate: RecruitmentCandidate): RecruitmentCandidateView {
    return {
      id: candidate.id,
      candidateName: candidate.candidateName,
      position: candidate.position,
      contact: candidate.contact,
      motivation: candidate.motivation,
      internalNote: candidate.internalNote,
      status: candidate.status as RecruitmentStatus,
      statusLabel: recruitmentStatusLabel(candidate.status),
      createdById: candidate.createdById,
      createdByLabel: candidate.createdByLabel,
      createdAt: candidate.createdAt.toISOString(),
      updatedAt: candidate.updatedAt.toISOString(),
    };
  }
}
