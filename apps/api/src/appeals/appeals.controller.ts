import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/types';
import { AppealsService } from './appeals.service';
import { CreateSanctionAppealDto, DecideSanctionAppealDto } from './dto';

@ApiTags('appeals')
@Controller('appeals')
export class AppealsController {
  constructor(private readonly appeals: AppealsService) {}

  @Public()
  @Post()
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: "Depot public d'un appel de sanction (sans compte)" })
  async submit(@Body() dto: CreateSanctionAppealDto) {
    return this.appeals.submit(dto);
  }

  @Get()
  @RequirePermissions('appeals.view')
  @ApiOperation({ summary: "Appels de sanctions filtrables par etat et recherche, pagines" })
  async list(
    @Query('state') state: string | undefined,
    @Query('q') q: string | undefined,
    @Query('page') page: string | undefined,
    @Query('pageSize') pageSize: string | undefined,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.appeals.list(state, q, page, pageSize, actor);
  }

  @Patch(':id')
  @RequirePermissions('appeals.manage')
  @ApiOperation({ summary: "Accepte ou refuse un appel, avec levee optionnelle de la sanction liee" })
  async decide(
    @Param('id') id: string,
    @Body() dto: DecideSanctionAppealDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.appeals.decide(id, dto, actor);
  }
}
