import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ANTICHEAT_RULES, type AnticheatAction, type AnticheatSeverity } from '@redcore/shared';

const RULE_KEYS = ANTICHEAT_RULES.map((rule) => rule.key);
const STEAM_ID = /^\d{17}$/;

/** Detection envoyee par l'addon Lua. Le backend revalide tout. */
export class AgentDetectionDto {
  @IsIn(RULE_KEYS, { message: 'Regle anticheat inconnue.' })
  ruleKey!: string;

  @Matches(STEAM_ID, { message: 'SteamID64 invalide.' })
  steamId!: string;

  @IsString()
  @MaxLength(120)
  playerName!: string;

  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  severity!: AnticheatSeverity;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  score?: number;

  @IsString()
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsObject()
  evidence?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  ip?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  occurredAt?: string;
}

export class AgentDetectionsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AgentDetectionDto)
  detections!: AgentDetectionDto[];
}

export class TriageDetectionDto {
  @IsIn(['CONFIRMED', 'DISMISSED'])
  status!: 'CONFIRMED' | 'DISMISSED';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class DetectionActionDto {
  @IsIn(['KICK', 'FREEZE', 'SLAY'])
  action!: 'KICK' | 'FREEZE' | 'SLAY';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class UpdateAnticheatRuleDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  weight?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  threshold?: number;

  @IsOptional()
  @IsIn(['NONE', 'KICK', 'FREEZE', 'SLAY'])
  action?: AnticheatAction;

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}

export class AnticheatListQueryDto {
  @IsOptional()
  @IsIn(['OPEN', 'CONFIRMED', 'DISMISSED'])
  status?: 'OPEN' | 'CONFIRMED' | 'DISMISSED';

  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  severity?: AnticheatSeverity;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  ruleKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  serverId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  steamId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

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

/** Action manuelle sur un joueur signale (jamais automatique sans configuration). */
export class ManualPlayerActionDto {
  @IsIn(['KICK', 'FREEZE', 'SLAY'])
  action!: 'KICK' | 'FREEZE' | 'SLAY';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(600)
  durationSec?: number;
}
