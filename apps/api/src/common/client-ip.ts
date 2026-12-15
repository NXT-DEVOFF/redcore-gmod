import type { Request } from 'express';

/**
 * Adresse IP utilisee pour les quotas, le verrouillage de connexion et l'audit.
 *
 * Express calcule `request.ip` en appliquant la configuration `trust proxy`.
 * On ne lit jamais directement `x-forwarded-for` : un client pourrait sinon
 * choisir l'IP qui sert de cle de rate-limit ou de verrouillage.
 */
export function clientIp(request: Pick<Request, 'ip'>): string {
  const value = typeof request.ip === 'string' ? request.ip.trim() : '';
  if (!value) return 'unknown';
  return value.slice(0, 64);
}
