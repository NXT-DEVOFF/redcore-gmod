import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateKnowledgeArticleDto, UpdateKnowledgeArticleDto } from './dto';
import { KnowledgeService } from './knowledge.service';

@ApiTags('knowledge')
@Controller('knowledge')
export class KnowledgeController {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('knowledge.view')
  @ApiOperation({ summary: 'Base de connaissances : articles filtres et statistiques' })
  async list(
    @Query('q') q: unknown,
    @Query('category') category: unknown,
    @Query('status') status: unknown,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.knowledge.list(q, category, status, actor);
  }

  @Post()
  @RequirePermissions('knowledge.manage')
  @ApiOperation({ summary: 'Cree un article de la base de connaissances' })
  async create(@Body() dto: CreateKnowledgeArticleDto, @CurrentUser() actor: AuthUser) {
    const article = await this.knowledge.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'knowledge.article.created',
      targetType: 'knowledge-article',
      targetId: article.id,
      metadata: {
        title: article.title,
        category: article.category,
        status: article.status,
        pinned: article.pinned,
      },
    });
    return { article };
  }

  @Patch(':id')
  @RequirePermissions('knowledge.manage')
  @ApiOperation({ summary: 'Met a jour un article de la base de connaissances' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateKnowledgeArticleDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.knowledge.update(id, dto);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'knowledge.article.updated',
        targetType: 'knowledge-article',
        targetId: id,
        metadata: {
          title: result.after.title,
          category: result.after.category,
          status: result.after.status,
          pinned: result.after.pinned,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { article: result.article };
  }

  @Delete(':id')
  @RequirePermissions('knowledge.manage')
  @ApiOperation({ summary: 'Supprime un article de la base de connaissances' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const article = await this.knowledge.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'knowledge.article.deleted',
      targetType: 'knowledge-article',
      targetId: id,
      metadata: {
        title: article.title,
        category: article.category,
        status: article.status,
        pinned: article.pinned,
      },
    });
    return { success: true };
  }
}
