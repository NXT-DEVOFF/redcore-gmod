import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  APPEAL_MESSAGE_MAX,
  APPEAL_MESSAGE_MIN,
  APPEAL_NOTE_MAX,
  APPEAL_NOTE_MIN,
  type SanctionAppealDecision,
} from '@redcore/shared';

const STEAM_ID = /^\d{17}$/;

// Empeche la conversion implicite du pipe global ("oui" -> true) : le drapeau
// doit etre un vrai booleen JSON.
function rawField({ obj, key, value }: TransformFnParams): unknown {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
}

export class CreateSanctionAppealDto {
  @Matches(STEAM_ID, { message: 'SteamID64 invalide (17 chiffres).' })
  steamId!: string;

  @IsString()
  @MinLength(APPEAL_MESSAGE_MIN)
  @MaxLength(APPEAL_MESSAGE_MAX)
  message!: string;
}

export class DecideSanctionAppealDto {
  @IsIn(['ACCEPTED', 'REJECTED'])
  status!: SanctionAppealDecision;

  @IsString()
  @MinLength(APPEAL_NOTE_MIN)
  @MaxLength(APPEAL_NOTE_MAX)
  note!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsBoolean()
  revokeSanction?: boolean;
}
