import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/types';
import { AuthService } from './auth.service';
import type { AuthResult } from './auth.service';
import {
  ChangePasswordDto,
  DisableTotpDto,
  EnableTotpDto,
  LoginDto,
  SetupTotpDto,
} from './dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Connexion (mot de passe + 2FA optionnelle)' })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    return this.auth.login(dto, request, response);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: "Renouvelle le jeton d'acces via le refresh token" })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResult> {
    return this.auth.refresh(request, response);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoque la session courante' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
    return this.auth.logout(request, response);
  }

  @Get('me')
  @ApiOperation({ summary: 'Utilisateur courant et permissions effectives' })
  async me(@CurrentUser() user: AuthUser): Promise<AuthResult> {
    return this.auth.me(user.id);
  }

  @Get('sessions')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sessions actives du compte' })
  async sessions(@CurrentUser() user: AuthUser) {
    this.requireSessionUser(user);
    return { sessions: await this.auth.listSessions(user.id, user.sessionId) };
  }

  @Delete('sessions/:id')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Revoque une session' })
  async revokeSession(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.requireSessionUser(user);
    return this.auth.revokeSession(user.id, id, user.email);
  }

  @Post('password')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Change le mot de passe et revoque les autres sessions' })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
  ) {
    this.requireSessionUser(user);
    return this.auth.changePassword(user.id, dto, request);
  }

  @Post('2fa/setup')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Prepare la double authentification (secret + QR)' })
  async setupTotp(@CurrentUser() user: AuthUser, @Body() dto: SetupTotpDto) {
    this.requireSessionUser(user);
    return this.auth.startTotpSetup(user.id, dto);
  }

  @Post('2fa/enable')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Active la 2FA et retourne les codes de secours' })
  async enableTotp(
    @CurrentUser() user: AuthUser,
    @Body() dto: EnableTotpDto,
    @Req() request: Request,
  ) {
    this.requireSessionUser(user);
    return this.auth.enableTotp(user.id, dto, request);
  }

  @Post('2fa/disable')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Desactive la 2FA (mot de passe + code requis)' })
  async disableTotp(
    @CurrentUser() user: AuthUser,
    @Body() dto: DisableTotpDto,
    @Req() request: Request,
  ) {
    this.requireSessionUser(user);
    return this.auth.disableTotp(user.id, dto, request);
  }

  /** Les cles API ne doivent jamais lire/revoquer les sessions web du createur. */
  private requireSessionUser(user: AuthUser): void {
    if (user.via !== 'session') {
      throw new ForbiddenException({
        code: 'API_KEY_SESSION_FORBIDDEN',
        message: 'Une cle API ne peut pas gerer les sessions ou la double authentification.',
      });
    }
  }
}
