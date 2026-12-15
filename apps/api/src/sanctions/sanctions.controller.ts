import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateSanctionDto, RevokeSanctionDto, SanctionListQueryDto } from './dto';
import { SanctionsService } from './sanctions.service';

@ApiTags('sanctions')
@Controller('sanctions')
export class SanctionsController {
  constructor(private readonly sanctions: SanctionsService) {}

  @Get()
  @RequirePermissions('sanctions.view')
  @ApiOperation({ summary: 'Sanctions filtrables (actives, historiques) et statistiques' })
  async list(@Query() query: SanctionListQueryDto) {
    return this.sanctions.list(query);
  }

  @Post()
  @RequirePermissions('sanctions.manage')
  @ApiOperation({ summary: 'Cree une sanction et la synchronise avec les agents' })
  async create(@Body() dto: CreateSanctionDto, @CurrentUser() actor: AuthUser) {
    return this.sanctions.create(dto, actor);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @RequirePermissions('sanctions.manage')
  @ApiOperation({ summary: 'Leve une sanction et resynchronise les agents' })
  async revoke(
    @Param('id') id: string,
    @Body() dto: RevokeSanctionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.sanctions.revoke(id, dto, actor);
  }

  @Post('sync')
  @HttpCode(200)
  @RequirePermissions('sanctions.manage')
  @ApiOperation({ summary: 'Force la synchronisation des sanctions vers les agents en ligne' })
  async sync(@CurrentUser() actor: AuthUser) {
    return this.sanctions.sync(actor);
  }

  @Get('player/:steamId')
  @RequirePermissions('sanctions.view')
  @ApiOperation({ summary: 'Historique des sanctions d’un joueur' })
  async player(@Param('steamId') steamId: string) {
    const result = await this.sanctions.list({ steamId, state: 'all', pageSize: 50 });
    return { sanctions: result.sanctions };
  }
}
