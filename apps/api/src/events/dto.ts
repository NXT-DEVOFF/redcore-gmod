import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  EVENT_CAPACITY_MAX,
  EVENT_CAPACITY_MIN,
  EVENT_CATEGORY_KEYS,
  EVENT_DESCRIPTION_MAX,
  EVENT_DESCRIPTION_MIN,
  EVENT_LOCATION_MAX,
  EVENT_STATUS_KEYS,
  EVENT_TITLE_MAX,
  EVENT_TITLE_MIN,
  type EventCategory,
  type EventStatus,
} from '@redcore/shared';

// Lit la valeur brute de l'objet JSON (avant toute conversion implicite du
// pipe global) : un nombre envoye pour un champ texte reste refuse.
function rawValue(obj: unknown, key: string, value: unknown): unknown {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
}

function rawField({ obj, key, value }: TransformFnParams): unknown {
  return rawValue(obj, key, value);
}

function rawTrimmedField({ obj, key, value }: TransformFnParams): unknown {
  const raw = rawValue(obj, key, value);
  return typeof raw === 'string' ? raw.trim() : raw;
}

function rawUpperTrimmedField({ obj, key, value }: TransformFnParams): unknown {
  const raw = rawValue(obj, key, value);
  return typeof raw === 'string' ? raw.trim().toUpperCase() : raw;
}

export class CreateEventDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Length(EVENT_TITLE_MIN, EVENT_TITLE_MAX)
  title!: string;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(EVENT_DESCRIPTION_MIN, EVENT_DESCRIPTION_MAX)
  description!: string;

  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...EVENT_CATEGORY_KEYS], { message: 'Catégorie d’événement invalide.' })
  category!: EventCategory;

  @Transform(rawField)
  @IsString()
  startsAt!: string;

  @Transform(rawField)
  @IsString()
  endsAt!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(EVENT_LOCATION_MAX)
  location?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawField)
  @IsInt()
  @Min(EVENT_CAPACITY_MIN)
  @Max(EVENT_CAPACITY_MAX)
  capacity?: number | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  serverId?: string | null;
}

export class UpdateEventDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(EVENT_TITLE_MIN, EVENT_TITLE_MAX)
  title?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(EVENT_DESCRIPTION_MIN, EVENT_DESCRIPTION_MAX)
  description?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...EVENT_CATEGORY_KEYS], { message: 'Catégorie d’événement invalide.' })
  category?: EventCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsString()
  @IsIn([...EVENT_STATUS_KEYS], { message: 'Statut d’événement invalide.' })
  status?: EventStatus;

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
  @MaxLength(EVENT_LOCATION_MAX)
  location?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawField)
  @IsInt()
  @Min(EVENT_CAPACITY_MIN)
  @Max(EVENT_CAPACITY_MAX)
  capacity?: number | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  serverId?: string | null;
}
