import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const API_PORT = 4019;
const OPENID_PORT = 4020;
const API = `http://127.0.0.1:${API_PORT}/api`;
const OPENID = `http://127.0.0.1:${OPENID_PORT}/openid/login`;
const ORIGIN = (process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
const prisma = new PrismaClient();
const stamp = Date.now().toString(36);
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`);
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

function makeClient() {
  const cookies = new Map();
  async function req(urlPath, options = {}) {
    const headers = {
      Origin: ORIGIN,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };
    if (cookies.size > 0) {
      headers.Cookie = [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
    }
    const response = await fetch(urlPath.startsWith('http') ? urlPath : `${API}${urlPath}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      redirect: 'manual',
    });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    for (const item of setCookies) {
      const pair = item.split(';')[0] ?? '';
      const index = pair.indexOf('=');
      if (index <= 0) continue;
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (!value || /max-age=0/i.test(item)) cookies.delete(name);
      else cookies.set(name, value);
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return {
      status: response.status,
      data,
      text,
      location: response.headers.get('location'),
      setCookies,
      headers: response.headers,
    };
  }
  return { req, cookies };
}

function setCookieHas(setCookies, name, pattern) {
  const line = setCookies.find((item) => item.startsWith(`${name}=`));
  return typeof line === 'string' && pattern.test(line);
}

function toApiPath(location) {
  const url = new URL(location, ORIGIN);
  return `${url.pathname.replace(/^\/api/, '')}${url.search}`;
}

function redirectPath(location) {
  const url = new URL(location, ORIGIN);
  return `${url.pathname}${url.search}`;
}

// ------------------------------------------------------- faux fournisseur OpenID

const provider = {
  identity: null,
  forceInvalid: false,
  unavailable: false,
  secret: randomBytes(24).toString('hex'),
  issued: new Map(),
};

const openidServer = http.createServer((request, response) => {
  const url = new URL(request.url || '/', `http://127.0.0.1:${OPENID_PORT}`);
  if (url.pathname !== '/openid/login') {
    response.writeHead(404, { 'Content-Type': 'text/plain' });
    response.end('not found');
    return;
  }
  if (provider.unavailable) {
    response.writeHead(503, { 'Content-Type': 'text/plain' });
    response.end('unavailable');
    return;
  }

  if (request.method === 'GET') {
    const mode = url.searchParams.get('openid.mode');
    const returnTo = url.searchParams.get('openid.return_to');
    if (
      mode !== 'checkid_setup' ||
      url.searchParams.get('openid.ns') !== 'http://specs.openid.net/auth/2.0' ||
      !returnTo ||
      !provider.identity
    ) {
      response.writeHead(400, { 'Content-Type': 'text/plain' });
      response.end('bad openid request');
      return;
    }
    const nonce = `audit-${randomBytes(12).toString('hex')}`;
    const identifier = `https://steamcommunity.com/openid/id/${provider.identity}`;
    const signedFields = [
      'op_endpoint',
      'claimed_id',
      'identity',
      'return_to',
      'response_nonce',
      'assoc_handle',
    ];
    const fields = {
      'openid.ns': 'http://specs.openid.net/auth/2.0',
      'openid.mode': 'id_res',
      'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
      'openid.claimed_id': identifier,
      'openid.identity': identifier,
      'openid.return_to': returnTo,
      'openid.response_nonce': nonce,
      'openid.assoc_handle': 'audit-handle',
      'openid.signed': signedFields.join(','),
    };
    fields['openid.sig'] = createHmac('sha256', provider.secret)
      .update(signedFields.map((field) => `${field}:${fields[`openid.${field}`]}`).join('\n'))
      .digest('base64');
    provider.issued.set(nonce, new Map(Object.entries(fields)));

    const redirect = new URL(returnTo);
    for (const [key, value] of Object.entries(fields)) redirect.searchParams.set(key, value);
    response.writeHead(302, { Location: redirect.toString() });
    response.end();
    return;
  }

  if (request.method === 'POST') {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > 64_000) {
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      const body = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const mode = body.get('openid.mode');
      const nonce = body.get('openid.response_nonce') ?? '';
      const record = provider.issued.get(nonce);
      let valid = mode === 'check_authentication' && Boolean(record) && !provider.forceInvalid;
      if (valid && record) {
        for (const [key, value] of record) {
          if (key === 'openid.mode') continue;
          if (body.get(key) !== value) valid = false;
        }
        const signed = (record.get('openid.signed') ?? '').split(',');
        const expected = createHmac('sha256', provider.secret)
          .update(signed.map((field) => `${field}:${record.get(`openid.${field}`)}`).join('\n'))
          .digest('base64');
        if (body.get('openid.sig') !== expected) valid = false;
      }
      response.writeHead(200, { 'Content-Type': 'text/plain' });
      response.end(`ns:http://specs.openid.net/auth/2.0\nis_valid:${valid ? 'true' : 'false'}\n`);
    });
    return;
  }

  response.writeHead(405, { 'Content-Type': 'text/plain' });
  response.end('method not allowed');
});

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });
}

