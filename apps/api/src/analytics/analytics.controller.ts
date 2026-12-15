import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@Controller('analytics')
@RequirePermissions('analytics.view')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  @ApiOperation({ summary: 'Agregations de frequentation, retention et economie' })
  async overview(@Query('days') days?: string, @Query('serverId') serverId?: string) {
    return this.analytics.overview(days ? Number.parseInt(days, 10) : 30, serverId || undefined);
  }

  /** Export CSV accessible avec la permission analytics.view. */
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="redcore-analytics.csv"')
  @ApiOperation({ summary: 'Export CSV premium des series quotidiennes' })
  async csv(@Query('days') days?: string, @Query('serverId') serverId?: string) {
    return this.analytics.csv(days ? Number.parseInt(days, 10) : 30, serverId || undefined);
  }
}
