import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  IsIn,
} from 'class-validator';

export const SERVER_ENVIRONMENTS = ['DEV', 'TEST', 'STAGING', 'PRODUCTION'] as const;

export class CreateServerDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9-]{1,62}$/, {
    message: 'Le slug doit contenir 2 a 63 caracteres : lettres minuscules, chiffres et tirets.',
  })
  slug?: string;

  @IsOptional()
  @IsEnum(SERVER_ENVIRONMENTS)
  environment?: (typeof SERVER_ENVIRONMENTS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  ip?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  region?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(512)
  maxPlayers?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  mapName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  pterodactylServerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  pterodactylIdentifier?: string;
}

export class UpdateServerDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsEnum(SERVER_ENVIRONMENTS)
  environment?: (typeof SERVER_ENVIRONMENTS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  ip?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  region?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(512)
  maxPlayers?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  mapName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  pterodactylServerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  pterodactylIdentifier?: string;

  @IsOptional()
  @IsBoolean()
  maintenance?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  maintenanceNote?: string;
}

export class PowerDto {
  @IsIn(['start', 'stop', 'restart', 'kill'])
  action!: 'start' | 'stop' | 'restart' | 'kill';
}

export class ConsoleCommandDto {
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  command!: string;
}
