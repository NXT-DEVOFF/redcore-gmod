import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsString,
  Length,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  HANDOVER_CATEGORY_KEYS,
  HANDOVER_CONTENT_MAX,
  HANDOVER_CONTENT_MIN,
  HANDOVER_TITLE_MAX,
  HANDOVER_TITLE_MIN,
  type HandoverCategory,
} from '@redcore/shared';

// Empeche la conversion implicite du pipe global ("false" -> true) : le
// drapeau doit etre un vrai booleen JSON.
function rawField({ obj, key, value }: TransformFnParams): unknown {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
}

function trimmedField({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function upperTrimmedField({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

export class CreateHandoverNoteDto {
  @Transform(trimmedField)
  @IsString()
  @Length(HANDOVER_TITLE_MIN, HANDOVER_TITLE_MAX)
  title!: string;

  @Transform(trimmedField)
  @IsString()
  @Length(HANDOVER_CONTENT_MIN, HANDOVER_CONTENT_MAX)
  content!: string;

  @Transform(upperTrimmedField)
  @IsString()
  @IsIn([...HANDOVER_CATEGORY_KEYS], { message: 'Categorie de note invalide.' })
  category!: HandoverCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsBoolean({ message: 'pinned doit etre un booleen.' })
  pinned?: boolean;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trimmedField)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  serverId?: string | null;
}

export class UpdateHandoverNoteDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trimmedField)
  @IsString()
  @Length(HANDOVER_TITLE_MIN, HANDOVER_TITLE_MAX)
  title?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trimmedField)
  @IsString()
  @Length(HANDOVER_CONTENT_MIN, HANDOVER_CONTENT_MAX)
  content?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(upperTrimmedField)
  @IsString()
  @IsIn([...HANDOVER_CATEGORY_KEYS], { message: 'Categorie de note invalide.' })
  category?: HandoverCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsBoolean({ message: 'pinned doit etre un booleen.' })
  pinned?: boolean;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trimmedField)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  serverId?: string | null;
}
