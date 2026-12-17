import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';
import { withTimeout } from '../common/timeout';

const DB_CONNECT_TIMEOUT_MS = 4_000;
const DB_PING_TIMEOUT_MS = 2_000;

/**
 * Ajoute des bornes explicites au pool Prisma sans ecraser une valeur deja
 * choisie dans DATABASE_URL. Un pool trop grand ou sans timeout peut saturer
 * MariaDB et faire attendre les requetes agent indefiniment.
 */
function withPoolDefaults(url: string): string {
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has('connection_limit')) parsed.searchParams.set('connection_limit', '10');
    if (!parsed.searchParams.has('pool_timeout')) parsed.searchParams.set('pool_timeout', '10');
    if (!parsed.searchParams.has('connect_timeout')) parsed.searchParams.set('connect_timeout', '5');
    if (!parsed.searchParams.has('socket_timeout')) parsed.searchParams.set('socket_timeout', '30');
    return parsed.toString();
  } catch {
    return url;
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Prisma');
  private pingInFlight: Promise<boolean> | null = null;

  constructor() {
    super({
      datasourceUrl: withPoolDefaults(env.databaseUrl),
      log: process.env.NODE_ENV === 'production' ? ['warn', 'error'] : ['warn', 'error'],
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await withTimeout(this.$connect(), DB_CONNECT_TIMEOUT_MS, 'Connexion base de donnees');
      this.logger.log('Connexion a la base de donnees etablie.');
    } catch (error) {
      // Une base momentanement indisponible ne doit pas empecher l'API de
      // repondre (surtout /api/health) : Prisma retentera a la premiere requete.
      this.logger.warn(
        `Base de donnees indisponible au demarrage (${error instanceof Error ? error.message : String(error)}). ` +
          "L'API reste active et retentera a la premiere requete.",
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await withTimeout(this.$disconnect(), 3_000, 'Deconnexion base de donnees');
    } catch (error) {
      this.logger.warn(
        `Deconnexion base de donnees incomplete : ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Verification de sante sans lever d'exception, bornee et mutualisee. */
  async ping(timeoutMs = DB_PING_TIMEOUT_MS): Promise<boolean> {
    if (this.pingInFlight) return this.pingInFlight;
    const probe = (async () => {
      try {
        await withTimeout(this.$queryRaw`SELECT 1`, timeoutMs, 'Verification base de donnees');
        return true;
      } catch {
        return false;
      }
    })();
    this.pingInFlight = probe;
    try {
      return await probe;
    } finally {
      if (this.pingInFlight === probe) this.pingInFlight = null;
    }
  }
}
