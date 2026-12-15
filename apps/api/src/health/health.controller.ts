import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../common/redis.service';
import { env } from '../config/env';

@ApiTags('system')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Etat de sante de l'API" })
  async health(): Promise<{
    status: 'ok' | 'degraded';
    version: string;
    environment: string;
    uptimeSec: number;
    database: 'up' | 'down';
    redis: 'up' | 'down' | 'disabled';
    timestamp: string;
  }> {
    const [database, redis] = await Promise.all([this.prisma.ping(), this.redis.status()]);
    return {
      status: database ? 'ok' : 'degraded',
      version: '0.1.0',
      environment: env.nodeEnv,
      uptimeSec: Math.round(process.uptime()),
      database: database ? 'up' : 'down',
      redis,
      timestamp: new Date().toISOString(),
    };
  }
}
