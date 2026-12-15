import { Transform, type TransformFnParams } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsString,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  POLL_DESCRIPTION_MAX,
  POLL_OPTION_MAX,
  POLL_OPTION_MIN,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_QUESTION_MAX,
  POLL_QUESTION_MIN,
  POLL_STATUS_KEYS,
  type PollStatus,
} from '@redcore/shared';

// Empeche la conversion implicite du pipe global : les valeurs doivent avoir
// le type JSON attendu (tableau, chaine, date ISO).
function rawField({ obj, key, value }: TransformFnParams): unknown {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
}

// Lit la valeur brute de l'objet (avant conversion implicite du type TS) :
// un nombre envoye pour un champ texte doit rester un nombre et etre refuse.
function rawTrimmedField({ obj, key, value }: TransformFnParams): unknown {
  const raw = obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
  return typeof raw === 'string' ? raw.trim() : raw;
}

function trimmedArrayField({ obj, key, value }: TransformFnParams): unknown {
  const raw = obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
  if (!Array.isArray(raw)) return raw;
  return raw.map((item) => (typeof item === 'string' ? item.trim() : item));
}

export class CreatePollDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Length(POLL_QUESTION_MIN, POLL_QUESTION_MAX)
  question!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(POLL_DESCRIPTION_MAX)
  description?: string | null;

  @Transform(trimmedArrayField)
  @IsArray()
  @ArrayMinSize(POLL_OPTIONS_MIN)
  @ArrayMaxSize(POLL_OPTIONS_MAX)
  @IsString({ each: true })
  @Length(POLL_OPTION_MIN, POLL_OPTION_MAX, { each: true })
  options!: string[];

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawField)
  @IsString()
  @IsISO8601()
  closesAt?: string | null;
}

export class UpdatePollDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(POLL_QUESTION_MIN, POLL_QUESTION_MAX)
  question?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(POLL_DESCRIPTION_MAX)
  description?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsString()
  @IsIn([...POLL_STATUS_KEYS], { message: 'Statut de sondage invalide.' })
  status?: PollStatus;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawField)
  @IsString()
  @IsISO8601()
  closesAt?: string | null;
}

export class VotePollDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Length(1, 40)
  optionId!: string;
}
