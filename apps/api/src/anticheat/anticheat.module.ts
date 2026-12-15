import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AnticheatController } from './anticheat.controller';
import { AnticheatService } from './anticheat.service';

@Module({
  imports: [RealtimeModule, NotificationsModule],
  controllers: [AnticheatController],
  providers: [AnticheatService],
  exports: [AnticheatService],
})
export class AnticheatModule {}
