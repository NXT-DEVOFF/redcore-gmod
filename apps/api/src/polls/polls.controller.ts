import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreatePollDto, UpdatePollDto, VotePollDto } from './dto';
import { PollsService } from './polls.service';

@ApiTags('polls')
@Controller('polls')
export class PollsController {
  constructor(
    private readonly polls: PollsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('polls.view')
  @ApiOperation({ summary: 'Sondages internes : questions, options, resultats et vote du compte courant' })
  async list(@CurrentUser() actor: AuthUser) {
    return this.polls.list(actor);
  }

  @Post()
  @RequirePermissions('polls.manage')
  @ApiOperation({ summary: 'Cree un sondage (question, 2 a 8 options, cloture optionnelle)' })
  async create(@Body() dto: CreatePollDto, @CurrentUser() actor: AuthUser) {
    const poll = await this.polls.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'poll.created',
      targetType: 'poll',
      targetId: poll.id,
      metadata: {
        question: poll.question,
        status: poll.status,
        closesAt: poll.closesAt,
        options: poll.options.map((option) => option.label),
      },
    });
    return { poll };
  }

  @Patch(':id')
  @RequirePermissions('polls.manage')
  @ApiOperation({ summary: 'Met a jour un sondage ou le cloture / rouvre' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePollDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.polls.update(id, dto, actor);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'poll.updated',
        targetType: 'poll',
        targetId: id,
        metadata: {
          question: result.after.question,
          status: result.after.status,
          closesAt: result.after.closesAt,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { poll: result.poll };
  }

  @Delete(':id')
  @RequirePermissions('polls.manage')
  @ApiOperation({ summary: 'Supprime un sondage et ses votes' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const removed = await this.polls.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'poll.deleted',
      targetType: 'poll',
      targetId: id,
      metadata: removed,
    });
    return { success: true };
  }

  @Post(':id/vote')
  @HttpCode(200)
  @RequirePermissions('polls.vote')
  @ApiOperation({ summary: 'Vote pour une option (un seul vote par compte et par sondage)' })
  async vote(
    @Param('id') id: string,
    @Body() dto: VotePollDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const poll = await this.polls.vote(id, dto.optionId, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'poll.voted',
      targetType: 'poll',
      targetId: id,
      metadata: { optionId: dto.optionId, question: poll.question },
    });
    return { poll };
  }
}
