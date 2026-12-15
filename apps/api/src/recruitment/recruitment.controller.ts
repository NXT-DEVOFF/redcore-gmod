import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateRecruitmentCandidateDto, UpdateRecruitmentCandidateDto } from './dto';
import { RecruitmentService } from './recruitment.service';

@ApiTags('recruitment')
@Controller('recruitment')
export class RecruitmentController {
  constructor(
    private readonly recruitment: RecruitmentService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('recruitment.view')
  @ApiOperation({ summary: 'Recrutements staff : candidatures filtrees et statistiques' })
  async list(@Query('q') q: unknown, @Query('status') status: unknown) {
    return this.recruitment.list(q, status);
  }

  @Post()
  @RequirePermissions('recruitment.manage')
  @ApiOperation({ summary: 'Ajoute une candidature staff (statut initial Nouvelle)' })
  async create(@Body() dto: CreateRecruitmentCandidateDto, @CurrentUser() actor: AuthUser) {
    const candidate = await this.recruitment.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'recruitment.candidate.created',
      targetType: 'recruitment-candidate',
      targetId: candidate.id,
      metadata: {
        candidateName: candidate.candidateName,
        position: candidate.position,
        status: candidate.status,
      },
    });
    return { candidate };
  }

  @Patch(':id')
  @RequirePermissions('recruitment.manage')
  @ApiOperation({ summary: 'Met a jour une candidature staff (champs partiels)' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateRecruitmentCandidateDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.recruitment.update(id, dto);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'recruitment.candidate.updated',
        targetType: 'recruitment-candidate',
        targetId: id,
        metadata: {
          candidateName: result.after.candidateName,
          position: result.after.position,
          status: result.after.status,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { candidate: result.candidate };
  }

  @Delete(':id')
  @RequirePermissions('recruitment.manage')
  @ApiOperation({ summary: 'Supprime une candidature staff' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const candidate = await this.recruitment.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'recruitment.candidate.deleted',
      targetType: 'recruitment-candidate',
      targetId: id,
      metadata: {
        candidateName: candidate.candidateName,
        position: candidate.position,
        status: candidate.status,
      },
    });
    return { success: true };
  }
}
