import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { PLAYER_STEAM_OPENID_ENDPOINT } from '@redcore/shared';
import { normalizeHttpBaseUrl } from '../common/http';

/**
 * Charge et valide la configuration au demarrage.
 * Le backend refuse de demarrer si un secret critique est absent : mieux vaut
 * un echec explicite qu'une plateforme silencieusement non securisee.
 */
loadDotenv({
  path: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')],
  quiet: true,
});

const logger = new Logger('Config');

function fail(message: string): never {
  // eslint-disable-next-line no-console
  console.error(`\n[REDCORE] Configuration invalide : ${message}\n`);
  process.exit(1);
}

function readString(name: string, fallback?: string): string {
  const value = process.env[name]?.trim();
  if (value !== undefined && value !== '') return value;
  if (fallback !== undefined) return fallback;
  return fail(`variable ${name} manquante.`);
}

function readOptional(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function readInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fail(`${name} doit etre un entier positif.`);
  return parsed;
}

function readOrigin(name: string, fallback: string): string {
  const raw = readString(name, fallback).replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return fail(`${name} doit etre une URL absolue.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return fail(`${name} doit utiliser http ou https.`);
  }
  if (parsed.username || parsed.password) {
    return fail(`${name} ne doit pas contenir d'identifiants.`);
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    return fail(`${name} doit etre une origine, sans chemin, requete ni fragment.`);
  }
  return `${parsed.protocol}//${parsed.host}`;
}

function readOptionalOrigin(name: string): string | null {
  const raw = readOptional(name);
  if (!raw) return null;
  return readOrigin(name, raw);
}

/**
 * Nombre de proxys de confiance pour `request.ip`. Par defaut, seul un proxy
 * loopback (nginx du meme hote) est cru : un client direct ne peut pas choisir
 * son IP via un en-tete X-Forwarded-For forge.
 */
function readTrustProxy(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim() || 'loopback';
  if (raw === 'false') return false;
  if (raw === 'loopback' || raw === 'linklocal' || raw === 'uniquelocal') return raw;
  if (/^\d+$/.test(raw)) {
    const hops = Number.parseInt(raw, 10);
    if (hops >= 0 && hops <= 10) return hops;
  }
  return fail(
    'TRUST_PROXY doit etre loopback, linklocal, uniquelocal, false ou un nombre de proxys entre 0 et 10.',
  );
}

const nodeEnv = readString('NODE_ENV', 'development');
const isProd = nodeEnv === 'production';

const jwtSecret = readString('JWT_SECRET');
if (jwtSecret.length < 32) {
  fail('JWT_SECRET doit contenir au moins 32 caracteres. Lancez `npm run setup:env`.');
}
if (/^(.)\1+$/.test(jwtSecret)) {
  fail('JWT_SECRET ne doit pas etre une repetition d un seul caractere.');
}

const encryptionKey = readString('APP_ENCRYPTION_KEY');
const keyBytes = Buffer.from(encryptionKey, 'base64');
if (keyBytes.length !== 32) {
  fail('APP_ENCRYPTION_KEY doit etre une cle base64 de 32 octets. Lancez `npm run setup:env`.');
}
if (keyBytes.every((byte) => byte === keyBytes[0])) {
  fail('APP_ENCRYPTION_KEY ne doit pas etre une cle constante.');
}

const databaseUrl = readString('DATABASE_URL');
if (!/^mysql:\/\//i.test(databaseUrl)) {
  fail('DATABASE_URL doit etre une URL MySQL/MariaDB.');
}

const appOrigin = readOrigin('APP_ORIGIN', 'http://localhost:3000');

const DEFAULT_STEAM_OPENID_ENDPOINT = PLAYER_STEAM_OPENID_ENDPOINT;

/**
 * Endpoint OpenID utilise pour la verification serveur a serveur. En production,
 * seul l'endpoint officiel Steam est accepte ; une surcharge locale (faux
 * fournisseur) est tolerée uniquement hors production pour les tests.
 */
function readSteamOpenIdEndpoint(): string {
  const raw = readOptional('STEAM_OPENID_ENDPOINT');
  if (!raw) return DEFAULT_STEAM_OPENID_ENDPOINT;
  if (isProd) {
    return fail("STEAM_OPENID_ENDPOINT est interdit en production : l'endpoint Steam officiel est obligatoire.");
  }
  try {
    return normalizeHttpBaseUrl(raw);
  } catch (error) {
    return fail(
      `STEAM_OPENID_ENDPOINT invalide (${error instanceof Error ? error.message : 'URL refusee'}).`,
    );
  }
}

if (isProd && appOrigin.startsWith('http://')) {
  logger.warn(
    'APP_ORIGIN utilise http en production : placez REDCORE derriere HTTPS avant la mise en service.',
  );
}

/**
 * Paiement Stripe : entierement optionnel. Tant que le secret et les prix ne
 * sont pas renseignes, l'API refuse explicitement les checkouts au lieu de
 * simuler un achat. Aucun numero de carte ne transite par REDCORE.
 */
const stripeSecretKey = readOptional('STRIPE_SECRET_KEY');
const stripeWebhookSecret = readOptional('STRIPE_WEBHOOK_SECRET');
const stripePriceEssentiel = readOptional('STRIPE_PRICE_ESSENTIEL');
const stripePricePro = readOptional('STRIPE_PRICE_PRO');
const stripePriceReseau = readOptional('STRIPE_PRICE_RESEAU');
if (stripeSecretKey && (!stripeWebhookSecret || !stripePriceEssentiel || !stripePricePro || !stripePriceReseau)) {
  logger.warn(
    'Stripe est partiellement configure : le checkout restera indisponible tant que le webhook et les trois prix recurrents ne sont pas renseignes.',
  );
}

export const env = Object.freeze({
  nodeEnv,
  isProd,
  isDev: !isProd,
  port: readInt('API_PORT', 4000),
  host: readString('API_HOST', '127.0.0.1'),
  appOrigin,
  databaseUrl,
  redisUrl: readOptional('REDIS_URL'),
  jwtSecret,
  encryptionKey,
  accessTtlSec: readInt('JWT_ACCESS_TTL', 900),
  refreshTtlSec: readInt('JWT_REFRESH_TTL', 604_800),
  playerSessionTtlSec: readInt('PLAYER_SESSION_TTL', 604_800),
  steamOpenIdEndpoint: readSteamOpenIdEndpoint(),
  consoleRetentionDays: readInt('CONSOLE_RETENTION_DAYS', 14),
  metricsRetentionDays: readInt('METRICS_RETENTION_DAYS', 30),
  agentOfflineAfterSec: readInt('AGENT_OFFLINE_AFTER_SEC', 90),
  agentMaxBatch: readInt('AGENT_MAX_BATCH', 200),
  trustProxy: readTrustProxy(),
  publicSocketUrl: readOptionalOrigin('PUBLIC_SOCKET_URL'),
  // Paiement : le checkout est actif seulement si le secret, le webhook et les
  // trois prix recurrents sont presents. Les valeurs ne sont jamais exposees.
  stripeSecretKey,
  stripeWebhookSecret,
  stripePriceEssentiel,
  stripePricePro,
  stripePriceReseau,
  allowInsecureOrigin: !isProd,
});

export type AppEnv = typeof env;
