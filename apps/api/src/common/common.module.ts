import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { CryptoService } from './crypto.service';
import { LiveStateService } from './live-state.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [CryptoService, AuditService, LiveStateService, RedisService],
  exports: [CryptoService, AuditService, LiveStateService, RedisService],
})
export class CommonModule {}
