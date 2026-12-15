import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/types';
import { env } from '../config/env';
import { DiscordApplicationService } from './discord-application.service';
import { DiscordService } from './discord.service';
import { DiscordMessageDto, UpdateDiscordIntegrationDto } from './dto';

@ApiTags('discord')
@Controller('discord')
export class DiscordController {
  constructor(
    private readonly discord: DiscordService,
    private readonly application: DiscordApplicationService,
  ) {}

  @Get('status')
  @RequirePermissions('discord.manage')
  @ApiOperation({ summary: 'Etat du webhook Discord et des capacites disponibles' })
  async status(@CurrentUser() actor: AuthUser) {
    return this.discord.status(actor.id);
  }

  @Get('integration')
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'Configuration de l application Discord (secrets masques)' })
  async integration(@CurrentUser() actor: AuthUser) {
    return this.application.view(actor.id);
  }

  @Put('integration')
  @RequirePermissions('discord.manage')
  @ApiOperation({ summary: 'Enregistre l application Discord (secrets chiffres AES-256-GCM)' })
  async saveIntegration(
    @Body() dto: UpdateDiscordIntegrationDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.application.save(dto, actor);
  }

  @Post('commands/register')
  @HttpCode(200)
  @RequirePermissions('discord.manage')
  @ApiOperation({ summary: 'Enregistre les commandes slash du bot Discord' })
  async registerCommands(@CurrentUser() actor: AuthUser) {
    return this.application.registerCommands(actor);
  }

  @Post('test')
  @HttpCode(200)
  @RequirePermissions('discord.manage')
  @ApiOperation({ summary: 'Envoie un message de test reel sur le webhook configure' })
  async test(@CurrentUser() actor: AuthUser) {
    return this.discord.sendTest(actor);
  }

  @Post('messages')
  @HttpCode(200)
  @RequirePermissions('discord.manage')
  @ApiOperation({ summary: 'Publie un message administratif sur Discord' })
  async message(@Body() dto: DiscordMessageDto, @CurrentUser() actor: AuthUser) {
    return this.discord.sendMessage(dto.content, actor);
  }
}

/**
 * Liaison OAuth. Volontairement sans permission `discord.manage` : tout compte
 * authentifie peut lier son propre Discord. Le callback est public car Discord
 * revient sans cookie de session ; l'Etat HMAC signe identifie l'utilisateur.
 */
@ApiTags('discord')
@Controller('discord')
export class DiscordLinkController {
  constructor(private readonly application: DiscordApplicationService) {}

  @Get('oauth/start')
  @ApiOperation({ summary: 'Construit l URL OAuth Discord de liaison' })
  async start(@CurrentUser() actor: AuthUser) {
    return this.application.oauthStart(actor);
  }

  @Get('oauth/callback')
  @ApiOperation({ summary: 'Callback OAuth Discord (session active et Etat signe)' })
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @CurrentUser() actor: AuthUser,
    @Res() response: Response,
  ): Promise<void> {
    try {
      const target = await this.application.oauthCallback(
        typeof code === 'string' ? code : '',
        typeof state === 'string' ? state : '',
        actor.id,
      );
      response.redirect(302, target);
    } catch {
      response.redirect(302, `${env.appOrigin}/settings/integrations?discord=error`);
    }
  }

  @Delete('link')
  @ApiOperation({ summary: 'Delie le compte Discord du compte courant' })
  async unlink(@CurrentUser() actor: AuthUser) {
    return this.application.unlink(actor);
  }
}

@ApiTags('discord')
@Controller('discord')
export class DiscordInteractionsController {
  constructor(private readonly application: DiscordApplicationService) {}

  @Public()
  @Post('interactions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Endpoint public des interactions Discord (signature Ed25519)' })
  async interactions(
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-signature-ed25519') signature: string | undefined,
    @Headers('x-signature-timestamp') timestamp: string | undefined,
  ) {
    if (!signature || !timestamp || !request.rawBody) {
      throw new UnauthorizedException({
        code: 'DISCORD_SIGNATURE_MISSING',
        message: 'Signature Discord manquante.',
      });
    }
    return this.application.handleInteraction(
      request.rawBody.toString('utf8'),
      signature,
      timestamp,
    );
  }
}
