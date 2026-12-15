import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const STEAM_ID = /^\d{17}$/;

export const SANCTION_TYPES = [
  'BAN',
  'TEMPBAN',
  'MUTE',
  'GAG',
  'JAIL',
  'WARN',
  'KICK',
  'BLACKLIST',
] as const;

export class CreateSanctionDto {
  @IsIn([...SANCTION_TYPES])
  type!: (typeof SANCTION_TYPES)[number];

  @IsIn(['SERVER', 'NETWORK'])
  scope!: 'SERVER' | 'NETWORK';

  @Matches(STEAM_ID, { message: 'SteamID64 invalide (17 chiffres).' })
  steamId!: string;

  @IsString()
  @MinLength(3, { message: 'Le motif doit contenir au moins 3 caracteres.' })
  @MaxLength(1000)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  evidence?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  serverId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(8760)
  expiresInHours?: number;

  @IsOptional()
  @IsBoolean()
  applyImmediately?: boolean;
}

export class RevokeSanctionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class SanctionListQueryDto {
  @IsOptional()
  @IsIn([...SANCTION_TYPES])
  type?: (typeof SANCTION_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(20)
  steamId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsIn(['active', 'revoked', 'all'])
  state?: 'active' | 'revoked' | 'all';

  @IsOptional()
  @IsString()
  @MaxLength(40)
  serverId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
