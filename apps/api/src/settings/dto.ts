import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { BRANDING_LOGO_MAX_DATA_URL_LENGTH } from '@redcore/shared';

export class UpdatePterodactylDto {
  @IsUrl(
    { require_protocol: true, protocols: ['http', 'https'], require_tld: false },
    { message: "L'URL du panel doit etre une URL http(s) valide." },
  )
  @MaxLength(512)
  baseUrl!: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(512)
  applicationKey?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(512)
  clientKey?: string;

  @IsBoolean()
  enabled!: boolean;
}

export class UpdateModuleDto {
  @IsBoolean()
  enabled!: boolean;
}

export class UpdateBrandingDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9]{1,4}$/, {
    message: 'Le nom court doit contenir 1 a 4 lettres ou chiffres.',
  })
  shortName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(190)
  tagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(700)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(BRANDING_LOGO_MAX_DATA_URL_LENGTH)
  logoDataUrl?: string | null;
}
