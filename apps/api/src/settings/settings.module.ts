import { Module } from '@nestjs/common';
import { PterodactylModule } from '../pterodactyl/pterodactyl.module';
import { SettingsController } from './settings.controller';

@Module({
  imports: [PterodactylModule],
  controllers: [SettingsController],
})
export class SettingsModule {}
