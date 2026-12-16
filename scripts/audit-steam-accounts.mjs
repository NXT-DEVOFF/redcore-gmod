import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const API = 'http://127.0.0.1:4000/api';
const ORIGIN = process.env.APP_ORIGIN || 'http://localhost:3000';
const prisma = new PrismaClient();
const stamp = Date.now().toString(36);
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` — ${detail}`}`);
}

function makeClient() {
  let cookie = '';
  async function req(urlPath, options = {}) {
    const headers = {
      Origin: ORIGIN,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(options.headers || {}),
    };
    const response = await fetch(`${API}${urlPath}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      redirect: 'manual',
    });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length > 0) {
      const jar = new Map(cookie ? cookie.split('; ').map((item) => item.split('=')) : []);
      for (const item of setCookies) {
        const pair = item.split(';')[0];
        const index = pair.indexOf('=');
        if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1));
      }
      cookie = [...jar.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: response.status, data, text, headers: response.headers };
  }
  return { req, getCookie: () => cookie, setCookie: (value) => { cookie = value; } };
}

const BASE = 76561197960265728n;
const MAX_ACCOUNT_ID = 4294967295n;
let offset = 2_500_000_000 + (Date.now() % 100_000_000);
function steamIdFor(accountId) {
  return (BASE + BigInt(accountId)).toString();
}
function steamId32For(accountId) {
  return BigInt(accountId).toString();
}
const sidA = steamIdFor(offset);
const sidB = steamIdFor(offset + 1);
const sidLinked = steamIdFor(offset + 2);
const sidConcurrent = steamIdFor(offset + 3);
const sidManage = steamIdFor(offset + 4);
const sidCap = steamIdFor(offset + 5);
const sidCap2 = steamIdFor(offset + 6);
const sidCap3 = steamIdFor(offset + 7);
const sid32A = steamId32For(offset);
const sid32B = steamId32For(offset + 1);
const sid32Linked = steamId32For(offset + 2);

async function loginClient(client, email, password) {
  const r = await client.req('/auth/login', { method: 'POST', body: { email, password } });
  return r.status === 200 || r.status === 201;
}

const createdAccountIds = new Set();
const createdRoleIds = [];
const createdUserIds = [];
const capIds = [];
let linkPlayerId = null;
const password = `Audit!${stamp}Aa1`;
const owner = makeClient();

