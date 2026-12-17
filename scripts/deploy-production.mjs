#!/usr/bin/env node
/**
 * Déploiement production REDCORE sur le VPS réel (SSH, systemd, nginx).
 *
 * Le script construit les artefacts, fabrique des archives `.tar.gz` POSIX,
 * les transfère par SFTP sur le VPS, puis exécute à distance :
 *   - les contrôles préalables (root, systemd, nginx -t, dossiers, migrations) ;
 *   - l'extraction dans des dossiers `.new-<stamp>` ;
 *   - la bascule atomique avec sauvegardes `.old-<stamp>` ;
 *   - le redémarrage de `redcore-api` et le rechargement de nginx ;
 *   - la vérification publique (`/api/health` et `/login`), avec rollback auto.
 *
 *   node scripts/deploy-production.mjs package  [--skip-build]   # construit + archive, aucun réseau
 *   node scripts/deploy-production.mjs deploy   [--skip-build] [--no-auto-rollback]
 *   node scripts/deploy-production.mjs rollback [--stamp=YYYYMMDDHHMMSS]
 *   node scripts/deploy-production.mjs backups
 *
 * Configuration (environnement ou `.env` local, jamais dans le dépôt) :
 *   DEPLOY_HOST              hôte SSH du VPS                 (requis)
 *   DEPLOY_PORT              port SSH                        (défaut 22)
 *   DEPLOY_USER              utilisateur SSH                 (défaut root)
 *   DEPLOY_PASSWORD          mot de passe SSH                (requis, jamais affiché)
 *   DEPLOY_HOST_FINGERPRINT  empreinte SHA256 de l'hôte      (requis, refus si différente)
 *   DEPLOY_PUBLIC_URL        origine publique                (défaut https://redcore.bl-host.fr)
 *   DEPLOY_WEB_ROOT          racine du site statique         (défaut /var/www/redcore)
 *   DEPLOY_APP_ROOT          racine du code API              (défaut /opt/redcore/app)
 *   DEPLOY_SERVICE           unité systemd de l'API          (défaut redcore-api)
 *   DEPLOY_NGINX_SERVICE     unité systemd de nginx          (défaut nginx)
 *   DEPLOY_ARCHIVE_DIR       dossier local des archives      (défaut .tmp/deploy)
 *
 * Architecture distante :
 *   /var/www/redcore                           site statique
 *   /opt/redcore/app/apps/api/dist             API compilée
 *   /opt/redcore/app/packages/shared/dist      package partagé
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import {
  basename as posixBasename,
  dirname as posixDirname,
} from 'node:path/posix';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import ssh2 from 'ssh2';

const { Client } = ssh2;
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HEALTH_TIMEOUT_MS = 60_000;
const REMOTE_TIMEOUT_MS = 180_000;
/** Générations de sauvegarde conservées après un déploiement réussi. */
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

function normalizeFingerprint(value) {
  return String(value || '').trim().replace(/=+$/, '');
}

function validateRemotePath(value, name) {
  const cleaned = String(value || '').trim().replace(/\/+$/, '');
  if (!/^\/[A-Za-z0-9._/-]+$/.test(cleaned) || cleaned.split('/').includes('..')) {
    throw new Error(`${name} invalide: ${value}`);
  }
  return cleaned;
}

function validatePublicUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`DEPLOY_PUBLIC_URL invalide: ${value}`);
  }
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error('DEPLOY_PUBLIC_URL doit être une origine http(s), sans chemin ni identifiants.');
  }
  return parsed.origin;
}

function readConfig() {
  const missing = [];
  const required = (name) => {
    const value = (process.env[name] || '').trim();
    if (!value) missing.push(name);
    return value;
  };

  const host = required('DEPLOY_HOST');
  const password = required('DEPLOY_PASSWORD');
  const fingerprintRaw = required('DEPLOY_HOST_FINGERPRINT');
  if (missing.length) throw new Error(`configuration manquante: ${missing.join(', ')}`);

  const user = (process.env.DEPLOY_USER || 'root').trim();
  const port = Number(process.env.DEPLOY_PORT || 22);
  const service = (process.env.DEPLOY_SERVICE || 'redcore-api').trim();
  const nginxService = (process.env.DEPLOY_NGINX_SERVICE || 'nginx').trim();
  const publicUrl = validatePublicUrl(process.env.DEPLOY_PUBLIC_URL || 'https://redcore.bl-host.fr');
  const webRoot = validateRemotePath(process.env.DEPLOY_WEB_ROOT || '/var/www/redcore', 'DEPLOY_WEB_ROOT');
  const appRoot = validateRemotePath(process.env.DEPLOY_APP_ROOT || '/opt/redcore/app', 'DEPLOY_APP_ROOT');

  if (!/^[A-Za-z0-9._-]+$/.test(user)) throw new Error(`DEPLOY_USER invalide: ${user}`);
  if (!/^[A-Za-z0-9_.@-]+$/.test(service)) throw new Error(`DEPLOY_SERVICE invalide: ${service}`);
  if (!/^[A-Za-z0-9_.@-]+$/.test(nginxService)) {
    throw new Error(`DEPLOY_NGINX_SERVICE invalide: ${nginxService}`);
  }
  if (/\s/.test(host)) throw new Error(`DEPLOY_HOST invalide: ${host}`);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`DEPLOY_PORT invalide: ${process.env.DEPLOY_PORT}`);
  }
  if (!normalizeFingerprint(fingerprintRaw).startsWith('SHA256:')) {
    throw new Error('DEPLOY_HOST_FINGERPRINT doit commencer par SHA256:');
  }

  const apiDir = `${appRoot}/apps/api`;
  return {
    host,
    port,
    user,
    password,
    fingerprint: normalizeFingerprint(fingerprintRaw),
    publicUrl,
    webRoot,
    appRoot,
    apiDir,
    apiDist: `${apiDir}/dist`,
    sharedDist: `${appRoot}/packages/shared/dist`,
    service,
    nginxService,
  };
}

