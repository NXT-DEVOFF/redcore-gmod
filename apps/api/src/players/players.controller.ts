import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { PlayersService } from './players.service';

@ApiTags('players')
@Controller('players')
export class PlayersController {
  constructor(private readonly players: PlayersService) {}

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
  async detail(@Param('id') id: string) {
    return this.players.detail(id);
  }
}
