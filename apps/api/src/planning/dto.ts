import { Transform, type TransformFnParams } from 'class-transformer';
import { IsString, Length, MaxLength, ValidateIf } from 'class-validator';
import {
  PLANNING_ASSIGNEE_MAX,
  PLANNING_ASSIGNEE_MIN,
  PLANNING_NOTES_MAX,
  PLANNING_TITLE_MAX,
  PLANNING_TITLE_MIN,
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

export class CreateStaffShiftDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Length(PLANNING_TITLE_MIN, PLANNING_TITLE_MAX)
  title!: string;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(PLANNING_ASSIGNEE_MIN, PLANNING_ASSIGNEE_MAX)
  assignee!: string;

  @Transform(rawField)
  @IsString()
  startsAt!: string;

  @Transform(rawField)
  @IsString()
  endsAt!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(PLANNING_NOTES_MAX)
  notes?: string | null;
}

export class UpdateStaffShiftDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(PLANNING_TITLE_MIN, PLANNING_TITLE_MAX)
  title?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(PLANNING_ASSIGNEE_MIN, PLANNING_ASSIGNEE_MAX)
  assignee?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsString()
  startsAt?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsString()
  endsAt?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(PLANNING_NOTES_MAX)
  notes?: string | null;
}
