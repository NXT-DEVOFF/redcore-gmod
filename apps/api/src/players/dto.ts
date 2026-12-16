import { IsBoolean } from 'class-validator';

export class WatchPlayerScreenDto {
  @IsBoolean({ message: 'active doit etre un booleen.' })
  active!: boolean;
}
