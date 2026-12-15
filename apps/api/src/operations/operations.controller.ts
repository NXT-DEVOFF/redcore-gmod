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
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import {
  AddonScanDto,
  AnalyzeSnippetDto,
  AssistantChatDto,
  CaseListQueryDto,
  CreateCaseDto,
  CreateCaseEntryDto,
  CreateDarkrpJobDto,
  CreateDeploymentDto,
  CreateSnippetDto,
  CreateTicketDto,
  CreateTicketMessageDto,
  DarkrpJobListQueryDto,
  DeployDarkrpDto,
  EconomyCorrectionDto,
  EconomyListQueryDto,
  GrantCaseAccessDto,
  HeatmapQueryDto,
  SetJobStatusDto,
  SnippetListQueryDto,
  TicketListQueryDto,
  UpdateCaseDto,
  UpdateDarkrpJobDto,
  UpdateSnippetDto,
  UpdateTicketDto,
} from './dto';
import { OperationsService } from './operations.service';

@ApiTags('operations')
@Controller()
export class OperationsController {
  constructor(private readonly operations: OperationsService) {}

  @Get('monitor')
  @RequirePermissions('monitor.view')
  @ApiOperation({ summary: 'Vue temps reel des joueurs, serveurs et evenements' })
  async monitor() {
    return this.operations.monitor();
  }

  @Get('map')
  @RequirePermissions('map.view')
  @ApiOperation({ summary: 'Positions live des joueurs par serveur' })
  async map() {
    return this.operations.map();
  }

  @Get('heatmap')
  @RequirePermissions('heatmap.view')
  @ApiOperation({ summary: 'Densite de positions agregee sur une periode' })
  async heatmap(@Query() query: HeatmapQueryDto) {
    return this.operations.heatmap(query);
  }

  // ------------------------------------------------------------------ tickets

  @Get('tickets')
  @RequirePermissions('tickets.view')
  async tickets(@Query() query: TicketListQueryDto) {
    return this.operations.tickets(query);
  }

  @Get('tickets/:id')
  @RequirePermissions('tickets.view')
  async ticket(@Param('id') id: string) {
    return this.operations.ticket(id);
  }

  @Post('tickets')
  @RequirePermissions('tickets.manage')
  async createTicket(@Body() dto: CreateTicketDto, @CurrentUser() actor: AuthUser) {
    return this.operations.createTicket(dto, actor);
  }

  @Patch('tickets/:id')
  @RequirePermissions('tickets.manage')
  async updateTicket(
    @Param('id') id: string,
    @Body() dto: UpdateTicketDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.updateTicket(id, dto, actor);
  }

  @Post('tickets/:id/messages')
  @HttpCode(201)
  @RequirePermissions('tickets.manage')
  async addTicketMessage(
    @Param('id') id: string,
    @Body() dto: CreateTicketMessageDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.addTicketMessage(id, dto, actor);
  }

  // ----------------------------------------------------------- investigations

  @Get('investigations')
  @RequirePermissions('investigations.view')
  async cases(@Query() query: CaseListQueryDto, @CurrentUser() actor: AuthUser) {
    return this.operations.cases(query, actor);
  }

  @Get('investigations/:id')
  @RequirePermissions('investigations.view')
  async case(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.operations.case(id, actor);
  }

  @Get('investigations/:id/access')
  @RequirePermissions('investigations.view')
  async caseAccess(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.operations.caseAccessList(id, actor);
  }

  @Post('investigations/:id/access')
  @HttpCode(200)
  @RequirePermissions('investigations.manage')
  async grantCaseAccess(
    @Param('id') id: string,
    @Body() dto: GrantCaseAccessDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.grantCaseAccess(id, dto, actor);
  }

  @Delete('investigations/:id/access/:userId')
  @RequirePermissions('investigations.manage')
  async revokeCaseAccess(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.revokeCaseAccess(id, userId, actor);
  }

