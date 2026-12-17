import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { hasPermission } from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { WatchPlayerScreenDto } from './dto';
import { PlayerScreenService } from './player-screen.service';
import { PlayersService } from './players.service';

@ApiTags('players')
@Controller('players')
export class PlayersController {
  constructor(
    private readonly players: PlayersService,
    private readonly screen: PlayerScreenService,
  ) {}

  @Get()
  @RequirePermissions('players.view')
  @ApiOperation({ summary: 'Annuaire des joueurs vus par les agents' })
  async list(
    @Query('q') q?: string,
    @Query('serverId') serverId?: string,
    @Query('online') online?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.players.list({
      q: q?.trim() || undefined,
      serverId: serverId?.trim() || undefined,
      onlineOnly: online === 'true',
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 25,
    });
  }

  @Get(':id')
  @RequirePermissions('players.view')
  async detail(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.players.detail(id, {
      includeSteamAccount: hasPermission(actor.permissions, 'steam-accounts.view'),
      includeScreenLog: hasPermission(actor.permissions, 'players.screen'),
    });
  }

  @Post(':id/screen/watch')
  @HttpCode(200)
  @RequirePermissions('players.screen')
  @ApiOperation({ summary: "Demarre, renouvele ou arrete l'observation de l'ecran en jeu" })
  async watchScreen(
    @Param('id') id: string,
    @Body() dto: WatchPlayerScreenDto,
    @CurrentUser() actor: AuthUser,
    @Req() request: Request,
  ) {
    return this.screen.watch(id, dto.active, actor, AuditService.context(request));
  }

  @Get(':id/screen')
  @RequirePermissions('players.screen')
  // 4 polls/s par observateur : 1200/min couvre 5 onglets ou membres du staff
  // derriere une meme adresse IP sans bloquer l'observation.
  @Throttle({ default: { limit: 1200, ttl: 60_000 } })
  @ApiOperation({ summary: "Derniere image d'ecran en jeu du joueur (memoire, ephemeres ; ?since= pour eviter de renvoyer une image inchangee)" })
  async screenFrame(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Query('since') since?: string,
  ) {
    const revision = since && /^\d{1,15}$/.test(since) ? Number(since) : null;
    return this.screen.getScreen(id, actor, revision);
  }
}
