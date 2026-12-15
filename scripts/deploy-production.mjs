#!/usr/bin/env node
/**
 * Déploiement production REDCORE — reproductible, sans shell sur l'hôte.
 *
 * Le conteneur (egg Pterodactyl/LumenWEB) n'accepte que SFTP et PHP : ce script
 * construit les artefacts, fabrique des archives ZIP à chemins POSIX, les dépose
 * dans <root>/tmp, puis délègue la bascule à `scripts/deploy-helper.php` chargé
 * temporairement et supprimé aussitôt.
 *
 *   node scripts/deploy-production.mjs package  [--skip-build]   # construit + archive, aucun réseau
 *   node scripts/deploy-production.mjs deploy   [--skip-build] [--no-auto-rollback]
 *   node scripts/deploy-production.mjs rollback [--stamp=YYYYMMDDHHMMSS]
 *   node scripts/deploy-production.mjs backups
 *
 * Configuration (environnement ou `.env` local, jamais dans le dépôt) :
 *   DEPLOY_HOST              hôte SFTP                      (requis)
 *   DEPLOY_USER              utilisateur SFTP              (requis)
 *   DEPLOY_PASSWORD          mot de passe SFTP             (requis)
 *   DEPLOY_HOST_FINGERPRINT  empreinte SHA256 de l'hôte    (requis, `SHA256:…`)
 *   DEPLOY_PORT              port SFTP                     (défaut 2022)
 *   DEPLOY_HELPER_PORT       port PHP interne              (défaut 25569)
 *   DEPLOY_REMOTE_ROOT       racine distante (côté PHP)     (défaut /home/container)
 *   DEPLOY_SFTP_PREFIX       préfixe des chemins SFTP      (défaut vide : SFTP déjà chrooté)
 *   DEPLOY_PUBLIC_URL        origine publique              (défaut https://redcore.bl-host.site)
 *   DEPLOY_ARCHIVE_DIR       dossier local des archives    (défaut .tmp/deploy)
 *
 * Le SFTP du panel est chrooté sur la racine du conteneur : `realpath('.')` renvoie
 * `/`. Les chemins SFTP sont donc relatifs (`webroot/…`, `tmp/…`) alors que le PHP
 * qui tourne sur l'hôte utilise des chemins absolus (`/home/container/…`).
 */
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import ssh2 from 'ssh2';

const { Client } = ssh2;
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HEALTH_TIMEOUT_MS = 60_000;
/** Generations de sauvegarde conservees apres un deploiement reussi. */
const KEEP_BACKUPS = 2;

/* ------------------------------------------------------------------ config */

function loadDeployEnv() {
  const file = process.env.DEPLOY_ENV_FILE || join(projectRoot, '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(DEPLOY_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
}

function readConfig() {
  const missing = [];
  const required = (name) => {
    const value = (process.env[name] || '').trim();
    if (!value) missing.push(name);
    return value;
  };
  const config = {
    host: required('DEPLOY_HOST'),
    user: required('DEPLOY_USER'),
    password: required('DEPLOY_PASSWORD'),
    fingerprint: required('DEPLOY_HOST_FINGERPRINT'),
    port: Number(process.env.DEPLOY_PORT || 2022),
    helperPort: Number(process.env.DEPLOY_HELPER_PORT || 25569),
    remoteRoot: (process.env.DEPLOY_REMOTE_ROOT || '/home/container').replace(/\/+$/, ''),
    sftpPrefix: (process.env.DEPLOY_SFTP_PREFIX || '').replace(/\/+$/, ''),
    publicUrl: (process.env.DEPLOY_PUBLIC_URL || 'https://redcore.bl-host.site').replace(/\/+$/, ''),
  };
  if (missing.length) throw new Error(`configuration manquante: ${missing.join(', ')}`);
  for (const [name, port] of [['DEPLOY_PORT', config.port], ['DEPLOY_HELPER_PORT', config.helperPort]]) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`${name} invalide: ${process.env[name]}`);
    }
  }
  if (!config.fingerprint.startsWith('SHA256:')) {
    throw new Error('DEPLOY_HOST_FINGERPRINT doit commencer par SHA256:');
  }
  // Ce chemin est injecté dans une chaîne PHP : refuser tout caractère hors chemin POSIX.
  if (!/^\/[A-Za-z0-9._/-]+$/.test(config.remoteRoot)) {
    throw new Error(`DEPLOY_REMOTE_ROOT invalide: ${config.remoteRoot}`);
  }
  return config;
}

/* -------------------------------------------------------------- zip POSIX */

let crcTable = null;

