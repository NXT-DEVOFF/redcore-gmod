import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsIn,
  IsString,
  Length,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  RECRUITMENT_CANDIDATE_NAME_MAX,
  RECRUITMENT_CANDIDATE_NAME_MIN,
  RECRUITMENT_CONTACT_MAX,
  RECRUITMENT_CONTACT_MIN,
  RECRUITMENT_MOTIVATION_MAX,
  RECRUITMENT_MOTIVATION_MIN,
  RECRUITMENT_NOTE_MAX,
  RECRUITMENT_POSITION_MAX,
  RECRUITMENT_POSITION_MIN,
  RECRUITMENT_STATUS_KEYS,
  type RecruitmentStatus,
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

export class CreateRecruitmentCandidateDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_CANDIDATE_NAME_MIN, RECRUITMENT_CANDIDATE_NAME_MAX)
  candidateName!: string;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_POSITION_MIN, RECRUITMENT_POSITION_MAX)
  position!: string;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_CONTACT_MIN, RECRUITMENT_CONTACT_MAX)
  contact!: string;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_MOTIVATION_MIN, RECRUITMENT_MOTIVATION_MAX)
  motivation!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(RECRUITMENT_NOTE_MAX)
  internalNote?: string | null;
}

export class UpdateRecruitmentCandidateDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_CANDIDATE_NAME_MIN, RECRUITMENT_CANDIDATE_NAME_MAX)
  candidateName?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_POSITION_MIN, RECRUITMENT_POSITION_MAX)
  position?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_CONTACT_MIN, RECRUITMENT_CONTACT_MAX)
  contact?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(RECRUITMENT_MOTIVATION_MIN, RECRUITMENT_MOTIVATION_MAX)
  motivation?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(rawTrimmedField)
  @IsString()
  @MaxLength(RECRUITMENT_NOTE_MAX)
  internalNote?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...RECRUITMENT_STATUS_KEYS], { message: 'Statut de candidature invalide.' })
  status?: RecruitmentStatus;
}
