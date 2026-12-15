#!/usr/bin/env node
/**
 * Genere un .env local complet a partir de .env.example.
 * - Ne remplace jamais un .env existant (sauf --force).
 * - Genere JWT_SECRET, APP_ENCRYPTION_KEY et un mot de passe proprietaire fort.
 * - Affiche le mot de passe proprietaire UNE seule fois, ici, dans le terminal.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, randomInt } from 'node:crypto';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const examplePath = resolve(root, '.env.example');
const targetPath = resolve(root, '.env');
const force = process.argv.includes('--force');

if (!existsSync(examplePath)) {
  console.error('[setup-env] .env.example introuvable.');
  process.exit(1);
}

if (existsSync(targetPath) && !force) {
  console.log('[setup-env] .env existe deja — rien a faire (utilisez --force pour regenerer).');
  process.exit(0);
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%*_-+';
const generatePassword = (length) => {
  let out = '';
  for (let index = 0; index < length; index += 1) {
    out += alphabet[randomInt(0, alphabet.length)];
  }
  // Garantit la presence de chaque famille de caracteres.
  return `Rc${out}7a!`;
};

const jwtSecret = randomBytes(48).toString('base64url');
const encryptionKey = randomBytes(32).toString('base64');
const ownerPassword = generatePassword(20);

let content = readFileSync(examplePath, 'utf8');
content = content.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${jwtSecret}`);
content = content.replace(/^APP_ENCRYPTION_KEY=.*$/m, `APP_ENCRYPTION_KEY=${encryptionKey}`);
content = content.replace(/^OWNER_PASSWORD=.*$/m, `OWNER_PASSWORD=${ownerPassword}`);

writeFileSync(targetPath, content, { encoding: 'utf8', mode: 0o600 });

console.log('[setup-env] .env cree.');
console.log('[setup-env] Compte proprietaire : owner@redcore.local');
console.log(`[setup-env] Mot de passe proprietaire (a conserver maintenant) : ${ownerPassword}`);
console.log('[setup-env] Modifiez OWNER_EMAIL / OWNER_PASSWORD avant le premier seed si besoin.');
