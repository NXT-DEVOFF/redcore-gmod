import { Injectable } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { env } from '../config/env';

const VERSION = 'v1';

/**
 * Chiffrement des secrets d'integration (cle Pterodactyl, futurs jetons Discord).
 * AES-256-GCM : confidentialite + integrite. La cle ne quitte jamais le serveur.
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor() {
    this.key = Buffer.from(env.encryptionKey, 'base64');
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${VERSION}:${Buffer.concat([iv, tag, encrypted]).toString('base64')}`;
  }

  decrypt(payload: string): string {
    if (!payload.startsWith(`${VERSION}:`)) {
      throw new Error('Format de secret chiffre non reconnu.');
    }
    const raw = Buffer.from(payload.slice(VERSION.length + 1), 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }

  /** Empreinte deterministe : adaptee aux jetons haute entropie (agent, API). */
  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  safeEqualHash(a: string, b: string): boolean {
    const bufferA = Buffer.from(a, 'hex');
    const bufferB = Buffer.from(b, 'hex');
    if (bufferA.length !== bufferB.length || bufferA.length === 0) return false;
    return timingSafeEqual(bufferA, bufferB);
  }

  randomToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  randomNumericCode(digits = 10): string {
    let code = '';
    while (code.length < digits) {
      code += String(randomBytes(1)[0] ?? 0).padStart(3, '0');
    }
    return code.slice(0, digits);
  }
}