  @Get('investigations/:id/export.pdf')
  @RequirePermissions('investigations.view')
  async exportCasePdf(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.operations.exportCasePdf(id, actor);
    const filename = result.filename.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) || 'dossier.pdf';
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    response.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(result.buffer);
  }

  @Post('investigations')
  @RequirePermissions('investigations.manage')
  async createCase(@Body() dto: CreateCaseDto, @CurrentUser() actor: AuthUser) {
    return this.operations.createCase(dto, actor);
  }

  @Patch('investigations/:id')
  @RequirePermissions('investigations.manage')
  async updateCase(
    @Param('id') id: string,
    @Body() dto: UpdateCaseDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.updateCase(id, dto, actor);
  }

  @Post('investigations/:id/entries')
  @HttpCode(201)
  @RequirePermissions('investigations.manage')
  async addCaseEntry(
    @Param('id') id: string,
    @Body() dto: CreateCaseEntryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.addCaseEntry(id, dto, actor);
  }

  // ------------------------------------------------------------------ economy

  @Get('economy')
  @RequirePermissions('economy.view')
  async economy(@Query() query: EconomyListQueryDto) {
    return this.operations.economy(query);
  }

  @Post('economy/corrections')
  @RequirePermissions('economy.manage')
  async correctEconomy(@Body() dto: EconomyCorrectionDto, @CurrentUser() actor: AuthUser) {
    return this.operations.correctEconomy(dto, actor);
  }

  // ------------------------------------------------------------------- darkrp

  @Get('darkrp/jobs')
  @RequirePermissions('darkrp.view')
  async jobs(@Query() query: DarkrpJobListQueryDto) {
    return this.operations.darkrpJobs(query);
  }

  @Post('darkrp/deploy')
  @HttpCode(200)
  @RequirePermissions('darkrp.manage')
  async deployDarkrp(@Body() dto: DeployDarkrpDto, @CurrentUser() actor: AuthUser) {
    return this.operations.deployDarkrpJobs(dto, actor);
  }

  @Post('darkrp/jobs')
  @RequirePermissions('darkrp.manage')
  async createJob(@Body() dto: CreateDarkrpJobDto, @CurrentUser() actor: AuthUser) {
    return this.operations.createDarkrpJob(dto, actor);
  }

  @Patch('darkrp/jobs/:id')
  @RequirePermissions('darkrp.manage')
  async updateJob(
    @Param('id') id: string,
    @Body() dto: UpdateDarkrpJobDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.updateDarkrpJob(id, dto, actor);
  }

  @Post('darkrp/jobs/:id/status')
  @HttpCode(200)
  @RequirePermissions('darkrp.manage')
  async setJobStatus(
    @Param('id') id: string,
    @Body() dto: SetJobStatusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.setDarkrpJobStatus(id, dto.status, actor);
  }

  // -------------------------------------------------------------------- addons

  @Get('addons')
  @RequirePermissions('addons.view')
  async addons(@Query('q') q?: string) {
    return this.operations.addons(q);
  }

  @Get('addons/files')
  @RequirePermissions('addons.view')
  async addonFiles(@Query('serverId') serverId: string) {
    return this.operations.addonFiles(serverId);
  }

  @Post('addons/scan')
  @HttpCode(200)
  @RequirePermissions('addons.manage')
  async scanAddons(@Body() dto: AddonScanDto, @CurrentUser() actor: AuthUser) {
    return this.operations.scanAddonFiles(dto, actor);
  }

  // -------------------------------------------------------------------- studio

  @Get('studio/snippets')
  @RequirePermissions('studio.view')
  async snippets(@Query() query: SnippetListQueryDto) {
    return this.operations.snippets(query);
  }

  @Post('studio/snippets')
  @RequirePermissions('studio.view')
  async createSnippet(@Body() dto: CreateSnippetDto, @CurrentUser() actor: AuthUser) {
    return this.operations.createSnippet(dto, actor);
  }

  @Patch('studio/snippets/:id')
  @RequirePermissions('studio.view')
  async updateSnippet(
    @Param('id') id: string,
    @Body() dto: UpdateSnippetDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.operations.updateSnippet(id, dto, actor);
  }

  @Delete('studio/snippets/:id')
  @RequirePermissions('studio.view')
  async deleteSnippet(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.operations.deleteSnippet(id, actor);
  }

  @Post('studio/analyze')
  @HttpCode(200)
  @RequirePermissions('studio.view')
  async analyze(@Body() dto: AnalyzeSnippetDto) {
    return this.operations.analyzeSnippet(dto);
  }

  @Post('studio/snippets/:id/analyze')
  @HttpCode(200)
  @RequirePermissions('studio.view')
  async analyzeSaved(@Param('id') id: string) {
    return this.operations.analyzeSavedSnippet(id);
  }

  // ----------------------------------------------------------------- assistant

  @Get('assistant/status')
  @RequirePermissions('ai.use')
  async assistantStatus() {
    return this.operations.assistantStatus();
  }

  @Post('assistant/chat')
  @HttpCode(200)
  @RequirePermissions('ai.use')
  async assistantChat(@Body() dto: AssistantChatDto) {
    return this.operations.assistantChat(dto);
  }

  // --------------------------------------------------------------- deployments

  @Get('deployments')
  @RequirePermissions('deployments.view')
  async deployments() {
    return this.operations.deployments();
  }

  @Post('deployments')
  @RequirePermissions('deployments.manage')
  async createDeployment(@Body() dto: CreateDeploymentDto, @CurrentUser() actor: AuthUser) {
    return this.operations.createDeployment(dto, actor);
  }

  @Post('deployments/:id/approve')
  @HttpCode(200)
  @RequirePermissions('deployments.approve')
  async approveDeployment(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.operations.approveDeployment(id, actor);
  }

  @Post('deployments/:id/execute')
  @HttpCode(200)
  @RequirePermissions('deployments.manage')
  @ApiOperation({ summary: 'Execute un deploiement approuve via l’agent du serveur' })
  async executeDeployment(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.operations.executeDeployment(id, actor);
  }

  @Post('deployments/:id/rollback')
  @HttpCode(200)
  @RequirePermissions('deployments.approve')
  @ApiOperation({ summary: 'Execute le dernier deploiement reussi de l’environnement' })
  async rollbackDeployment(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.operations.rollbackDeployment(id, actor);
  }

  @Post('deployments/:id/cancel')
  @HttpCode(200)
  @RequirePermissions('deployments.manage')
  async cancelDeployment(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.operations.cancelDeployment(id, actor);
  }
}
