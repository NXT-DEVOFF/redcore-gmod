import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { clientIp } from '../common/client-ip';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { AnticheatService } from './anticheat.service';
import {
  AnticheatListQueryDto,
  DetectionActionDto,
  ManualPlayerActionDto,
  TriageDetectionDto,
  UpdateAnticheatRuleDto,
} from './dto';

@ApiTags('anticheat')
@Controller('anticheat')
export class AnticheatController {
  constructor(private readonly anticheat: AnticheatService) {}

  @Get()
  @RequirePermissions('anticheat.view')
  @ApiOperation({ summary: 'Vue d’ensemble : detections ouvertes, risque, regles et tendances 24 h' })
  async overview() {
    return this.anticheat.overview();
  }

  @Get('detections')
  @RequirePermissions('anticheat.view')
  @ApiOperation({ summary: 'Detections filtrables et paginees' })
  async list(@Query() query: AnticheatListQueryDto) {
    return this.anticheat.list(query);
  }

  @Get('detections/:id')
  @RequirePermissions('anticheat.view')
  @ApiOperation({ summary: 'Detail d’une detection, joueur, historique et sanctions' })
  async detail(@Param('id') id: string) {
    return this.anticheat.detail(id);
  }

  @Patch('detections/:id')
  @RequirePermissions('anticheat.manage')
  @ApiOperation({ summary: 'Confirme ou ecarte une detection (validation humaine)' })
  async triage(
    @Param('id') id: string,
    @Body() dto: TriageDetectionDto,
    @CurrentUser() actor: AuthUser,
    @Req() request: Request,
  ) {
    const ip = clientIp(request);
    return this.anticheat.triage(id, dto, actor, { ip: ip === 'unknown' ? null : ip });
  }

  @Post('detections/:id/action')
  @HttpCode(202)
  @RequirePermissions('anticheat.manage')
  @ApiOperation({ summary: 'Applique une action en jeu (kick, freeze, slay) via l’agent' })
  async action(
    @Param('id') id: string,
    @Body() dto: DetectionActionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.anticheat.manualAction(id, dto, actor);
  }

  @Post('players/:steamId/action')
  @HttpCode(202)
  @RequirePermissions('anticheat.manage')
  @ApiOperation({ summary: 'Action sur un joueur actuellement connecte' })
  async playerAction(
    @Param('steamId') steamId: string,
    @Body() dto: ManualPlayerActionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.anticheat.operatorActionOnPlayer(steamId, dto, actor);
  }

  @Post('players/:steamId/risk/reset')
  @HttpCode(200)
  @RequirePermissions('anticheat.manage')
  @ApiOperation({ summary: 'Remet le score de risque du joueur a zero' })
  async resetRisk(@Param('steamId') steamId: string, @CurrentUser() actor: AuthUser) {
    return this.anticheat.resetRisk(steamId, actor);
  }

  @Get('rules')
  @RequirePermissions('anticheat.view')
  @ApiOperation({ summary: 'Regles anticheat et configuration effective' })
  async rules() {
    return this.anticheat.rules();
  }

  @Patch('rules/:key')
  @RequirePermissions('anticheat.manage')
  @ApiOperation({ summary: 'Active / configure une regle (poids, seuil, action)' })
  async updateRule(
    @Param('key') key: string,
    @Body() dto: UpdateAnticheatRuleDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.anticheat.updateRule(key, dto, actor);
  }
}
