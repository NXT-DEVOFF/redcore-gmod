import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type RpEvent } from '@prisma/client';
import {
  EVENT_MAX_EVENTS,
  EVENT_SCOPES,
  eventCategoryLabel,
  eventStatusLabel,
  hasPermission,
  isEventUpcomingStatus,
  parseIsoInstant,
  type EventCategory,
  type EventsView,
  type EventServerView,
  type EventScope,
  type EventStatus,
  type RpEventView,
} from '@redcore/shared';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateEventDto, UpdateEventDto } from './dto';

export interface EventSnapshot {
  title: string;
  description: string;
  category: EventCategory;
  status: EventStatus;
  startsAt: string;
  endsAt: string;
  location: string | null;
  capacity: number | null;
  serverId: string | null;
  serverName: string | null;
}

export interface EventUpdateResult {
  event: RpEventView;
  changed: boolean;
  changedFields: string[];
  before: EventSnapshot | null;
  after: EventSnapshot;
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
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(scopeRaw: unknown, serverIdRaw: unknown, actor: AuthUser): Promise<EventsView> {
    const scopeValue = queryText(scopeRaw, 'scope').toLowerCase() || 'all';
    if (!EVENT_SCOPES.includes(scopeValue as EventScope)) {
      throw new BadRequestException({
        code: 'INVALID_SCOPE',
        message: 'Filtre d’agenda invalide.',
      });
    }
    const scope = scopeValue as EventScope;

    const serverFilter = queryText(serverIdRaw, 'serverId');
    if (serverFilter.length > 64) {
      throw new BadRequestException({
        code: 'INVALID_SERVER',
        message: 'Identifiant de serveur invalide.',
      });
    }

    const canViewServers = hasPermission(actor.permissions, 'servers.view');
    const [rows, servers, grouped] = await Promise.all([
      this.prisma.rpEvent.findMany({
        where: serverFilter ? { serverId: serverFilter } : {},
        orderBy: [{ startsAt: 'asc' }, { createdAt: 'desc' }],
        take: EVENT_MAX_EVENTS,
      }),
      canViewServers
        ? this.prisma.gameServer.findMany({
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([] as EventServerView[]),
      this.prisma.rpEvent.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const counts: Record<EventStatus, number> = {
      PLANNED: 0,
      ONGOING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const row of grouped) {
      counts[row.status as EventStatus] = row._count._all;
    }

    const events = rows
      .map((event) => this.toView(event))
      .filter((event) =>
        scope === 'all'
          ? true
          : scope === 'upcoming'
            ? isEventUpcomingStatus(event.status)
            : !isEventUpcomingStatus(event.status),
      )
      .sort((a, b) => this.compareEvents(a, b));

    return {
      events,
      servers,
      stats: {
        total: counts.PLANNED + counts.ONGOING + counts.COMPLETED + counts.CANCELLED,
        upcoming: counts.PLANNED,
        ongoing: counts.ONGOING,
        archived: counts.COMPLETED + counts.CANCELLED,
      },
    };
  }

  async create(dto: CreateEventDto, actor: AuthUser): Promise<RpEventView> {
    const count = await this.prisma.rpEvent.count();
    if (count >= EVENT_MAX_EVENTS) {
      throw new BadRequestException({
        code: 'EVENT_LIMIT',
        message: `Limite de ${EVENT_MAX_EVENTS} événements atteinte : supprimez un événement avant d’en créer un nouveau.`,
      });
    }

    const startsAt = this.parseDate(dto.startsAt, 'startsAt');
    const endsAt = this.parseDate(dto.endsAt, 'endsAt');
    if (startsAt.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'INVALID_STARTS_AT',
        message: 'La date de début doit être dans le futur.',
      });
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_PERIOD',
        message: 'La date de fin doit être après la date de début.',
      });
    }

    let server: { id: string; name: string } | null = null;
    if (dto.serverId) {
      this.assertCanLinkServer(actor);
      server = await this.resolveServer(dto.serverId);
    }

    const event = await this.prisma.rpEvent.create({
      data: {
        title: dto.title,
        description: dto.description,
        category: dto.category,
        status: 'PLANNED',
        startsAt,
        endsAt,
        location: dto.location?.trim() || null,
        capacity: dto.capacity ?? null,
        serverId: server?.id ?? null,
        serverName: server?.name ?? null,
        createdById: actor.id,
        createdByLabel: this.authorLabel(actor),
      },
    });
    return this.toView(event);
  }

  async update(id: string, dto: UpdateEventDto, actor: AuthUser): Promise<EventUpdateResult> {
    const existing = await this.prisma.rpEvent.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Événement introuvable.' });
    }

    const nextTitle = dto.title ?? existing.title;
    const nextDescription = dto.description ?? existing.description;
    const nextCategory = (dto.category ?? existing.category) as EventCategory;
    const nextStatus = (dto.status ?? existing.status) as EventStatus;
    const nextLocation =
      dto.location === undefined ? existing.location : dto.location?.trim() || null;
    const nextCapacity = dto.capacity === undefined ? existing.capacity : dto.capacity;

