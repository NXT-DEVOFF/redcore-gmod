import { Module } from '@nestjs/common';
import { AnticheatModule } from '../anticheat/anticheat.module';
import { AutomationsModule } from '../automations/automations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OperationsModule } from '../operations/operations.module';
import { PlayersModule } from '../players/players.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { SteamAccountsModule } from '../steam-accounts/steam-accounts.module';
import { AgentAuthGuard } from './agent-auth.guard';
import { AgentController } from './agent.controller';
import { AgentService } from './agent.service';

@Module({
  imports: [
    RealtimeModule,
    NotificationsModule,
    AnticheatModule,
    OperationsModule,
    AutomationsModule,
    SteamAccountsModule,
    PlayersModule,
  ],
  controllers: [AgentController],
  providers: [AgentService, AgentAuthGuard],
  exports: [AgentService],
})
export class AgentModule {}
