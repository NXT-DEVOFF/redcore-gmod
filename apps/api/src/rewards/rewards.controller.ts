import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateRewardDto, CreateRewardGrantDto, UpdateRewardDto } from './dto';
import { RewardsService } from './rewards.service';

@ApiTags('rewards')
@Controller('rewards')
export class RewardsController {
  constructor(private readonly rewards: RewardsService) {}

  @Get()
  @RequirePermissions('rewards.view')
  @ApiOperation({ summary: 'Catalogue de recompenses, attributions recentes et statistiques' })
  async overview() {
    return this.rewards.overview();
  }

  @Post('catalog')
  @RequirePermissions('rewards.manage')
  @ApiOperation({ summary: 'Cree une prime dans le catalogue' })
  async createReward(@Body() dto: CreateRewardDto, @CurrentUser() actor: AuthUser) {
    const reward = await this.rewards.createReward(dto, actor);
    return { reward };
  }

  @Patch('catalog/:id')
  @RequirePermissions('rewards.manage')
  @ApiOperation({ summary: 'Met a jour une prime du catalogue' })
  async updateReward(
    @Param('id') id: string,
    @Body() dto: UpdateRewardDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const reward = await this.rewards.updateReward(id, dto, actor);
    return { reward };
  }

  @Delete('catalog/:id')
  @RequirePermissions('rewards.manage')
  @ApiOperation({ summary: 'Supprime une prime du catalogue (historique conserve)' })
  async deleteReward(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.rewards.deleteReward(id, actor);
  }

  @Post('grants')
  @RequirePermissions('rewards.manage')
  @ApiOperation({ summary: 'Attribue une prime (argent, objet ou vehicule) a un joueur connecte via une commande agent' })
  async grant(@Body() dto: CreateRewardGrantDto, @CurrentUser() actor: AuthUser) {
    const grant = await this.rewards.grantReward(dto, actor);
    return { grant };
  }
}
