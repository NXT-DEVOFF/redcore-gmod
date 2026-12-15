import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateStaffShiftDto, UpdateStaffShiftDto } from './dto';
import { PlanningService } from './planning.service';

@ApiTags('planning')
@Controller('planning')
export class PlanningController {
  constructor(
    private readonly planning: PlanningService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('planning.view')
  @ApiOperation({ summary: 'Planning staff : creneaux filtres et statistiques' })
  async list(@Query('q') q: unknown, @Query('scope') scope: unknown) {
    return this.planning.list(q, scope);
  }

  @Post()
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Ajoute un creneau de garde (statut derive des horaires)' })
  async create(@Body() dto: CreateStaffShiftDto, @CurrentUser() actor: AuthUser) {
    const shift = await this.planning.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'planning.shift.created',
      targetType: 'planning-shift',
      targetId: shift.id,
      metadata: {
        title: shift.title,
        assignee: shift.assignee,
        startsAt: shift.startsAt,
        endsAt: shift.endsAt,
        notes: shift.notes,
      },
    });
    return { shift };
  }

  @Patch(':id')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Met a jour un creneau de garde (champs partiels)' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateStaffShiftDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.planning.update(id, dto);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'planning.shift.updated',
        targetType: 'planning-shift',
        targetId: id,
        metadata: {
          title: result.after.title,
          assignee: result.after.assignee,
          startsAt: result.after.startsAt,
          endsAt: result.after.endsAt,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { shift: result.shift };
  }

  @Delete(':id')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Supprime un creneau de garde' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const shift = await this.planning.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'planning.shift.deleted',
      targetType: 'planning-shift',
      targetId: id,
      metadata: {
        title: shift.title,
        assignee: shift.assignee,
        startsAt: shift.startsAt,
        endsAt: shift.endsAt,
        notes: shift.notes,
      },
    });
    return { success: true };
  }
}
