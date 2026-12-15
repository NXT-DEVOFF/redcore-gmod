import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateTeamGoalDto, UpdateTeamGoalDto } from './dto';
import { GoalsService } from './goals.service';

@ApiTags('goals')
@Controller('goals')
export class GoalsController {
  constructor(
    private readonly goals: GoalsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('goals.view')
  @ApiOperation({ summary: 'Objectifs d’equipe : liste filtree et statistiques' })
  async list(@Query('q') q: unknown, @Query('scope') scope: unknown) {
    return this.goals.list(q, scope);
  }

  @Post()
  @RequirePermissions('goals.manage')
  @ApiOperation({ summary: 'Ajoute un objectif d’equipe (statut initial En cours)' })
  async create(@Body() dto: CreateTeamGoalDto, @CurrentUser() actor: AuthUser) {
    const goal = await this.goals.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'goal.created',
      targetType: 'team-goal',
      targetId: goal.id,
      metadata: {
        title: goal.title,
        owner: goal.owner,
        status: goal.status,
        progress: goal.progress,
        dueDate: goal.dueDate,
      },
    });
    return { goal };
  }

  @Patch(':id')
  @RequirePermissions('goals.manage')
  @ApiOperation({ summary: 'Met a jour un objectif d’equipe (champs partiels)' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateTeamGoalDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.goals.update(id, dto);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'goal.updated',
        targetType: 'team-goal',
        targetId: id,
        metadata: {
          title: result.after.title,
          owner: result.after.owner,
          status: result.after.status,
          progress: result.after.progress,
          dueDate: result.after.dueDate,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { goal: result.goal };
  }

  @Delete(':id')
  @RequirePermissions('goals.manage')
  @ApiOperation({ summary: 'Supprime un objectif d’equipe' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const goal = await this.goals.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'goal.deleted',
      targetType: 'team-goal',
      targetId: id,
      metadata: {
        title: goal.title,
        owner: goal.owner,
        status: goal.status,
        progress: goal.progress,
        dueDate: goal.dueDate,
      },
    });
    return { success: true };
  }
}
