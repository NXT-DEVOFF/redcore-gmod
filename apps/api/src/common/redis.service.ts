import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { env } from '../config/env';
import { withTimeout } from './timeout';

const REDIS_CONNECT_TIMEOUT_MS = 4_000;
const REDIS_PING_TIMEOUT_MS = 1_500;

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
    const client = new Redis(env.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      connectTimeout: 3_000,
    });
    this.client = client;
    client.on('error', (error: Error) => {
      this.available = false;
      this.logger.warn(`Redis : ${error.message}`);
    });
    try {
      // Un Redis injoignable ne doit jamais bloquer le demarrage de l'API.
      await withTimeout(
        (async () => {
          await client.connect();
          await client.ping();
        })(),
        REDIS_CONNECT_TIMEOUT_MS,
        'Connexion Redis',
      );
      this.available = true;
      this.logger.log('Redis connecte.');
    } catch (error) {
      this.available = false;
      try {
        client.disconnect();
      } catch {
        // Client deja ferme.
      }
      this.client = null;
      this.logger.warn(`Redis indisponible, bascule en mode memoire : ${String(error)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    for (const client of [this.client, this.subscriber]) {
      if (!client) continue;
      try {
        await withTimeout(client.quit(), 2_000, 'Arret Redis');
      } catch {
        try {
          client.disconnect();
        } catch {
          // Client deja ferme.
        }
      }
    }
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
      await withTimeout(copy.connect(), 2_000, 'Connexion Redis dupliquee');
      return copy;
    } catch {
      try {
        copy.disconnect();
      } catch {
        // Client deja ferme.
      }
      return null;
    }
  }

  async status(): Promise<'up' | 'down' | 'disabled'> {
    if (!env.redisUrl) return 'disabled';
    if (!this.client) return 'down';
    try {
      await withTimeout(this.client.ping(), REDIS_PING_TIMEOUT_MS, 'Redis ping');
      return 'up';
    } catch {
      return 'down';
    }
  }
}
