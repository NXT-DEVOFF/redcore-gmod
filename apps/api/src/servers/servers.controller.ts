import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AgentCommandType } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { ConsoleCommandDto, CreateServerDto, PowerDto, UpdateServerDto } from './dto';
import { ServersService } from './servers.service';

@ApiTags('servers')
@Controller('servers')
export class ServersController {
  constructor(private readonly servers: ServersService) {}

  @Get()
  @RequirePermissions('servers.view')
  @ApiOperation({ summary: 'Liste des serveurs avec etat temps reel' })
  async list() {
    return { servers: await this.servers.list() };
  }

  @Post()
  @RequirePermissions('servers.manage')
  @ApiOperation({ summary: 'Cree un serveur et retourne son jeton agent (une seule fois)' })
  async create(@Body() dto: CreateServerDto, @CurrentUser() user: AuthUser) {
    return this.servers.create(dto, user);
  }

  @Get(':id')
  @RequirePermissions('servers.view')
  async get(@Param('id') id: string) {
    return { server: await this.servers.get(id) };
  }

  @Patch(':id')
  @RequirePermissions('servers.manage')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateServerDto,
    @CurrentUser() user: AuthUser,
  ) {
    return { server: await this.servers.update(id, dto, user) };
  }

  @Delete(':id')
  @RequirePermissions('servers.manage')
  @HttpCode(200)
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.servers.remove(id, user);
  }

  @Post(':id/agent-token')
  @HttpCode(200)
  @RequirePermissions('servers.agent')
  @ApiOperation({ summary: 'Genere un nouveau jeton agent (revoque le precedent)' })
  async rotateToken(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.servers.rotateAgentToken(id, user);
  }

  @Delete(':id/agent-token')
  @RequirePermissions('servers.agent')
  @ApiOperation({ summary: "Revoque le jeton agent sans en creer de nouveau" })
  async revokeToken(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.servers.revokeAgentToken(id, user);
  }

  @Post(':id/power')
  @HttpCode(200)
  @RequirePermissions('servers.power')
  @ApiOperation({ summary: 'Demarre / arrete / redemarre via Pterodactyl' })
  async power(
    @Param('id') id: string,
    @Body() dto: PowerDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.servers.power(id, dto, user);
  }

  @Get(':id/resources')
  @RequirePermissions('servers.view')
  @ApiOperation({ summary: 'Ressources Pterodactyl (CPU, RAM, disque, reseau)' })
  async resources(@Param('id') id: string) {
    return this.servers.resources(id);
  }

  @Get(':id/logs')
  @RequirePermissions('servers.console')
  async logs(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.servers.logs(id, limit ? Number.parseInt(limit, 10) : 120);
  }

  @Get(':id/events')
  @RequirePermissions('servers.view')
  async events(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.servers.events(id, limit ? Number.parseInt(limit, 10) : 30);
  }

  @Get(':id/metrics')
  @RequirePermissions('servers.view')
  async metrics(@Param('id') id: string, @Query('hours') hours?: string) {
    return this.servers.metrics(id, hours ? Number.parseInt(hours, 10) : 6);
  }

  @Get(':id/players')
  @RequirePermissions('players.view')
  async players(@Param('id') id: string) {
    return this.servers.livePlayers(id);
  }

  @Get(':id/commands')
  @RequirePermissions('servers.console')
  async commands(@Param('id') id: string) {
    return this.servers.listCommands(id);
  }

  @Post(':id/console')
  @HttpCode(200)
  @RequirePermissions('servers.console.execute')
  @ApiOperation({ summary: 'Execute une commande console (agent prioritaire, sinon Pterodactyl)' })
  async console(
    @Param('id') id: string,
    @Body() dto: ConsoleCommandDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.servers.executeConsole(id, dto, user);
  }

  @Post(':id/commands')
  @HttpCode(202)
  @RequirePermissions('players.action')
  @ApiOperation({ summary: "File une action administrative vers l'agent (kick, jail, message...)" })
  async command(
    @Param('id') id: string,
    @Body() body: { type?: AgentCommandType; payload?: Record<string, unknown> },
    @CurrentUser() user: AuthUser,
  ) {
    return this.servers.dispatchPlayerCommand(
      id,
      { type: body?.type as AgentCommandType, payload: body?.payload ?? {} },
      user,
    );
  }
}
