#!/usr/bin/env node
/**
 * Kit de recette GMod REDCORE.
 *
 * Commandes :
 *   node scripts/gmod-acceptance.mjs prepare
 *   node scripts/gmod-acceptance.mjs seed --type WARN
 *   node scripts/gmod-acceptance.mjs verify
 *   node scripts/gmod-acceptance.mjs cleanup
 *
 * Le script refuse par défaut une API non loopback : la recette avec sanctions
 * doit utiliser une base de test, jamais la production. Pour un serveur GMod
 * distant, utiliser un tunnel vers l'API locale et GMOD_ACCEPTANCE_ALLOW_REMOTE=1.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const baseUrl = (process.env.GMOD_ACCEPTANCE_API_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const allowRemote = process.env.GMOD_ACCEPTANCE_ALLOW_REMOTE === '1';
const serverName = process.env.GMOD_ACCEPTANCE_SERVER_NAME || 'REDCORE — Recette GMod';
const serverSlug = process.env.GMOD_ACCEPTANCE_SERVER_SLUG || 'gmod-acceptance';
const reasonPrefix = process.env.GMOD_ACCEPTANCE_REASON_PREFIX || '[RECETTE-GMOD]';
const testSteamId = (process.env.GMOD_TEST_STEAM_ID || '').trim();
const staffSteamId = (process.env.GMOD_TEST_STAFF_STEAM_ID || '').trim();
const runtimeDir = path.resolve(process.cwd(), '.tmp', 'gmod-acceptance');
const configPath = path.join(runtimeDir, 'server.test.cfg');
const runtimePath = path.join(runtimeDir, 'runtime.json');
const templatePath = path.resolve(process.cwd(), 'tools', 'gmod-acceptance', 'server.test.cfg.template');

const commands = new Set(['prepare', 'seed', 'verify', 'cleanup']);
const command = process.argv[2];
const args = process.argv.slice(3);

if (!commands.has(command)) {
  console.error('Usage: node scripts/gmod-acceptance.mjs <prepare|seed|verify|cleanup> [options]');
  process.exit(1);
}

if (!allowRemote && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(baseUrl)) {
  console.error('GMOD_ACCEPTANCE_REFUSED: utilise une API de test loopback, ou GMOD_ACCEPTANCE_ALLOW_REMOTE=1 explicitement.');
  process.exit(1);
}

function argValue(name, fallback = undefined) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  return args[index + 1] ?? fallback;
}

function maskSteamId(value) {
  if (!value || value.length < 9) return 'absent';
  return `${value.slice(0, 5)}…${value.slice(-4)}`;
}

function boolArg(name) {
  return args.includes(name);
}

const cookies = new Map();

function storeCookies(response) {
  const lines = response.headers.getSetCookie?.() ?? [];
  for (const line of lines) {
    const pair = line.split(';', 1)[0];
    const separator = pair.indexOf('=');
    if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
}

async function api(pathName, init = {}) {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  // Client serveur : pas d'en-tete Origin, sinon la protection CSRF de l'API
  // refuse une origine loopback qui n'est pas APP_ORIGIN.
  headers.delete('Origin');
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');
  if (cookies.size > 0) {
    headers.set('Cookie', [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; '));
  }

  let response;
  try {
    response = await fetch(`${baseUrl}/api${pathName}`, { ...init, headers, redirect: 'manual' });
  } catch (error) {
    throw new Error(`API inaccessible (${baseUrl}) : ${error instanceof Error ? error.message : String(error)}`);
  }
  storeCookies(response);
  const text = await response.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'message' in payload ? payload.message : text;
    throw new Error(`HTTP ${response.status} ${pathName} : ${String(message).slice(0, 240)}`);
  }
  return payload;
}

async function login() {
  const email = process.env.OWNER_EMAIL;
  const password = process.env.OWNER_PASSWORD;
  if (!email || !password) throw new Error('OWNER_EMAIL et OWNER_PASSWORD sont requis dans .env pour la recette.');
  await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  const me = await api('/auth/me');
  if (!me?.user) throw new Error('Login sans session utilisable.');
  return me.user;
}

async function listServers() {
  const payload = await api('/servers');
  return Array.isArray(payload?.servers) ? payload.servers : [];
}

function findTestServer(servers) {
  return servers.find((server) => server.slug === serverSlug)
    ?? servers.find((server) => server.name === serverName)
    ?? null;
}

async function ensureTestServer({ needToken = false } = {}) {
  const servers = await listServers();
  let server = findTestServer(servers);
  let agentToken = process.env.GMOD_TEST_AGENT_TOKEN?.trim() || null;

  if (server && server.environment !== 'TEST') {
    throw new Error(`Le serveur ${server.slug} existe mais son environnement est ${server.environment}; refus de la recette.`);
  }

  if (!server) {
    if (!needToken) throw new Error('Serveur de recette absent : lancer d’abord npm run gmod:prepare.');
    const created = await api('/servers', {
      method: 'POST',
      body: JSON.stringify({
        name: serverName,
        slug: serverSlug,
        description: 'Serveur GMod dédié à la recette P0/P1. Ne pas utiliser en production.',
        environment: 'TEST',
        maxPlayers: 8,
        mapName: 'gm_construct',
        region: 'local',
      }),
    });
    server = created.server;
    agentToken = created.agentToken;
    if (!agentToken) throw new Error('Création serveur sans jeton agent.');
  } else if (needToken && !agentToken) {
    const rotated = await api(`/servers/${server.id}/agent-token`, { method: 'POST', body: JSON.stringify({}) });
    agentToken = rotated.agentToken;
  }

  if (!server?.id) throw new Error('Serveur de recette introuvable.');
  if (needToken && (!agentToken || !agentToken.startsWith('rcag_'))) throw new Error('Jeton agent de recette absent ou invalide.');
  return { server, agentToken };
}

function renderConfig({ server, agentToken }) {
  if (!fs.existsSync(templatePath)) throw new Error(`Template absent : ${templatePath}`);
  const template = fs.readFileSync(templatePath, 'utf8');
  const serverPassword = process.env.GMOD_TEST_SERVER_PASSWORD
    || crypto.randomBytes(8).toString('hex');
  const values = {
    SERVER_NAME: server.name.replace(/"/g, "'"),
    SERVER_PASSWORD: serverPassword.replace(/"/g, "'"),
    API_URL: baseUrl,
    SERVER_ID: server.id,
    AGENT_TOKEN: agentToken,
  };
  let rendered = template;
  for (const [key, value] of Object.entries(values)) {
    rendered = rendered.replaceAll(`{{${key}}}`, value);
  }
  if (/\{\{[A-Z_]+\}\}/.test(rendered)) throw new Error('Template de configuration incomplet.');
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.writeFileSync(configPath, rendered, { mode: 0o600 });
  fs.writeFileSync(runtimePath, JSON.stringify({
    apiUrl: baseUrl,
    serverId: server.id,
    serverName: server.name,
    serverSlug: server.slug,
    environment: server.environment,
    tokenPrefix: agentToken.slice(0, 12),
    configPath,
    serverPassword,
    createdAt: new Date().toISOString(),
  }, null, 2), { mode: 0o600 });
  return { serverPassword };
}

function copyAddonIfRequested() {
  const target = process.env.GMOD_ADDONS_DIR?.trim();
  if (!target) return false;
  const source = path.resolve(process.cwd(), 'addon', 'redcore');
  const destination = path.resolve(target, 'redcore');
  if (!fs.existsSync(source)) throw new Error('Dossier addon/redcore absent.');
  fs.mkdirSync(target, { recursive: true });
  fs.cpSync(source, destination, { recursive: true, force: true });
  return destination;
}

async function prepare() {
  await login();
  const { server, agentToken } = await ensureTestServer({ needToken: true });
  const { serverPassword } = renderConfig({ server, agentToken });
  const copiedTo = copyAddonIfRequested();
  const addonsDir = path.resolve(process.cwd(), 'addon', 'redcore');
  console.log('GMOD_ACCEPTANCE_PREPARE_OK');
  console.log(`server=${server.name} (${server.slug}) id=${server.id} environment=${server.environment}`);
  console.log(`token_prefix=${agentToken.slice(0, 12)}… (le jeton complet est uniquement dans le fichier 0600)`);
  console.log(`config=${configPath}`);
  console.log(`server_password=${serverPassword ? 'présent dans runtime.json' : 'absent'}`);
  console.log(`addon_source=${addonsDir}`);
  console.log(`addon_copied_to=${copiedTo || 'non demandé (définir GMOD_ADDONS_DIR pour le test)'}`);
  console.log('Étapes : copier la config dans garrysmod/cfg/server.test.cfg, installer addon/redcore, démarrer le serveur, puis redcore_status / redcore_test.');
}

async function seed() {
  await login();
  if (!testSteamId || !/^\d{17}$/.test(testSteamId)) {
    throw new Error('GMOD_TEST_STEAM_ID doit contenir un SteamID64 de test (17 chiffres).');
  }
  const { server } = await ensureTestServer();
  if (server.environment !== 'TEST') throw new Error('Le serveur cible n’est pas en environnement TEST.');
  const current = (await listServers()).find((entry) => entry.id === server.id);
  if (!current?.agent?.online) {
    throw new Error('GMOD_ACCEPTANCE_AGENT_OFFLINE: démarrer le serveur GMod et vérifier redcore_status/redcore_test avant de créer une sanction.');
  }
  const type = String(argValue('--type', 'WARN')).toUpperCase();
  const allowed = new Set(['BAN', 'TEMPBAN', 'MUTE', 'GAG', 'JAIL', 'WARN', 'KICK', 'BLACKLIST']);
  if (!allowed.has(type)) throw new Error(`Type de sanction inconnu : ${type}`);
  const reason = `${reasonPrefix} ${type} — ${new Date().toISOString()}`;
  const body = {
    type,
    scope: 'SERVER',
    serverId: server.id,
    steamId: testSteamId,
    reason,
    applyImmediately: true,
    ...(type === 'TEMPBAN' ? { expiresInHours: 1 } : {}),
  };
  const result = await api('/sanctions', { method: 'POST', body: JSON.stringify(body) });
  console.log('GMOD_ACCEPTANCE_SEED_OK');
  console.log(`sanction=${result?.sanction?.id || 'inconnue'} type=${type} player=${maskSteamId(testSteamId)}`);
  console.log(`agents_synced=${result?.agentsSynced ?? 0} kick_command=${result?.kickCommandId || 'aucune'}`);
  console.log('Fais le geste attendu dans GMod, collecte la preuve, puis npm run gmod:cleanup avant le scénario suivant.');
}

async function verify() {
  await login();
  if (!testSteamId || !/^\d{17}$/.test(testSteamId)) {
    throw new Error('GMOD_TEST_STEAM_ID doit contenir un SteamID64 de test (17 chiffres).');
  }
  const { server } = await ensureTestServer();
  if (server.environment !== 'TEST') throw new Error('Le serveur cible n’est pas en environnement TEST.');
  const [servers, players, commands, sanctions, detections, logs] = await Promise.all([
    listServers(),
    api(`/servers/${server.id}/players`),
    api(`/servers/${server.id}/commands`),
    api(`/sanctions?steamId=${encodeURIComponent(testSteamId)}&state=active&pageSize=100`),
    api(`/anticheat/detections?steamId=${encodeURIComponent(testSteamId)}&pageSize=100`),
    api(`/servers/${server.id}/logs?limit=120`),
  ]);
  const current = servers.find((entry) => entry.id === server.id);
  if (!current) throw new Error('Serveur de recette absent de la liste.');
  const online = current.agent?.online === true;
  const active = Array.isArray(sanctions?.sanctions) ? sanctions.sanctions : [];
  const activeTest = active.filter((sanction) => String(sanction.reason || '').startsWith(reasonPrefix));
  const detectionRows = Array.isArray(detections?.detections) ? detections.detections : [];
  const logRows = Array.isArray(logs?.lines) ? logs.lines : [];
  const commandRows = Array.isArray(commands?.commands) ? commands.commands : [];
  const playerRows = Array.isArray(players?.players) ? players.players : [];

  console.log('GMOD_ACCEPTANCE_VERIFY');
  console.log(`server=${current.name} environment=${current.environment} agent_online=${online} agent_version=${current.agent?.version || 'inconnue'}`);
  console.log(`player=${maskSteamId(testSteamId)} staff=${maskSteamId(staffSteamId)} players_live=${playerRows.length}`);
  console.log(`active_sanctions_total=${active.length} active_test_prefix=${activeTest.length} [${activeTest.map((entry) => entry.type).join(', ') || 'aucune'}]`);
  console.log(`commands=${commandRows.length} done=${commandRows.filter((entry) => entry.status === 'DONE').length} failed=${commandRows.filter((entry) => entry.status === 'FAILED').length}`);
  console.log(`anticheat_detections=${detectionRows.length} rules=${[...new Set(detectionRows.map((entry) => entry.ruleKey))].join(', ') || 'aucune'}`);
  const recent = logRows
    .filter((entry) => /\[REDCORE\]|\[AC\]|Sanction|Jail|Warn|Kick/i.test(String(entry.line || '')))
    .slice(-12);
  for (const entry of recent) {
    console.log(`log ${entry.stream || 'SERVER'} ${String(entry.line || '').slice(0, 240)}`);
  }
  if (!online) {
    console.error('GMOD_ACCEPTANCE_AGENT_OFFLINE: vérifier redcore_status / redcore_test et la config du serveur de test.');
    process.exitCode = 1;
  }
}

async function cleanup() {
  await login();
  if (!testSteamId || !/^\d{17}$/.test(testSteamId)) {
    throw new Error('GMOD_TEST_STEAM_ID doit contenir un SteamID64 de test (17 chiffres).');
  }
  const { server } = await ensureTestServer();
  const payload = await api(`/sanctions?steamId=${encodeURIComponent(testSteamId)}&state=active&pageSize=100`);
  const rows = (payload?.sanctions || []).filter((sanction) => String(sanction.reason || '').startsWith(reasonPrefix));
  let revoked = 0;
  for (const sanction of rows) {
    await api(`/sanctions/${sanction.id}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Fin du scénario de recette GMod' }),
    });
    revoked += 1;
  }
  if (boolArg('--reset-risk')) {
    await api(`/anticheat/players/${encodeURIComponent(testSteamId)}/risk/reset`, { method: 'POST', body: JSON.stringify({}) });
  }
  if (boolArg('--remove-server')) {
    await api(`/servers/${server.id}`, { method: 'DELETE' });
    console.log(`GMOD_ACCEPTANCE_SERVER_REMOVED id=${server.id}`);
  }
  console.log(`GMOD_ACCEPTANCE_CLEANUP_OK revoked=${revoked} test_player=${maskSteamId(testSteamId)}`);
}

try {
  if (command === 'prepare') await prepare();
  if (command === 'seed') await seed();
  if (command === 'verify') await verify();
  if (command === 'cleanup') await cleanup();
} catch (error) {
  console.error(`GMOD_ACCEPTANCE_ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