    // Une date inchangee (au millieme pres) reste acceptee meme si elle est
    // passee : modifier le titre d'un evenement ancien ne doit pas etre bloque.
    let nextStartsAt = existing.startsAt;
    if (dto.startsAt !== undefined) {
      const parsed = this.parseDate(dto.startsAt, 'startsAt');
      if (parsed.getTime() !== existing.startsAt.getTime() && parsed.getTime() <= Date.now()) {
        throw new BadRequestException({
          code: 'INVALID_STARTS_AT',
          message: 'La date de début doit être dans le futur.',
        });
      }
      nextStartsAt = parsed;
    }
    let nextEndsAt = existing.endsAt;
    if (dto.endsAt !== undefined) {
      nextEndsAt = this.parseDate(dto.endsAt, 'endsAt');
    }
    if (nextEndsAt.getTime() <= nextStartsAt.getTime()) {
      throw new BadRequestException({
        code: 'INVALID_PERIOD',
        message: 'La date de fin doit être après la date de début.',
      });
    }

    // Une demande explicite de statut actif exige une fin future : un evenement
    // deja termine ne peut pas etre replanifie sans etre prolonge.
    if (
      dto.status !== undefined &&
      (nextStatus === 'PLANNED' || nextStatus === 'ONGOING') &&
      nextEndsAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException({
        code: 'EVENT_ENDED',
        message:
          'Un événement dont la fin est passée doit être prolongé (date de fin future) pour être planifié ou en cours.',
      });
    }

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
    if (nextDescription !== existing.description) changedFields.push('description');
    if (nextCategory !== existing.category) changedFields.push('category');
    if (nextStatus !== existing.status) changedFields.push('status');
    if (nextStartsAt.getTime() !== existing.startsAt.getTime()) changedFields.push('startsAt');
    if (nextEndsAt.getTime() !== existing.endsAt.getTime()) changedFields.push('endsAt');
    if (nextLocation !== existing.location) changedFields.push('location');
    if (nextCapacity !== existing.capacity) changedFields.push('capacity');
    if (serverChanged) changedFields.push('serverId');

    const before = this.snapshot(existing);
    if (changedFields.length === 0) {
      return {
        event: this.toView(existing),
        changed: false,
        changedFields,
        before: null,
        after: before,
      };
    }

    let updated: RpEvent;
    try {
      updated = await this.prisma.rpEvent.update({
        where: { id },
        data: {
          title: nextTitle,
          description: nextDescription,
          category: nextCategory,
          status: nextStatus,
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          location: nextLocation,
          capacity: nextCapacity,
          serverId: nextServerId,
          serverName: nextServerName,
        },
      });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Événement introuvable.' });
      }
      throw error;
    }

    return {
      event: this.toView(updated),
      changed: true,
      changedFields,
      before,
      after: this.snapshot(updated),
    };
  }

  async remove(id: string): Promise<RpEventView> {
    const existing = await this.prisma.rpEvent.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Événement introuvable.' });
    }
    try {
      await this.prisma.rpEvent.delete({ where: { id } });
    } catch (error) {
      if (this.isMissing(error)) {
        throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Événement introuvable.' });
      }
      throw error;
    }
    return this.toView(existing);
  }

  private compareEvents(a: RpEventView, b: RpEventView): number {
    const aUpcoming = isEventUpcomingStatus(a.status);
    const bUpcoming = isEventUpcomingStatus(b.status);
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    const diff = new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    return aUpcoming ? diff : -diff;
  }

  private assertCanLinkServer(actor: AuthUser): void {
    if (!hasPermission(actor.permissions, 'servers.view')) {
      throw new ForbiddenException({
        code: 'SERVERS_PERMISSION_REQUIRED',
        message: 'La permission servers.view est requise pour rattacher un événement à un serveur.',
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

  private parseDate(value: string, field: 'startsAt' | 'endsAt'): Date {
    const parsed = parseIsoInstant(value);
    if (!parsed) {
      throw new BadRequestException({
        code: field === 'startsAt' ? 'INVALID_STARTS_AT' : 'INVALID_ENDS_AT',
        message:
          field === 'startsAt'
            ? 'Date de début invalide : format ISO 8601 complet avec fuseau requis.'
            : 'Date de fin invalide : format ISO 8601 complet avec fuseau requis.',
      });
    }
    return parsed;
  }

  private snapshot(event: RpEvent): EventSnapshot {
    return {
      title: event.title,
      description: event.description,
      category: event.category as EventCategory,
      status: event.status as EventStatus,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      location: event.location,
      capacity: event.capacity,
      serverId: event.serverId,
      serverName: event.serverName,
    };
  }

  private authorLabel(actor: AuthUser): string {
    const label = actor.displayName?.trim() || actor.username?.trim();
    return label || 'Équipe';
  }

  private isMissing(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
  }

  private toView(event: RpEvent): RpEventView {
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      category: event.category as EventCategory,
      categoryLabel: eventCategoryLabel(event.category),
      status: event.status as EventStatus,
      statusLabel: eventStatusLabel(event.status),
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt.toISOString(),
      location: event.location,
      serverId: event.serverId,
      serverName: event.serverName,
      capacity: event.capacity,
      createdById: event.createdById,
      createdByLabel: event.createdByLabel,
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
    };
  }
}

