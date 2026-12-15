import { IsEmail, IsEnum, IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateUserDto {
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email!: string;

  @IsString()
  @Length(2, 120)
  displayName!: string;

  @IsString()
  @MinLength(1)
  roleId!: string;

  @IsOptional()
  @IsString()
  @MinLength(12, { message: 'Le mot de passe temporaire doit contenir au moins 12 caracteres.' })
  @MaxLength(128)
  @Matches(/[a-z]/, { message: 'Le mot de passe doit contenir une minuscule.' })
  @Matches(/[A-Z]/, { message: 'Le mot de passe doit contenir une majuscule.' })
  @Matches(/[0-9]/, { message: 'Le mot de passe doit contenir un chiffre.' })
  @Matches(/[^A-Za-z0-9]/, { message: 'Le mot de passe doit contenir un caractere special.' })
  password?: string;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  displayName?: string;

  @IsOptional()
  @IsString()
  roleId?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED', 'DISABLED'])
  status?: 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
}

export class ResetPasswordDto {
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  @Matches(/[a-z]/)
  @Matches(/[A-Z]/)
  @Matches(/[0-9]/)
  @Matches(/[^A-Za-z0-9]/)
  password?: string;
}