try {
  // --- 1. Acces sans session ---
  const noSession = async (method, body) => {
    const headers = { Origin: ORIGIN, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) };
    const r = await fetch(`${API}/steam-accounts`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return r.status;
  };
  check('GET sans session refuse 401', (await noSession('GET')) === 401);
  check('POST sans session refuse 401', (await noSession('POST', { steamId: sidA, displayName: 'Sans session' })) === 401);
  const noSessionPatch = await fetch(`${API}/steam-accounts/inexistant`, {
    method: 'PATCH',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'DISABLED' }),
  });
  check('PATCH sans session refuse 401', noSessionPatch.status === 401);
  const noSessionDelete = await fetch(`${API}/steam-accounts/inexistant`, {
    method: 'DELETE',
    headers: { Origin: ORIGIN },
  });
  check('DELETE sans session refuse 401', noSessionDelete.status === 401);

  // --- 2. Login proprietaire et lecture de base ---
  const ownerLogin = await owner.req('/auth/login', {
    method: 'POST',
    body: { email: process.env.OWNER_EMAIL, password: process.env.OWNER_PASSWORD },
  });
  check('login proprietaire', ownerLogin.status === 200 || ownerLogin.status === 201, `HTTP ${ownerLogin.status}`);

  const openapi = await (await fetch(`${API}/openapi.json`)).json().catch(() => null);
  check(
    'OpenAPI expose les routes comptes Steam',
    Boolean(openapi?.paths?.['/api/steam-accounts']) && Boolean(openapi?.paths?.['/api/steam-accounts/{id}']),
  );

  const initial = await owner.req('/steam-accounts');
  const initialTotal = initial.data?.stats?.total ?? 0;
  check(
    'lecture initiale et structure de reponse',
    initial.status === 200 &&
      Array.isArray(initial.data?.accounts) &&
      typeof initial.data?.stats?.total === 'number' &&
      typeof initial.data?.stats?.active === 'number' &&
      typeof initial.data?.stats?.suspended === 'number' &&
      typeof initial.data?.stats?.disabled === 'number' &&
      typeof initial.data?.stats?.linked === 'number',
    `HTTP ${initial.status}`,
  );
  const clean = await owner.req('/steam-accounts?scope=inconnu');
  check('filtre scope invalide refuse 400', clean.status === 400 && clean.data?.code === 'INVALID_SCOPE', `HTTP ${clean.status}`);

  // --- 3. Permissions systeme en base ---
  const roleRows = await prisma.$queryRawUnsafe(
    "SELECT r.`key` AS roleKey, rp.`permission` AS permission FROM `Role` r JOIN `RolePermission` rp ON rp.`roleId` = r.`id` WHERE r.`key` IN ('ADMIN','MODERATOR','SUPPORT','DEVELOPER')",
  );
  const permsOf = (key) => roleRows.filter((row) => row.roleKey === key).map((row) => row.permission);
  check(
    'ADMIN possede view et manage',
    permsOf('ADMIN').includes('steam-accounts.view') && permsOf('ADMIN').includes('steam-accounts.manage'),
  );
  check(
    'MODERATOR possede view et manage',
    permsOf('MODERATOR').includes('steam-accounts.view') && permsOf('MODERATOR').includes('steam-accounts.manage'),
  );
  check(
    'SUPPORT possede view sans manage',
    permsOf('SUPPORT').includes('steam-accounts.view') && !permsOf('SUPPORT').includes('steam-accounts.manage'),
  );
  check(
    'DEVELOPER sans permission comptes Steam',
    !permsOf('DEVELOPER').includes('steam-accounts.view') && !permsOf('DEVELOPER').includes('steam-accounts.manage'),
  );

  // --- 4. Roles personnalises et permissions ---
  async function createRoleAndUser(label, permissions) {
    const roleRes = await owner.req('/roles', {
      method: 'POST',
      body: { name: `Audit Steam ${label} ${stamp}`, description: 'Verification comptes Steam', permissions, priority: 1 },
    });
    const roleId = roleRes.data?.id ?? roleRes.data?.role?.id;
    if (roleRes.status !== 201 || !roleId) {
      check(`creation role ${label}`, false, `HTTP ${roleRes.status}`);
      return null;
    }
    createdRoleIds.push(roleId);
    const email = `audit-steam-${label}-${stamp}@example.com`;
    const userRes = await owner.req('/users', {
      method: 'POST',
      body: { email, displayName: `Audit Steam ${label}`, roleId, password },
    });
    const userId = userRes.data?.user?.id;
    if (userRes.status !== 201 || !userId) {
      check(`creation utilisateur ${label}`, false, `HTTP ${userRes.status}`);
      return null;
    }
    createdUserIds.push(userId);
    const client = makeClient();
    const logged = await loginClient(client, email, password);
    if (!logged) {
      check(`login utilisateur ${label}`, false);
      return null;
    }
    const newPassword = `Audit2!${stamp}Aa1`;
    const changed = await client.req('/auth/password', {
      method: 'POST',
      body: { currentPassword: password, newPassword },
    });
    if (changed.status !== 200) {
      check(`changement mot de passe ${label}`, false, `HTTP ${changed.status}`);
      return null;
    }
    return { client, roleId, userId };
  }

  const viewActor = await createRoleAndUser('view', ['steam-accounts.view']);
  if (viewActor) {
    const list = await viewActor.client.req('/steam-accounts');
    const create = await viewActor.client.req('/steam-accounts', {
      method: 'POST',
      body: { steamId: sidManage, displayName: `Audit Refus ${stamp}` },
    });
    check('role view seul lit 200', list.status === 200, `HTTP ${list.status}`);
    check('role view seul refuse creation 403', create.status === 403, `HTTP ${create.status}`);
  }

  const noneActor = await createRoleAndUser('none', ['dashboard.view']);
  if (noneActor) {
    const list = await noneActor.client.req('/steam-accounts');
    const create = await noneActor.client.req('/steam-accounts', {
      method: 'POST',
      body: { steamId: sidManage, displayName: `Audit Refus ${stamp}` },
    });
    check('role sans permission refuse lecture 403', list.status === 403, `HTTP ${list.status}`);
    check('role sans permission refuse ecriture 403', create.status === 403, `HTTP ${create.status}`);
  }

  const manageActor = await createRoleAndUser('manage', ['steam-accounts.manage']);
  if (manageActor) {
    const list = await manageActor.client.req('/steam-accounts');
    check('role manage seul refuse lecture 403', list.status === 403, `HTTP ${list.status}`);
    const create = await manageActor.client.req('/steam-accounts', {
      method: 'POST',
      body: { steamId: sidManage, displayName: `Audit Manage ${stamp}`, notes: 'Cree par manage seul' },
    });
    const accountId = create.data?.account?.id;
    if (accountId) createdAccountIds.add(accountId);
    check('role manage seul cree 201', create.status === 201 && Boolean(accountId), `HTTP ${create.status}`);
    if (accountId) {
      const patch = await manageActor.client.req(`/steam-accounts/${accountId}`, {
        method: 'PATCH',
        body: { status: 'DISABLED' },
      });
      check('role manage seul modifie 200', patch.status === 200 && patch.data?.account?.status === 'DISABLED');
      const del = await manageActor.client.req(`/steam-accounts/${accountId}`, { method: 'DELETE' });
      check('role manage seul supprime 200', del.status === 200, `HTTP ${del.status}`);
      if (del.status === 200) createdAccountIds.delete(accountId);
    }
  }

  // --- 5. Validations de creation ---
  const invalidCreates = [
    ['corps vide', {}],
    ['steamId absent', { displayName: 'Audit Steam' }],
    ['steamId null', { steamId: null, displayName: 'Audit Steam' }],
    ['steamId nombre', { steamId: 76561198000000001, displayName: 'Audit Steam' }],
    ['steamId 16 chiffres', { steamId: '7656119800000000', displayName: 'Audit Steam' }],
    ['steamId 18 chiffres', { steamId: '765611980000000011', displayName: 'Audit Steam' }],
    ['steamId lettres', { steamId: '7656119800000000a', displayName: 'Audit Steam' }],
    ['steamId espace interne', { steamId: '7656119 8000000001', displayName: 'Audit Steam' }],
    ['steamId plage basse', { steamId: '76561197960265727', displayName: 'Audit Steam' }],
    ['steamId plage haute', { steamId: '76561202255233024', displayName: 'Audit Steam' }],
    ['pseudo absent', { steamId: sidA }],
    ['pseudo null', { steamId: sidA, displayName: null }],
    ['pseudo nombre', { steamId: sidA, displayName: 123 }],
    ['pseudo trop court', { steamId: sidA, displayName: ' ab ' }],
    ['pseudo trop long', { steamId: sidA, displayName: 'x'.repeat(121) }],
    ['notes trop longues', { steamId: sidA, displayName: 'Audit Steam', notes: 'x'.repeat(1001) }],
    ['notes nombre', { steamId: sidA, displayName: 'Audit Steam', notes: 42 }],
    ['notes objet', { steamId: sidA, displayName: 'Audit Steam', notes: { texte: 'x' } }],
    ['statut initial fourni ACTIVE', { steamId: sidA, displayName: 'Audit Steam', status: 'ACTIVE' }],
    ['statut initial fourni SUSPENDED', { steamId: sidA, displayName: 'Audit Steam', status: 'SUSPENDED' }],
    ['champ supplementaire', { steamId: sidA, displayName: 'Audit Steam', extra: true }],
  ];
  for (const [label, body] of invalidCreates) {
    const r = await owner.req('/steam-accounts', { method: 'POST', body });
    check(`creation invalide refusee 400 (${label})`, r.status === 400, `HTTP ${r.status} ${r.text.slice(0, 120)}`);
  }
  const outLow = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: '76561197960265727', displayName: 'Audit Plage' },
  });
  check('plage basse code STEAM_ID_INVALID', outLow.data?.code === 'STEAM_ID_INVALID');

  // --- 6. Creation A/B, doublons, reponse ---
  const beforeAB = (await owner.req('/steam-accounts')).data?.stats ?? {};
  const displayA = `Audit Élite ${stamp}`;
  const createA = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: ` ${sidA} `, displayName: ` ${displayA} `, notes: ` Note A ${stamp} ` },
  });
  const accountA = createA.data?.account;
  const idA = accountA?.id;
  if (idA) createdAccountIds.add(idA);
  check(
    'creation A normalisee 201',
    createA.status === 201 &&
      accountA?.steamId === sidA &&
      accountA?.steamId32 === sid32A &&
      accountA?.profileUrl === `https://steamcommunity.com/profiles/${sidA}` &&
      accountA?.displayName === displayA &&
      accountA?.notes === `Note A ${stamp}` &&
      accountA?.status === 'ACTIVE' &&
      accountA?.statusLabel === 'Actif' &&
      typeof accountA?.createdByLabel === 'string' &&
      accountA.createdByLabel.length > 0 &&
      accountA?.linkedPlayer === null,
    JSON.stringify(accountA ?? null),
  );

  const displayB = `Audit Bravo ${stamp}`;
  const createB = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: sidB, displayName: displayB, notes: null },
  });
  const accountB = createB.data?.account;
  const idB = accountB?.id;
  if (idB) createdAccountIds.add(idB);
  check(
    'creation B avec notes nulles 201',
    createB.status === 201 && accountB?.notes === null && accountB?.status === 'ACTIVE' && accountB?.steamId32 === sid32B,
    JSON.stringify(accountB ?? null),
  );

  const duplicate = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: sidA, displayName: 'Audit Doublon' },
  });
  check(
    'doublon SteamID refuse 409',
    duplicate.status === 409 && duplicate.data?.code === 'STEAM_ACCOUNT_EXISTS',
    `HTTP ${duplicate.status} ${duplicate.text.slice(0, 100)}`,
  );
  const duplicatePadded = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: ` ${sidA} `, displayName: 'Audit Doublon Padded' },
  });
  check('doublon SteamID avec espaces refuse 409', duplicatePadded.status === 409, `HTTP ${duplicatePadded.status}`);

  const afterAB = (await owner.req('/steam-accounts')).data?.stats ?? {};
  check(
    'statistiques incrementees apres A/B',
    afterAB.total === (beforeAB.total ?? 0) + 2 &&
      afterAB.active === (beforeAB.active ?? 0) + 2 &&
      afterAB.linked === (beforeAB.linked ?? 0),
    JSON.stringify({ beforeAB, afterAB }),
  );

  // --- 7. Recherche et filtres ---
  const searchAccent = await owner.req(`/steam-accounts?q=${encodeURIComponent(`elite ${stamp}`)}`);
  check(
    'recherche insensible casse/accents trouve A',
    searchAccent.status === 200 && (searchAccent.data?.accounts ?? []).some((item) => item.id === idA),
  );
  const searchSteam = await owner.req(`/steam-accounts?q=${sidA}`);
  check(
    'recherche par SteamID64 trouve A seul',
    searchSteam.status === 200 &&
      (searchSteam.data?.accounts ?? []).length === 1 &&
      searchSteam.data.accounts[0].id === idA,
  );
  const searchSteam32 = await owner.req(`/steam-accounts?q=${sid32A}`);
  check(
    'recherche par SteamID32 trouve A',
    searchSteam32.status === 200 && (searchSteam32.data?.accounts ?? []).some((item) => item.id === idA),
  );
  const searchNotes = await owner.req(`/steam-accounts?q=${encodeURIComponent(`note a ${stamp}`)}`);
  check(
    'recherche par notes trouve A',
    searchNotes.status === 200 && (searchNotes.data?.accounts ?? []).some((item) => item.id === idA),
  );
  const qTooLong = await owner.req(`/steam-accounts?q=${'x'.repeat(101)}`);
  check('recherche trop longue refusee 400', qTooLong.status === 400 && qTooLong.data?.code === 'INVALID_QUERY');
  const repeated = await owner.req('/steam-accounts?scope=all&scope=active');
  check('parametre scope repete refuse 400', repeated.status === 400);
  const repeatedQ = await owner.req('/steam-accounts?q=a&q=b');
  check('parametre q repete refuse 400', repeatedQ.status === 400);
  const nested = await owner.req('/steam-accounts?scope[x]=y');
  check('parametre imbrique ignore sans erreur 200', nested.status === 200, `HTTP ${nested.status}`);

  // --- 8. Modification A, audit avant/apres, idempotence ---
  const auditBefore = await owner.req('/audit?action=steam-account.updated&limit=30');
  const countAudit = (res) => (res.data?.entries ?? []).filter((item) => item.targetId === idA).length;
  const auditCountBefore = countAudit(auditBefore);
  const displayA2 = `Audit Élite maj ${stamp}`;
  const patchA = await owner.req(`/steam-accounts/${idA}`, {
    method: 'PATCH',
    body: { displayName: displayA2, notes: null },
  });
  const patchedA = patchA.data?.account;
  const auditAfter = await owner.req('/audit?action=steam-account.updated&limit=30');
  const entryUpdate = (auditAfter.data?.entries ?? []).find((item) => item.targetId === idA);
  const changedUpdate = Array.isArray(entryUpdate?.metadata?.changedFields) ? entryUpdate.metadata.changedFields : [];
  check(
    'modification A + audit avant/apres',
    patchA.status === 200 &&
      patchedA?.displayName === displayA2 &&
      patchedA?.notes === null &&
      patchedA?.steamId === sidA &&
      countAudit(auditAfter) === auditCountBefore + 1 &&
      changedUpdate.includes('displayName') &&
      changedUpdate.includes('notes') &&
      entryUpdate.metadata.before?.displayName === displayA &&
      entryUpdate.metadata.before?.notes === `Note A ${stamp}` &&
      entryUpdate.metadata.after?.displayName === displayA2 &&
      entryUpdate.metadata.after?.notes === null &&
      entryUpdate.metadata.before?.status === 'ACTIVE' &&
      entryUpdate.metadata.steamId32 === sid32A &&
      entryUpdate.metadata.steamId === undefined,
    JSON.stringify(entryUpdate?.metadata ?? null),
  );

  const samePatch = await owner.req(`/steam-accounts/${idA}`, {
    method: 'PATCH',
    body: { displayName: displayA2 },
  });
  const auditAfterSame = await owner.req('/audit?action=steam-account.updated&limit=30');
  check(
    'modification identique sans nouvel audit',
    samePatch.status === 200 && countAudit(auditAfterSame) === auditCountBefore + 1,
  );

  const emptyPatch = await owner.req(`/steam-accounts/${idA}`, { method: 'PATCH', body: {} });
  const auditAfterEmpty = await owner.req('/audit?action=steam-account.updated&limit=30');
  check(
    'PATCH vide sans nouvel audit',
    emptyPatch.status === 200 && countAudit(auditAfterEmpty) === auditCountBefore + 1,
  );

  const restoreNotes = await owner.req(`/steam-accounts/${idA}`, {
    method: 'PATCH',
    body: { notes: ` Note restauree ${stamp} ` },
  });
  check(
    'notes restaurees et trimmees',
    restoreNotes.status === 200 && restoreNotes.data?.account?.notes === `Note restauree ${stamp}`,
  );
  const blankNotes = await owner.req(`/steam-accounts/${idA}`, { method: 'PATCH', body: { notes: '   ' } });
  const auditBlank = await owner.req('/audit?action=steam-account.updated&limit=30');
  const blankEntry = (auditBlank.data?.entries ?? []).find(
    (item) => item.targetId === idA && (item.metadata?.changedFields ?? []).length === 1 && item.metadata.changedFields[0] === 'notes',
  );
  check(
    'notes blanches normalisees a null et auditees',
    blankNotes.status === 200 && blankNotes.data?.account?.notes === null && Boolean(blankEntry) && blankEntry.metadata.after?.notes === null,
  );

  const suspendA = await owner.req(`/steam-accounts/${idA}`, {
    method: 'PATCH',
    body: { status: ' suspended ' },
  });
  const auditSuspend = await owner.req('/audit?action=steam-account.updated&limit=30');
  const suspendEntry = (auditSuspend.data?.entries ?? []).find(
    (item) => item.targetId === idA && (item.metadata?.changedFields ?? []).includes('status'),
  );
  check(
    'passage en Suspendu insensible a la casse et audite',
    suspendA.status === 200 &&
      suspendA.data?.account?.status === 'SUSPENDED' &&
      suspendA.data?.account?.statusLabel === 'Suspendu' &&
      suspendEntry?.metadata?.before?.status === 'ACTIVE' &&
      suspendEntry?.metadata?.after?.status === 'SUSPENDED' &&
      Array.isArray(suspendEntry?.metadata?.changedFields) &&
      suspendEntry.metadata.changedFields.includes('status'),
  );

  const invalidPatches = [
    ['statut inconnu', { status: 'BROKEN' }],
    ['statut null', { status: null }],
    ['statut nombre', { status: 123 }],
    ['steamId non modifiable', { steamId: sidB }],
    ['pseudo null', { displayName: null }],
    ['pseudo nombre', { displayName: 12 }],
    ['pseudo trop court', { displayName: ' ab ' }],
    ['pseudo trop long', { displayName: 'x'.repeat(121) }],
    ['notes nombre', { notes: 42 }],
    ['notes objet', { notes: { a: 1 } }],
    ['notes trop longues', { notes: 'x'.repeat(1001) }],
    ['champ supplementaire', { extra: true }],
  ];
  for (const [label, body] of invalidPatches) {
    const r = await owner.req(`/steam-accounts/${idA}`, { method: 'PATCH', body });
    check(`modification invalide refusee 400 (${label})`, r.status === 400, `HTTP ${r.status} ${r.text.slice(0, 100)}`);
  }
  const afterInvalid = await owner.req(`/steam-accounts?q=${sidA}`);
  const unchangedA = (afterInvalid.data?.accounts ?? []).find((item) => item.id === idA);
  check(
    'compte A inchange apres modifications refusees',
    unchangedA?.steamId === sidA && unchangedA?.displayName === displayA2 && unchangedA?.status === 'SUSPENDED' && unchangedA?.notes === null,
  );
  const unknownPatch = await owner.req('/steam-accounts/inconnu-steam', { method: 'PATCH', body: { status: 'ACTIVE' } });
  check(
    'modification compte inexistant 404',
    unknownPatch.status === 404 && unknownPatch.data?.code === 'STEAM_ACCOUNT_NOT_FOUND',
  );
  const unknownDelete = await owner.req('/steam-accounts/inconnu-steam', { method: 'DELETE' });
  check('suppression compte inexistant 404', unknownDelete.status === 404 && unknownDelete.data?.code === 'STEAM_ACCOUNT_NOT_FOUND');

  // --- 9. Filtres, tri et statuts ---
  const suspendedList = await owner.req(`/steam-accounts?scope=suspended&q=${stamp}`);
  const activeList = await owner.req(`/steam-accounts?scope=active&q=${stamp}`);
  check(
    'filtre Suspendus inclut A et Actifs exclut A',
    suspendedList.status === 200 &&
      suspendedList.data.accounts.some((item) => item.id === idA) &&
      activeList.status === 200 &&
      !activeList.data.accounts.some((item) => item.id === idA),
  );
  const sorted = await owner.req(`/steam-accounts?q=${stamp}`);
  const idsSorted = (sorted.data?.accounts ?? []).map((item) => item.id);
  check(
    'tri actifs avant suspendus',
    idsSorted.indexOf(idB) >= 0 && idsSorted.indexOf(idA) > idsSorted.indexOf(idB),
    JSON.stringify(idsSorted),
  );

  const disableB = await owner.req(`/steam-accounts/${idB}`, {
    method: 'PATCH',
    body: { status: 'DISABLED' },
  });
  const disabledList = await owner.req(`/steam-accounts?scope=disabled&q=${stamp}`);
  const suspendedList2 = await owner.req(`/steam-accounts?scope=suspended&q=${stamp}`);
  check(
    'passage B en Desactive et filtre Desactives',
    disableB.status === 200 &&
      disableB.data?.account?.status === 'DISABLED' &&
      disableB.data?.account?.statusLabel === 'Désactivé' &&
      disabledList.status === 200 &&
      disabledList.data.accounts.some((item) => item.id === idB) &&
      !suspendedList2.data.accounts.some((item) => item.id === idB),
  );

  // --- 10. Rattachement au dossier joueur ---
  const linkPlayer = await prisma.player.upsert({
    where: { steamId: sidLinked },
    update: { name: 'Joueur Lié Audit' },
    create: { steamId: sidLinked, steamId32: sid32Linked, name: 'Joueur Lié Audit', notes: 'Audit comptes Steam' },
  });
  linkPlayerId = linkPlayer.id;
  const createLinked = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: sidLinked, displayName: `Audit Lié ${stamp}`, notes: null },
  });
  const idLinked = createLinked.data?.account?.id;
  if (idLinked) createdAccountIds.add(idLinked);
  check(
    'compte rattache au dossier joueur existant',
    createLinked.status === 201 &&
      createLinked.data?.account?.linkedPlayer?.id === linkPlayer.id &&
      createLinked.data?.account?.linkedPlayer?.name === 'Joueur Lié Audit' &&
      createLinked.data?.account?.linkedPlayer?.totalPlaytimeSec === 0 &&
      typeof createLinked.data?.account?.linkedPlayer?.lastSeenAt === 'string',
    JSON.stringify(createLinked.data?.account?.linkedPlayer ?? null),
  );
  const linkedDossier = await owner.req(`/players/${linkPlayer.id}`);
  const dossierSteam = linkedDossier.data?.steamAccount;
  check(
    'dossier joueur expose le compte Steam et le statut Actif',
    linkedDossier.status === 200 &&
      dossierSteam?.id === idLinked &&
      dossierSteam?.steamId === sidLinked &&
      dossierSteam?.displayName === `Audit Lié ${stamp}` &&
      dossierSteam?.status === 'ACTIVE' &&
      Object.keys(dossierSteam ?? {}).sort().join(',') === 'displayName,id,status,steamId',
    JSON.stringify(dossierSteam ?? null),
  );
  const suspendLinked = await owner.req(`/steam-accounts/${idLinked}`, {
    method: 'PATCH',
    body: { status: 'SUSPENDED' },
  });
  const linkedDossierSuspended = await owner.req(`/players/${linkPlayer.id}`);
  check(
    'statut Suspendu du registre reflete sur le dossier joueur',
    suspendLinked.status === 200 &&
      linkedDossierSuspended.status === 200 &&
      linkedDossierSuspended.data?.steamAccount?.status === 'SUSPENDED' &&
      linkedDossierSuspended.data?.steamAccount?.displayName === `Audit Lié ${stamp}`,
    `HTTP ${suspendLinked.status}/${linkedDossierSuspended.status}`,
  );
  const playersActor = await createRoleAndUser('players', ['players.view']);
  if (playersActor) {
    const dossierWithoutSteam = await playersActor.client.req(`/players/${linkPlayer.id}`);
    check(
      'dossier joueur masque le compte Steam sans steam-accounts.view',
      dossierWithoutSteam.status === 200 && dossierWithoutSteam.data?.steamAccount === null,
      `HTTP ${dossierWithoutSteam.status}`,
    );
  }
  const linkedSearch = await owner.req(`/steam-accounts?q=${encodeURIComponent('joueur lie')}`);
  check(
    'recherche par nom du dossier joueur trouve le compte',
    linkedSearch.status === 200 && (linkedSearch.data?.accounts ?? []).some((item) => item.id === idLinked),
  );
  const statsLinked = await owner.req('/steam-accounts?q=' + encodeURIComponent('joueur lie'));
  check('statistiques linked >= 1', (statsLinked.data?.stats?.linked ?? 0) >= 1);

  // --- 11. Creation concurrente du meme SteamID ---
  const [race1, race2] = await Promise.all([
    owner.req('/steam-accounts', { method: 'POST', body: { steamId: sidConcurrent, displayName: `Audit Course 1 ${stamp}` } }),
    owner.req('/steam-accounts', { method: 'POST', body: { steamId: sidConcurrent, displayName: `Audit Course 2 ${stamp}` } }),
  ]);
  const raceStatuses = [race1.status, race2.status].sort((a, b) => a - b);
  const raceWinner = race1.status === 201 ? race1 : race2.status === 201 ? race2 : null;
  if (raceWinner?.data?.account?.id) createdAccountIds.add(raceWinner.data.account.id);
  check(
    'creation concurrente meme SteamID : un 201 et un 409',
    raceStatuses[0] === 201 && raceStatuses[1] === 409,
    JSON.stringify(raceStatuses),
  );

  // --- 12. Suppression, audit, absence ---
  const deleteA = await owner.req(`/steam-accounts/${idA}`, { method: 'DELETE' });
  if (deleteA.status === 200) createdAccountIds.delete(idA);
  const auditDeleted = await owner.req('/audit?action=steam-account.deleted&limit=20');
  const entryDeleted = (auditDeleted.data?.entries ?? []).find((item) => item.targetId === idA);
  check(
    'suppression A + audit avec instantane',
    deleteA.status === 200 &&
      deleteA.data?.success === true &&
      entryDeleted?.metadata?.displayName === displayA2 &&
      entryDeleted?.metadata?.status === 'SUSPENDED' &&
      entryDeleted?.metadata?.steamId32 === sid32A &&
      entryDeleted?.metadata?.steamId === undefined,
    JSON.stringify(entryDeleted?.metadata ?? null),
  );
  const absentA = await owner.req(`/steam-accounts?q=${sidA}`);
  check('compte A supprime absent', !(absentA.data?.accounts ?? []).some((item) => item.id === idA));
  const deleteAgain = await owner.req(`/steam-accounts/${idA}`, { method: 'DELETE' });
  check('seconde suppression A refusee 404', deleteAgain.status === 404);

  const deleteB = await owner.req(`/steam-accounts/${idB}`, { method: 'DELETE' });
  if (deleteB.status === 200) createdAccountIds.delete(idB);
  check('suppression B', deleteB.status === 200);

  const deleteLinked = await owner.req(`/steam-accounts/${idLinked}`, { method: 'DELETE' });
  if (deleteLinked.status === 200) createdAccountIds.delete(idLinked);
  const stillPlayer = await prisma.player.findUnique({ where: { id: linkPlayer.id } });
  check('suppression du compte Steam ne supprime pas le dossier joueur', deleteLinked.status === 200 && Boolean(stillPlayer));
  const dossierAfterDelete = await owner.req(`/players/${linkPlayer.id}`);
  check(
    'suppression du compte Steam retire le lien du dossier joueur',
    deleteLinked.status === 200 &&
      dossierAfterDelete.status === 200 &&
      dossierAfterDelete.data?.steamAccount === null,
    `HTTP ${dossierAfterDelete.status}`,
  );

  if (raceWinner?.data?.account?.id) {
    const raceId = raceWinner.data.account.id;
    const delRace = await owner.req(`/steam-accounts/${raceId}`, { method: 'DELETE' });
    if (delRace.status === 200) createdAccountIds.delete(raceId);
    check('nettoyage compte creation concurrente', delRace.status === 200);
  }

  const creationAudit = await owner.req('/audit?action=steam-account.created&limit=50');
  const createdEntry = (creationAudit.data?.entries ?? []).find((item) => item.targetId === idA);
  check(
    'audit de creation sans SteamID64 complet',
    createdEntry?.metadata?.steamId32 === sid32A && createdEntry?.metadata?.steamId === undefined,
  );

  // --- 13. Sans plafond : creations au-dela de 500 et liste complete ---
  const currentCount = await prisma.steamAccount.count();
  const needed = Math.max(0, 499 - currentCount);
  if (needed > 0) {
    for (let i = 0; i < needed; i += 1) {
      const accountId = 4_000_000_000 + i;
      const steamId = steamIdFor(accountId);
      capIds.push(steamId);
    }
    const now = new Date();
    await prisma.steamAccount.createMany({
      data: capIds.map((steamId, index) => ({
        id: randomUUID(),
        steamId,
        steamId32: sid32OfCap(index),
        displayName: `Cap Audit ${stamp} ${index}`,
        status: 'ACTIVE',
        notes: null,
        createdById: null,
        createdByLabel: 'Audit',
        createdAt: now,
        updatedAt: now,
      })),
    });
  }
  function sid32OfCap(index) {
    return String(4_000_000_000 + index);
  }
  const capCountBefore = await prisma.steamAccount.count();
  const [capA, capB] = await Promise.all([
    owner.req('/steam-accounts', {
      method: 'POST',
      body: { steamId: sidCap, displayName: `Audit Cap A ${stamp}` },
    }),
    owner.req('/steam-accounts', {
      method: 'POST',
      body: { steamId: sidCap2, displayName: `Audit Cap B ${stamp}` },
    }),
  ]);
  const capAfter = await prisma.steamAccount.count();
  check(
    'sans plafond : deux creations concurrentes a 499 -> deux comptes',
    capCountBefore >= 499 && capA.status === 201 && capB.status === 201 && capAfter === capCountBefore + 2,
    JSON.stringify({ capCountBefore, a: capA.status, b: capB.status, capAfter }),
  );
  const capCreate = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: sidCap3, displayName: `Audit Cap ${stamp}` },
  });
  const capList = await owner.req('/steam-accounts');
  const capAfterCreate = await prisma.steamAccount.count();
  const capListed = capList.data?.accounts ?? [];
  const capListedIds = new Set(capListed.map((item) => item.steamId));
  check(
    'sans plafond : creation supplementaire acceptee et liste complete au-dela de 500',
    capCreate.status === 201 &&
      capAfterCreate === capAfter + 1 &&
      capList.status === 200 &&
      capList.data?.stats?.total === capAfterCreate &&
      capListed.length === capAfterCreate &&
      [sidCap, sidCap2, sidCap3].every((steamId) => capListedIds.has(steamId)),
    JSON.stringify({
      capAfterCreate,
      status: capCreate.status,
      listed: capListed.length,
      statsTotal: capList.data?.stats?.total,
    }),
  );
  capIds.push(sidCap, sidCap2, sidCap3);
  if (capIds.length > 0) {
    await prisma.steamAccount.deleteMany({ where: { steamId: { in: capIds } } });
  }
  const afterCap = await prisma.steamAccount.count();
  check('nettoyage creation au-dela de 500 : compte total revenu a la base', afterCap === currentCount, `${afterCap} vs ${currentCount}`);
} finally {
  for (const id of createdAccountIds) {
    try {
      await owner.req(`/steam-accounts/${id}`, { method: 'DELETE' });
    } catch {
      // nettoyage best effort
    }
  }
  if (capIds.length > 0) {
    try {
      await prisma.steamAccount.deleteMany({ where: { steamId: { in: capIds } } });
    } catch {
      // nettoyage best effort
    }
  }
  if (linkPlayerId) {
    try {
      await prisma.player.delete({ where: { id: linkPlayerId } });
    } catch {
      // nettoyage best effort
    }
  }
  for (const userId of createdUserIds) {
    try {
      await owner.req(`/users/${userId}`, { method: 'DELETE' });
    } catch {
      // nettoyage best effort
    }
  }
  for (const roleId of createdRoleIds) {
    try {
      await owner.req(`/roles/${roleId}`, { method: 'DELETE' });
    } catch {
      // nettoyage best effort
    }
  }
  // L'API peut refuser la suppression d'un compte de test encore rattache a
  // des traces ; on termine le nettoyage directement en base.
  try {
    await prisma.user.deleteMany({ where: { email: { startsWith: 'audit-steam-' } } });
  } catch {
    // nettoyage best effort
  }
  try {
    await prisma.role.deleteMany({ where: { name: { startsWith: 'Audit Steam ' } } });
  } catch {
    // nettoyage best effort
  }
  await prisma.$disconnect();
}

const failed = results.filter((result) => !result.ok);
console.log(`\nTOTAL VERIFICATION DIRECTE: ${results.length - failed.length}/${results.length} OK, ${failed.length} echec(s)`);
if (failed.length > 0) {
  console.log('ECHECS:');
  for (const failure of failed) console.log(`- ${failure.name}: ${failure.detail}`);
  process.exitCode = 1;
}
