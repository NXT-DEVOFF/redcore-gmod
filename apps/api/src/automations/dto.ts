import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export const AUTOMATION_TRIGGER_TYPES = ['INTERVAL', 'EVENT', 'METRIC'] as const;
export const AUTOMATION_ACTION_TYPES = ['NOTIFY', 'CONSOLE', 'WEBHOOK'] as const;
export const AUTOMATION_ENVIRONMENTS = ['SANDBOX', 'LIVE'] as const;

export class CreateAutomationDto {
  @IsString()
  @Length(2, 190)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsObject()
  trigger!: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  actions!: Array<Record<string, unknown>>;
}

export class UpdateAutomationDto {
  @IsOptional()
  @IsString()
  @Length(2, 190)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsObject()
  trigger?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  actions?: Array<Record<string, unknown>>;
}

export class ToggleAutomationDto {
  @IsBoolean()
  enabled!: boolean;
}

export class RunAutomationDto {
  @IsOptional()
  @IsIn([...AUTOMATION_ENVIRONMENTS])
  environment?: (typeof AUTOMATION_ENVIRONMENTS)[number];
}
