import { env } from '../config/env';

/**
 * URL publique a laquelle le navigateur ouvre la WebSocket.
 * En production, PUBLIC_SOCKET_URL doit pointer vers l'origine exposee par le
 * reverse proxy. Retourner null est volontaire : mieux vaut desactive le temps
 * reel que d'annoncer une URL qui ne fonctionne pas.
 */
export function publicRealtimeUrl(): string | null {
  if (env.publicSocketUrl) return env.publicSocketUrl.replace(/\/$/, '');
  if (!env.isProd) return `http://localhost:${env.port}`;
  return null;
}
