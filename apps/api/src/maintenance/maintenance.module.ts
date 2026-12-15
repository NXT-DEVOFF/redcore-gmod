import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PterodactylModule } from '../pterodactyl/pterodactyl.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { MaintenanceService } from './maintenance.service';

@Module({
  imports: [RealtimeModule, NotificationsModule, PterodactylModule],
  providers: [MaintenanceService],
})
export class MaintenanceModule {}