function crc32(buffer) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      crcTable[index] = value;
    }
  }
  let crc = -1;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function dosTimestamp(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time:
      ((date.getHours() & 0x1f) << 11) |
      ((date.getMinutes() & 0x3f) << 5) |
      (Math.floor(date.getSeconds() / 2) & 0x1f),
    day: (((year - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f),
  };
}

function listFiles(root, current = root) {
  const files = [];
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const absolute = join(current, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(root, absolute));
    else if (entry.isFile()) files.push(absolute);
  }
  return files.sort();
}

/**
 * Écrit une archive ZIP dont tous les noms utilisent `/` — indispensable pour que
 * `ZipArchive::extractTo` reconstitue l'arborescence côté Linux. Un ZIP produit
 * sous Windows avec `\` crée des fichiers littéralement nommés `a\b.js`.
 */
function writePosixZip(sourceDir, outFile) {
  if (!existsSync(sourceDir)) throw new Error(`artefact absent: ${sourceDir}`);
  const root = resolve(sourceDir);
  const files = listFiles(root);
  if (files.length === 0) throw new Error(`artefact vide: ${sourceDir}`);

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const name = relative(root, file).split(sep).join('/');
    if (name.includes('\\') || name.startsWith('/')) {
      throw new Error(`chemin non POSIX: ${name}`);
    }
    const nameBuffer = Buffer.from(name, 'utf8');
    const content = readFileSync(file);
    const deflated = deflateRawSync(content, { level: 9 });
    const useDeflate = deflated.length < content.length;
    const payload = useDeflate ? deflated : content;
    const checksum = crc32(content);
    const { time, day } = dosTimestamp(statSync(file).mtime);
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // noms UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((0o644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);

    localParts.push(local, nameBuffer, payload);
    centralParts.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + payload.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);

  writeFileSync(outFile, Buffer.concat([...localParts, centralDirectory, end]));
  return readZipEntries(outFile);
}

/** Relit le répertoire central pour vérifier les noms et les entrées attendues. */
function readZipEntries(zipPath) {
  const buffer = readFileSync(zipPath);
  const endOffset = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (endOffset < 0) throw new Error(`archive illisible: ${zipPath}`);
  const count = buffer.readUInt16LE(endOffset + 10);
  let cursor = buffer.readUInt32LE(endOffset + 16);
  const names = [];
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error(`répertoire central corrompu: ${zipPath}`);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    names.push(buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8'));
    cursor += 46 + nameLength + buffer.readUInt16LE(cursor + 30) + buffer.readUInt16LE(cursor + 32);
  }
  return names;
}

/* ---------------------------------------------------------------- artefacts */

const ARTEFACTS = [
  { label: 'web', source: 'apps/web/out', archive: 'redcore-web-prod.zip', required: 'index.html' },
  { label: 'api', source: 'apps/api/dist', archive: 'redcore-api-dist-prod.zip', required: 'main.js' },
  { label: 'shared', source: 'packages/shared/dist', archive: 'redcore-shared-prod.zip', required: 'index.js' },
];

