import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { LogsService } from './logs.service';

@ApiTags('logs')
@Controller('logs')
@RequirePermissions('servers.console')
export class LogsController {
  constructor(private readonly logs: LogsService) {}

  @Get()
  @ApiOperation({ summary: 'Console agregee, filtrable par serveur, flux et texte' })
  async list(
    @Query('serverId') serverId?: string,
    @Query('stream') stream?: string,
    @Query('q') q?: string,
    @Query('errorsOnly') errorsOnly?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.logs.list({
      serverId: serverId?.trim() || undefined,
      stream: stream?.trim() || undefined,
      q: q?.trim() || undefined,
      errorsOnly: errorsOnly === 'true',
      page: page ? Number.parseInt(page, 10) : 1,
      pageSize: pageSize ? Number.parseInt(pageSize, 10) : 100,
    });
  }

  @Get('summary')
  @ApiOperation({ summary: 'Volumes de journaux et erreurs sur 24 h' })
  async summary() {
    return this.logs.summary();
  }

  @Get('events')
  @ApiOperation({ summary: 'Evenements serveur critiques et avertissements' })
  async events(@Query('limit') limit?: string) {
    return this.logs.events(limit ? Number.parseInt(limit, 10) : 80);
  }
}
