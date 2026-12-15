import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsString,
  Length,
  ValidateIf,
} from 'class-validator';
import {
  KNOWLEDGE_CATEGORY_KEYS,
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_CONTENT_MIN,
  KNOWLEDGE_STATUS_KEYS,
  KNOWLEDGE_TITLE_MAX,
  KNOWLEDGE_TITLE_MIN,
  type KnowledgeCategory,
  type KnowledgeStatus,
} from '@redcore/shared';

// Lit la valeur brute de l'objet JSON avant toute conversion implicite du
// pipe global : un nombre ou une chaine ne devient pas un booleen/texte accepte.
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

export class CreateKnowledgeArticleDto {
  @Transform(rawTrimmedField)
  @IsString()
  @Length(KNOWLEDGE_TITLE_MIN, KNOWLEDGE_TITLE_MAX)
  title!: string;

  @Transform(rawTrimmedField)
  @IsString()
  @Length(KNOWLEDGE_CONTENT_MIN, KNOWLEDGE_CONTENT_MAX)
  content!: string;

  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...KNOWLEDGE_CATEGORY_KEYS], { message: 'Catégorie d’article invalide.' })
  category!: KnowledgeCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...KNOWLEDGE_STATUS_KEYS], { message: 'Statut d’article invalide.' })
  status?: KnowledgeStatus;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsBoolean({ message: 'pinned doit être un booléen.' })
  pinned?: boolean;
}

export class UpdateKnowledgeArticleDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(KNOWLEDGE_TITLE_MIN, KNOWLEDGE_TITLE_MAX)
  title?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawTrimmedField)
  @IsString()
  @Length(KNOWLEDGE_CONTENT_MIN, KNOWLEDGE_CONTENT_MAX)
  content?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...KNOWLEDGE_CATEGORY_KEYS], { message: 'Catégorie d’article invalide.' })
  category?: KnowledgeCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawUpperTrimmedField)
  @IsString()
  @IsIn([...KNOWLEDGE_STATUS_KEYS], { message: 'Statut d’article invalide.' })
  status?: KnowledgeStatus;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(rawField)
  @IsBoolean({ message: 'pinned doit être un booléen.' })
  pinned?: boolean;
}
