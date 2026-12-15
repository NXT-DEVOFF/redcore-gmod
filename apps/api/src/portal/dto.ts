import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  PORTAL_POST_CONTENT_MAX,
  PORTAL_POST_EXCERPT_MAX,
  PORTAL_POST_STATUSES,
  PORTAL_POST_TITLE_MAX,
  type PortalPostStatus,
} from '@redcore/shared';

export class CreatePortalPostDto {
  @IsString()
  @MinLength(3)
  @MaxLength(PORTAL_POST_TITLE_MAX)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(PORTAL_POST_EXCERPT_MAX)
  excerpt?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(PORTAL_POST_CONTENT_MAX)
  content!: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @IsOptional()
  @IsIn([...PORTAL_POST_STATUSES])
  status?: PortalPostStatus;
}

export class UpdatePortalPostDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(3)
  @MaxLength(PORTAL_POST_TITLE_MAX)
  title?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(PORTAL_POST_EXCERPT_MAX)
  excerpt?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(PORTAL_POST_CONTENT_MAX)
  content?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  pinned?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn([...PORTAL_POST_STATUSES])
  status?: PortalPostStatus;
}