async function waitForApi(child, logs) {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`API de test arrêtée prématurément (code ${child.exitCode}). ${logs.join('').slice(-600)}`);
    }
    try {
      const response = await fetch(`${API}/health`, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch {
      // pas encore prête
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`API de test indisponible après 25 s. ${logs.join('').slice(-600)}`);
}

async function startPlayerLogin(client, returnTo = '/compte') {
  const query = `returnTo=${encodeURIComponent(returnTo)}`;
  const start = await client.req(`/player-auth/steam/login?${query}`);
  if (start.status !== 302 || !start.location) return { start };
  const providerResponse = await fetch(start.location, { redirect: 'manual' });
  const callbackLocation = providerResponse.headers.get('location');
  if (providerResponse.status !== 302 || !callbackLocation) {
    return { start, providerResponse };
  }
  const callback = await client.req(toApiPath(callbackLocation));
  return { start, providerResponse, callback, callbackLocation };
}

// ---------------------------------------------------------------------- données

const STEAM_BASE = 76561197960265728n;
const offset = 3_100_000_000 + (Date.now() % 100_000_000);
const sidNew = (STEAM_BASE + BigInt(offset)).toString();
const sidExisting = (STEAM_BASE + BigInt(offset + 1)).toString();
const sidOther = (STEAM_BASE + BigInt(offset + 2)).toString();
const sidConcurrent = (STEAM_BASE + BigInt(offset + 3)).toString();
const sidBeyond = (STEAM_BASE + BigInt(offset + 4)).toString();
const sid32New = BigInt(offset).toString();
const sid32Existing = BigInt(offset + 1).toString();
const sid32Concurrent = BigInt(offset + 3).toString();

let playerId = null;
let existingPlayerId = null;
let sanctionActiveId = null;
let sanctionRevokedId = null;
let sanctionForeignId = null;
let appealPendingId = null;
let appealAcceptedId = null;
let appealForeignId = null;
const createdAccountIds = new Set();
let padSteamIds = [];
const owner = makeClient();
let apiChild = null;

async function completeProviderFlow(client, identity, returnTo = '/compte') {
  provider.identity = identity;
  return startPlayerLogin(client, returnTo);
}

try {
  await listen(openidServer, OPENID_PORT);
  const apiLogs = [];
  apiChild = spawn(process.execPath, ['apps/api/dist/main.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      API_PORT: String(API_PORT),
      API_HOST: '127.0.0.1',
      STEAM_OPENID_ENDPOINT: OPENID,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiChild.stdout.on('data', (chunk) => {
    if (apiLogs.join('').length < 3000) apiLogs.push(chunk.toString());
  });
  apiChild.stderr.on('data', (chunk) => {
    if (apiLogs.join('').length < 3000) apiLogs.push(chunk.toString());
  });
  await waitForApi(apiChild, apiLogs);

  // --- 0. Accès public / garde de session ---
  const anonymous = makeClient();
  const meAnon = await anonymous.req('/player-auth/me');
  check(
    'espace joueur refuse sans session (401 PLAYER_SESSION_REQUIRED)',
    meAnon.status === 401 && meAnon.data?.code === 'PLAYER_SESSION_REQUIRED',
    `HTTP ${meAnon.status} ${meAnon.data?.code ?? ''}`,
  );
  const logoutAnon = await anonymous.req('/player-auth/logout', { method: 'POST' });
  check(
    'déconnexion joueur refusée sans session (401)',
    logoutAnon.status === 401,
    `HTTP ${logoutAnon.status}`,
  );

  const openapi = await (await fetch(`${API}/openapi.json`)).json().catch(() => null);
  check(
    'OpenAPI expose les routes joueur',
    Boolean(openapi?.paths?.['/api/player-auth/steam/login']) &&
      Boolean(openapi?.paths?.['/api/player-auth/steam/callback']) &&
      Boolean(openapi?.paths?.['/api/player-auth/me']) &&
      Boolean(openapi?.paths?.['/api/player-auth/logout']),
  );

  // --- 1. Jeu de données isolé ---
  const playerName = `Audit Joueur Steam ${stamp}`;
  const player = await prisma.player.create({
    data: {
      steamId: sidNew,
      name: playerName,
      totalPlaytimeSec: 4500,
      firstSeenAt: new Date('2026-11-01T10:00:00.000Z'),
      lastSeenAt: new Date('2026-12-15T18:30:00.000Z'),
    },
  });
  playerId = player.id;
  const now = Date.now();
  const activeSanction = await prisma.sanction.create({
    data: {
      type: 'TEMPBAN',
      scope: 'NETWORK',
      steamId: sidNew,
      reason: 'Audit sanction active',
      evidence: 'PREUVE-SECRETE-AUDIT',
      createdByLabel: 'Staff Audit',
      expiresAt: new Date(now + 86_400_000),
    },
  });
  sanctionActiveId = activeSanction.id;
  const revokedSanction = await prisma.sanction.create({
    data: {
      type: 'MUTE',
      scope: 'SERVER',
      steamId: sidNew,
      reason: 'Audit sanction levée',
      evidence: 'PREUVE-SECRETE-AUDIT-2',
      createdByLabel: 'Staff Audit',
      revokedAt: new Date(now - 3_600_000),
      revokedByLabel: 'Staff Audit',
      revokedReason: 'Levée audit',
    },
  });
  sanctionRevokedId = revokedSanction.id;
  const foreignSanction = await prisma.sanction.create({
    data: {
      type: 'BAN',
      scope: 'NETWORK',
      steamId: sidOther,
      reason: 'Audit autre joueur',
      createdByLabel: 'Staff Audit',
    },
  });
  sanctionForeignId = foreignSanction.id;
  const pendingAppeal = await prisma.sanctionAppeal.create({
    data: {
      steamId: sidNew,
      message: 'Audit appel en attente',
      status: 'PENDING',
      sanctionId: activeSanction.id,
    },
  });
  appealPendingId = pendingAppeal.id;
  const acceptedAppeal = await prisma.sanctionAppeal.create({
    data: {
      steamId: sidNew,
      message: 'Audit appel accepté',
      status: 'ACCEPTED',
      sanctionId: activeSanction.id,
      reviewNote: 'Audit réponse équipe',
      reviewedByLabel: 'Staff Secret Audit',
      reviewedAt: new Date(now - 1_800_000),
    },
  });
  appealAcceptedId = acceptedAppeal.id;
  const foreignAppeal = await prisma.sanctionAppeal.create({
    data: {
      steamId: sidOther,
      message: 'Audit appel autre joueur',
      status: 'PENDING',
    },
  });
  appealForeignId = foreignAppeal.id;

  // --- 2. Démarrage OpenID ---
  const client = makeClient();
  provider.identity = sidNew;
  const start = await client.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const startUrl = start.location ? new URL(start.location) : null;
  const startReturnTo = startUrl?.searchParams.get('openid.return_to') ?? '';
  check(
    'connexion Steam redirige vers le fournisseur OpenID avec les bons paramètres',
    start.status === 302 &&
      startUrl?.origin + startUrl?.pathname === OPENID &&
      startUrl?.searchParams.get('openid.ns') === 'http://specs.openid.net/auth/2.0' &&
      startUrl?.searchParams.get('openid.mode') === 'checkid_setup' &&
      startUrl?.searchParams.get('openid.realm') === ORIGIN &&
      startUrl?.searchParams.get('openid.identity') ===
        'http://specs.openid.net/auth/2.0/identifier_select' &&
      startUrl?.searchParams.get('openid.claimed_id') ===
        'http://specs.openid.net/auth/2.0/identifier_select' &&
      startReturnTo.startsWith(`${ORIGIN}/api/player-auth/steam/callback?state=`),
    `HTTP ${start.status}`,
  );
  check(
    'cookie d’état OpenID httpOnly, SameSite=Lax et limité au chemin callback',
    setCookieHas(start.setCookies, 'rc_psteam', /HttpOnly/i) &&
      setCookieHas(start.setCookies, 'rc_psteam', /SameSite=Lax/i) &&
      setCookieHas(start.setCookies, 'rc_psteam', /Path=\/api\/player-auth\/steam/i),
  );

  // --- 3. Callback sans cookie d'état puis état falsifié ---
  const noStateClient = makeClient();
  const noState = await noStateClient.req(
    `/player-auth/steam/callback?state=invente&openid.mode=id_res`,
  );
  check(
    'callback sans cookie d’état refusé (invalid_state)',
    noState.status === 302 &&
      redirectPath(noState.location) === '/compte?steam_error=invalid_state' &&
      !noStateClient.cookies.has('rc_ps'),
    `HTTP ${noState.status} ${noState.location ?? ''}`,
  );

  const mismatchClient = makeClient();
  provider.identity = sidNew;
  const mismatchStart = await mismatchClient.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const mismatchReturnTo = new URL(mismatchStart.location).searchParams.get('openid.return_to');
  const mismatchState = new URL(mismatchReturnTo).searchParams.get('state');
  const mismatch = await mismatchClient.req(
    `/player-auth/steam/callback?state=${encodeURIComponent(`${mismatchState}x`)}&openid.mode=id_res`,
  );
  check(
    'callback avec état différent du cookie refusé (invalid_state)',
    mismatch.status === 302 &&
      redirectPath(mismatch.location) === '/compte?steam_error=invalid_state' &&
      !mismatchClient.cookies.has('rc_ps') &&
      !mismatchClient.cookies.has('rc_psteam'),
    `HTTP ${mismatch.status}`,
  );

  // --- 4. Parcours nominal : provisionnement + session + données ---
  const flow = await completeProviderFlow(client, sidNew);
  check(
    'callback OpenID valide crée la session et redirige vers /compte',
    flow.start.status === 302 &&
      flow.providerResponse?.status === 302 &&
      flow.callback?.status === 302 &&
      flow.callback?.location === `${ORIGIN}/compte` &&
      client.cookies.has('rc_ps') &&
      !client.cookies.has('rc_psteam'),
    `HTTP ${flow.callback?.status} ${flow.callback?.location ?? ''}`,
  );
  check(
    'cookie de session joueur httpOnly, SameSite=Lax et chemin /api/player-auth',
    setCookieHas(flow.callback?.setCookies ?? [], 'rc_ps', /HttpOnly/i) &&
      setCookieHas(flow.callback?.setCookies ?? [], 'rc_ps', /SameSite=Lax/i) &&
      setCookieHas(flow.callback?.setCookies ?? [], 'rc_ps', /Path=\/api\/player-auth/i),
  );

  const provisioned = await prisma.steamAccount.findUnique({
    where: { steamId: sidNew },
    include: { authSessions: true },
  });
  if (provisioned) createdAccountIds.add(provisioned.id);
  const rawPlayerCookie = client.cookies.get('rc_ps') ?? '';
  const [cookieSessionId, cookieSecret] = rawPlayerCookie.split('.');
  const cookieSession = provisioned?.authSessions.find((session) => session.id === cookieSessionId);
  check(
    'compte inconnu provisionné automatiquement au statut Actif',
    Boolean(provisioned) &&
      provisioned?.status === 'ACTIVE' &&
      provisioned?.displayName === playerName &&
      provisioned?.createdByLabel === 'Connexion Steam OpenID' &&
      provisioned?.notes === null &&
      provisioned?.steamId32 === sid32New &&
      Boolean(provisioned?.lastLoginAt),
    provisioned ? `statut ${provisioned.status}` : 'compte absent',
  );
  check(
    'session joueur stockée hachée (SHA-256) et liée au compte Steam',
    Boolean(cookieSession) &&
      Boolean(cookieSecret) &&
      cookieSession?.tokenHash === digest(cookieSecret ?? '') &&
      /^[0-9a-f]{64}$/.test(cookieSession?.tokenHash ?? '') &&
      cookieSession?.tokenHash !== cookieSecret,
  );

  const me = await client.req('/player-auth/me');
  const space = me.data;
  const serializedSpace = JSON.stringify(space ?? {});
  const ownSanctionIds = new Set(space?.sanctions?.map((item) => item.id) ?? []);
  check(
    'espace joueur expose le compte, le dossier de jeu et les statistiques',
    me.status === 200 &&
      space?.account?.status === 'ACTIVE' &&
      space?.account?.statusLabel === 'Actif' &&
      space?.account?.profileUrl === `https://steamcommunity.com/profiles/${sidNew}` &&
      typeof space?.account?.lastLoginAt === 'string' &&
      space?.gameProfile?.name === playerName &&
      space?.gameProfile?.totalPlaytimeSec === 4500 &&
      space?.stats?.activeSanctions === 1 &&
      space?.stats?.totalSanctions === 2 &&
      space?.stats?.pendingAppeals === 1 &&
      space?.stats?.totalAppeals === 2,
    `HTTP ${me.status} ${me.data?.code ?? ''}`,
  );
  check(
    'espace joueur expose les sanctions du joueur avec libellés et statut actif',
    Array.isArray(space?.sanctions) &&
      space.sanctions.length === 2 &&
      space.sanctions.every((item) => typeof item.typeLabel === 'string' && typeof item.scopeLabel === 'string') &&
      ownSanctionIds.has(sanctionActiveId) &&
      ownSanctionIds.has(sanctionRevokedId) &&
      space.sanctions.find((item) => item.id === sanctionActiveId)?.active === true &&
      space.sanctions.find((item) => item.id === sanctionRevokedId)?.active === false &&
      space.sanctions.find((item) => item.id === sanctionRevokedId)?.revokedReason === 'Levée audit',
  );
  check(
    'espace joueur expose les appels du joueur et la réponse de l’équipe',
    Array.isArray(space?.appeals) &&
      space.appeals.length === 2 &&
      space.appeals.find((item) => item.id === appealPendingId)?.statusLabel === 'En attente' &&
      space.appeals.find((item) => item.id === appealPendingId)?.sanction?.id === sanctionActiveId &&
      space.appeals.find((item) => item.id === appealAcceptedId)?.statusLabel === 'Acceptée' &&
      space.appeals.find((item) => item.id === appealAcceptedId)?.reviewNote === 'Audit réponse équipe',
  );

  // --- 5. Lien avec les comptes Steam et non-divulgation ---
  const ownerLogin = await owner.req('/auth/login', {
    method: 'POST',
    body: { email: process.env.OWNER_EMAIL, password: process.env.OWNER_PASSWORD },
  });
  check('login staff sur l’API de test', ownerLogin.status === 200 || ownerLogin.status === 201, `HTTP ${ownerLogin.status}`);
  const internalNote = 'NOTE-INTERNE-SECRETE-AUDIT';
  const registry = await owner.req(`/steam-accounts?q=${encodeURIComponent(playerName)}`);
  const registryAccount = (registry.data?.accounts ?? []).find((item) => item.steamId === sidNew);
  check(
    'le registre staff voit le compte connecté via OpenID avec lastLoginAt',
    registry.status === 200 &&
      Boolean(registryAccount) &&
      registryAccount?.createdByLabel === 'Connexion Steam OpenID' &&
      typeof registryAccount?.lastLoginAt === 'string' &&
      registryAccount?.linkedPlayer?.name === playerName,
    `HTTP ${registry.status}`,
  );
  let patchNote = null;
  if (registryAccount?.id) {
    patchNote = await owner.req(`/steam-accounts/${registryAccount.id}`, {
      method: 'PATCH',
      body: { notes: internalNote },
    });
  }
  const meAfterNote = await client.req('/player-auth/me');
  const spaceAfterNote = meAfterNote.data;
  const serializedAfterNote = JSON.stringify(spaceAfterNote ?? {});
  check(
    'le staff peut annoter le compte sans modifier le pseudo ni la session joueur',
    patchNote?.status === 200 &&
      patchNote?.data?.account?.notes === internalNote &&
      patchNote?.data?.account?.displayName === playerName &&
      meAfterNote.status === 200 &&
      spaceAfterNote?.account?.displayName === playerName,
    `HTTP ${patchNote?.status} / ${meAfterNote.status}`,
  );
  check(
    'aucune note interne, preuve, identité staff ou donnée d’un autre joueur exposée',
    !serializedSpace.includes('PREUVE-SECRETE-AUDIT') &&
      !serializedSpace.includes('Staff Secret Audit') &&
      !serializedSpace.includes('Audit autre joueur') &&
      !serializedSpace.includes('Audit appel autre joueur') &&
      !serializedSpace.includes(sidOther) &&
      !serializedAfterNote.includes(internalNote) &&
      !('notes' in (spaceAfterNote?.account ?? {})) &&
      !('createdByLabel' in (spaceAfterNote?.account ?? {})) &&
      (spaceAfterNote?.sanctions ?? []).every(
        (item) => !('evidence' in item) && !('createdByLabel' in item) && !('ip' in item),
      ) &&
      (spaceAfterNote?.appeals ?? []).every(
        (item) => !('reviewedByLabel' in item) && !('steamId' in item),
      ),
    'fuite détectée',
  );
  check(
    'les espaces staff et joueur restent cloisonnés (cookies distincts)',
    (await client.req('/steam-accounts')).status === 401 &&
      (await owner.req('/player-auth/me')).status === 401,
  );
  const tampered = makeClient();
  tampered.cookies.set('rc_ps', `${cookieSessionId}.${'A'.repeat(43)}`);
  const tamperedMe = await tampered.req('/player-auth/me');
  check(
    'cookie joueur falsifié refusé et effacé',
    tamperedMe.status === 401 && !tampered.cookies.has('rc_ps'),
    `HTTP ${tamperedMe.status}`,
  );

  // --- 6. Déconnexion ---
  const logout = await client.req('/player-auth/logout', { method: 'POST' });
  const afterLogout = await client.req('/player-auth/me');
  const revokedSession = await prisma.playerAuthSession.findUnique({ where: { id: cookieSessionId } });
  check(
    'déconnexion joueur révoque la session et efface le cookie',
    logout.status === 200 &&
      logout.data?.success === true &&
      !client.cookies.has('rc_ps') &&
      afterLogout.status === 401 &&
      Boolean(revokedSession?.revokedAt),
    `HTTP ${logout.status}/${afterLogout.status}`,
  );

  // --- 7. Retour interne sécurisé (open redirect) ---
  const redirectClient = makeClient();
  const evilFlow = await completeProviderFlow(redirectClient, sidNew, 'https://evil.example/phish');
  check(
    'returnTo externe ignoré : redirection finale limitée à l’origine du site',
    evilFlow.start.status === 302 &&
      evilFlow.callback?.status === 302 &&
      evilFlow.callback?.location === `${ORIGIN}/compte`,
    `HTTP ${evilFlow.callback?.status} ${evilFlow.callback?.location ?? ''}`,
  );
  await redirectClient.req('/player-auth/logout', { method: 'POST' });

  // --- 7 bis. Concurrence, expiration, cascade et plafond du provisionnement ---
  const concurrentA = makeClient();
  const concurrentB = makeClient();
  provider.identity = sidConcurrent;
  const concurrentStartA = await concurrentA.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const concurrentStartB = await concurrentB.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const [concurrentProviderA, concurrentProviderB] = await Promise.all([
    concurrentStartA.location ? fetch(concurrentStartA.location, { redirect: 'manual' }) : null,
    concurrentStartB.location ? fetch(concurrentStartB.location, { redirect: 'manual' }) : null,
  ]);
  const concurrentLocationA = concurrentProviderA?.headers.get('location');
  const concurrentLocationB = concurrentProviderB?.headers.get('location');
  const concurrentCallbacks =
    concurrentLocationA && concurrentLocationB
      ? await Promise.all([
          concurrentA.req(toApiPath(concurrentLocationA)),
          concurrentB.req(toApiPath(concurrentLocationB)),
        ])
      : [null, null];
  const [concurrentCallbackA, concurrentCallbackB] = concurrentCallbacks;
  const concurrentAccount = await prisma.steamAccount.findUnique({
    where: { steamId: sidConcurrent },
    include: { authSessions: true },
  });
  if (concurrentAccount) createdAccountIds.add(concurrentAccount.id);
  const concurrentAccountCount = await prisma.steamAccount.count({
    where: { steamId: sidConcurrent },
  });
  check(
    'premières connexions concurrentes : un seul compte provisionné et deux sessions actives',
    concurrentStartA.status === 302 &&
      concurrentStartB.status === 302 &&
      concurrentCallbackA?.status === 302 &&
      concurrentCallbackB?.status === 302 &&
      concurrentCallbackA?.location === `${ORIGIN}/compte` &&
      concurrentCallbackB?.location === `${ORIGIN}/compte` &&
      concurrentA.cookies.has('rc_ps') &&
      concurrentB.cookies.has('rc_ps') &&
      concurrentAccountCount === 1 &&
      concurrentAccount?.displayName === `Joueur Steam ${sid32Concurrent}` &&
      concurrentAccount?.createdByLabel === 'Connexion Steam OpenID' &&
      concurrentAccount?.authSessions.filter((session) => !session.revokedAt).length === 2,
    `HTTP ${concurrentCallbackA?.status ?? '-'}/${concurrentCallbackB?.status ?? '-'}, comptes ${concurrentAccountCount}, redirections ${concurrentCallbackA?.location ?? '-'} | ${concurrentCallbackB?.location ?? '-'}, cookies ${concurrentA.cookies.has('rc_ps')}/${concurrentB.cookies.has('rc_ps')}, sessions actives ${concurrentAccount?.authSessions.filter((session) => !session.revokedAt).length ?? '-'}, pseudo ${concurrentAccount?.displayName ?? '-'}`,
  );

  const concurrentSessionAId = (concurrentA.cookies.get('rc_ps') ?? '').split('.')[0];
  let expiredUpdateCount = 0;
  if (concurrentSessionAId) {
    try {
      await prisma.playerAuthSession.update({
        where: { id: concurrentSessionAId },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expiredUpdateCount = 1;
    } catch {
      // session absente
    }
  }
  const expiredMe = await concurrentA.req('/player-auth/me');
  check(
    'session joueur expirée refusée (PLAYER_SESSION_EXPIRED) et cookie effacé',
    expiredUpdateCount === 1 &&
      expiredMe.status === 401 &&
      expiredMe.data?.code === 'PLAYER_SESSION_EXPIRED' &&
      !concurrentA.cookies.has('rc_ps'),
    `HTTP ${expiredMe.status} ${expiredMe.data?.code ?? ''}`,
  );

  let cascadeChecked = false;
  let cascadeMe = null;
  let remainingSessions = -1;
  if (concurrentAccount) {
    await prisma.steamAccount.delete({ where: { id: concurrentAccount.id } });
    remainingSessions = await prisma.playerAuthSession.count({
      where: { steamAccountId: concurrentAccount.id },
    });
    cascadeMe = await concurrentB.req('/player-auth/me');
    cascadeChecked = true;
  }
  check(
    'suppression du compte Steam : sessions joueur supprimées en cascade et cookie refusé',
    cascadeChecked &&
      remainingSessions === 0 &&
      cascadeMe?.status === 401 &&
      !concurrentB.cookies.has('rc_ps'),
    `sessions restantes ${remainingSessions}, HTTP ${cascadeMe?.status ?? '-'}`,
  );

  const beyondClient = makeClient();
  const accountCountBeforePad = await prisma.steamAccount.count();
  const padCount = Math.max(0, 500 - accountCountBeforePad);
  const padBase = 3_900_000_000 + (Date.now() % 50_000_000);
  const padRows = [];
  for (let index = 0; index < padCount; index += 1) {
    const accountId = padBase + index;
    const steamId = (STEAM_BASE + BigInt(accountId)).toString();
    padSteamIds.push(steamId);
    padRows.push({
      steamId,
      steamId32: String(accountId),
      displayName: `Audit Capacite ${stamp} ${index}`,
      status: 'ACTIVE',
      createdByLabel: 'Audit capacite',
    });
  }
  if (padRows.length > 0) await prisma.steamAccount.createMany({ data: padRows });
  const countBeforeBeyondLogin = await prisma.steamAccount.count();
  const beyondFlow = await completeProviderFlow(beyondClient, sidBeyond);
  const beyondAccount = await prisma.steamAccount.findUnique({ where: { steamId: sidBeyond } });
  if (beyondAccount) createdAccountIds.add(beyondAccount.id);
  const beyondCount = await prisma.steamAccount.count();
  check(
    'au-delà de 500 comptes existants : connexion d’un nouveau compte acceptée (aucun plafond)',
    countBeforeBeyondLogin >= 500 &&
      beyondFlow.callback?.status === 302 &&
      beyondFlow.callback?.location === `${ORIGIN}/compte` &&
      beyondClient.cookies.has('rc_ps') &&
      beyondAccount?.status === 'ACTIVE' &&
      beyondCount === countBeforeBeyondLogin + 1,
    `comptes ${countBeforeBeyondLogin}->${beyondCount}, HTTP ${beyondFlow.callback?.status ?? '-'} ${beyondFlow.callback?.location ?? ''}, cookie ${beyondClient.cookies.has('rc_ps')}`,
  );
  if (padSteamIds.length > 0) {
    await prisma.steamAccount.deleteMany({ where: { steamId: { in: padSteamIds } } });
    padSteamIds = [];
  }

  // --- 8. Compte issu du dossier joueur : pseudo synchronisé, statut et notes conservés ---
  const existingName = `Audit Existant ${stamp}`;
  const existingOldName = `Ancien Pseudo ${stamp}`;
  const existingNote = 'Note existante audit';
  const existingPlayer = await prisma.player.create({
    data: { steamId: sidExisting, steamId32: sid32Existing, name: existingName },
  });
  existingPlayerId = existingPlayer.id;
  const created = await prisma.steamAccount.create({
    data: {
      steamId: sidExisting,
      steamId32: sid32Existing,
      displayName: existingOldName,
      status: 'ACTIVE',
      notes: existingNote,
      createdByLabel: 'Dossier joueur',
    },
  });
  const existingId = created.id;
  createdAccountIds.add(existingId);
  const existingAccountBefore = created;
  const existingClient = makeClient();
  const existingFlow = await completeProviderFlow(existingClient, sidExisting);
  const existingAccountAfter = await prisma.steamAccount.findUnique({
    where: { id: existingId },
    include: { authSessions: true },
  });
  check(
    'connexion d’un compte issu du dossier joueur : même compte, pseudo synchronisé et notes conservées',
    existingFlow.callback?.status === 302 &&
      existingFlow.callback?.location === `${ORIGIN}/compte` &&
      existingAccountAfter?.id === existingAccountBefore?.id &&
      existingAccountAfter?.displayName === existingName &&
      existingAccountAfter?.notes === existingNote &&
      existingAccountAfter?.status === 'ACTIVE' &&
      existingAccountAfter?.createdByLabel === 'Dossier joueur' &&
      existingAccountAfter?.lastLoginAt instanceof Date &&
      existingAccountAfter.lastLoginAt.getTime() > (existingAccountBefore?.updatedAt?.getTime() ?? 0) - 1000 &&
      existingAccountAfter?.authSessions.filter((session) => !session.revokedAt).length === 1,
    `HTTP ${existingFlow.callback?.status ?? '-'} ${existingFlow.callback?.location ?? ''}`,
  );

  // --- 9. Blocage Suspendu / Désactivé et révocation immédiate ---
  const lastLoginBeforeBlock = existingAccountAfter?.lastLoginAt?.getTime() ?? 0;
  if (existingId) {
    await owner.req(`/steam-accounts/${existingId}`, {
      method: 'PATCH',
      body: { status: 'SUSPENDED' },
    });
  }
  const activeAfterSuspend = existingId
    ? await prisma.playerAuthSession.count({
        where: { steamAccountId: existingId, revokedAt: null },
      })
    : -1;
  const meSuspended = await existingClient.req('/player-auth/me');
  check(
    'passage Suspendu par le staff : session joueur révoquée et accès bloqué (STEAM_ACCOUNT_SUSPENDED)',
    activeAfterSuspend === 0 &&
      meSuspended.status === 401 &&
      meSuspended.data?.code === 'STEAM_ACCOUNT_SUSPENDED' &&
      !existingClient.cookies.has('rc_ps'),
    `HTTP ${meSuspended.status} ${meSuspended.data?.code ?? ''}`,
  );
  const blockedClient = makeClient();
  const blockedFlow = await completeProviderFlow(blockedClient, sidExisting);
  const lastLoginAfterBlocked = existingId
    ? (await prisma.steamAccount.findUnique({ where: { id: existingId } }))?.lastLoginAt?.getTime() ?? 0
    : -1;
  check(
    'connexion bloquée pour un compte Suspendu (account_suspended, aucune session)',
    blockedFlow.callback?.status === 302 &&
      redirectPath(blockedFlow.callback?.location ?? '') === '/compte?steam_error=account_suspended' &&
      !blockedClient.cookies.has('rc_ps') &&
      lastLoginAfterBlocked === lastLoginBeforeBlock,
    `HTTP ${blockedFlow.callback?.status} ${blockedFlow.callback?.location ?? ''}`,
  );

  if (existingId) {
    await owner.req(`/steam-accounts/${existingId}`, {
      method: 'PATCH',
      body: { status: 'DISABLED' },
    });
  }
  const disabledClient = makeClient();
  const disabledFlow = await completeProviderFlow(disabledClient, sidExisting);
  check(
    'connexion bloquée pour un compte Désactivé (account_disabled, aucune session)',
    disabledFlow.callback?.status === 302 &&
      redirectPath(disabledFlow.callback?.location ?? '') === '/compte?steam_error=account_disabled' &&
      !disabledClient.cookies.has('rc_ps'),
    `HTTP ${disabledFlow.callback?.status} ${disabledFlow.callback?.location ?? ''}`,
  );

  const blockedAudit = await owner.req('/audit?action=player.login.blocked&limit=50');
  const blockedEntries = (blockedAudit.data?.entries ?? []).filter((entry) => entry.targetId === existingId);
  const hasSuspendedAudit = blockedEntries.some((entry) => entry.metadata?.status === 'SUSPENDED');
  const hasDisabledAudit = blockedEntries.some((entry) => entry.metadata?.status === 'DISABLED');
  check(
    'blocages audités (player.login.blocked) pour Suspendu et Désactivé, sans SteamID64 complet',
    blockedAudit.status === 200 &&
      hasSuspendedAudit &&
      hasDisabledAudit &&
      blockedEntries.every(
        (entry) => entry.metadata?.steamId32 === sid32Existing && entry.metadata?.steamId === undefined,
      ) &&
      !JSON.stringify(blockedEntries).includes(sidExisting),
    `audit de blocage incomplet (HTTP ${blockedAudit.status}, ${blockedEntries.length} entrée(s))`,
  );

  if (existingId) {
    await owner.req(`/steam-accounts/${existingId}`, { method: 'PATCH', body: { status: 'ACTIVE' } });
  }

  // --- 10. Assertions invalides / fournisseur en panne / annulation ---
  const forgedClient = makeClient();
  provider.identity = sidNew;
  const forgedStart = await forgedClient.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const forgedProvider = await fetch(forgedStart.location, { redirect: 'manual' });
  const forgedRedirect = new URL(forgedProvider.headers.get('location'));
  forgedRedirect.searchParams.set('openid.assoc_handle', 'handle-falsifie');
  const forgedCallback = await forgedClient.req(toApiPath(forgedRedirect.toString()));
  check(
    'assertion falsifiée rejetée par check_authentication (verification_failed)',
    forgedCallback.status === 302 &&
      redirectPath(forgedCallback.location) === '/compte?steam_error=verification_failed' &&
      !forgedClient.cookies.has('rc_ps'),
    `HTTP ${forgedCallback.status}`,
  );

  const invalidProviderClient = makeClient();
  provider.identity = sidNew;
  const invalidStart = await invalidProviderClient.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const invalidProvider = await fetch(invalidStart.location, { redirect: 'manual' });
  const invalidCallbackLocation = invalidProvider.headers.get('location');
  provider.forceInvalid = true;
  const invalidCallback = await invalidProviderClient.req(toApiPath(invalidCallbackLocation));
  provider.forceInvalid = false;
  check(
    'réponse is_valid:false de Steam rejetée (verification_failed)',
    invalidCallback.status === 302 &&
      redirectPath(invalidCallback.location) === '/compte?steam_error=verification_failed' &&
      !invalidProviderClient.cookies.has('rc_ps'),
    `HTTP ${invalidCallback.status}`,
  );

  const downClient = makeClient();
  const downStart = await downClient.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const downUrl = new URL(downStart.location);
  const downReturnTo = downUrl.searchParams.get('openid.return_to') ?? '';
  const downState = new URL(downReturnTo).searchParams.get('state') ?? '';
  const downIdentity = `https://steamcommunity.com/openid/id/${sidNew}`;
  const downParams = new URLSearchParams({
    state: downState,
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'id_res',
    'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
    'openid.claimed_id': downIdentity,
    'openid.identity': downIdentity,
    'openid.return_to': downReturnTo,
    'openid.response_nonce': 'audit-nonce-provider-down',
    'openid.signed': 'op_endpoint,claimed_id,identity,return_to,response_nonce',
  });
  provider.unavailable = true;
  const downCallback = await downClient.req(
    `/player-auth/steam/callback?${downParams.toString()}`,
  );
  provider.unavailable = false;
  check(
    'Steam indisponible : erreur explicite steam_unavailable sans session',
    downCallback.status === 302 &&
      redirectPath(downCallback.location) === '/compte?steam_error=steam_unavailable' &&
      !downClient.cookies.has('rc_ps'),
    `HTTP ${downCallback.status}`,
  );

  const cancelClient = makeClient();
  provider.identity = sidNew;
  const cancelStart = await cancelClient.req('/player-auth/steam/login?returnTo=%2Fcompte');
  const cancelReturnTo = new URL(cancelStart.location).searchParams.get('openid.return_to');
  const cancelState = new URL(cancelReturnTo).searchParams.get('state');
  const cancelCallback = await cancelClient.req(
    `/player-auth/steam/callback?state=${encodeURIComponent(cancelState)}&openid.mode=cancel`,
  );
  check(
    'annulation Steam gérée (cancelled) sans création de session',
    cancelCallback.status === 302 &&
      redirectPath(cancelCallback.location) === '/compte?steam_error=cancelled' &&
      !cancelClient.cookies.has('rc_ps'),
    `HTTP ${cancelCallback.status}`,
  );

  // --- 11. Audit de connexion sans SteamID64 complet ---
  const loginAudit = await owner.req('/audit?action=player.login&limit=50');
  const loginEntries = (loginAudit.data?.entries ?? []).filter((entry) => entry.targetId === provisioned?.id);
  const provisionedEntry = loginEntries.find((entry) => entry.metadata?.provisioned === true);
  check(
    'connexions joueur auditées (player.login) avec provisionnement et sans SteamID64 complet',
    loginAudit.status === 200 &&
      Boolean(provisionedEntry) &&
      loginEntries.every(
        (entry) => entry.metadata?.steamId32 === sid32New && entry.metadata?.steamId === undefined,
      ) &&
      !JSON.stringify(loginEntries).includes(sidNew),
    `audit de connexion incomplet (HTTP ${loginAudit.status}, ${loginEntries.length} entrée(s))`,
  );
} catch (error) {
  check('exécution du scénario complet', false, error instanceof Error ? error.message : String(error));
} finally {
  try {
    if (appealPendingId || appealAcceptedId || appealForeignId) {
      await prisma.sanctionAppeal.deleteMany({
        where: { id: { in: [appealPendingId, appealAcceptedId, appealForeignId].filter(Boolean) } },
      });
    }
    if (sanctionActiveId || sanctionRevokedId || sanctionForeignId) {
      await prisma.sanction.deleteMany({
        where: { id: { in: [sanctionActiveId, sanctionRevokedId, sanctionForeignId].filter(Boolean) } },
      });
    }
    if (padSteamIds.length > 0) {
      await prisma.steamAccount.deleteMany({ where: { steamId: { in: padSteamIds } } });
    }
    if (createdAccountIds.size > 0) {
      await prisma.steamAccount.deleteMany({ where: { id: { in: [...createdAccountIds] } } });
    }
    if (playerId) await prisma.player.deleteMany({ where: { id: playerId } });
    if (existingPlayerId) await prisma.player.deleteMany({ where: { id: existingPlayerId } });
  } catch {
    // nettoyage best effort
  }
  await prisma.$disconnect().catch(() => undefined);
  if (apiChild && apiChild.exitCode === null) {
    apiChild.kill();
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000);
      apiChild.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  await new Promise((resolve) => openidServer.close(() => resolve()));
}

const failed = results.filter((result) => !result.ok);
console.log(`\nTOTAL ESPACE JOUEUR STEAM OPENID: ${results.length - failed.length}/${results.length} OK, ${failed.length} échec(s)`);
if (failed.length > 0) {
  console.log('ECHECS:');
  for (const failure of failed) console.log(`- ${failure.name}: ${failure.detail}`);
  process.exitCode = 1;
}
