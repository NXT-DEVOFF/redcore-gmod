import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { CryptoService } from './crypto.service';
import { LiveStateService } from './live-state.service';
import { ModuleStateService } from './module-state.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [CryptoService, AuditService, LiveStateService, ModuleStateService, RedisService],
  exports: [CryptoService, AuditService, LiveStateService, ModuleStateService, RedisService],
})
export class CommonModule {}
