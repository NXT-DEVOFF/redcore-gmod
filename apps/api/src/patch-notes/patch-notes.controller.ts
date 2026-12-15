import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreatePatchNoteDto, GeneratePatchNoteDto, UpdatePatchNotesConfigDto } from './dto';
import { PatchNotesService } from './patch-notes.service';

@ApiTags('patch-notes')
@Controller('patch-notes')
@RequirePermissions('discord.manage')
export class PatchNotesController {
  constructor(
    private readonly patchNotes: PatchNotesService,
    private readonly audit: AuditService,
  ) {}

  @Get('config')
  @ApiOperation({ summary: 'Configuration des patch notes (secrets masques)' })
  async config() {
    return this.patchNotes.getConfig();
  }

  @Put('config')
  @ApiOperation({ summary: 'Enregistre le webhook Discord et la cle du fournisseur IA' })
  async updateConfig(@Body() dto: UpdatePatchNotesConfigDto, @CurrentUser() actor: AuthUser) {
    const config = await this.patchNotes.saveConfig({ ...dto, actor });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'patchnote.config.updated',
      targetType: 'patch-notes',
      targetId: 'config',
      metadata: {
        provider: config.aiProvider,
        model: config.aiModel,
        enabled: config.enabled,
        webhookRetained: !dto.discordWebhook,
        keyRetained: !dto.aiApiKey,
      },
    });
    return config;
  }

  @Get()
  @ApiOperation({ summary: 'Historique des patch notes (50 dernieres)' })
  async list() {
    return this.patchNotes.list();
  }

  @Post('generate')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Genere une patch note a partir de notes internes' })
  async generate(@Body() dto: GeneratePatchNoteDto, @CurrentUser() actor: AuthUser) {
    const generated = await this.patchNotes.generate(dto);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'patchnote.generated',
      targetType: 'patch-note',
      metadata: {
        version: generated.version,
        provider: generated.provider,
        model: generated.model,
        contentLength: generated.content.length,
      },
    });
    return generated;
  }

  @Post()
  @ApiOperation({ summary: 'Enregistre une patch note et la publie si demande' })
  async create(@Body() dto: CreatePatchNoteDto, @CurrentUser() actor: AuthUser) {
    const note = await this.patchNotes.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'patchnote.created',
      targetType: 'patch-note',
      targetId: note.id,
      metadata: {
        version: note.version,
        status: note.status,
        sendRequested: Boolean(dto.sendToDiscord),
      },
    });
    if (note.status === 'SENT') {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'patchnote.sent',
        targetType: 'patch-note',
        targetId: note.id,
        metadata: { version: note.version, discordMessageId: note.discordMessageId },
      });
    }
    return note;
  }

  @Post(':id/send')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Publie une patch note existante sur Discord' })
  async send(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const note = await this.patchNotes.sendNote(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'patchnote.sent',
      targetType: 'patch-note',
      targetId: note.id,
      metadata: { version: note.version, discordMessageId: note.discordMessageId },
    });
    return note;
  }
}
