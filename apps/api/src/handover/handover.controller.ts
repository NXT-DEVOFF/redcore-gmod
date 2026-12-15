import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateHandoverNoteDto, UpdateHandoverNoteDto } from './dto';
import { HandoverService } from './handover.service';

@ApiTags('handover')
@Controller('handover')
export class HandoverController {
  constructor(
    private readonly handover: HandoverService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('handover.view')
  @ApiOperation({ summary: 'Journal de bord staff : notes, serveurs et statistiques' })
  async list(
    @Query('q') q: unknown,
    @Query('category') category: unknown,
    @Query('serverId') serverId: unknown,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.handover.list(q, category, serverId, actor);
  }

  @Post()
  @RequirePermissions('handover.manage')
  @ApiOperation({ summary: 'Cree une note dans le journal de bord' })
  async create(@Body() dto: CreateHandoverNoteDto, @CurrentUser() actor: AuthUser) {
    const note = await this.handover.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'handover.note.created',
      targetType: 'handover-note',
      targetId: note.id,
      metadata: {
        title: note.title,
        category: note.category,
        pinned: note.pinned,
        serverId: note.serverId,
      },
    });
    return { note };
  }

  @Patch(':id')
  @RequirePermissions('handover.manage')
  @ApiOperation({ summary: 'Met a jour une note du journal de bord' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateHandoverNoteDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.handover.update(id, dto, actor);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'handover.note.updated',
        targetType: 'handover-note',
        targetId: id,
        metadata: {
          title: result.after.title,
          category: result.after.category,
          pinned: result.after.pinned,
          serverId: result.after.serverId,
          serverName: result.after.serverName,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { note: result.note };
  }

  @Delete(':id')
  @RequirePermissions('handover.manage')
  @ApiOperation({ summary: 'Supprime une note du journal de bord' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const note = await this.handover.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'handover.note.deleted',
      targetType: 'handover-note',
      targetId: id,
      metadata: {
        title: note.title,
        category: note.category,
        pinned: note.pinned,
        serverId: note.serverId,
      },
    });
    return { success: true };
  }
}
