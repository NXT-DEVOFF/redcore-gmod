import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PartialType } from '@nestjs/swagger';

export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED'] as const;
export const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const TICKET_CATEGORIES = ['GENERAL', 'IN_GAME', 'PLAYER_REPORT', 'BUG', 'APPEAL', 'BILLING'] as const;
export const CASE_STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'ARCHIVED'] as const;
export const CASE_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'] as const;
export const CASE_ENTRY_KINDS = ['NOTE', 'LOG', 'EVIDENCE', 'COMMENT', 'STATUS_CHANGE', 'ACCESS'] as const;
export const JOB_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'LIVE', 'ARCHIVED'] as const;
export const DEPLOYMENT_ENVIRONMENTS = ['DEV', 'TEST', 'STAGING', 'PRODUCTION'] as const;

export class HeatmapQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  hours?: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  serverId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  map?: string;
}

export class TicketListQueryDto {
  @IsOptional()
  @IsIn([...TICKET_STATUSES])
  status?: (typeof TICKET_STATUSES)[number];

  @IsOptional()
  @IsIn([...TICKET_PRIORITIES])
  priority?: (typeof TICKET_PRIORITIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  category?: string;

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

export class CreateTicketDto {
  @IsString()
  @MinLength(3)
  @MaxLength(190)
  subject!: string;

  @IsIn([...TICKET_CATEGORIES])
  category!: (typeof TICKET_CATEGORIES)[number];

  @IsOptional()
  @IsIn([...TICKET_PRIORITIES])
  priority?: (typeof TICKET_PRIORITIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(32)
  playerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  serverId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;
}

export class UpdateTicketDto {
  @IsOptional()
  @IsIn([...TICKET_STATUSES])
  status?: (typeof TICKET_STATUSES)[number];

  @IsOptional()
  @IsIn([...TICKET_PRIORITIES])
  priority?: (typeof TICKET_PRIORITIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(32)
  assignedToId?: string | null;
}

export class CreateTicketMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;

  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}

export class CaseListQueryDto {
  @IsOptional()
  @IsIn([...CASE_STATUSES])
  status?: (typeof CASE_STATUSES)[number];

  @IsOptional()
  @IsIn([...CASE_PRIORITIES])
  priority?: (typeof CASE_PRIORITIES)[number];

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

export class CreateCaseDto {
  @IsString()
  @MinLength(3)
  @MaxLength(190)
  title!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(8000)
  summary!: string;

  @IsOptional()
  @IsIn([...CASE_PRIORITIES])
  priority?: (typeof CASE_PRIORITIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(32)
  assignedToId?: string;
}

export class UpdateCaseDto {
  @IsOptional()
  @IsIn([...CASE_STATUSES])
  status?: (typeof CASE_STATUSES)[number];

  @IsOptional()
  @IsIn([...CASE_PRIORITIES])
  priority?: (typeof CASE_PRIORITIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(32)
  assignedToId?: string | null;
}

export class CreateCaseEntryDto {
  @IsIn([...CASE_ENTRY_KINDS])
  kind!: (typeof CASE_ENTRY_KINDS)[number];

  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  body!: string;

  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(1024)
  url?: string;

  @IsOptional()
  @IsBoolean()
  internal?: boolean;
}

export class EconomyListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  kind?: string;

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
  @Max(720)
  hours?: number;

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

export class DarkrpJobListQueryDto {
  @IsOptional()
  @IsIn([...JOB_STATUSES])
  status?: (typeof JOB_STATUSES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class CreateDarkrpJobDto {
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  key!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  category?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  salary?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(256)
  maxPlayers?: number;

  @IsOptional()
  @IsString()
  @MaxLength(190)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(64)
  @IsString({ each: true })
  @MaxLength(190, { each: true })
  weapons?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(64)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  commands?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(32)
  serverId?: string;
}

export class UpdateDarkrpJobDto extends PartialType(CreateDarkrpJobDto) {}

export class SetJobStatusDto {
  @IsIn([...JOB_STATUSES])
  status!: (typeof JOB_STATUSES)[number];
}

export class SnippetListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class CreateSnippetDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsString()
  @Length(1, 200_000)
  content!: string;
}

export class UpdateSnippetDto extends PartialType(CreateSnippetDto) {}

export class AnalyzeSnippetDto {
  @IsString()
  @Length(1, 200_000)
  content!: string;
}

export class AssistantMessageDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  content!: string;
}

export class AssistantChatDto {
  @IsArray()
  @ArrayMaxSize(16)
  @ValidateNested({ each: true })
  @Type(() => AssistantMessageDto)
  messages!: AssistantMessageDto[];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  snippetName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12000)
  snippetContent?: string;
}

export class CreateDeploymentDto {
  @IsIn([...DEPLOYMENT_ENVIRONMENTS])
  environment!: (typeof DEPLOYMENT_ENVIRONMENTS)[number];

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  version!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  serverId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  artifactRef?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  snippetId?: string;
}

export class ConfirmActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class EmptyDto {}

export class AgentTicketReportDto {
  @IsString()
  @MinLength(3)
  @MaxLength(190)
  playerName!: string;

  @IsString()
  @MinLength(17)
  @MaxLength(20)
  steamId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  message!: string;
}

export class AgentEconomyEntryDto {
  @IsString()
  @MinLength(17)
  @MaxLength(20)
  steamId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  playerName!: string;

  @Type(() => Number)
  @IsInt()
  @Min(-2_000_000_000)
  @Max(2_000_000_000)
  amount!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-2_000_000_000)
  @Max(2_000_000_000)
  balanceAfter?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  kind?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  externalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  occurredAt?: string;
}

export class AgentEconomyDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AgentEconomyEntryDto)
  transactions!: AgentEconomyEntryDto[];
}

export class EconomyCorrectionDto {
  @IsString()
  @MinLength(17)
  @MaxLength(20)
  steamId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  playerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  serverId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(-1_000_000_000)
  @Max(1_000_000_000)
  amount!: number;

  @IsString()
  @MinLength(4)
  @MaxLength(500)
  reason!: string;
}

export const CASE_ACCESS_LEVELS = ['VIEW', 'EDIT'] as const;

export class GrantCaseAccessDto {
  @IsString()
  @MaxLength(32)
  userId!: string;

  @IsOptional()
  @IsIn([...CASE_ACCESS_LEVELS])
  level?: (typeof CASE_ACCESS_LEVELS)[number];
}

export class DeployDarkrpDto {
  @IsString()
  @MaxLength(32)
  serverId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(32, { each: true })
  jobIds?: string[];
}

export class AddonScanDto {
  @IsString()
  @MaxLength(32)
  serverId!: string;
}

export class DeploymentIdDto {
  @IsNotEmpty()
  @IsString()
  id!: string;
}
