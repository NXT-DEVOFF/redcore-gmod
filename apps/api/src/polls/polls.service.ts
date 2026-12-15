import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_MAX_POLLS,
  pollOptionPercent,
  type PollOptionView,
  type PollStatus,
  type PollView,
  type PollsView,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePollDto, UpdatePollDto } from './dto';

const POLL_INCLUDE = {
  options: {
    orderBy: { position: 'asc' as const },
    include: { _count: { select: { votes: true } } },
  },
  _count: { select: { votes: true } },
} satisfies Prisma.PollInclude;

type PollWithRelations = Prisma.PollGetPayload<{ include: typeof POLL_INCLUDE }> & {
  votes: Array<{ optionId: string }>;
};

// Ne charge que le vote du compte courant, jamais ceux des autres comptes.
function pollInclude(actorId: string) {
  return {
    ...POLL_INCLUDE,
    votes: { where: { userId: actorId }, select: { optionId: true } },
  };
}

export interface PollSnapshot {
  question: string;
  description: string | null;
  status: PollStatus;
  closesAt: string | null;
}

export interface PollUpdateResult {
  poll: PollView;
  changed: boolean;
  changedFields: string[];
  before: PollSnapshot | null;
  after: PollSnapshot;
}

@Injectable()
export class PollsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: AuthUser): Promise<PollsView> {
    const rows = await this.prisma.poll.findMany({
      include: pollInclude(actor.id),
      orderBy: { createdAt: 'desc' },
      take: POLL_MAX_POLLS,
    });
    const polls = rows
      .map((poll) => this.toView(poll))
      .sort((a, b) => Number(b.isOpen) - Number(a.isOpen));
    const open = polls.filter((poll) => poll.isOpen).length;
    return {
      polls,
      stats: {
        total: polls.length,
        open,
        closed: polls.length - open,
        votes: polls.reduce((sum, poll) => sum + poll.totalVotes, 0),
      },
    };
  }

  async create(dto: CreatePollDto, actor: AuthUser): Promise<PollView> {
    const count = await this.prisma.poll.count();
    if (count >= POLL_MAX_POLLS) {
      throw new BadRequestException({
        code: 'POLL_LIMIT',
        message: `Limite de ${POLL_MAX_POLLS} sondages atteinte : supprimez un sondage avant d’en créer un nouveau.`,
      });
    }

    const options = this.normalizeOptions(dto.options);
    const closesAt = this.parseClosesAt(dto.closesAt ?? null);
    if (closesAt && closesAt.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'INVALID_CLOSES_AT',
        message: 'La date de clôture doit être dans le futur.',
      });
    }
    const description = dto.description?.trim() ? dto.description.trim() : null;

    const created = await this.prisma.poll.create({
      data: {
        question: dto.question,
        description,
        status: 'OPEN',
        closesAt,
        createdById: actor.id,
        createdByLabel: this.authorLabel(actor),
        options: {
          create: options.map((label, index) => ({ label, position: index })),
        },
      },
      include: pollInclude(actor.id),
    });
    return this.toView(created);
  }

  async update(id: string, dto: UpdatePollDto, actor: AuthUser): Promise<PollUpdateResult> {
    const existing = await this.prisma.poll.findUnique({
      where: { id },
      include: pollInclude(actor.id),
    });
    if (!existing) {
      throw new NotFoundException({ code: 'POLL_NOT_FOUND', message: 'Sondage introuvable.' });
    }

    const nextQuestion = dto.question ?? existing.question;
    const nextDescription =
      dto.description === undefined ? existing.description : dto.description?.trim() || null;
    const nextStatus = (dto.status ?? existing.status) as PollStatus;

    // Une date inchangee (au millieme pres) est acceptee telle quelle : modifier
    // un autre champ d'un sondage expire ne doit pas etre bloque par sa date passee.
    let nextClosesAt: Date | null;
    if (dto.closesAt === undefined) {
      nextClosesAt = existing.closesAt;
    } else if (dto.closesAt === null) {
      nextClosesAt = null;
    } else {
      const parsed = this.parseClosesAt(dto.closesAt);
      const unchanged =
        existing.closesAt !== null && existing.closesAt.getTime() === parsed?.getTime();
      if (!unchanged && (parsed?.getTime() ?? 0) <= Date.now()) {
        throw new BadRequestException({
          code: 'INVALID_CLOSES_AT',
          message: 'La date de clôture doit être dans le futur.',
        });
      }
      nextClosesAt = parsed;
    }

    // Reouverture explicite (status: OPEN) : une date de cloture deja passee est
    // effacee automatiquement pour que le sondage soit reellement ouvert. Une date
    // passee envoyee explicitement avec cette demande reste refusee.
    if (
      dto.status === 'OPEN' &&
      nextClosesAt !== null &&
      nextClosesAt.getTime() <= Date.now()
    ) {
      if (dto.closesAt !== undefined) {
        throw new BadRequestException({
          code: 'INVALID_CLOSES_AT',
          message: 'La date de clôture doit être dans le futur.',
        });
      }
      nextClosesAt = null;
    }

    const changedFields: string[] = [];
    if (nextQuestion !== existing.question) changedFields.push('question');
    if (nextDescription !== existing.description) changedFields.push('description');
    if (nextStatus !== existing.status) changedFields.push('status');
    if ((nextClosesAt?.getTime() ?? null) !== (existing.closesAt?.getTime() ?? null)) {
      changedFields.push('closesAt');
    }

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      return {
        poll: this.toView(existing),
        changed: false,
        changedFields,
        before: null,
        after: before,
      };
    }

    let updated: PollWithRelations;
    try {
      updated = await this.prisma.poll.update({
        where: { id },
        data: {
          question: nextQuestion,
          description: nextDescription,
          status: nextStatus,
          closesAt: nextClosesAt,
        },
        include: pollInclude(actor.id),
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({ code: 'POLL_NOT_FOUND', message: 'Sondage introuvable.' });
      }
      throw error;
    }

    return {
      poll: this.toView(updated),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  async remove(id: string): Promise<{
    question: string;
    status: PollStatus;
    closesAt: string | null;
    options: number;
    votes: number;
  }> {
    const existing = await this.prisma.poll.findUnique({
      where: { id },
      include: { _count: { select: { options: true, votes: true } } },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'POLL_NOT_FOUND', message: 'Sondage introuvable.' });
    }
    try {
      await this.prisma.poll.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({ code: 'POLL_NOT_FOUND', message: 'Sondage introuvable.' });
      }
      throw error;
    }
    return {
      question: existing.question,
      status: existing.status as PollStatus,
      closesAt: existing.closesAt?.toISOString() ?? null,
      options: existing._count.options,
      votes: existing._count.votes,
    };
  }

  async vote(id: string, optionId: string, actor: AuthUser): Promise<PollView> {
    const poll = await this.prisma.poll.findUnique({
      where: { id },
      include: {
        options: { select: { id: true } },
        votes: { where: { userId: actor.id }, select: { id: true } },
      },
    });
    if (!poll) {
      throw new NotFoundException({ code: 'POLL_NOT_FOUND', message: 'Sondage introuvable.' });
    }
    if (!this.isPollOpen(poll)) {
      throw new ConflictException({ code: 'POLL_CLOSED', message: 'Ce sondage est fermé.' });
    }
    if (!poll.options.some((option) => option.id === optionId)) {
      throw new BadRequestException({
        code: 'OPTION_NOT_FOUND',
        message: 'Option introuvable pour ce sondage.',
      });
    }
    if (poll.votes.length > 0) {
      throw new ConflictException({
        code: 'ALREADY_VOTED',
        message: 'Vous avez déjà voté à ce sondage.',
      });
    }

    try {
      await this.prisma.pollVote.create({
        data: { pollId: id, optionId, userId: actor.id },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: 'ALREADY_VOTED',
          message: 'Vous avez déjà voté à ce sondage.',
        });
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new BadRequestException({
          code: 'OPTION_NOT_FOUND',
          message: 'Option introuvable pour ce sondage.',
        });
      }
      throw error;
    }

    const updated = await this.prisma.poll.findUnique({
      where: { id },
      include: pollInclude(actor.id),
    });
    if (!updated) {
      throw new NotFoundException({ code: 'POLL_NOT_FOUND', message: 'Sondage introuvable.' });
    }
    return this.toView(updated);
  }

  private normalizeOptions(raw: string[]): string[] {
    const options = raw.map((option) => option.trim());
    if (options.length < POLL_OPTIONS_MIN || options.length > POLL_OPTIONS_MAX) {
      throw new BadRequestException({
        code: 'INVALID_OPTIONS',
        message: `Un sondage doit contenir entre ${POLL_OPTIONS_MIN} et ${POLL_OPTIONS_MAX} options.`,
      });
    }
    const normalized = options.map((option) => option.toLowerCase());
    if (new Set(normalized).size !== normalized.length) {
      throw new BadRequestException({
        code: 'DUPLICATE_OPTIONS',
        message: 'Les options du sondage doivent être différentes.',
      });
    }
    return options;
  }

  private parseClosesAt(value: string | null | undefined): Date | null {
    if (value === undefined || value === null) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException({
        code: 'INVALID_CLOSES_AT',
        message: 'Date de clôture invalide.',
      });
    }
    return parsed;
  }

  private isPollOpen(poll: { status: string; closesAt: Date | null }): boolean {
    if (poll.status !== 'OPEN') return false;
    return !poll.closesAt || poll.closesAt.getTime() > Date.now();
  }

  private snapshot(poll: {
    question: string;
    description: string | null;
    status: string;
    closesAt: Date | null;
  }): PollSnapshot {
    return {
      question: poll.question,
      description: poll.description,
      status: poll.status as PollStatus,
      closesAt: poll.closesAt?.toISOString() ?? null,
    };
  }

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return label || 'Équipe';
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private toView(poll: PollWithRelations): PollView {
    const totalVotes = poll._count.votes;
    const options: PollOptionView[] = poll.options.map((option) => ({
      id: option.id,
      label: option.label,
      position: option.position,
      votes: option._count.votes,
      percent: pollOptionPercent(option._count.votes, totalVotes),
    }));
    const isOpen = this.isPollOpen(poll);
    return {
      id: poll.id,
      question: poll.question,
      description: poll.description,
      status: poll.status as PollStatus,
      statusLabel: isOpen ? 'Ouvert' : 'Fermé',
      isOpen,
      closesAt: poll.closesAt?.toISOString() ?? null,
      createdById: poll.createdById,
      createdByLabel: poll.createdByLabel,
      createdAt: poll.createdAt.toISOString(),
      updatedAt: poll.updatedAt.toISOString(),
      totalVotes,
      options,
      userVoteOptionId: poll.votes[0]?.optionId ?? null,
    };
  }
}