function runBuild() {
  console.log('BUILD npm run build (NEXT_STATIC_EXPORT=1)');
  const result = spawnSync('npm', ['run', 'build'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: { ...process.env, NEXT_STATIC_EXPORT: '1' },
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) throw new Error(`build échoué (code ${result.status})`);
}

function packageArtefacts() {
  const archiveDir = resolve(projectRoot, process.env.DEPLOY_ARCHIVE_DIR || '.tmp/deploy');
  mkdirSync(archiveDir, { recursive: true });
  const archives = [];
  for (const artefact of ARTEFACTS) {
    const outFile = join(archiveDir, artefact.archive);
    const names = writePosixZip(join(projectRoot, artefact.source), outFile);
    if (!names.includes(artefact.required)) {
      throw new Error(`${artefact.archive}: entrée ${artefact.required} absente`);
    }
    const content = readFileSync(outFile);
    const sha256 = createHash('sha256').update(content).digest('hex');
    archives.push({ ...artefact, path: outFile, bytes: content.length, sha256 });
    console.log(
      `ARCHIVE ${artefact.archive} ${names.length} fichiers ${content.length} octets sha256=${sha256.slice(0, 16)}…`,
    );
  }
  return archives;
}

/* ------------------------------------------------------------------- SFTP */

/** Chemin SFTP : relatif au chroot, préfixé seulement si l'hôte ne chroot pas. */
function sftpPath(config, relativePath) {
  return config.sftpPrefix ? `${config.sftpPrefix}/${relativePath}` : relativePath;
}

function sftpCall(sftp, method, ...args) {
  return new Promise((resolvePromise, reject) => {
    sftp[method](...args, (error, value) => (error ? reject(error) : resolvePromise(value)));
  });
}

async function connect(config) {
  const connection = new Client();
  await new Promise((resolvePromise, reject) => {
    connection
      .on('ready', resolvePromise)
      .on('error', reject)
      .connect({
        host: config.host,
        port: config.port,
        username: config.user,
        password: config.password,
        readyTimeout: 20_000,
        hostVerifier: (key) => {
          const actual = `SHA256:${createHash('sha256').update(key).digest('base64')}`;
          if (actual !== config.fingerprint) {
            // Lever ici remonterait en exception non capturée dans le callback ssh2.
            console.error(`EMPREINTE_SSH_INATTENDUE ${actual}`);
            return false;
          }
          return true;
        },
      });
  });
  const sftp = await new Promise((resolvePromise, reject) => {
    connection.sftp((error, client) => (error ? reject(error) : resolvePromise(client)));
  });
  return { connection, sftp };
}

async function invokeHelper(sftp, config, action, extra = {}) {
  const helperName = `rc-deploy-${randomBytes(8).toString('hex')}.php`;
  const token = randomBytes(32).toString('hex');
  const remoteHelper = sftpPath(config, `webroot/${helperName}`);
  const source = readFileSync(join(projectRoot, 'scripts/deploy-helper.php'), 'utf8')
    .replace('__RC_TOKEN__', token)
    .replace('__RC_ROOT__', config.remoteRoot);

  await sftpCall(sftp, 'writeFile', remoteHelper, Buffer.from(source, 'utf8'));
  await sftpCall(sftp, 'chmod', remoteHelper, 0o644);
  const body = new URLSearchParams({ token, action, ...extra }).toString();
  try {
    const { status, payload, raw } = await new Promise((resolvePromise, reject) => {
      const request = http.request(
        {
          hostname: config.host,
          port: config.helperPort,
          path: `/${helperName}`,
          method: 'POST',
          headers: {
            Host: 'localhost',
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body),
            'Cache-Control': 'no-store',
          },
          timeout: 180_000,
        },
        (response) => {
          let raw = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => {
            raw += chunk;
          });
          response.on('end', () => {
            let parsed = null;
            try {
              parsed = JSON.parse(raw);
            } catch {
              parsed = null;
            }
            resolvePromise({ status: response.statusCode, payload: parsed, raw });
          });
        },
      );
      request.on('error', reject);
      request.on('timeout', () => request.destroy(new Error('helper: délai dépassé')));
      request.end(body);
    });
    if (status !== 200 || payload?.ok !== true) {
      const detail = payload?.error ?? (raw.replace(/\s+/g, ' ').slice(0, 200) || 'réponse vide');
      const error = new Error(`helper ${action} a échoué (HTTP ${status}): ${detail}`);
      error.payload = payload;
      throw error;
    }
    return payload;
  } finally {
    await sftpCall(sftp, 'unlink', remoteHelper).catch(() => {});
  }
}

/* ------------------------------------------------------------------ santé */

const wait = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

