import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class LoginDto {
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Mot de passe requis.' })
  @MaxLength(200)
  password!: string;

  @IsOptional()
  @IsString()
  @Length(6, 20, { message: 'Code de verification invalide.' })
  totpCode?: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  currentPassword!: string;

  @IsString()
  @MinLength(12, { message: 'Le nouveau mot de passe doit contenir au moins 12 caracteres.' })
  @MaxLength(128)
  @Matches(/[a-z]/, { message: 'Le mot de passe doit contenir au moins une minuscule.' })
  @Matches(/[A-Z]/, { message: 'Le mot de passe doit contenir au moins une majuscule.' })
  @Matches(/[0-9]/, { message: 'Le mot de passe doit contenir au moins un chiffre.' })
  @Matches(/[^A-Za-z0-9]/, { message: 'Le mot de passe doit contenir au moins un caractere special.' })
  newPassword!: string;
}

export class SetupTotpDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

export class EnableTotpDto {
  @IsString()
  @Length(6, 6, { message: 'Le code doit contenir 6 chiffres.' })
  code!: string;
}

export class DisableTotpDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;

  @IsOptional()
  @IsString()
  @Length(6, 20)
  code?: string;
}
