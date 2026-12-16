import { Module } from '@nestjs/common';
import { SteamAccountsModule } from '../steam-accounts/steam-accounts.module';
import { PlayerAuthController } from './player-auth.controller';
import { PlayerAuthService } from './player-auth.service';
import { PlayerSessionGuard } from './player-session.guard';

@Module({
  imports: [SteamAccountsModule],
  controllers: [PlayerAuthController],
  providers: [PlayerAuthService, PlayerSessionGuard],
})
export class PlayerAuthModule {}
