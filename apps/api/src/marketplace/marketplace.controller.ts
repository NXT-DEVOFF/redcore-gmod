import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { UpdateMarketplaceModuleDto } from './dto';
import { MarketplaceService } from './marketplace.service';

@ApiTags('marketplace')
@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly marketplace: MarketplaceService) {}

  @Get()
  @RequirePermissions('marketplace.view')
  @ApiOperation({ summary: 'Catalogue local des modules, etat d activation, statistiques et changements recents' })
  async overview(@CurrentUser() actor: AuthUser) {
    return this.marketplace.overview(actor);
  }

  @Patch('modules/:key')
  @RequirePermissions('marketplace.view', 'marketplace.manage')
  @ApiOperation({ summary: 'Active ou desactive un module du catalogue (etat persiste et audite)' })
  async toggle(
    @Param('key') key: string,
    @Body() dto: UpdateMarketplaceModuleDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.marketplace.toggle(key, dto, actor);
  }
}
