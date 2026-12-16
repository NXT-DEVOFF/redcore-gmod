import { Transform, type TransformFnParams } from 'class-transformer';
import { IsIn, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import {
  STEAM_ACCOUNT_NAME_MAX,
  STEAM_ACCOUNT_NAME_MIN,
  STEAM_ACCOUNT_NOTES_MAX,
  STEAM_ACCOUNT_STATUS_KEYS,
  type SteamAccountStatus,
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

export class CreateSteamAccountDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Matches(/^\d{17}$/, { message: 'Le SteamID64 doit contenir exactement 17 chiffres.' })
  steamId!: string;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(STEAM_ACCOUNT_NAME_MIN, STEAM_ACCOUNT_NAME_MAX)
  displayName!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(STEAM_ACCOUNT_NOTES_MAX)
  notes?: string | null;
}

export class UpdateSteamAccountDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(STEAM_ACCOUNT_NAME_MIN, STEAM_ACCOUNT_NAME_MAX)
  displayName?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(STEAM_ACCOUNT_NOTES_MAX)
  notes?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...STEAM_ACCOUNT_STATUS_KEYS], { message: 'Statut de compte Steam invalide.' })
  status?: SteamAccountStatus;
}
