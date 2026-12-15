import { BadRequestException, Injectable } from '@nestjs/common';
import type { SiteBranding } from '@prisma/client';
import {
  CUSTOM_THEME_PRESET,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_BRANDING,
  DEFAULT_THEME_PRESET,
  MIN_ACCENT_CONTRAST,
  THEME_PRESETS,
  isReadableAccent,
  normalizeHexColor,
  resolveTheme,
  themePreset,
  type ThemeView,
} from '@redcore/shared';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateThemeDto } from './dto';

/**
 * Theme personnalise : palette d'accent stockee avec la marque publique.
 * Les presets sont valides par catalogue ; une couleur personnalisee doit
 * etre un hex #RRGGBB lisible avec du texte blanc (contraste >= 3:1).
 */
@Injectable()
export class ThemesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async current(): Promise<ThemeView> {
    const row = await this.prisma.siteBranding.findUnique({ where: { id: 'primary' } });
    return this.view(row);
  }

  async update(input: UpdateThemeDto, actor: AuthUser): Promise<ThemeView> {
    const presetId = input.presetId.trim().toLowerCase();
    let accentColor: string;

    if (presetId === CUSTOM_THEME_PRESET) {
      if (!input.accentColor) {
        throw new BadRequestException({
          code: 'THEME_COLOR_REQUIRED',
          message: 'Une couleur est requise pour un theme personnalise.',
        });
      }
      const normalized = normalizeHexColor(input.accentColor);
      if (!normalized) {
        throw new BadRequestException({
          code: 'THEME_COLOR_INVALID',
          message: 'Couleur invalide (#RRGGBB attendu).',
        });
      }
      if (!isReadableAccent(normalized)) {
        throw new BadRequestException({
          code: 'THEME_COLOR_CONTRAST',
          message: `Cette couleur est trop claire : contraste minimum ${MIN_ACCENT_CONTRAST}:1 avec le texte blanc requis.`,
        });
      }
      accentColor = normalized;
    } else {
      const preset = themePreset(presetId);
      if (!preset) {
        throw new BadRequestException({
          code: 'THEME_PRESET_INVALID',
          message: 'Preset de theme invalide.',
        });
      }
      accentColor = preset.accent;
    }

    const current = await this.prisma.siteBranding.findUnique({ where: { id: 'primary' } });
    const before = {
      presetId: current?.themePreset ?? DEFAULT_THEME_PRESET,
      accentColor: current?.accentColor ?? DEFAULT_ACCENT_COLOR,
    };

    const row = await this.prisma.siteBranding.upsert({
      where: { id: 'primary' },
      create: {
        id: 'primary',
        name: DEFAULT_BRANDING.name,
        shortName: DEFAULT_BRANDING.shortName,
        tagline: DEFAULT_BRANDING.tagline,
        description: DEFAULT_BRANDING.description,
        logoDataUrl: DEFAULT_BRANDING.logoDataUrl,
        themePreset: presetId,
        accentColor,
        updatedById: actor.id,
      },
      update: {
        themePreset: presetId,
        accentColor,
        updatedById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorLabel: actor.email,
      action: 'theme.updated',
      targetType: 'theme',
      targetId: 'primary',
      metadata: {
        presetId,
        accentColor,
        before,
        after: { presetId, accentColor },
      },
    });

    return this.view(row);
  }

  private view(row: SiteBranding | null): ThemeView {
    const storedPreset = row?.themePreset ?? DEFAULT_THEME_PRESET;
    const storedAccent = row?.accentColor ?? DEFAULT_ACCENT_COLOR;
    const resolved = resolveTheme(storedPreset, storedAccent);
    return {
      presetId: resolved.presetId,
      accentColor: resolved.accent,
      resolved,
      presets: THEME_PRESETS,
      defaults: { presetId: DEFAULT_THEME_PRESET, accentColor: DEFAULT_ACCENT_COLOR },
    };
  }
}
