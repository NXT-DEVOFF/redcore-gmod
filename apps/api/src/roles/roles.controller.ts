import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateRoleDto, UpdateRoleDto } from './dto';
import { RolesService } from './roles.service';

@ApiTags('roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @RequirePermissions('staff.view')
  @ApiOperation({ summary: 'Roles, permissions et catalogue disponible' })
  async list() {
    return this.roles.list();
  }

  @Post()
  @RequirePermissions('staff.manage')
  async create(@Body() dto: CreateRoleDto, @CurrentUser() actor: AuthUser) {
    return this.roles.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('staff.manage')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.roles.update(id, dto, actor);
  }

  @Delete(':id')
  @RequirePermissions('staff.manage')
  @HttpCode(200)
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.roles.remove(id, actor);
  }
}
