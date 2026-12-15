#!/usr/bin/env node
/**
 * Lance une commande CLI (Prisma) avec l'environnement du monorepo charge.
 * Le `.env` vit a la racine du depot : Prisma, lui, ne lit que le dossier
 * courant. Ce wrapper evite de dupliquer les secrets dans plusieurs fichiers.
 */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

const here = dirname(fileURLToPath(import.meta.url));
const apiRoot = resolve(here, '..');

config({
  path: [resolve(apiRoot, '../../.env'), resolve(apiRoot, '.env')],
  quiet: true,
});

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('[with-env] Aucune commande fournie.');
  process.exit(1);
}

const result = spawnSync(command, args, {
  stdio: 'inherit',
  cwd: apiRoot,
  env: process.env,
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
