import { Transform, type TransformFnParams } from 'class-transformer';
import { IsIn, IsInt, IsString, Length, Max, Min, ValidateIf } from 'class-validator';
import {
  REPORT_GROUP_KEYS,
  REPORT_KIND_KEYS,
  REPORT_NAME_MAX,
  REPORT_NAME_MIN,
  REPORT_PERIOD_DAYS_MAX,
  REPORT_PERIOD_DAYS_MIN,
  REPORT_ROW_LIMIT_MAX,
  REPORT_ROW_LIMIT_MIN,
} from '@redcore/shared';

// Empeche la conversion implicite du pipe global : les nombres doivent etre
// de vrais nombres JSON et les chaines restent des chaines.
function rawField({ obj, key, value }: TransformFnParams): unknown {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
}

function trimmedField({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function upperTrimmedField({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

export class CreateReportDto {
  @Transform(trimmedField)
  @IsString()
  @Length(REPORT_NAME_MIN, REPORT_NAME_MAX)
  name!: string;

  @Transform(upperTrimmedField)
  @IsString()
  @IsIn(REPORT_KIND_KEYS, { message: 'Type de rapport invalide.' })
  kind!: string;

  @Transform(upperTrimmedField)
  @IsString()
  @IsIn(REPORT_GROUP_KEYS, { message: 'Regroupement invalide.' })
  groupBy!: string;

  @Transform(rawField)
  @IsInt()
  @Min(REPORT_PERIOD_DAYS_MIN)
  @Max(REPORT_PERIOD_DAYS_MAX)
  periodDays!: number;

  @Transform(rawField)
  @IsInt()
  @Min(REPORT_ROW_LIMIT_MIN)
  @Max(REPORT_ROW_LIMIT_MAX)
  rowLimit!: number;
}

export class UpdateReportDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trimmedField)
  @IsString()
  @Length(REPORT_NAME_MIN, REPORT_NAME_MAX)
  name?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(upperTrimmedField)
  @IsString()
  @IsIn(REPORT_KIND_KEYS, { message: 'Type de rapport invalide.' })
  kind?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(upperTrimmedField)
  @IsString()
  @IsIn(REPORT_GROUP_KEYS, { message: 'Regroupement invalide.' })
  groupBy?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsInt()
  @Min(REPORT_PERIOD_DAYS_MIN)
  @Max(REPORT_PERIOD_DAYS_MAX)
  periodDays?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsInt()
  @Min(REPORT_ROW_LIMIT_MIN)
  @Max(REPORT_ROW_LIMIT_MAX)
  rowLimit?: number;
}
