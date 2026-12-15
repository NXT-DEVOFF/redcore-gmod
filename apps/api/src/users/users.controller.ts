import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateUserDto, ResetPasswordDto, UpdateUserDto } from './dto';
import { UsersService } from './users.service';

@ApiTags('staff')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('staff.view')
  @ApiOperation({ summary: "Liste des comptes staff et de leurs roles" })
  async list(@Query('q') query?: string) {
    return this.users.list(query?.trim() || undefined);
  }

  @Post()
  @RequirePermissions('staff.manage')
  @ApiOperation({ summary: 'Cree un compte staff (mot de passe temporaire retourne une fois)' })
  async create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermissions('staff.manage')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.update(id, dto, actor);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @RequirePermissions('staff.manage')
  async resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetPasswordDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.resetPassword(id, dto, actor);
  }

  @Delete(':id')
  @RequirePermissions('staff.manage')
  @HttpCode(200)
  @ApiOperation({ summary: 'Desactive un compte et revoque ses sessions' })
  async disable(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.users.disable(id, actor);
  }
}
