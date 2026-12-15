import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { AutomationsService } from './automations.service';
import { CreateAutomationDto, RunAutomationDto, ToggleAutomationDto, UpdateAutomationDto } from './dto';

@ApiTags('automations')
@Controller('automations')
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}

  @Get()
  @RequirePermissions('automations.view')
  async list() {
    return this.automations.list();
  }

  @Get(':id')
  @RequirePermissions('automations.view')
  async detail(@Param('id') id: string) {
    return this.automations.detail(id);
  }

  @Post()
  @RequirePermissions('automations.manage')
  @ApiOperation({ summary: 'Cree une regle conditionnelle et ses actions' })
  async create(@Body() dto: CreateAutomationDto, @CurrentUser() actor: AuthUser) {
    return this.automations.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('automations.manage')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAutomationDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.automations.update(id, dto, actor);
  }

  @Post(':id/toggle')
  @HttpCode(200)
  @RequirePermissions('automations.manage')
  async toggle(
    @Param('id') id: string,
    @Body() dto: ToggleAutomationDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.automations.toggle(id, dto.enabled, actor);
  }

  @Post(':id/run')
  @HttpCode(200)
  @RequirePermissions('automations.manage')
  @ApiOperation({ summary: 'Execute immediatement les actions de la regle' })
  async run(
    @Param('id') id: string,
    @Body() _dto: RunAutomationDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.automations.run(id, actor);
  }

  @Delete(':id')
  @RequirePermissions('automations.manage')
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.automations.remove(id, actor);
  }
}
