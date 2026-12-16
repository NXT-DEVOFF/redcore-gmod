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
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ANTICHEAT_RULES, type AnticheatSeverity } from '@redcore/shared';
import { env } from '../config/env';

const STEAM_ID = /^\d{17}$/;

export class AgentMetricsDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  cpuPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  ramMb?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  fps?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  tickrate?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  uptimeSec?: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1024)
  players!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1024)
  maxPlayers!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  luaErrors?: number;
}

export class AgentPositionDto {
  @IsNumber()
  x!: number;

  @IsNumber()
  y!: number;

  @IsNumber()
  z!: number;
}

export class AgentPlayerDto {
  @Matches(STEAM_ID, { message: 'SteamID64 invalide.' })
  steamId!: string;

  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  job?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  team?: string;

  @IsOptional()
  @IsNumber()
  ping?: number;

  @IsOptional()
  @IsNumber()
  money?: number;

  @IsOptional()
  @IsNumber()
  health?: number;

  @IsOptional()
  @IsNumber()
  armor?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => AgentPositionDto)
  position?: AgentPositionDto;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  connectedAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  @IsOptional()
  @IsBoolean()
  isStaff?: boolean;

  @IsOptional()
  @IsBoolean()
  isBanned?: boolean;
}

export class AgentHeartbeatDto {
  @IsOptional()
  @IsString()
  @MaxLength(32)
  agentVersion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  map?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  gamemode?: string;

  @ValidateNested()
  @Type(() => AgentMetricsDto)
  metrics!: AgentMetricsDto;
}

export class AgentPlayersDto {
  @IsArray()
  @ArrayMaxSize(env.agentMaxBatch)
  @ValidateNested({ each: true })
  @Type(() => AgentPlayerDto)
  players!: AgentPlayerDto[];
}

export class AgentConsoleLineDto {
  @IsOptional()
  @IsIn(['SERVER', 'AGENT', 'SYSTEM', 'COMMAND'])
  stream?: 'SERVER' | 'AGENT' | 'SYSTEM' | 'COMMAND';

  @IsString()
  @MaxLength(4000)
  line!: string;
}

export class AgentConsoleDto {
  @IsArray()
  @ArrayMaxSize(env.agentMaxBatch)
  @ValidateNested({ each: true })
  @Type(() => AgentConsoleLineDto)
  lines!: AgentConsoleLineDto[];
}

export class AgentEventDto {
  @IsIn(['ONLINE', 'OFFLINE', 'CRASH', 'AGENT_ERROR', 'LUA_ERROR', 'MAINTENANCE', 'CONFIG'])
  type!: 'ONLINE' | 'OFFLINE' | 'CRASH' | 'AGENT_ERROR' | 'LUA_ERROR' | 'MAINTENANCE' | 'CONFIG';

  @IsIn(['INFO', 'WARNING', 'CRITICAL'])
  severity!: 'INFO' | 'WARNING' | 'CRITICAL';

  @IsString()
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class AgentEventsDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AgentEventDto)
  events!: AgentEventDto[];
}

export class AgentCommandResultDto {
  @IsIn(['DONE', 'FAILED'])
  status!: 'DONE' | 'FAILED';

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  output?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  error?: string;
}

export class AgentAddonDto {
  @IsString()
  @Length(1, 190)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  version?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  workshopId?: string;
}

export class AgentAddonsDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => AgentAddonDto)
  addons!: AgentAddonDto[];
}

const ANTICHEAT_RULE_KEYS = ANTICHEAT_RULES.map((rule) => rule.key);

export class AgentDetectionDto {
  @IsIn(ANTICHEAT_RULE_KEYS, { message: 'Regle anticheat inconnue.' })
  ruleKey!: string;

  @Matches(STEAM_ID, { message: 'SteamID64 invalide.' })
  steamId!: string;

  @IsString()
  @MaxLength(120)
  playerName!: string;

  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  severity!: AnticheatSeverity;

  @IsOptional()
  @Type(() => Number)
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

export class AgentScreenFrameDto {
  @Matches(STEAM_ID, { message: 'SteamID64 invalide.' })
  steamId!: string;

  @IsString()
  @MaxLength(800000)
  image!: string;

  @IsIn(['image/jpeg', 'image/png'])
  mimeType!: 'image/jpeg' | 'image/png';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7680)
  width?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4320)
  height?: number;
}