async function waitForHealth(config, label) {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  let last = 'aucune réponse';
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${config.publicUrl}/api/health`, {
        signal: AbortSignal.timeout(8_000),
        headers: { 'Cache-Control': 'no-store' },
      });
      const body = await response.text();
      last = `HTTP ${response.status} ${body.slice(0, 200)}`;
      if (response.status === 200) {
        const payload = JSON.parse(body);
        if (payload.status === 'ok' && payload.database === 'up') {
          console.log(`HEALTH_OK ${label} version=${payload.version ?? '?'} database=up`);
          return true;
        }
      }
    } catch (error) {
      last = error.message;
    }
    await wait(1_500);
  }
  console.error(`HEALTH_FAIL ${label}: ${last}`);
  return false;
}

/* ---------------------------------------------------------------- commandes */

async function packageCommand({ skipBuild }) {
  if (!skipBuild) runBuild();
  packageArtefacts();
  console.log('PACKAGE_OK');
}

async function deployCommand({ skipBuild, autoRollback }) {
  const config = readConfig();
  if (!skipBuild) runBuild();
  const archives = packageArtefacts();

  let stamp;
  const { connection, sftp } = await connect(config);
  try {
    await assertMigrationsApplied(sftp, config);
    for (const archive of archives) {
      const remote = sftpPath(config, `tmp/${archive.archive}`);
      await sftpCall(sftp, 'fastPut', archive.path, remote);
      const { size } = await sftpCall(sftp, 'stat', remote);
      if (size !== archive.bytes) {
        throw new Error(`transfert incomplet pour ${archive.archive}: ${size}/${archive.bytes} octets`);
      }
      console.log(`UPLOAD ${archive.archive} ${archive.bytes} octets`);
    }
    let result;
    try {
      result = await invokeHelper(sftp, config, 'deploy');
    } catch (error) {
      if (error.payload?.stamp) {
        console.error(`ROLLBACK_MANUEL stamp=${error.payload.stamp}`);
      }
      throw error;
    }
    stamp = result.stamp;
    console.log(`STAMP=${stamp}`);
    console.log(`BACKUPS=${JSON.stringify(result.backups)}`);
    console.log(`API_KILLED=${result.killed.length}`);
  } finally {
    connection.end();
  }

  if (await waitForHealth(config, 'après déploiement')) {
    await pruneBackups(config);
    console.log('DEPLOY_OK');
    return 0;
  }
  if (!autoRollback) {
    console.error('DEPLOY_FAIL sans rollback automatique (--no-auto-rollback)');
    return 1;
  }

  console.log(`ROLLBACK_AUTO stamp=${stamp}`);
  try {
    await rollbackTo(config, stamp);
  } catch (error) {
    console.error(`ROLLBACK_AUTO_FAIL ${error.message}`);
    console.error('DEPLOY_FAIL intervention manuelle requise');
    return 1;
  }
  const recovered = await waitForHealth(config, 'après rollback automatique');
  console.error(
    recovered ? 'DEPLOY_FAIL version précédente restaurée' : 'DEPLOY_FAIL intervention manuelle requise',
  );
  return 1;
}

async function rollbackTo(config, stamp) {
  const { connection, sftp } = await connect(config);
  try {
    const result = await invokeHelper(sftp, config, 'rollback', { stamp });
    console.log(`ROLLBACK stamp=${result.stamp}`);
    console.log(`DISCARDED=${JSON.stringify(result.discarded)}`);
  } finally {
    connection.end();
  }
}

async function listStamps(config) {
  const { connection, sftp } = await connect(config);
  try {
    const result = await invokeHelper(sftp, config, 'list');
    return result.stamps ?? [];
  } finally {
    connection.end();
  }
}

/**
 * Refuse la bascule si le schema de production n'est pas a jour : un code neuf
 * face a un schema ancien casse a l'usage, pas au demarrage.
 */
async function assertMigrationsApplied(sftp, config) {
  const result = await invokeHelper(sftp, config, 'migrations');
  if (result.exitCode === 0) {
    console.log('MIGRATIONS a jour');
    return;
  }
  const detail = (result.output || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-8)
    .join('\n');
  throw new Error(
    [
      `migrations Prisma non appliquees sur la production (prisma migrate status = ${result.exitCode}).`,
      detail,
      'Deploiement refuse avant tout upload et toute bascule.',
      'Procedure : docs/DEPLOYMENT-LUMENWEB.md §5.8, puis relancer le deploiement.',
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

async function pruneBackups(config) {
  const { connection, sftp } = await connect(config);
  try {
    const result = await invokeHelper(sftp, config, 'prune', { keep: String(KEEP_BACKUPS) });
    for (const removed of result.removed) console.log(`PRUNE ${removed}`);
    console.log(`PRUNE_KEEP=${KEEP_BACKUPS} supprimees=${result.removed.length}`);
  } catch (error) {
    // La sante est deja confirmee : une purge ratee ne doit pas invalider le deploiement.
    console.error(`PRUNE_FAIL ${error.message}`);
  } finally {
    connection.end();
  }
}

async function rollbackCommand({ stamp }) {
  const config = readConfig();
  const target = stamp ?? (await listStamps(config)).at(-1);
  if (!target) throw new Error('aucune sauvegarde disponible');
  await rollbackTo(config, target);
  if (await waitForHealth(config, 'après rollback')) {
    console.log('ROLLBACK_OK');
    return 0;
  }
  console.error('ROLLBACK_FAIL');
  return 1;
}

async function backupsCommand() {
  const stamps = await listStamps(readConfig());
  console.log(`BACKUPS ${stamps.length > 0 ? stamps.join(',') : 'aucune'}`);
  return 0;
}

/* --------------------------------------------------------------------- CLI */

const USAGE = `Usage:
  node scripts/deploy-production.mjs package  [--skip-build]
  node scripts/deploy-production.mjs deploy   [--skip-build] [--no-auto-rollback]
  node scripts/deploy-production.mjs rollback [--stamp=YYYYMMDDHHMMSS]
  node scripts/deploy-production.mjs backups

Aucune commande par defaut : sans sous-commande explicite, rien n'est deploye.`;

async function main(argv) {
  const [command, ...flags] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(USAGE);
    return command ? 0 : 1;
  }
  loadDeployEnv();
  const options = {
    skipBuild: flags.includes('--skip-build'),
    autoRollback: !flags.includes('--no-auto-rollback'),
    stamp: flags.find((flag) => flag.startsWith('--stamp='))?.slice('--stamp='.length) ?? null,
  };
  switch (command) {
    case 'package':
      await packageCommand(options);
      return 0;
    case 'deploy':
      return deployCommand(options);
    case 'rollback':
      return rollbackCommand(options);
    case 'backups':
      return backupsCommand();
    default:
      console.error(USAGE);
      throw new Error(`commande inconnue: ${command}`);
  }
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(`DEPLOY_ERROR ${error.message}`);
    process.exitCode = 1;
  });
