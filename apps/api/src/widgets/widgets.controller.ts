import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { UpdateWidgetsDto } from './dto';
import { WidgetsService } from './widgets.service';

@ApiTags('widgets')
@Controller('widgets')
export class WidgetsController {
  constructor(private readonly widgets: WidgetsService) {}

  @Get()
  @RequirePermissions('widgets.view')
  @ApiOperation({ summary: 'Composition personnelle du tableau de bord et catalogue des widgets' })
  async current(@CurrentUser() actor: AuthUser) {
    return this.widgets.current(actor);
  }

  @Put()
  @RequirePermissions('widgets.view', 'widgets.manage')
  @ApiOperation({ summary: 'Enregistre la composition personnelle du tableau de bord' })
  async update(@Body() dto: UpdateWidgetsDto, @CurrentUser() actor: AuthUser) {
    return this.widgets.update(dto, actor);
  }
}