/* -------------------------------------------------------------- tar.gz POSIX */

function listFiles(root, current = root) {
  const files = [];
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const absolute = join(current, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(root, absolute));
    else if (entry.isFile()) files.push(absolute);
  }
  return files.sort();
}

function writeOctal(buffer, offset, length, value) {
  const text = value.toString(8).padStart(length - 1, '0');
  if (text.length > length - 1) throw new Error(`valeur tar trop grande: ${value}`);
  buffer.write(text, offset, length - 1, 'ascii');
  buffer[offset + length - 1] = 0;
}

function splitTarName(name) {
  if (name.includes('\\') || name.startsWith('/') || name.split('/').includes('..')) {
    throw new Error(`chemin non POSIX: ${name}`);
  }
  if (Buffer.byteLength(name) <= 100) return { nameField: name, prefix: '' };
  for (let index = name.length - 1; index > 0; index -= 1) {
    if (name[index] !== '/') continue;
    const prefix = name.slice(0, index);
    const base = name.slice(index + 1);
    if (
      base.length > 0 &&
      Buffer.byteLength(base) <= 100 &&
      Buffer.byteLength(prefix) <= 155
    ) {
      return { nameField: base, prefix };
    }
  }
  throw new Error(`chemin trop long pour l'archive tar: ${name}`);
}

function tarHeader(name, size, mtimeSeconds) {
  const { nameField, prefix } = splitTarName(name);
  const header = Buffer.alloc(512, 0);
  header.write(nameField, 0, 100, 'utf8');
  writeOctal(header, 100, 8, 0o644);
  writeOctal(header, 108, 8, 0);
  writeOctal(header, 116, 8, 0);
  writeOctal(header, 124, 12, size);
  writeOctal(header, 136, 12, Math.max(0, Math.floor(mtimeSeconds)));
  header.fill(0x20, 148, 156);
  header.write('0', 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  writeOctal(header, 329, 8, 0);
  writeOctal(header, 337, 8, 0);
  if (prefix) header.write(prefix, 345, 155, 'utf8');

  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(checksum.toString(8).padStart(6, '0'), 148, 6, 'ascii');
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

function readTarGzEntries(gzBuffer) {
  const tar = gunzipSync(gzBuffer);
  const names = [];
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    let allZero = true;
    for (let index = 0; index < 512; index += 1) {
      if (header[index] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = prefix ? `${prefix}/${name}` : name;
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const size = Number.parseInt(sizeText, 8);
    if (!Number.isFinite(size) || size < 0) throw new Error('archive tar invalide');
    names.push(fullName);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return names;
}

/**
 * Écrit une archive tar.gz dont tous les chemins sont POSIX (`/`). Le format
 * ustar est relu après écriture pour vérifier les entrées obligatoires.
 */
function writePosixTarGz(sourceDir, outFile) {
  if (!existsSync(sourceDir)) throw new Error(`artefact absent: ${sourceDir}`);
  const root = resolve(sourceDir);
  const files = listFiles(root);
  if (files.length === 0) throw new Error(`artefact vide: ${sourceDir}`);

  const parts = [];
  for (const file of files) {
    const name = relative(root, file).split(sep).join('/');
    const content = readFileSync(file);
    const mtimeSeconds = statSync(file).mtimeMs / 1000;
    parts.push(tarHeader(name, content.length, mtimeSeconds));
    parts.push(content);
    const padding = (512 - (content.length % 512)) % 512;
    if (padding > 0) parts.push(Buffer.alloc(padding));
  }
  parts.push(Buffer.alloc(1024));

  const gz = gzipSync(Buffer.concat(parts), { level: 9 });
  writeFileSync(outFile, gz);
  return readTarGzEntries(gz);
}

/* ---------------------------------------------------------------- artefacts */

const ARTEFACTS = [
  {
    label: 'web',
    source: 'apps/web/out',
    archive: 'redcore-web-prod.tar.gz',
    required: 'index.html',
  },
  {
    label: 'api',
    source: 'apps/api/dist',
    archive: 'redcore-api-dist-prod.tar.gz',
    required: 'main.js',
  },
  {
    label: 'shared',
    source: 'packages/shared/dist',
    archive: 'redcore-shared-prod.tar.gz',
    required: 'index.js',
  },
];
const [WEB_ARTEFACT, API_ARTEFACT, SHARED_ARTEFACT] = ARTEFACTS;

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
    const names = writePosixTarGz(join(projectRoot, artefact.source), outFile);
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

/* ------------------------------------------------------------------- SSH */

function connect(config) {
  const connection = new Client();
  return new Promise((resolvePromise, reject) => {
    let mismatch = null;
    connection.on('ready', () => resolvePromise(connection));
    connection.on('error', (error) => {
      if (mismatch) {
        reject(
          new Error(
            `empreinte SSH refusée (attendu ${config.fingerprint}, reçu ${mismatch})`,
          ),
        );
        return;
      }
      reject(error);
    });
    connection.connect({
      host: config.host,
      port: config.port,
      username: config.user,
      password: config.password,
      readyTimeout: 30_000,
      keepaliveInterval: 15_000,
      hostVerifier: (key) => {
        const actual = normalizeFingerprint(
          `SHA256:${createHash('sha256').update(key).digest('base64')}`,
        );
        if (actual !== config.fingerprint) {
          mismatch = actual;
          return false;
        }
        return true;
      },
    });
  });
}

function execRemote(connection, command, { input = null, label = command, timeoutMs = 120_000 } = {}) {
  return new Promise((resolvePromise, reject) => {
    connection.exec(command, (error, stream) => {
      if (error) {
        reject(error);
        return;
      }
      let stdout = '';
      let stderr = '';
      let exitCode = null;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        stream.close();
        reject(new Error(`commande distante trop lente: ${label}`));
      }, timeoutMs);

      const finish = (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolvePromise({ code, stdout, stderr });
      };

      stream.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
      stream.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });
      stream.on('exit', (code) => {
        exitCode = typeof code === 'number' ? code : 1;
      });
      stream.on('close', (code) => {
        finish(typeof code === 'number' ? code : exitCode ?? 1);
      });
      stream.on('error', (streamError) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(streamError);
      });

      if (input !== null) stream.end(input);
      else stream.end();
    });
  });
}

