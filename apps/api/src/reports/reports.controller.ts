import { Body, Controller, Delete, Get, Param, Patch, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { CreateReportDto, UpdateReportDto } from './dto';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Rapports enregistres accessibles avec les permissions de donnees du compte' })
  async list(@CurrentUser() actor: AuthUser) {
    return this.reports.list(actor);
  }

  @Post()
  @RequirePermissions('reports.manage')
  @ApiOperation({ summary: 'Cree un rapport personnalise' })
  async create(@Body() dto: CreateReportDto, @CurrentUser() actor: AuthUser) {
    const report = await this.reports.create(dto, actor);
    return { report };
  }

  @Get(':id/run')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Execute un rapport sur les donnees reelles' })
  async run(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.reports.run(id, actor);
  }

  @Get(':id/export.csv')
  @RequirePermissions('reports.view')
  @ApiOperation({ summary: 'Export CSV du rapport (meme configuration que l apercu)' })
  async csv(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const result = await this.reports.csv(id, actor);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return result.content;
  }

  @Patch(':id')
  @RequirePermissions('reports.manage')
  @ApiOperation({ summary: 'Met a jour un rapport personnalise' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateReportDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const report = await this.reports.update(id, dto, actor);
    return { report };
  }

  @Delete(':id')
  @RequirePermissions('reports.manage')
  @ApiOperation({ summary: 'Supprime un rapport personnalise' })
  async remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.reports.remove(id, actor);
  }
}
