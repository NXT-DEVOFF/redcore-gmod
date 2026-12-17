import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AnticheatService } from '../anticheat/anticheat.service';
import { AgentEconomyDto, AgentTicketReportDto } from '../operations/dto';
import { PlayerScreenService } from '../players/player-screen.service';
import { Public } from '../common/decorators/public.decorator';
import type { AgentContext, RequestWithUser } from '../common/types';
import { AgentAuthGuard } from './agent-auth.guard';
import { AgentService } from './agent.service';
import {
  AgentAddonsDto,
  AgentCommandResultDto,
  AgentConsoleDto,
  AgentDetectionsDto,
  AgentEventsDto,
  AgentHeartbeatDto,
  AgentPlayersDto,
  AgentScreenFrameDto,
} from './dto';

/**
 * Surface reservee a l'addon Lua REDCORE installe sur les serveurs de jeu.
 * Authentification par jeton d'agent (en-tetes dedies), jamais par session web.
 */
@ApiTags('agent')
@ApiHeader({ name: 'x-redcore-server', required: true, description: 'Identifiant du serveur' })
@ApiHeader({ name: 'x-redcore-token', required: true, description: 'Jeton agent' })
@Public()
@UseGuards(AgentAuthGuard)
@Throttle({ default: { limit: 600, ttl: 60_000 } })
@Controller('agent')
export class AgentController {
  constructor(
    private readonly agent: AgentService,
    private readonly anticheat: AnticheatService,
    private readonly playerScreen: PlayerScreenService,
  ) {}

  private context(request: RequestWithUser): AgentContext {
    if (!request.agentServer) throw new Error('Contexte agent manquant.');
    return request.agentServer;
  }

  @Post('heartbeat')
  @HttpCode(200)
  @ApiOperation({ summary: 'Heartbeat + metriques temps reel' })
  async heartbeat(@Req() request: RequestWithUser, @Body() dto: AgentHeartbeatDto) {
    return this.agent.heartbeat(this.context(request), dto);
  }

  @Post('players')
  @HttpCode(200)
  @ApiOperation({ summary: 'Instantane des joueurs connectes (positions incluses)' })
  async players(@Req() request: RequestWithUser, @Body() dto: AgentPlayersDto) {
    return this.agent.ingestPlayers(this.context(request), dto);
  }

  @Post('console')
  @HttpCode(200)
  @ApiOperation({ summary: 'Lignes de console / erreurs Lua' })
  async console(@Req() request: RequestWithUser, @Body() dto: AgentConsoleDto) {
    return this.agent.ingestConsole(this.context(request), dto);
  }

  @Post('events')
  @HttpCode(200)
  @ApiOperation({ summary: 'Evenements serveur (crash, erreur, maintenance)' })
  async events(@Req() request: RequestWithUser, @Body() dto: AgentEventsDto) {
    return this.agent.ingestEvents(this.context(request), dto);
  }

  @Post('addons')
  @HttpCode(200)
  @ApiOperation({ summary: 'Inventaire des addons detectes' })
  async addons(@Req() request: RequestWithUser, @Body() dto: AgentAddonsDto) {
    return this.agent.ingestAddons(this.context(request), dto);
  }

  @Post('economy')
  @HttpCode(200)
  @ApiOperation({ summary: 'Transactions economiques observees par l’agent' })
  async economy(@Req() request: RequestWithUser, @Body() dto: AgentEconomyDto) {
    return this.agent.ingestEconomy(this.context(request), dto);
  }

  @Post('tickets')
  @HttpCode(201)
  @ApiOperation({ summary: 'Report joueur envoye depuis le chat /report' })
  async ticket(@Req() request: RequestWithUser, @Body() dto: AgentTicketReportDto) {
    return this.agent.ingestTicket(this.context(request), dto);
  }

  @Get('commands')
  @ApiOperation({ summary: 'Recupere les commandes en attente ou non confirmees (reprise apres 30 s)' })
  async commands(@Req() request: RequestWithUser) {
    return this.agent.pollCommands(this.context(request));
  }

  @Post('commands/:id/result')
  @HttpCode(200)
  @ApiOperation({ summary: "Retour d'execution d'une commande" })
  async commandResult(
    @Req() request: RequestWithUser,
    @Param('id') id: string,
    @Body() dto: AgentCommandResultDto,
  ) {
    return this.agent.reportCommandResult(this.context(request), id, dto);
  }

  @Post('detections')
  @HttpCode(200)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Detections anticheat (score, severite, preuves)' })
  async detections(@Req() request: RequestWithUser, @Body() dto: AgentDetectionsDto) {
    return this.anticheat.ingest(this.context(request), dto);
  }

  @Get('sanctions')
  @ApiOperation({ summary: 'Sanctions actives a mettre en cache localement' })
  async sanctions(@Req() request: RequestWithUser) {
    return this.agent.activeSanctions(this.context(request));
  }

  @Get('screen-requests')
  @ApiOperation({ summary: "Joueurs dont l'ecran est actuellement observe par le staff" })
  async screenRequests(@Req() request: RequestWithUser) {
    return this.playerScreen.agentRequests(this.context(request).id);
  }

  @Post('screens')
  @HttpCode(200)
  // Une image toutes les 0,5 s max par joueur observe : 3000/min couvre
  // jusqu'a 25 observations simultanees sur un meme serveur de jeu.
  @Throttle({ default: { limit: 3000, ttl: 60_000 } })
  @ApiOperation({ summary: "Derniere image d'ecran en jeu d'un joueur observe" })
  async screenFrame(@Req() request: RequestWithUser, @Body() dto: AgentScreenFrameDto) {
    return this.playerScreen.ingestFrame(this.context(request).id, dto);
  }
}
