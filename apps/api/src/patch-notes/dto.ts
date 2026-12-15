import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  PATCH_NOTE_AI_PROVIDERS,
  PATCH_NOTE_CONTENT_MAX,
  PATCH_NOTE_SOURCE_MAX,
  PATCH_NOTE_TITLE_MAX,
  PATCH_NOTE_TONES,
  PATCH_NOTE_VERSION_MAX,
  type PatchNoteAiProvider,
  type PatchNoteTone,
} from '@redcore/shared';

const PROVIDER_KEYS = PATCH_NOTE_AI_PROVIDERS.map((provider) => provider.key);
const TONE_KEYS = PATCH_NOTE_TONES.map((tone) => tone.key);

export class UpdatePatchNotesConfigDto {
  @IsIn([...PROVIDER_KEYS])
  aiProvider!: PatchNoteAiProvider;

  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{1,119}$/, {
    message: 'Le modele IA doit contenir entre 2 et 120 caracteres valides.',
  })
  aiModel!: string;

  /** URL complete du webhook Discord. Laisser vide pour conserver la valeur actuelle. */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  discordWebhook?: string;

  /** Cle API du fournisseur IA. Laisser vide pour conserver la valeur actuelle. */
  @IsOptional()
  @IsString()
  @MaxLength(512)
  aiApiKey?: string;

  @IsBoolean()
  enabled!: boolean;
}

export class GeneratePatchNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(PATCH_NOTE_VERSION_MAX)
  version!: string;

  @IsOptional()
  @IsString()
  @MaxLength(PATCH_NOTE_TITLE_MAX)
  title?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(PATCH_NOTE_SOURCE_MAX)
  source!: string;

  @IsOptional()
  @IsIn([...TONE_KEYS])
  tone?: PatchNoteTone;
}

export class CreatePatchNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(PATCH_NOTE_VERSION_MAX)
  version!: string;

  @IsOptional()
  @IsString()
  @MaxLength(PATCH_NOTE_TITLE_MAX)
  title?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(PATCH_NOTE_SOURCE_MAX)
  source!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(PATCH_NOTE_CONTENT_MAX)
  content!: string;

  @IsOptional()
  @IsBoolean()
  sendToDiscord?: boolean;
}
