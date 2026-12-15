import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  GOAL_DESCRIPTION_MAX,
  GOAL_OWNER_MAX,
  GOAL_OWNER_MIN,
  GOAL_PROGRESS_MAX,
  GOAL_PROGRESS_MIN,
  GOAL_STATUS_KEYS,
  GOAL_TITLE_MAX,
  GOAL_TITLE_MIN,
  type GoalStatus,
} from '@redcore/shared';

// Lit la valeur brute de l'objet JSON avant toute conversion implicite du
// pipe global : un nombre envoye pour un champ texte reste refuse.
function rawField({ obj, key, value }: TransformFnParams): unknown {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
}

function rawTrimmedField(context: TransformFnParams): unknown {
  const raw = rawField(context);
  return typeof raw === 'string' ? raw.trim() : raw;
}

function rawUpperTrimmedField(context: TransformFnParams): unknown {
  const raw = rawField(context);
  return typeof raw === 'string' ? raw.trim().toUpperCase() : raw;
}

export class CreateTeamGoalDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Length(GOAL_TITLE_MIN, GOAL_TITLE_MAX)
  title!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(GOAL_DESCRIPTION_MAX)
  description?: string | null;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(GOAL_OWNER_MIN, GOAL_OWNER_MAX)
  owner!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(10)
  dueDate?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsInt()
  @Min(GOAL_PROGRESS_MIN)
  @Max(GOAL_PROGRESS_MAX)
  progress?: number;
}

export class UpdateTeamGoalDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(GOAL_TITLE_MIN, GOAL_TITLE_MAX)
  title?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(GOAL_DESCRIPTION_MAX)
  description?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(GOAL_OWNER_MIN, GOAL_OWNER_MAX)
  owner?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(10)
  dueDate?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsInt()
  @Min(GOAL_PROGRESS_MIN)
  @Max(GOAL_PROGRESS_MAX)
  progress?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...GOAL_STATUS_KEYS], { message: 'Statut d’objectif invalide.' })
  status?: GoalStatus;
}
