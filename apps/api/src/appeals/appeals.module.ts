import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SanctionsModule } from '../sanctions/sanctions.module';
import { AppealsController } from './appeals.controller';
import { AppealsService } from './appeals.service';

@Module({
  imports: [SanctionsModule, NotificationsModule],
  controllers: [AppealsController],
  providers: [AppealsService],
})
export class AppealsModule {}
