import { Module } from '@nestjs/common';
import { PterodactylService } from './pterodactyl.service';

@Module({
  providers: [PterodactylService],
  exports: [PterodactylService],
})
export class PterodactylModule {}
