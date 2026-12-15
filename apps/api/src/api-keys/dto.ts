import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export const API_KEY_ENVIRONMENTS = ['LIVE', 'TEST'] as const;

export class CreateApiKeyDto {
  @IsString()
  @Length(2, 120)
  name!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  permissions!: string[];

  @IsOptional()
  @IsDateString({}, { message: "La date d'expiration doit etre au format ISO 8601." })
  expiresAt?: string;

  @IsOptional()
  @IsIn([...API_KEY_ENVIRONMENTS])
  environment?: (typeof API_KEY_ENVIRONMENTS)[number];

  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(100_000)
  quotaPerHour?: number;
}

export class UpdateApiKeyDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  name?: string;

  @IsOptional()
  @IsIn([...API_KEY_ENVIRONMENTS])
  environment?: (typeof API_KEY_ENVIRONMENTS)[number];

  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(100_000)
  quotaPerHour?: number;
}
