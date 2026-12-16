import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { PlayerSpaceView } from '@redcore/shared';
import { Public } from '../common/decorators/public.decorator';
import { PlayerAuthService } from './player-auth.service';
import type { AuthenticatedPlayerRequest } from './player-auth.types';
import { PlayerSessionGuard } from './player-session.guard';

@ApiTags('player-auth')
@Public()
@Controller('player-auth')
export class PlayerAuthController {
  constructor(private readonly playerAuth: PlayerAuthService) {}

  @Get('steam/login')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Démarre la connexion Steam OpenID de l’espace joueur' })
  steamLogin(@Query('returnTo') returnTo: unknown, @Res() response: Response): void {
    this.playerAuth.startSteamLogin(returnTo, response);
  }

  @Get('steam/callback')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Callback Steam OpenID : vérifie l’assertion puis ouvre la session joueur',
  })
  async steamCallback(@Req() request: Request, @Res() response: Response): Promise<void> {
    await this.playerAuth.handleCallback(request, response);
  }

  @Get('me')
  @UseGuards(PlayerSessionGuard)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Espace joueur : compte Steam, sanctions et appels du joueur connecté',
  })
  async me(@Req() request: AuthenticatedPlayerRequest): Promise<PlayerSpaceView> {
    if (!request.playerAuth) {
      throw new Error('Contexte joueur absent malgré la garde.');
    }
    return this.playerAuth.getPlayerSpace(request.playerAuth);
  }

  @Post('logout')
  @UseGuards(PlayerSessionGuard)
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Révoque la session joueur courante' })
  async logout(
    @Req() request: AuthenticatedPlayerRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
    if (!request.playerAuth) {
      throw new Error('Contexte joueur absent malgré la garde.');
    }
    return this.playerAuth.logout(request.playerAuth, request, response);
  }
}
