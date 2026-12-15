import {
  IsBoolean,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class DiscordMessageDto {
  @IsString()
  @Length(1, 1900)
  content!: string;
}

/**
 * Configuration de l'application Discord.
 * Les deux secrets sont optionnels en mise a jour : un champ vide conserve le
 * secret chiffre existant. Ils ne sont jamais renvoyes au navigateur.
 */
export class UpdateDiscordIntegrationDto {
  @IsString()
  @Matches(/^\d{17,20}$/, { message: 'Le client ID Discord doit contenir 17 a 20 chiffres.' })
  clientId!: string;

  @IsOptional()
  @IsString()
  @MinLength(20)
  @MaxLength(512)
  clientSecret?: string;

  @IsOptional()
  @IsString()
  @MinLength(20)
  @MaxLength(512)
  botToken?: string;

  @IsString()
  @Matches(/^[a-fA-F0-9]{64}$/, {
    message: 'La cle publique Discord doit etre un hexadecimal Ed25519 de 64 caracteres.',
  })
  publicKey!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{17,20}$/, { message: 'Le guild ID Discord doit contenir 17 a 20 chiffres.' })
  guildId?: string;

  @IsBoolean()
  enabled!: boolean;
}
