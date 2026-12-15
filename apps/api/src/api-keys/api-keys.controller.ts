import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { ApiKeysService } from './api-keys.service';
import { CreateApiKeyDto, UpdateApiKeyDto } from './dto';

@ApiTags('api-keys')
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeysService) {}

  @Get()
  @RequirePermissions('api.view')
  async list() {
    return this.apiKeys.list();
  }

  @Post()
  @RequirePermissions('api.manage')
  @ApiOperation({ summary: 'Cree une cle API (jeton affiche une seule fois)' })
  async create(@Body() dto: CreateApiKeyDto, @CurrentUser() actor: AuthUser) {
    return this.apiKeys.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('api.manage')
  @ApiOperation({ summary: 'Met a jour le quota ou l environnement d une cle' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateApiKeyDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.apiKeys.update(id, dto, actor);
  }

  @Delete(':id')
  @HttpCode(200)
  @RequirePermissions('api.manage')
  async revoke(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.apiKeys.revoke(id, actor);
  }
}
