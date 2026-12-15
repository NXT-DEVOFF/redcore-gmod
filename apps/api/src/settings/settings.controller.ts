import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  BRANDING_LOGO_MAX_BYTES,
  DEFAULT_BRANDING,
  MODULE_BY_KEY,
  REDCORE_MODULES,
  type SiteBranding,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { PterodactylService } from '../pterodactyl/pterodactyl.service';
import { UpdateBrandingDto, UpdateModuleDto, UpdatePterodactylDto } from './dto';

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pterodactyl: PterodactylService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('branding')
  @ApiOperation({ summary: 'Marque publique : nom, logo et textes du site' })
  async branding(): Promise<SiteBranding> {
    const row = await this.prisma.siteBranding.findUnique({ where: { id: 'primary' } });
    return row ? this.brandingView(row) : { ...DEFAULT_BRANDING };
  }

  @Put('branding')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Met a jour la marque publique du site' })
  async updateBranding(
    @Body() dto: UpdateBrandingDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<SiteBranding> {
    const current = await this.prisma.siteBranding.findUnique({ where: { id: 'primary' } });
    const logoDataUrl =
      dto.logoDataUrl === undefined ? current?.logoDataUrl ?? null : this.validateLogo(dto.logoDataUrl);
    const name = dto.name.trim();
    const shortName = dto.shortName.trim().toUpperCase();
    if (!name || !shortName) {
      throw new BadRequestException({
        code: 'BRANDING_INVALID',
        message: 'Le nom et le nom court sont obligatoires.',
      });
    }

    const row = await this.prisma.siteBranding.upsert({
      where: { id: 'primary' },
      create: {
        id: 'primary',
        name,
        shortName,
        tagline: dto.tagline?.trim() || DEFAULT_BRANDING.tagline,
        description: dto.description?.trim() || DEFAULT_BRANDING.description,
        logoDataUrl,
        updatedById: actor.id,
      },
      update: {
        name,
        shortName,
        tagline: dto.tagline?.trim() || DEFAULT_BRANDING.tagline,
        description: dto.description?.trim() || DEFAULT_BRANDING.description,
        logoDataUrl,
        updatedById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'branding.updated',
      targetType: 'branding',
      targetId: 'primary',
      metadata: {
        name,
        shortName,
        hasLogo: Boolean(logoDataUrl),
        logoChanged: (current?.logoDataUrl ?? null) !== logoDataUrl,
      },
    });

    return this.brandingView(row);
  }

  @Get('pterodactyl')
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'Configuration Pterodactyl (cles masquees)' })
  async getPterodactyl() {
    return this.pterodactyl.describeConfig();
  }

  @Put('pterodactyl')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Enregistre les cles Pterodactyl (chiffrees AES-256-GCM)' })
  async updatePterodactyl(@Body() dto: UpdatePterodactylDto, @CurrentUser() actor: AuthUser) {
    await this.pterodactyl.saveConfig({
      baseUrl: dto.baseUrl,
      applicationKey: dto.applicationKey,
      clientKey: dto.clientKey,
      enabled: dto.enabled,
      updatedById: actor.id,
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'integration.pterodactyl.updated',
      targetType: 'integration',
      metadata: {
        baseUrl: dto.baseUrl,
        enabled: dto.enabled,
        rotatedApplicationKey: Boolean(dto.applicationKey),
        rotatedClientKey: Boolean(dto.clientKey),
      },
    });
    return this.pterodactyl.describeConfig();
  }

  @Post('pterodactyl/test')
  @HttpCode(200)
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Teste les deux cles contre le panel' })
  async testPterodactyl() {
    return this.pterodactyl.test();
  }

  @Get('pterodactyl/servers')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Serveurs distants disponibles pour association' })
  async remoteServers() {
    return { servers: await this.pterodactyl.listRemoteServers() };
  }

  @Get('modules')
  @RequirePermissions('dashboard.view')
  @ApiOperation({ summary: 'Catalogue des modules et etat reel' })
  async modules() {
    const states = await this.prisma.moduleState.findMany();
    const byKey = new Map(states.map((state) => [state.moduleKey, state]));

    return {
      modules: REDCORE_MODULES.map((module) => {
        const state = byKey.get(module.key);
        return {
          ...module,
          enabled: state ? state.enabled : true,
          settings: state?.settings ?? null,
        };
      }),
    };
  }

  private brandingView(row: {
    name: string;
    shortName: string;
    tagline: string;
    description: string;
    logoDataUrl: string | null;
    updatedAt: Date;
  }): SiteBranding {
    return {
      name: row.name,
      shortName: row.shortName,
      tagline: row.tagline,
      description: row.description,
      logoDataUrl: row.logoDataUrl,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private validateLogo(value: string | null): string | null {
    if (value === null) return null;
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value.trim());
    if (!match) {
      throw new BadRequestException({
        code: 'INVALID_LOGO',
        message: 'Le logo doit etre une image PNG, JPEG ou WebP encodee en base64.',
      });
    }

    const format = match[1] as 'png' | 'jpeg' | 'webp';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > BRANDING_LOGO_MAX_BYTES) {
      throw new BadRequestException({
        code: 'LOGO_TOO_LARGE',
        message: `Le logo ne doit pas depasser ${Math.round(BRANDING_LOGO_MAX_BYTES / 1024)} Ko.`,
      });
    }

    const valid =
      (format === 'png' &&
        buffer.length > 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47) ||
      (format === 'jpeg' && buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
      (format === 'webp' &&
        buffer.length > 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP');

    if (!valid) {
      throw new BadRequestException({
        code: 'INVALID_LOGO',
        message: 'Le contenu du fichier ne correspond pas au format annonce.',
      });
    }

    return `data:image/${format};base64,${buffer.toString('base64')}`;
  }

  @Patch('modules/:key')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: 'Active ou desactive un module (catalogue persistant)' })
  async updateModule(
    @Param('key') key: string,
    @Body() dto: UpdateModuleDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const module = MODULE_BY_KEY[key];
    if (!module) {
      return { error: 'MODULE_NOT_FOUND' };
    }
    await this.prisma.moduleState.upsert({
      where: { moduleKey: key },
      create: { moduleKey: key, enabled: dto.enabled, updatedById: actor.id },
      update: { enabled: dto.enabled, updatedById: actor.id },
    });
    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'module.toggled',
      targetType: 'module',
      targetId: key,
      metadata: { enabled: dto.enabled, status: module.status, phase: module.phase },
    });
    return { success: true, key, enabled: dto.enabled };
  }
}
