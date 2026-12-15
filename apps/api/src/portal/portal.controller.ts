import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/types';
import { CreatePortalPostDto, UpdatePortalPostDto } from './dto';
import { PortalService } from './portal.service';

@ApiTags('portal')
@Controller('portal')
export class PortalController {
  constructor(
    private readonly portal: PortalService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Portail joueur public : etat des serveurs et actualites publiees' })
  async overview() {
    return this.portal.publicOverview();
  }

  @Get('posts')
  @RequirePermissions('portal.view')
  @ApiOperation({ summary: 'Actualites du portail (brouillons inclus)' })
  async listPosts() {
    return this.portal.listPosts();
  }

  @Post('posts')
  @RequirePermissions('portal.manage')
  @ApiOperation({ summary: 'Cree une actualite (brouillon ou publiee)' })
  async createPost(@Body() dto: CreatePortalPostDto, @CurrentUser() actor: AuthUser) {
    const post = await this.portal.createPost(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'portal.post.created',
      targetType: 'portal-post',
      targetId: post.id,
      metadata: { title: post.title, status: post.status, pinned: post.pinned },
    });
    return { post };
  }

  @Patch('posts/:id')
  @RequirePermissions('portal.manage')
  @ApiOperation({ summary: 'Met a jour une actualite ou change son etat de publication' })
  async updatePost(
    @Param('id') id: string,
    @Body() dto: UpdatePortalPostDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const post = await this.portal.updatePost(id, dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'portal.post.updated',
      targetType: 'portal-post',
      targetId: post.id,
      metadata: { title: post.title, status: post.status, pinned: post.pinned },
    });
    return { post };
  }

  @Delete('posts/:id')
  @RequirePermissions('portal.manage')
  @ApiOperation({ summary: 'Supprime une actualite' })
  async deletePost(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const result = await this.portal.deletePost(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'portal.post.deleted',
      targetType: 'portal-post',
      targetId: id,
    });
    return result;
  }
}
