import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DB_RESTORE_ERROR=DATABASE_URL absent');
  process.exit(1);
}

const parsed = new URL(databaseUrl);
const sourceDatabase = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
const host = parsed.hostname;
const port = parsed.port || '3306';
const user = decodeURIComponent(parsed.username);
const password = decodeURIComponent(parsed.password);
const backupDir = path.resolve(process.cwd(), '.tmp', 'backups');
const targetDatabase = process.env.RESTORE_DATABASE || 'redcore_restore_test';

const backupPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : fs
      .readdirSync(backupDir)
      .filter((name) => /^redcore-.*\.sql\.gz$/.test(name))
      .sort()
      .map((name) => path.join(backupDir, name))
      .pop();

if (!backupPath || !fs.existsSync(backupPath)) {
  console.error('DB_RESTORE_ERROR=aucune sauvegarde trouvee');
  process.exit(1);
}

const hashPath = `${backupPath}.sha256`;
if (fs.existsSync(hashPath)) {
  const expected = fs.readFileSync(hashPath, 'utf8').trim().split(/\s+/)[0];
  const actual = crypto.createHash('sha256').update(fs.readFileSync(backupPath)).digest('hex');
  if (expected !== actual) {
    console.error('DB_RESTORE_ERROR=empreinte SHA-256 invalide');
    process.exit(1);
  }
}

const binDir = path.resolve(process.cwd(), '.tools/mariadb-11.4.5-winx64/bin');
const client = process.env.MARIADB_CLIENT || (fs.existsSync(path.join(binDir, process.platform === 'win32' ? 'mariadb.exe' : 'mariadb')) ? path.join(binDir, process.platform === 'win32' ? 'mariadb.exe' : 'mariadb') : 'mariadb');
const escapeOption = (value) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const defaultsPath = path.join(backupDir, `.my-restore-${process.pid}.cnf`);
fs.writeFileSync(
  defaultsPath,
  [
    '[client]',
    `host=${escapeOption(host)}`,
    `port=${port}`,
    `user=${escapeOption(user)}`,
    `password=${escapeOption(password)}`,
    'default-character-set=utf8mb4',
    '',
  ].join('\n'),
  { mode: 0o600 },
);

function mysql(args, input = undefined) {
  const result = spawnSync(client, [`--defaults-extra-file=${defaultsPath}`, ...args], {
    input,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`mariadb a echoue (${result.status}) : ${result.stderr?.slice(-500) ?? ''}`);
  }
  return result.stdout.trim();
}

function restore() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      client,
      [`--defaults-extra-file=${defaultsPath}`, `--database=${targetDatabase}`],
      { stdio: ['pipe', 'ignore', 'pipe'] },
    );
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`restauration echouee (${code}) : ${stderr.slice(-500)}`));
    });
    const gunzip = zlib.createGunzip();
    gunzip.on('error', reject);
    fs.createReadStream(backupPath).pipe(gunzip).pipe(child.stdin);
  });
}

try {
  mysql([
    '--execute',
    `DROP DATABASE IF EXISTS \`${targetDatabase.replace(/`/g, '``')}\`; CREATE DATABASE \`${targetDatabase.replace(/`/g, '``')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
  ]);
  await restore();

  const sourceTables = Number(mysql(['--batch', '--skip-column-names', '--execute', `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${sourceDatabase.replace(/'/g, "''")}'`]));
  const restoredTables = Number(mysql(['--batch', '--skip-column-names', '--execute', `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${targetDatabase.replace(/'/g, "''")}'`]));
  const migrations = Number(mysql(['--batch', '--skip-column-names', '--database', targetDatabase, '--execute', 'SELECT COUNT(*) FROM _prisma_migrations']));
  if (sourceTables !== restoredTables || restoredTables === 0 || migrations === 0) {
    throw new Error(`comptage invalide source=${sourceTables} restaure=${restoredTables} migrations=${migrations}`);
  }
  console.log(`DB_RESTORE_OK backup=${path.basename(backupPath)} source_tables=${sourceTables} restored_tables=${restoredTables} migrations=${migrations} database=${targetDatabase}`);
} finally {
  fs.rmSync(defaultsPath, { force: true });
}
