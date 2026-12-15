import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  REWARD_AMOUNT_MAX,
  REWARD_AMOUNT_MIN,
  REWARD_DESCRIPTION_MAX,
  REWARD_NAME_MAX,
  REWARD_NAME_MIN,
  REWARD_REASON_MAX,
} from '@redcore/shared';

const STEAM_ID = /^\d{17}$/;

// Le montant doit etre un nombre JSON entier strict : refuse true, "3000",
// "12.5" ou "1e3" (la conversion implicite de class-transformer accepterait true).
function strictInt({ obj, key, value }: TransformFnParams): number {
  const raw = obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
  return typeof raw === 'number' ? raw : Number.NaN;
}

export class CreateRewardDto {
  @IsString()
  @MinLength(REWARD_NAME_MIN)
  @MaxLength(REWARD_NAME_MAX)
  name!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(REWARD_DESCRIPTION_MAX)
  description?: string;

  @Transform(strictInt)
  @IsInt()
  @Min(REWARD_AMOUNT_MIN)
  @Max(REWARD_AMOUNT_MAX)
  amount!: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  enabled?: boolean;
}

export class UpdateRewardDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(REWARD_NAME_MIN)
  @MaxLength(REWARD_NAME_MAX)
  name?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(REWARD_DESCRIPTION_MAX)
  description?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(strictInt)
  @IsInt()
  @Min(REWARD_AMOUNT_MIN)
  @Max(REWARD_AMOUNT_MAX)
  amount?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  enabled?: boolean;
}

export class CreateRewardGrantDto {
  @IsString()
  @MaxLength(40)
  rewardId!: string;

  @Matches(STEAM_ID, { message: 'SteamID64 invalide (17 chiffres).' })
  steamId!: string;

  @IsString()
  @MaxLength(40)
  serverId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(REWARD_REASON_MAX)
  reason!: string;
}
