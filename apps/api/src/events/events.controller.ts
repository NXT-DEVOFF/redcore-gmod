import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateEventDto, UpdateEventDto } from './dto';
import { EventsService } from './events.service';

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('events.view')
  @ApiOperation({ summary: 'Agenda des evenements RP : liste filtree, serveurs et statistiques' })
  async list(
    @Query('scope') scope: unknown,
    @Query('serverId') serverId: unknown,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.events.list(scope, serverId, actor);
  }

  @Post()
  @RequirePermissions('events.manage')
  @ApiOperation({ summary: 'Cree un evenement RP (statut initial Planifie)' })
  async create(@Body() dto: CreateEventDto, @CurrentUser() actor: AuthUser) {
    const event = await this.events.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'event.created',
      targetType: 'rp-event',
      targetId: event.id,
      metadata: {
        title: event.title,
        category: event.category,
        status: event.status,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        location: event.location,
        capacity: event.capacity,
        serverId: event.serverId,
        serverName: event.serverName,
      },
    });
    return { event };
  }

  @Patch(':id')
  @RequirePermissions('events.manage')
  @ApiOperation({ summary: 'Met a jour un evenement RP (champs partiels)' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateEventDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.events.update(id, dto, actor);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'event.updated',
        targetType: 'rp-event',
        targetId: id,
        metadata: {
          title: result.after.title,
          category: result.after.category,
          status: result.after.status,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { event: result.event };
  }

  @Delete(':id')
  @RequirePermissions('events.manage')
  @ApiOperation({ summary: 'Supprime un evenement RP' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const event = await this.events.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'event.deleted',
      targetType: 'rp-event',
      targetId: id,
      metadata: {
        title: event.title,
        category: event.category,
        status: event.status,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        serverId: event.serverId,
        serverName: event.serverName,
      },
    });
    return { success: true };
  }
}
