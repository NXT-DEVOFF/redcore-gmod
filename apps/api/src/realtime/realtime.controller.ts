import {
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { JwtService } from '@nestjs/jwt';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types';
import { publicRealtimeUrl } from './realtime.util';

@ApiTags('realtime')
@Controller('realtime')
export class RealtimeController {
  constructor(private readonly jwt: JwtService) {}

  @Post('ticket')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Jeton ephemere pour ouvrir la WebSocket (cookie httpOnly jamais expose au JS)',
  })
  async ticket(
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ): Promise<{ token: string; url: string; expiresIn: number }> {
    if (user.via !== 'session' || !user.sessionId) {
      throw new UnauthorizedException('Le temps reel est reserve aux sessions utilisateur.');
    }
    const url = publicRealtimeUrl();
    if (!url) {
      throw new ServiceUnavailableException({
        code: 'REALTIME_NOT_CONFIGURED',
        message: 'PUBLIC_SOCKET_URL doit etre configure pour activer le temps reel en production.',
      });
    }

    const token = await this.jwt.signAsync(
      {
        sub: user.id,
        sid: user.sessionId,
        scope: 'ws',
      },
      { expiresIn: 60 },
    );

    void request;
    return { token, url, expiresIn: 60 };
  }

  @Get('info')
  @ApiOperation({ summary: 'Disponibilite du temps reel' })
  info(@Req() request: Request) {
    void request;
    return { url: publicRealtimeUrl(), protocol: 'socket.io', namespace: '/ws' };
  }
}
