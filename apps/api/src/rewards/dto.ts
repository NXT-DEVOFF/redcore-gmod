import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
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
  REWARD_ITEM_CLASS_MAX,
  REWARD_ITEM_QUANTITY_MAX,
  REWARD_ITEM_QUANTITY_MIN,
  REWARD_KINDS,
  REWARD_NAME_MAX,
  REWARD_NAME_MIN,
  REWARD_REASON_MAX,
  type RewardKind,
} from '@redcore/shared';

const STEAM_ID = /^\d{17}$/;

// Le montant doit etre un nombre JSON entier strict : refuse true, "3000",
// "12.5" ou "1e3" (la conversion implicite de class-transformer accepterait true).
function strictInt({ obj, key, value }: TransformFnParams): number {
  const raw = obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
  return typeof raw === 'number' ? raw : Number.NaN;
}

function upperKind({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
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

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(upperKind)
  @IsIn([...REWARD_KINDS])
  kind?: RewardKind;

  // 0 est accepte par le DTO comme sentinelle pour une prime non monetaire ;
  // le service impose >= REWARD_AMOUNT_MIN pour MONEY et 0 pour ITEM/VEHICLE.
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(strictInt)
  @IsInt()
  @Min(0)
  @Max(REWARD_AMOUNT_MAX)
  amount?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(REWARD_ITEM_CLASS_MAX)
  itemClass?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(strictInt)
  @IsInt()
  @Min(REWARD_ITEM_QUANTITY_MIN)
  @Max(REWARD_ITEM_QUANTITY_MAX)
  quantity?: number;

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
  @Transform(upperKind)
  @IsIn([...REWARD_KINDS])
  kind?: RewardKind;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(strictInt)
  @IsInt()
  @Min(0)
  @Max(REWARD_AMOUNT_MAX)
  amount?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(REWARD_ITEM_CLASS_MAX)
  itemClass?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(strictInt)
  @IsInt()
  @Min(REWARD_ITEM_QUANTITY_MIN)
  @Max(REWARD_ITEM_QUANTITY_MAX)
  quantity?: number;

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
