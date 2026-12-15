import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type HandoverNote } from '@prisma/client';
import {
  HANDOVER_CATEGORIES,
  HANDOVER_MAX_NOTES,
  HANDOVER_QUERY_MAX,
  handoverCategoryLabel,
  hasPermission,
  type HandoverCategory,
  type HandoverNoteView,
  type HandoverServerView,
  type HandoverView,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateHandoverNoteDto, UpdateHandoverNoteDto } from './dto';

export interface HandoverSnapshot {
  title: string;
  content: string;
  category: HandoverCategory;
  pinned: boolean;
  serverId: string | null;
  serverName: string | null;
}

export interface HandoverUpdateResult {
  note: HandoverNoteView;
  changed: boolean;
  changedFields: string[];
  before: HandoverSnapshot | null;
  after: HandoverSnapshot;
}

/** Un simple epinglage ne compte pas comme une modification du texte. */
const EDITABLE_FIELDS = new Set(['title', 'content', 'category', 'serverId']);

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
export class HandoverService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    q: unknown,
    category: unknown,
    serverId: unknown,
    actor: AuthUser,
  ): Promise<HandoverView> {
    const where: Prisma.HandoverNoteWhereInput = {};

    const query = queryText(q, 'q');
    if (query.length > HANDOVER_QUERY_MAX) {
      throw new BadRequestException({
        code: 'INVALID_QUERY',
        message: `La recherche est limitée à ${HANDOVER_QUERY_MAX} caractères.`,
      });
    }
    if (query) {
      where.OR = [
        { title: { contains: query } },
        { content: { contains: query } },
        { authorLabel: { contains: query } },
        { serverName: { contains: query } },
      ];
    }

    const categoryFilter = queryText(category, 'category').toUpperCase();
    if (categoryFilter) {
      if (!HANDOVER_CATEGORIES.some((entry) => entry.key === categoryFilter)) {
        throw new BadRequestException({
          code: 'INVALID_CATEGORY',
          message: 'Catégorie de note invalide.',
        });
      }
      where.category = categoryFilter as HandoverCategory;
    }

    const serverFilter = queryText(serverId, 'serverId');
    if (serverFilter.length > 64) {
      throw new BadRequestException({
        code: 'INVALID_SERVER',
        message: 'Identifiant de serveur invalide.',
      });
    }
    if (serverFilter) where.serverId = serverFilter;

    const canViewServers = hasPermission(actor.permissions, 'servers.view');
    const [notes, servers, total, pinned, grouped] = await Promise.all([
      this.prisma.handoverNote.findMany({
        where,
        orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
        take: HANDOVER_MAX_NOTES,
      }),
      canViewServers
        ? this.prisma.gameServer.findMany({
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([] as HandoverServerView[]),
      this.prisma.handoverNote.count(),
      this.prisma.handoverNote.count({ where: { pinned: true } }),
      this.prisma.handoverNote.groupBy({ by: ['category'], _count: { _all: true } }),
    ]);

    const byCategory = Object.fromEntries(
      HANDOVER_CATEGORIES.map((entry) => [entry.key, 0]),
    ) as Record<HandoverCategory, number>;
    for (const row of grouped) {
      byCategory[row.category as HandoverCategory] = row._count._all;
    }

    return {
      notes: notes.map((note) => this.toView(note)),
      servers,
      stats: { total, pinned, byCategory },
    };
  }

  async create(dto: CreateHandoverNoteDto, actor: AuthUser): Promise<HandoverNoteView> {
    const count = await this.prisma.handoverNote.count();
    if (count >= HANDOVER_MAX_NOTES) {
      throw new BadRequestException({
        code: 'HANDOVER_LIMIT',
        message: `Limite de ${HANDOVER_MAX_NOTES} notes atteinte : supprimez une note avant d’en créer une nouvelle.`,
      });
    }

    let server: { id: string; name: string } | null = null;
    if (dto.serverId) {
      this.assertCanLinkServer(actor);
      server = await this.resolveServer(dto.serverId);
    }

    const note = await this.prisma.handoverNote.create({
      data: {
        title: dto.title,
        content: dto.content,
        category: dto.category,
        pinned: dto.pinned ?? false,
        serverId: server?.id ?? null,
        serverName: server?.name ?? null,
        authorId: actor.id,
        authorLabel: this.authorLabel(actor),
      },
    });
    return this.toView(note);
  }

  async update(
    id: string,
    dto: UpdateHandoverNoteDto,
    actor: AuthUser,
  ): Promise<HandoverUpdateResult> {
    const existing = await this.prisma.handoverNote.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'HANDOVER_NOTE_NOT_FOUND', message: 'Note introuvable.' });
    }

    const nextTitle = dto.title ?? existing.title;
    const nextContent = dto.content ?? existing.content;
    const nextCategory = (dto.category ?? existing.category) as HandoverCategory;
    const nextPinned = dto.pinned ?? existing.pinned;

    let nextServerId = existing.serverId;
    let nextServerName = existing.serverName;
    let serverChanged = false;
    if (dto.serverId !== undefined) {
      if (dto.serverId === null) {
        serverChanged = existing.serverId !== null || existing.serverName !== null;
        nextServerId = null;
        nextServerName = null;
      } else {
        this.assertCanLinkServer(actor);
        const server = await this.resolveServer(dto.serverId);
        serverChanged = existing.serverId !== server.id || existing.serverName !== server.name;
        nextServerId = server.id;
        nextServerName = server.name;
      }
    }

    const changedFields: string[] = [];
    if (nextTitle !== existing.title) changedFields.push('title');
    if (nextContent !== existing.content) changedFields.push('content');
    if (nextCategory !== existing.category) changedFields.push('category');
    if (nextPinned !== existing.pinned) changedFields.push('pinned');
    if (serverChanged) changedFields.push('serverId');

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      return {
        note: this.toView(existing),
        changed: false,
        changedFields,
        before: null,
        after: before,
      };
    }

    const edited = changedFields.some((field) => EDITABLE_FIELDS.has(field));
    let updated: HandoverNote;
    try {
      updated = await this.prisma.handoverNote.update({
        where: { id },
        data: {
          title: nextTitle,
          content: nextContent,
          category: nextCategory,
          pinned: nextPinned,
          serverId: nextServerId,
          serverName: nextServerName,
          ...(edited ? { editedAt: new Date() } : {}),
        },
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({ code: 'HANDOVER_NOTE_NOT_FOUND', message: 'Note introuvable.' });
      }
      throw error;
    }

    return {
      note: this.toView(updated),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  async remove(id: string): Promise<HandoverNoteView> {
    const existing = await this.prisma.handoverNote.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'HANDOVER_NOTE_NOT_FOUND', message: 'Note introuvable.' });
    }
    try {
      await this.prisma.handoverNote.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({ code: 'HANDOVER_NOTE_NOT_FOUND', message: 'Note introuvable.' });
      }
      throw error;
    }
    return this.toView(existing);
  }

  private assertCanLinkServer(actor: AuthUser): void {
    if (!hasPermission(actor.permissions, 'servers.view')) {
      throw new ForbiddenException({
        code: 'SERVERS_PERMISSION_REQUIRED',
        message: 'La permission servers.view est requise pour rattacher une note à un serveur.',
      });
    }
  }

  private async resolveServer(serverId: string): Promise<{ id: string; name: string }> {
    const server = await this.prisma.gameServer.findUnique({
      where: { id: serverId },
      select: { id: true, name: true },
    });
    if (!server) {
      throw new BadRequestException({ code: 'SERVER_NOT_FOUND', message: 'Serveur introuvable.' });
    }
    return server;
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return label || 'Équipe';
  }

  private snapshot(note: HandoverNote): HandoverSnapshot {
    return {
      title: note.title,
      content: note.content,
      category: note.category as HandoverCategory,
      pinned: note.pinned,
      serverId: note.serverId,
      serverName: note.serverName,
    };
  }

  private toView(note: HandoverNote): HandoverNoteView {
    return {
      id: note.id,
      title: note.title,
      content: note.content,
      category: note.category as HandoverCategory,
      categoryLabel: handoverCategoryLabel(note.category),
      pinned: note.pinned,
      serverId: note.serverId,
      serverName: note.serverName,
      authorId: note.authorId,
      authorLabel: note.authorLabel,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
      editedAt: note.editedAt ? note.editedAt.toISOString() : null,
    };
  }
}
