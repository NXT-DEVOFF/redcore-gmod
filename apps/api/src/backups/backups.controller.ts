import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { BackupsService } from './backups.service';

export class CreateBackupDto {
  @IsString()
  @Length(2, 190)
  label!: string;

  @IsOptional()
  @IsIn(['CONFIG', 'FULL'])
  scope?: 'CONFIG' | 'FULL';
}

export class RestoreBackupDto {
  @IsString()
  @Length(1, 190)
  confirm!: string;
}

export class BackupScheduleDto {
  @IsBoolean()
  enabled!: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  intervalHours!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  keep!: number;
}

@ApiTags('backups')
@Controller('backups')
export class BackupsController {
  constructor(private readonly backups: BackupsService) {}

  @Get()
  @RequirePermissions('backups.view')
  @ApiOperation({ summary: 'Liste les sauvegardes de configuration et la planification' })
  async list() {
    return this.backups.list();
  }

  @Post()
  @RequirePermissions('backups.manage')
  @ApiOperation({ summary: 'Cree une sauvegarde de configuration verifiee par SHA-256' })
  async create(@Body() dto: CreateBackupDto, @CurrentUser() actor: AuthUser) {
    return this.backups.create(dto.label, dto.scope ?? 'CONFIG', actor);
  }

  @Post(':id/verify')
  @HttpCode(200)
  @RequirePermissions('backups.view')
  async verify(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.backups.verify(id, actor);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('backups.manage')
  @ApiOperation({ summary: 'Restaure la configuration selectionnee apres confirmation du libelle' })
  async restore(
    @Param('id') id: string,
    @Body() dto: RestoreBackupDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.backups.restore(id, dto.confirm, actor);
  }

  @Delete(':id')
  @RequirePermissions('backups.manage')
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.backups.remove(id, actor);
  }

  @Get('schedule')
  @RequirePermissions('backups.view')
  async schedule() {
    return this.backups.getSchedule();
  }

  @Put('schedule')
  @RequirePermissions('backups.manage')
  async updateSchedule(@Body() dto: BackupScheduleDto, @CurrentUser() actor: AuthUser) {
    return this.backups.updateSchedule(dto, actor);
  }
}
