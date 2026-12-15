import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DB_BACKUP_ERROR=DATABASE_URL absent');
  process.exit(1);
}

const parsed = new URL(databaseUrl);
const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
const host = parsed.hostname;
const port = parsed.port || '3306';
const user = decodeURIComponent(parsed.username);
const password = decodeURIComponent(parsed.password);
if (!database || !host || !user) {
  console.error('DB_BACKUP_ERROR=DATABASE_URL incomplet');
  process.exit(1);
}

const preferredBinary = path.resolve(
  process.cwd(),
  '.tools/mariadb-11.4.5-winx64/bin',
  process.platform === 'win32' ? 'mariadb-dump.exe' : 'mariadb-dump',
);
const binary = process.env.MARIADB_DUMP || (fs.existsSync(preferredBinary) ? preferredBinary : 'mariadb-dump');
const backupDir = path.resolve(process.cwd(), '.tmp', 'backups');
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const backupPath = path.join(backupDir, `redcore-${stamp}.sql.gz`);
const hashPath = `${backupPath}.sha256`;

const escapeOption = (value) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const defaultsPath = path.join(backupDir, `.my-${process.pid}.cnf`);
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

function runDump() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      binary,
      [
        `--defaults-extra-file=${defaultsPath}`,
        '--single-transaction',
        '--quick',
        '--routines',
        '--triggers',
        '--default-character-set=utf8mb4',
        database,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const gzip = zlib.createGzip({ level: 9 });
    const output = fs.createWriteStream(backupPath, { mode: 0o600 });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`mariadb-dump a echoue (${code}) : ${stderr.slice(-500)}`));
      }
    });
    gzip.on('error', reject);
    output.on('error', reject);
    output.on('close', resolve);
    child.stdout.pipe(gzip).pipe(output);
  });
}

try {
  await runDump();
  const bytes = fs.statSync(backupPath).size;
  if (bytes === 0) throw new Error('sauvegarde vide');
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(backupPath)).digest('hex');
  fs.writeFileSync(hashPath, `${sha256}  ${path.basename(backupPath)}\n`, { mode: 0o600 });
  console.log(`DB_BACKUP_OK file=${backupPath} bytes=${bytes} sha256=${sha256}`);
} finally {
  fs.rmSync(defaultsPath, { force: true });
}