function runScript(connection, script, label, timeoutMs = REMOTE_TIMEOUT_MS) {
  // ssh2 n'ouvre pas de shell interactif : garantir /usr/sbin (nginx) et /usr/bin
  // tout en conservant l'ordre du PATH existant.
  const withPath = `export PATH="$PATH:/usr/sbin:/usr/bin:/sbin:/bin"\n${script}`;
  return execRemote(connection, 'bash -s', { input: withPath, label, timeoutMs });
}

function tailLines(text, count = 3) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-count);
}

function printRemote(result) {
  if (result.stdout) {
    process.stdout.write(result.stdout.endsWith('\n') ? result.stdout : `${result.stdout}\n`);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr.endsWith('\n') ? result.stderr : `${result.stderr}\n`);
  }
}

function sftpCall(sftp, method, ...args) {
  return new Promise((resolvePromise, reject) => {
    sftp[method](...args, (error, value) => (error ? reject(error) : resolvePromise(value)));
  });
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function serviceRestartLines() {
  return [
    'RESTART_OK=0',
    'if systemctl restart "$SERVICE"; then RESTART_OK=1; echo "SYSTEMD_RESTART=ok"; else echo "SYSTEMD_RESTART=fail"; fi',
    'ACTIVE=0',
    'for _ in {1..40}; do',
    '  if systemctl is-active --quiet "$SERVICE"; then ACTIVE=1; break; fi',
    '  sleep 0.5',
    'done',
    'if [ "$ACTIVE" -eq 1 ]; then echo "SYSTEMD_STATE=active"; else echo "SYSTEMD_STATE=inactive"; journalctl -u "$SERVICE" -n 30 --no-pager >&2 || true; fi',
    'NGINX_OK=0',
    'if nginx -t >/dev/null 2>&1 && systemctl reload "$NGINX_SERVICE"; then NGINX_OK=1; echo "NGINX_RELOAD=ok"; else echo "NGINX_RELOAD=fail"; fi',
    'if [ "$RESTART_OK" -ne 1 ] || [ "$ACTIVE" -ne 1 ] || [ "$NGINX_OK" -ne 1 ]; then exit 1; fi',
  ];
}

function utcStamp(date = new Date()) {
  return date.toISOString().slice(0, 19).replace(/[-:T]/g, '');
}

/* --------------------------------------------------------- scripts distants */

function backupPaths(config, stamp) {
  return {
    web: `${config.webRoot}.old-${stamp}`,
    api: `${config.apiDist}.old-${stamp}`,
    shared: `${config.sharedDist}.old-${stamp}`,
  };
}

function buildPreflightScript(config, stamp) {
  const backups = backupPaths(config, stamp);
  const directories = [config.appRoot, config.webRoot, config.apiDist, config.sharedDist];
  const lines = [
    'set -euo pipefail',
    'if [ "$(id -u)" -ne 0 ]; then echo "PREFLIGHT_FAIL root requis" >&2; exit 1; fi',
    'for bin in systemctl tar nginx; do',
    '  if ! command -v "$bin" >/dev/null 2>&1; then echo "PREFLIGHT_FAIL $bin introuvable" >&2; exit 1; fi',
    'done',
    `if ! systemctl cat ${shellQuote(config.service)} >/dev/null 2>&1; then echo ${shellQuote(`PREFLIGHT_FAIL service ${config.service} introuvable`)} >&2; exit 1; fi`,
    `if ! systemctl is-active --quiet ${shellQuote(config.nginxService)}; then echo ${shellQuote(`PREFLIGHT_FAIL service ${config.nginxService} inactif`)} >&2; exit 1; fi`,
    ...directories.map(
      (directory) =>
        `if [ ! -d ${shellQuote(directory)} ]; then echo ${shellQuote(`PREFLIGHT_FAIL repertoire absent: ${directory}`)} >&2; exit 1; fi`,
    ),
    ...Object.values(backups).map(
      (backup) =>
        `if [ -e ${shellQuote(backup)} ] || [ -L ${shellQuote(backup)} ]; then echo ${shellQuote(`PREFLIGHT_FAIL sauvegarde deja presente: ${backup}`)} >&2; exit 1; fi`,
    ),
    'if ! nginx -t; then echo "PREFLIGHT_FAIL nginx -t a echoue" >&2; exit 1; fi',
    'echo PREFLIGHT_OK',
  ];
  return `${lines.join('\n')}\n`;
}

function buildMigrationsScript(config) {
  const lines = [
    'set -euo pipefail',
    `cd ${shellQuote(config.apiDir)}`,
    'if [ -x ./node_modules/.bin/prisma ]; then PRISMA=./node_modules/.bin/prisma',
    'elif [ -x ../../node_modules/.bin/prisma ]; then PRISMA=../../node_modules/.bin/prisma',
    `else echo ${shellQuote(`MIGRATIONS_FAIL CLI Prisma introuvable dans ${config.apiDir}`)} >&2; exit 1; fi`,
    'if [ -f scripts/with-env.mjs ]; then',
    '  node scripts/with-env.mjs "$PRISMA" migrate status --schema prisma/schema.prisma',
    'else',
    '  "$PRISMA" migrate status --schema prisma/schema.prisma',
    'fi',
  ];
  return `${lines.join('\n')}\n`;
}

function buildListStampsScript(config) {
  const targets = [
    ['WEB', posixDirname(config.webRoot), posixBasename(config.webRoot)],
    ['API', posixDirname(config.apiDist), posixBasename(config.apiDist)],
    ['SHARED', posixDirname(config.sharedDist), posixBasename(config.sharedDist)],
  ];
  const lines = [
    'set -euo pipefail',
    'list_stamps() {',
    '  local label="$1" parent="$2" prefix="$3"',
    '  if [ ! -d "$parent" ]; then return 0; fi',
    '  while IFS= read -r name; do',
    '    rest="${name#"${prefix}.old-"}"',
    '    if [ "$rest" = "$name" ]; then continue; fi',
    '    case "$rest" in',
    '      [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]) printf "%s %s\\n" "$label" "$rest" ;;',
    '    esac',
    '  done < <(find "$parent" -maxdepth 1 -mindepth 1 -type d -name "$prefix.old-*" -printf "%f\\n" | sort)',
    '}',
    ...targets.map(
      ([label, parent, prefix]) =>
        `list_stamps ${label} ${shellQuote(parent)} ${shellQuote(prefix)}`,
    ),
  ];
  return `${lines.join('\n')}\n`;
}

function buildBackupPresenceScript(config, stamp) {
  const backups = backupPaths(config, stamp);
  const labels = [
    ['web', 'WEB'],
    ['api', 'API'],
    ['shared', 'SHARED'],
  ];
  const lines = ['set -euo pipefail'];
  for (const [key, label] of labels) {
    const path = shellQuote(backups[key]);
    lines.push(
      `if [ -e ${path} ] || [ -L ${path} ]; then echo "BACKUP ${label}=1"; else echo "BACKUP ${label}=0"; fi`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function buildDeployScript(config, tmpDir, stamp) {
  const backups = backupPaths(config, stamp);
  const staged = {
    web: `${config.webRoot}.new-${stamp}`,
    api: `${config.apiDist}.new-${stamp}`,
    shared: `${config.sharedDist}.new-${stamp}`,
  };
  const lines = [
    'set -euo pipefail',
    `TMP=${shellQuote(tmpDir)}`,
    `WEB=${shellQuote(config.webRoot)}`,
    `API=${shellQuote(config.apiDist)}`,
    `SHARED=${shellQuote(config.sharedDist)}`,
    `WEB_STAGED=${shellQuote(staged.web)}`,
    `API_STAGED=${shellQuote(staged.api)}`,
    `SHARED_STAGED=${shellQuote(staged.shared)}`,
    `WEB_BACKUP=${shellQuote(backups.web)}`,
    `API_BACKUP=${shellQuote(backups.api)}`,
    `SHARED_BACKUP=${shellQuote(backups.shared)}`,
    `ARCHIVE_WEB=${shellQuote(WEB_ARTEFACT.archive)}`,
    `ARCHIVE_API=${shellQuote(API_ARTEFACT.archive)}`,
    `ARCHIVE_SHARED=${shellQuote(SHARED_ARTEFACT.archive)}`,
    `SERVICE=${shellQuote(config.service)}`,
    `NGINX_SERVICE=${shellQuote(config.nginxService)}`,
    'cleanup() { rm -rf -- "$WEB_STAGED" "$API_STAGED" "$SHARED_STAGED"; }',
    'trap cleanup EXIT',
    'mkdir -p -- "$WEB_STAGED" "$API_STAGED" "$SHARED_STAGED"',
    'tar --no-same-owner -xzf "$TMP/$ARCHIVE_WEB" -C "$WEB_STAGED"',
    'tar --no-same-owner -xzf "$TMP/$ARCHIVE_API" -C "$API_STAGED"',
    'tar --no-same-owner -xzf "$TMP/$ARCHIVE_SHARED" -C "$SHARED_STAGED"',
    'if [ ! -s "$WEB_STAGED/index.html" ]; then echo "DEPLOY_FAIL index.html absent de l archive web" >&2; exit 1; fi',
    'if [ ! -s "$API_STAGED/main.js" ]; then echo "DEPLOY_FAIL main.js absent de l archive api" >&2; exit 1; fi',
    'if [ ! -s "$SHARED_STAGED/index.js" ]; then echo "DEPLOY_FAIL index.js absent de l archive shared" >&2; exit 1; fi',
    'chmod -R u=rwX,go=rX -- "$WEB_STAGED" "$API_STAGED" "$SHARED_STAGED"',
    'swap_in() {',
    '  local staged_path="$1" current="$2" backup="$3" label="$4"',
    '  if [ -e "$backup" ] || [ -L "$backup" ]; then',
    '    echo "DEPLOY_FAIL sauvegarde deja presente: $label" >&2',
    '    return 1',
    '  fi',
    '  if ! mv -- "$current" "$backup"; then',
    '    echo "DEPLOY_FAIL sauvegarde impossible: $label" >&2',
    '    return 1',
    '  fi',
    '  if ! mv -- "$staged_path" "$current"; then',
    '    mv -- "$backup" "$current" || true',
    '    echo "DEPLOY_FAIL bascule impossible: $label" >&2',
    '    return 1',
    '  fi',
    '}',
    'SHARED_DONE=0',
    'API_DONE=0',
    'WEB_DONE=0',
    'revert_swaps() {',
    '  if [ "$WEB_DONE" -eq 1 ]; then mv -- "$WEB" "$WEB_STAGED" 2>/dev/null || true; mv -- "$WEB_BACKUP" "$WEB" 2>/dev/null || true; fi',
    '  if [ "$API_DONE" -eq 1 ]; then mv -- "$API" "$API_STAGED" 2>/dev/null || true; mv -- "$API_BACKUP" "$API" 2>/dev/null || true; fi',
    '  if [ "$SHARED_DONE" -eq 1 ]; then mv -- "$SHARED" "$SHARED_STAGED" 2>/dev/null || true; mv -- "$SHARED_BACKUP" "$SHARED" 2>/dev/null || true; fi',
    '}',
    'if ! swap_in "$SHARED_STAGED" "$SHARED" "$SHARED_BACKUP" shared; then revert_swaps; exit 1; fi',
    'SHARED_DONE=1',
    'if ! swap_in "$API_STAGED" "$API" "$API_BACKUP" api; then revert_swaps; exit 1; fi',
    'API_DONE=1',
    'if ! swap_in "$WEB_STAGED" "$WEB" "$WEB_BACKUP" web; then revert_swaps; exit 1; fi',
    'WEB_DONE=1',
    `echo "SWAP_OK stamp=${stamp}"`,
    ...serviceRestartLines(),
  ];
  return `${lines.join('\n')}\n`;
}

function buildRollbackScript(config, stamp, failedStamp) {
  const backups = backupPaths(config, stamp);
  const discarded = {
    web: `${config.webRoot}.failed-${failedStamp}`,
    api: `${config.apiDist}.failed-${failedStamp}`,
    shared: `${config.sharedDist}.failed-${failedStamp}`,
  };
  const lines = [
    'set -euo pipefail',
    `WEB=${shellQuote(config.webRoot)}`,
    `API=${shellQuote(config.apiDist)}`,
    `SHARED=${shellQuote(config.sharedDist)}`,
    `WEB_BACKUP=${shellQuote(backups.web)}`,
    `API_BACKUP=${shellQuote(backups.api)}`,
    `SHARED_BACKUP=${shellQuote(backups.shared)}`,
    `WEB_DISCARDED=${shellQuote(discarded.web)}`,
    `API_DISCARDED=${shellQuote(discarded.api)}`,
    `SHARED_DISCARDED=${shellQuote(discarded.shared)}`,
    `SERVICE=${shellQuote(config.service)}`,
    `NGINX_SERVICE=${shellQuote(config.nginxService)}`,
    'for path in "$WEB_BACKUP" "$API_BACKUP" "$SHARED_BACKUP"; do',
    '  if [ ! -d "$path" ]; then echo "ROLLBACK_FAIL sauvegarde absente: $path" >&2; exit 1; fi',
    'done',
    'for path in "$WEB_DISCARDED" "$API_DISCARDED" "$SHARED_DISCARDED"; do',
    '  if [ -e "$path" ] || [ -L "$path" ]; then echo "ROLLBACK_FAIL mise de cote deja presente: $path" >&2; exit 1; fi',
    'done',
    'restore_in() {',
    '  local backup="$1" current="$2" discarded_path="$3" label="$4"',
    '  if [ -e "$discarded_path" ] || [ -L "$discarded_path" ]; then',
    '    echo "ROLLBACK_FAIL mise de cote deja presente: $label" >&2',
    '    return 1',
    '  fi',
    '  if [ ! -d "$backup" ]; then',
    '    echo "ROLLBACK_FAIL sauvegarde absente: $label" >&2',
    '    return 1',
    '  fi',
    '  if ! mv -- "$current" "$discarded_path"; then',
    '    echo "ROLLBACK_FAIL mise de cote impossible: $label" >&2',
    '    return 1',
    '  fi',
    '  if ! mv -- "$backup" "$current"; then',
    '    mv -- "$discarded_path" "$current" || true',
    '    echo "ROLLBACK_FAIL restauration impossible: $label" >&2',
    '    return 1',
    '  fi',
    '}',
    'SHARED_DONE=0',
    'API_DONE=0',
    'WEB_DONE=0',
    'revert_restores() {',
    '  if [ "$WEB_DONE" -eq 1 ]; then mv -- "$WEB" "$WEB_BACKUP" 2>/dev/null || true; mv -- "$WEB_DISCARDED" "$WEB" 2>/dev/null || true; fi',
    '  if [ "$API_DONE" -eq 1 ]; then mv -- "$API" "$API_BACKUP" 2>/dev/null || true; mv -- "$API_DISCARDED" "$API" 2>/dev/null || true; fi',
    '  if [ "$SHARED_DONE" -eq 1 ]; then mv -- "$SHARED" "$SHARED_BACKUP" 2>/dev/null || true; mv -- "$SHARED_DISCARDED" "$SHARED" 2>/dev/null || true; fi',
    '}',
    'if ! restore_in "$SHARED_BACKUP" "$SHARED" "$SHARED_DISCARDED" shared; then revert_restores; exit 1; fi',
    'SHARED_DONE=1',
    'if ! restore_in "$API_BACKUP" "$API" "$API_DISCARDED" api; then revert_restores; exit 1; fi',
    'API_DONE=1',
    'if ! restore_in "$WEB_BACKUP" "$WEB" "$WEB_DISCARDED" web; then revert_restores; exit 1; fi',
    'WEB_DONE=1',
    `echo "RESTORE_OK stamp=${stamp}"`,
    ...serviceRestartLines(),
  ];
  return `${lines.join('\n')}\n`;
}

/* ------------------------------------------------------------ étapes distantes */

async function preflight(connection, config, stamp) {
  const result = await runScript(connection, buildPreflightScript(config, stamp), 'preflight');
  if (result.code !== 0) {
    printRemote(result);
    const detail = tailLines(`${result.stderr}\n${result.stdout}`).join(' | ');
    throw new Error(`contrôles préalables en échec${detail ? `: ${detail}` : ` (code ${result.code})`}`);
  }
  console.log('PREFLIGHT_OK root+systemd+nginx+repertoires');

  const migrations = await runScript(connection, buildMigrationsScript(config), 'migrations', 120_000);
  if (migrations.code !== 0) {
    const detail = tailLines(`${migrations.stdout}\n${migrations.stderr}`, 8).join('\n');
    throw new Error(
      [
        `migrations Prisma non appliquées ou état illisible (code ${migrations.code}).`,
        detail,
        'Déploiement refusé avant tout upload et toute bascule.',
        'Procédure : docs/DEPLOYMENT.md, section Migrations.',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
  console.log('MIGRATIONS a jour');
}

async function makeRemoteTemp(connection) {
  const result = await execRemote(connection, 'mktemp -d /tmp/redcore-deploy.XXXXXXXX', {
    label: 'dossier temporaire',
    timeoutMs: 30_000,
  });
  const tmpDir = result.stdout.trim();
  if (result.code !== 0 || !/^\/tmp\/redcore-deploy\.[A-Za-z0-9]+$/.test(tmpDir)) {
    throw new Error('création du dossier temporaire distant impossible');
  }
  return tmpDir;
}

async function uploadArchives(connection, tmpDir, archives) {
  const sftp = await new Promise((resolvePromise, reject) => {
    connection.sftp((error, client) => (error ? reject(error) : resolvePromise(client)));
  });
  try {
    for (const archive of archives) {
      const remote = `${tmpDir}/${archive.archive}`;
      await sftpCall(sftp, 'fastPut', archive.path, remote);
      const { size } = await sftpCall(sftp, 'stat', remote);
      if (size !== archive.bytes) {
        throw new Error(`transfert incomplet pour ${archive.archive}: ${size}/${archive.bytes} octets`);
      }
      console.log(`UPLOAD ${archive.archive} ${archive.bytes} octets`);
    }
  } finally {
    sftp.end();
  }
}

async function cleanupRemote(connection, tmpDir) {
  await execRemote(connection, `rm -rf -- ${shellQuote(tmpDir)}`, {
    label: 'nettoyage temporaire',
    timeoutMs: 30_000,
  });
}

async function listStamps(connection, config) {
  const result = await runScript(connection, buildListStampsScript(config), 'liste sauvegardes', 60_000);
  if (result.code !== 0) {
    const detail = tailLines(`${result.stderr}\n${result.stdout}`).join(' | ');
    throw new Error(`lecture des sauvegardes impossible${detail ? `: ${detail}` : ` (code ${result.code})`}`);
  }
  const sets = { WEB: new Set(), API: new Set(), SHARED: new Set() };
  for (const line of result.stdout.split(/\r?\n/)) {
    const match = line.match(/^(WEB|API|SHARED) (\d{14})$/);
    if (match) sets[match[1]].add(match[2]);
  }
  return [...sets.WEB].filter((stamp) => sets.API.has(stamp) && sets.SHARED.has(stamp)).sort();
}

function parseBackupPresence(output) {
  const found = { web: null, api: null, shared: null };
  for (const line of String(output || '').split(/\r?\n/)) {
    const match = line.match(/^BACKUP (WEB|API|SHARED)=([01])$/);
    if (match) found[match[1].toLowerCase()] = match[2] === '1';
  }
  if (Object.values(found).some((value) => value === null)) return null;
  const present = Object.values(found).filter(Boolean).length;
  return { ...found, any: present > 0, complete: present === 3 };
}

async function remoteSwapState(connection, config, stamp) {
  const result = await runScript(
    connection,
    buildBackupPresenceScript(config, stamp),
    'etat bascule',
    60_000,
  );
  if (result.code !== 0) {
    throw new Error(`vérification de l'état de bascule impossible (code ${result.code})`);
  }
  const state = parseBackupPresence(result.stdout);
  if (!state) throw new Error('réponse incomplète pour l’état de bascule');
  if (state.complete) return 'complete';
  return state.any ? 'partial' : 'none';
}

async function pruneBackups(connection, config) {
  const stamps = await listStamps(connection, config);
  const doomed = stamps.slice(0, Math.max(0, stamps.length - KEEP_BACKUPS));
  if (doomed.length === 0) {
    console.log(`PRUNE_KEEP=${KEEP_BACKUPS} supprimees=0`);
    return;
  }
  const lines = ['set -euo pipefail'];
  for (const oldStamp of doomed) {
    for (const target of [config.webRoot, config.apiDist, config.sharedDist]) {
      const backup = `${target}.old-${oldStamp}`;
      lines.push(
        `if [ -d ${shellQuote(backup)} ]; then rm -rf -- ${shellQuote(backup)} && echo ${shellQuote(`PRUNE ${backup}`)}; fi`,
      );
    }
  }
  const result = await runScript(connection, `${lines.join('\n')}\n`, 'purge sauvegardes', 120_000);
  if (result.code !== 0) {
    const detail = tailLines(result.stderr || result.stdout).join(' | ');
    throw new Error(`purge distante échouée (code ${result.code})${detail ? `: ${detail}` : ''}`);
  }
  const removed = result.stdout.split(/\r?\n/).filter((line) => line.startsWith('PRUNE '));
  for (const line of removed) console.log(line);
  console.log(`PRUNE_KEEP=${KEEP_BACKUPS} supprimees=${removed.length}`);
}

async function rollbackTo(connection, config, stamp) {
  if (!/^\d{14}$/.test(stamp)) throw new Error('horodatage invalide (format YYYYMMDDHHMMSS)');
  const failedStamp = utcStamp(new Date());
  const result = await runScript(
    connection,
    buildRollbackScript(config, stamp, failedStamp),
    'rollback',
  );
  printRemote(result);
  if (result.code !== 0 || !/^RESTORE_OK /m.test(result.stdout)) {
    throw new Error(`rollback distant échoué (code ${result.code})`);
  }
  const discarded = {
    web: `${config.webRoot}.failed-${failedStamp}`,
    api: `${config.apiDist}.failed-${failedStamp}`,
    shared: `${config.sharedDist}.failed-${failedStamp}`,
  };
  console.log(`ROLLBACK stamp=${stamp}`);
  console.log(`DISCARDED=${JSON.stringify(discarded)}`);
  return {
    stamp,
    failedStamp,
    systemdOk: /^SYSTEMD_STATE=active$/m.test(result.stdout),
    nginxOk: /^NGINX_RELOAD=ok$/m.test(result.stdout),
  };
}

/* ------------------------------------------------------------------ santé */

const wait = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

async function checkHealth(config) {
  try {
    const response = await fetch(`${config.publicUrl}/api/health`, {
      signal: AbortSignal.timeout(8_000),
      headers: { 'Cache-Control': 'no-store' },
    });
    const body = await response.text();
    if (response.status !== 200) return { ok: false, detail: `HTTP ${response.status}` };
    let payload;
    try {
      payload = JSON.parse(body);
    } catch {
      return { ok: false, detail: 'réponse non JSON' };
    }
    if (payload.status !== 'ok' || payload.database !== 'up') {
      return { ok: false, detail: body.slice(0, 200) };
    }
    return { ok: true, detail: `version=${payload.version ?? '?'} database=up` };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

async function checkWeb(config) {
  try {
    const response = await fetch(`${config.publicUrl}/login`, {
      signal: AbortSignal.timeout(8_000),
      headers: { 'Cache-Control': 'no-store' },
    });
    const body = await response.text();
    const ok = response.status === 200 && body.includes('REDCORE');
    return { ok, detail: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

async function waitForDeployment(config, label) {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  let last = 'aucune réponse';
  while (Date.now() < deadline) {
    const api = await checkHealth(config);
    if (api.ok) {
      const web = await checkWeb(config);
      if (web.ok) {
        console.log(`HEALTH_OK ${label} ${api.detail}; web=${web.detail}`);
        return true;
      }
      last = `API ok, web ${web.detail}`;
    } else {
      last = api.detail;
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

function deployResultFailure(result, config) {
  if (!/^SYSTEMD_RESTART=ok$/m.test(result.stdout)) {
    return `redémarrage de ${config.service} en échec`;
  }
  if (!/^SYSTEMD_STATE=active$/m.test(result.stdout)) {
    return `service ${config.service} inactif après redémarrage`;
  }
  if (!/^NGINX_RELOAD=ok$/m.test(result.stdout)) {
    return `rechargement de ${config.nginxService} en échec`;
  }
  if (result.code !== 0) {
    return `script distant terminé avec le code ${result.code}`;
  }
  return null;
}

async function deployCommand({ skipBuild, autoRollback }) {
  const config = readConfig();
  if (!skipBuild) runBuild();
  const archives = packageArtefacts();
  const stamp = utcStamp(new Date());
  let connection = await connect(config);
  let tmpDir = null;
  let swapped = false;
  let failure = null;
  let unknownSwap = false;

  try {
    await preflight(connection, config, stamp);
    tmpDir = await makeRemoteTemp(connection);
    try {
      await uploadArchives(connection, tmpDir, archives);
      let result = null;
      try {
        result = await runScript(
          connection,
          buildDeployScript(config, tmpDir, stamp),
          'deploiement',
        );
      } catch (error) {
        // Le canal SSH a pu tomber ou expirer après la bascule : vérifier les
        // sauvegardes `.old-<stamp>` avant de conclure.
        let swapState = null;
        try {
          swapState = await remoteSwapState(connection, config, stamp);
        } catch {
          swapState = null;
        }
        if (swapState === null) {
          try {
            connection.end();
            connection = await connect(config);
            swapState = await remoteSwapState(connection, config, stamp);
          } catch {
            swapState = null;
          }
        }
        if (swapState === 'complete') {
          swapped = true;
          failure = `script distant interrompu après bascule: ${error instanceof Error ? error.message : String(error)}`;
        } else if (swapState === 'partial') {
          unknownSwap = true;
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(
            `bascule partielle détectée (sauvegardes .old-${stamp} incomplètes): ${reason}`,
          );
        } else if (swapState === null) {
          unknownSwap = true;
          throw error;
        } else {
          throw error;
        }
      }
      if (result) {
        printRemote(result);
        swapped = /^SWAP_OK /m.test(result.stdout);
        if (!swapped) {
          let swapState = null;
          try {
            swapState = await remoteSwapState(connection, config, stamp);
          } catch {
            // La connexion peut être indisponible après une coupure brutale.
            swapState = null;
          }
          if (swapState === 'complete') {
            swapped = true;
          } else if (swapState === 'partial') {
            unknownSwap = true;
            throw new Error(`bascule partielle détectée (sauvegardes .old-${stamp} incomplètes)`);
          } else if (result.code !== 0 && swapState === null) {
            unknownSwap = true;
            throw new Error(`état de la bascule distante indéterminé (code ${result.code})`);
          }
        }
        if (result.code !== 0 && !swapped) {
          throw new Error(`déploiement distant échoué avant bascule (code ${result.code})`);
        }
        if (swapped) {
          failure = deployResultFailure(result, config);
        }
      }
    } finally {
      if (tmpDir) await cleanupRemote(connection, tmpDir).catch(() => {});
    }

    if (!swapped) throw new Error('bascule distante non confirmée');
    if (!failure) {
      const healthy = await waitForDeployment(config, 'après déploiement');
      if (!healthy) failure = 'contrôle de santé public en échec';
    }
    if (!failure) {
      try {
        await pruneBackups(connection, config);
      } catch (error) {
        // La santé est déjà confirmée : une purge ratée n'invalide pas le déploiement.
        console.error(`PRUNE_FAIL ${error instanceof Error ? error.message : String(error)}`);
      }
      console.log('DEPLOY_OK');
      return 0;
    }

    if (!autoRollback) {
      console.error(`DEPLOY_FAIL ${failure} sans rollback automatique (--no-auto-rollback)`);
      console.error(`ROLLBACK_MANUEL stamp=${stamp}`);
      return 1;
    }

    console.log(`ROLLBACK_AUTO stamp=${stamp}`);
    try {
      const rollback = await rollbackTo(connection, config, stamp);
      if (!rollback.systemdOk) {
        console.error(`ROLLBACK_AUTO_WARN service ${config.service} inactif après rollback`);
      }
      if (!rollback.nginxOk) {
        console.error(`ROLLBACK_AUTO_WARN rechargement de ${config.nginxService} en échec après rollback`);
      }
    } catch (error) {
      console.error(`ROLLBACK_AUTO_FAIL ${error instanceof Error ? error.message : String(error)}`);
      console.error(`ROLLBACK_MANUEL stamp=${stamp}`);
      console.error('DEPLOY_FAIL intervention manuelle requise');
      return 1;
    }
    const recovered = await waitForDeployment(config, 'après rollback automatique');
    console.error(
      recovered
        ? `DEPLOY_FAIL ${failure} ; version précédente restaurée`
        : `DEPLOY_FAIL ${failure} ; intervention manuelle requise`,
    );
    return 1;
  } catch (error) {
    if (swapped || unknownSwap) {
      console.error(`ROLLBACK_MANUEL stamp=${stamp}`);
    }
    throw error;
  } finally {
    connection.end();
  }
}

async function rollbackCommand({ stamp }) {
  const config = readConfig();
  if (stamp !== null && !/^\d{14}$/.test(stamp)) {
    throw new Error('horodatage invalide (format YYYYMMDDHHMMSS)');
  }
  const connection = await connect(config);
  try {
    const target = stamp ?? (await listStamps(connection, config)).at(-1);
    if (!target) throw new Error('aucune sauvegarde disponible');
    const result = await rollbackTo(connection, config, target);
    if (!result.systemdOk) console.error(`ROLLBACK_WARN service ${config.service} inactif`);
    if (!result.nginxOk) console.error(`ROLLBACK_WARN rechargement de ${config.nginxService} en échec`);
    if (await waitForDeployment(config, 'après rollback')) {
      console.log('ROLLBACK_OK');
      return 0;
    }
    console.error('ROLLBACK_FAIL');
    return 1;
  } finally {
    connection.end();
  }
}

async function backupsCommand() {
  const config = readConfig();
  const connection = await connect(config);
  try {
    const stamps = await listStamps(connection, config);
    console.log(`BACKUPS ${stamps.length > 0 ? stamps.join(',') : 'aucune'}`);
    return 0;
  } finally {
    connection.end();
  }
}

/* --------------------------------------------------------------------- CLI */

const USAGE = `Usage:
  node scripts/deploy-production.mjs package  [--skip-build]
  node scripts/deploy-production.mjs deploy   [--skip-build] [--no-auto-rollback]
  node scripts/deploy-production.mjs rollback [--stamp=YYYYMMDDHHMMSS]
  node scripts/deploy-production.mjs backups

Déploiement VPS par SSH : archives tar.gz, sauvegardes .old-<stamp>, systemd et nginx.
Aucune commande par défaut : sans sous-commande explicite, rien n'est déployé.`;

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

export {
  buildBackupPresenceScript,
  buildDeployScript,
  buildListStampsScript,
  buildMigrationsScript,
  buildPreflightScript,
  buildRollbackScript,
  deployResultFailure,
  parseBackupPresence,
  readConfig,
  writePosixTarGz,
};

const invokedDirectly =
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(`DEPLOY_ERROR ${error.message}`);
      process.exitCode = 1;
    });
}
