import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { UpdateSteamAccountDto } from './dto';
import { SteamAccountsService } from './steam-accounts.service';

/**
 * Comptes joueurs Steam : les comptes sont provisionnes automatiquement depuis
 * les dossiers joueurs (agents) et la connexion Steam OpenID. Le staff consulte
 * et gere uniquement le statut et les notes internes.
 */
@ApiTags('steam-accounts')
@Controller('steam-accounts')
export class SteamAccountsController {
  constructor(
    private readonly steamAccounts: SteamAccountsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('steam-accounts.view')
  @ApiOperation({ summary: 'Comptes joueurs Steam : liste filtree et statistiques' })
  async list(@Query('q') q: unknown, @Query('scope') scope: unknown) {
    return this.steamAccounts.list(q, scope);
  }

  @Patch(':id')
  @RequirePermissions('steam-accounts.manage')
  @ApiOperation({ summary: 'Met a jour le statut et les notes internes d’un compte joueur Steam' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSteamAccountDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const result = await this.steamAccounts.update(id, dto);
    if (result.changed) {
      await this.audit.log({
        actorId: actor.id,
        actorLabel: actor.email,
        action: 'steam-account.updated',
        targetType: 'steam-account',
        targetId: id,
        metadata: {
          steamId32: result.account.steamId32,
          displayName: result.after.displayName,
          status: result.after.status,
          notes: result.after.notes,
          changedFields: result.changedFields,
          before: result.before,
          after: result.after,
        },
      });
    }
    return { account: result.account };
  }
}
