import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateSteamAccountDto, UpdateSteamAccountDto } from './dto';
import { SteamAccountsService } from './steam-accounts.service';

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

  @Post()
  @RequirePermissions('steam-accounts.manage')
  @ApiOperation({ summary: 'Ajoute un compte joueur Steam (statut initial Actif)' })
  async create(@Body() dto: CreateSteamAccountDto, @CurrentUser() actor: AuthUser) {
    const account = await this.steamAccounts.create(dto, actor);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'steam-account.created',
      targetType: 'steam-account',
      targetId: account.id,
      metadata: {
        displayName: account.displayName,
        status: account.status,
        steamId32: account.steamId32,
        notes: account.notes,
      },
    });
    return { account };
  }

  @Patch(':id')
  @RequirePermissions('steam-accounts.manage')
  @ApiOperation({ summary: 'Met a jour un compte joueur Steam (pseudo, statut, notes)' })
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

  @Delete(':id')
  @RequirePermissions('steam-accounts.manage')
  @ApiOperation({ summary: 'Supprime un compte joueur Steam' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    const account = await this.steamAccounts.remove(id);
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'steam-account.deleted',
      targetType: 'steam-account',
      targetId: id,
      metadata: {
        displayName: account.displayName,
        status: account.status,
        steamId32: account.steamId32,
        notes: account.notes,
      },
    });
    return { success: true };
  }
}
