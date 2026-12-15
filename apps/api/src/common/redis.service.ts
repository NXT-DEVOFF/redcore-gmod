import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { env } from '../config/env';

/**
 * Redis est optionnel en developpement. S'il est configure, il est utilise pour
 * l'adaptateur Socket.IO (diffusion multi-instances) et le cache partage.
 * Sans Redis, REDCORE fonctionne sur une instance unique avec un etat en memoire.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Redis');
  private client: Redis | null = null;
  private subscriber: Redis | null = null;
  private available = false;

  async onModuleInit(): Promise<void> {
    if (!env.redisUrl) {
      this.logger.log('REDIS_URL absent — mode memoire (instance unique).');
      return;
    }
    this.client = new Redis(env.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });
    this.client.on('error', (error: Error) => {
      this.available = false;
      this.logger.warn(`Redis : ${error.message}`);
    });
    try {
      await this.client.connect();
      await this.client.ping();
      this.available = true;
      this.logger.log('Redis connecte.');
    } catch (error) {
      this.available = false;
      this.logger.warn(`Redis indisponible, bascule en mode memoire : ${String(error)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.quit().catch(() => undefined);
    await this.subscriber?.quit().catch(() => undefined);
  }

  get enabled(): boolean {
    return this.available && this.client !== null;
  }

  get raw(): Redis | null {
    return this.available ? this.client : null;
  }

  async duplicate(): Promise<Redis | null> {
    if (!this.available || !this.client) return null;
    const copy = this.client.duplicate();
    try {
      await copy.connect();
      return copy;
    } catch {
      copy.disconnect();
      return null;
    }
  }

  async status(): Promise<'up' | 'down' | 'disabled'> {
    if (!env.redisUrl) return 'disabled';
    if (!this.client) return 'down';
    try {
      await this.client.ping();
      return 'up';
    } catch {
      return 'down';
    }
  }
}
