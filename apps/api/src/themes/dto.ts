import { Transform } from 'class-transformer';
import { IsIn, IsString, Matches, ValidateIf } from 'class-validator';
import { THEME_HEX_PATTERN, THEME_PRESET_KEYS } from '@redcore/shared';

export class UpdateThemeDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @IsIn(THEME_PRESET_KEYS, { message: 'Preset de theme invalide.' })
  presetId!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(THEME_HEX_PATTERN, { message: 'Couleur invalide (#RRGGBB attendu).' })
  accentColor?: string;
}
