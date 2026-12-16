import path from 'node:path';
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
const offset = 2_500_000_000 + (Date.now() % 100_000_000);
function steamIdFor(accountId) {
  return (BASE + BigInt(accountId)).toString();
}
function steamId32For(accountId) {
  return BigInt(accountId).toString();
}
const sidA = steamIdFor(offset);
const sidB = steamIdFor(offset + 1);
const sidLinked = steamIdFor(offset + 2);
const sidManage = steamIdFor(offset + 3);
const sidUnused = steamIdFor(offset + 4);
const sid32A = steamId32For(offset);
const sid32B = steamId32For(offset + 1);
const sid32Linked = steamId32For(offset + 2);
const displayA = `Audit Élite ${stamp}`;
const displayB = `Audit Bravo ${stamp}`;
const linkedName = `Joueur Lié Audit ${stamp}`;

async function loginClient(client, email, password) {
  const r = await client.req('/auth/login', { method: 'POST', body: { email, password } });
  return r.status === 200 || r.status === 201;
}

const seededSteamIds = new Set([sidA, sidB, sidLinked, sidManage]);
const createdRoleIds = [];
const createdUserIds = [];
let linkedPlayerId = null;
const password = `Audit!${stamp}Aa1`;
const owner = makeClient();

try {
  // --- 1. Acces sans session ---
  const noSessionGet = await fetch(`${API}/steam-accounts`, { headers: { Origin: ORIGIN } });
  check('GET sans session refuse 401', noSessionGet.status === 401, `HTTP ${noSessionGet.status}`);
  const noSessionPatch = await fetch(`${API}/steam-accounts/inexistant`, {
    method: 'PATCH',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'DISABLED' }),
  });
  check('PATCH sans session refuse 401', noSessionPatch.status === 401, `HTTP ${noSessionPatch.status}`);

  // --- 2. Login proprietaire, OpenAPI et lecture de base ---
  const ownerLogin = await owner.req('/auth/login', {
    method: 'POST',
    body: { email: process.env.OWNER_EMAIL, password: process.env.OWNER_PASSWORD },
  });
  check('login proprietaire', ownerLogin.status === 200 || ownerLogin.status === 201, `HTTP ${ownerLogin.status}`);

  const openapi = await (await fetch(`${API}/openapi.json`)).json().catch(() => null);
  const collectionMethods = openapi?.paths?.['/api/steam-accounts'] ?? {};
  const itemMethods = openapi?.paths?.['/api/steam-accounts/{id}'] ?? {};
  check(
    'OpenAPI expose lecture et modification, sans creation ni suppression manuelle',
    Boolean(collectionMethods.get) && Boolean(itemMethods.patch) && !collectionMethods.post && !itemMethods.delete,
    `methodes collection=${Object.keys(collectionMethods).join(',')} item=${Object.keys(itemMethods).join(',')}`,
  );

  // --- 3. Donnees de test : comptes issus du dossier joueur ou de la connexion Steam ---
  const linkPlayer = await prisma.player.create({
    data: { steamId: sidLinked, steamId32: sid32Linked, name: linkedName, notes: 'Audit comptes Steam' },
  });
  linkedPlayerId = linkPlayer.id;
  await prisma.steamAccount.createMany({
    data: [
      { steamId: sidA, steamId32: sid32A, displayName: displayA, status: 'ACTIVE', notes: null, createdByLabel: 'Dossier joueur' },
      { steamId: sidB, steamId32: sid32B, displayName: displayB, status: 'ACTIVE', notes: null, createdByLabel: 'Connexion Steam OpenID' },
      { steamId: sidLinked, steamId32: sid32Linked, displayName: linkedName, status: 'ACTIVE', notes: null, createdByLabel: 'Dossier joueur' },
      { steamId: sidManage, steamId32: steamId32For(offset + 3), displayName: `Audit Manage ${stamp}`, status: 'ACTIVE', notes: null, createdByLabel: 'Dossier joueur' },
    ],
  });
  const seeded = await prisma.steamAccount.findMany({
    where: { steamId: { in: [...seededSteamIds] } },
    select: { id: true, steamId: true },
  });
  const idBySteam = new Map(seeded.map((row) => [row.steamId, row.id]));
  const idA = idBySteam.get(sidA);
  const idB = idBySteam.get(sidB);
  const idLinked = idBySteam.get(sidLinked);
  const idManage = idBySteam.get(sidManage);

  const initial = await owner.req('/steam-accounts');
  check(
    'lecture initiale et structure de reponse',
    initial.status === 200 &&
      Array.isArray(initial.data?.accounts) &&
      typeof initial.data?.stats?.total === 'number' &&
      typeof initial.data?.stats?.active === 'number' &&
      typeof initial.data?.stats?.suspended === 'number' &&
      typeof initial.data?.stats?.disabled === 'number' &&
      typeof initial.data?.stats?.linked === 'number' &&
      initial.data.stats.total >= 4,
    `HTTP ${initial.status}`,
  );
  const badScope = await owner.req('/steam-accounts?scope=inconnu');
  check('filtre scope invalide refuse 400', badScope.status === 400 && badScope.data?.code === 'INVALID_SCOPE', `HTTP ${badScope.status}`);
  const longQuery = await owner.req(`/steam-accounts?q=${'x'.repeat(101)}`);
  check('recherche trop longue refusee 400', longQuery.status === 400 && longQuery.data?.code === 'INVALID_QUERY', `HTTP ${longQuery.status}`);
  const repeatedQuery = await owner.req('/steam-accounts?q=a&q=b');
  check('parametre q repete refuse 400', repeatedQuery.status === 400 && repeatedQuery.data?.code === 'INVALID_QUERY', `HTTP ${repeatedQuery.status}`);
  const repeatedScope = await owner.req('/steam-accounts?scope=active&scope=suspended');
  check('parametre scope repete refuse 400', repeatedScope.status === 400 && repeatedScope.data?.code === 'INVALID_QUERY', `HTTP ${repeatedScope.status}`);

  // --- 4. Permissions systeme en base ---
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

  // --- 5. Roles personnalises et permissions ---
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
    const patch = await viewActor.client.req(`/steam-accounts/${idA}`, { method: 'PATCH', body: { status: 'DISABLED' } });
    check('role view seul lit 200', list.status === 200, `HTTP ${list.status}`);
    check('role view seul refuse modification 403', patch.status === 403, `HTTP ${patch.status}`);
  }

  const noneActor = await createRoleAndUser('none', ['dashboard.view']);
  if (noneActor) {
    const list = await noneActor.client.req('/steam-accounts');
    const patch = await noneActor.client.req(`/steam-accounts/${idA}`, { method: 'PATCH', body: { status: 'DISABLED' } });
    check('role sans permission refuse lecture 403', list.status === 403, `HTTP ${list.status}`);
    check('role sans permission refuse modification 403', patch.status === 403, `HTTP ${patch.status}`);
  }

  const manageActor = await createRoleAndUser('manage', ['steam-accounts.manage']);
  if (manageActor) {
    const list = await manageActor.client.req('/steam-accounts');
    check('role manage seul refuse lecture 403', list.status === 403, `HTTP ${list.status}`);
    const patch = await manageActor.client.req(`/steam-accounts/${idManage}`, {
      method: 'PATCH',
      body: { status: 'disabled', notes: '  Note manage audit  ' },
    });
    check(
      'role manage seul modifie statut et notes 200',
      patch.status === 200 &&
        patch.data?.account?.status === 'DISABLED' &&
        patch.data?.account?.statusLabel === 'Désactivé' &&
        patch.data?.account?.notes === 'Note manage audit',
      `HTTP ${patch.status}`,
    );
  }

  // --- 6. Creation et suppression manuelles refusees (routes absentes) ---
  const createAttempt = await owner.req('/steam-accounts', {
    method: 'POST',
    body: { steamId: sidUnused, displayName: `Audit Interdit ${stamp}` },
  });
  const createdRows = await prisma.steamAccount.count({ where: { steamId: sidUnused } });
  check(
    'creation manuelle par le staff refusee (404) et aucun compte cree',
    createAttempt.status === 404 && createdRows === 0,
    `HTTP ${createAttempt.status}, comptes ${createdRows}`,
  );
  const deleteAttempt = await owner.req(`/steam-accounts/${idA}`, { method: 'DELETE' });
  const stillPresent = await prisma.steamAccount.findUnique({ where: { id: idA }, select: { id: true } });
  check(
    'suppression manuelle refusee (404) et compte conserve',
    deleteAttempt.status === 404 && Boolean(stillPresent),
    `HTTP ${deleteAttempt.status}`,
  );
  const createNoSession = await fetch(`${API}/steam-accounts`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ steamId: sidUnused, displayName: 'Sans session' }),
  });
  check('POST sans session refuse 404 (route absente)', createNoSession.status === 404, `HTTP ${createNoSession.status}`);

  // --- 7. Lecture, recherche et dossier lie ---
  const listStamp = await owner.req(`/steam-accounts?q=${stamp}`);
  const accountA = (listStamp.data?.accounts ?? []).find((item) => item.id === idA);
  check(
    'comptes presents avec identifiants derives et source',
    listStamp.status === 200 &&
      accountA?.steamId === sidA &&
      accountA?.steamId32 === sid32A &&
      accountA?.profileUrl === `https://steamcommunity.com/profiles/${sidA}` &&
      accountA?.displayName === displayA &&
      accountA?.status === 'ACTIVE' &&
      accountA?.statusLabel === 'Actif' &&
      accountA?.createdByLabel === 'Dossier joueur' &&
      accountA?.lastLoginAt === null &&
      accountA?.linkedPlayer === null &&
      (listStamp.data?.accounts ?? []).length >= 4,
    JSON.stringify(accountA ?? null),
  );
  const linkedView = (listStamp.data?.accounts ?? []).find((item) => item.id === idLinked);
  check(
    'compte lie expose le resume du dossier joueur',
    linkedView?.createdByLabel === 'Dossier joueur' &&
      linkedView?.linkedPlayer?.id === linkPlayer.id &&
      linkedView?.linkedPlayer?.name === linkedName &&
      linkedView?.linkedPlayer?.totalPlaytimeSec === 0 &&
      typeof linkedView?.linkedPlayer?.lastSeenAt === 'string',
    JSON.stringify(linkedView?.linkedPlayer ?? null),
  );
  const accentSearch = await owner.req('/steam-accounts?q=elite');
  check(
    'recherche par pseudo insensible aux accents et a la casse',
    accentSearch.status === 200 && (accentSearch.data?.accounts ?? []).some((item) => item.id === idA),
  );
  const id32Search = await owner.req(`/steam-accounts?q=${sid32B}`);
  check(
    'recherche par SteamID32',
    id32Search.status === 200 && (id32Search.data?.accounts ?? []).some((item) => item.id === idB),
  );
  const dossierSearch = await owner.req('/steam-accounts?q=joueur lie');
  check(
    'recherche par nom du dossier joueur',
    dossierSearch.status === 200 && (dossierSearch.data?.accounts ?? []).some((item) => item.id === idLinked),
  );

  // --- 8. Modification statut et notes, audit avant/apres, idempotence ---
  const noteA = `Note A ${stamp}`;
  const patchA = await owner.req(`/steam-accounts/${idA}`, {
    method: 'PATCH',
    body: { status: 'suspended', notes: ` ${noteA} ` },
  });
  check(
    'modification statut et notes normalisee 200',
    patchA.status === 200 &&
      patchA.data?.account?.status === 'SUSPENDED' &&
      patchA.data?.account?.statusLabel === 'Suspendu' &&
      patchA.data?.account?.notes === noteA &&
      patchA.data?.account?.displayName === displayA &&
      patchA.data?.account?.steamId === sidA,
    `HTTP ${patchA.status} ${JSON.stringify(patchA.data?.account ?? null)}`,
  );
  const auditUpdated = await owner.req('/audit?action=steam-account.updated&limit=50');
  const entryA = (auditUpdated.data?.entries ?? []).find((item) => item.targetId === idA);
  check(
    'audit modification avec avant/apres et sans SteamID64 complet',
    auditUpdated.status === 200 &&
      entryA?.metadata?.steamId32 === sid32A &&
      entryA?.metadata?.steamId === undefined &&
      Array.isArray(entryA?.metadata?.changedFields) &&
      entryA.metadata.changedFields.includes('status') &&
      entryA.metadata.changedFields.includes('notes') &&
      entryA.metadata.before?.status === 'ACTIVE' &&
      entryA.metadata.before?.notes === null &&
      entryA.metadata.after?.status === 'SUSPENDED' &&
      entryA.metadata.after?.notes === noteA &&
      !JSON.stringify(auditUpdated.data?.entries ?? []).includes(sidA),
    JSON.stringify(entryA?.metadata ?? null),
  );

  const latestAuditBeforeSame = await owner.req('/audit?action=steam-account.updated&limit=1');
  const latestIdBeforeSame = (latestAuditBeforeSame.data?.entries ?? [])[0]?.id;
  const samePatch = await owner.req(`/steam-accounts/${idA}`, {
    method: 'PATCH',
    body: { status: 'SUSPENDED', notes: noteA },
  });
  const latestAuditAfterSame = await owner.req('/audit?action=steam-account.updated&limit=1');
  check(
    'modification identique sans nouvel audit',
    samePatch.status === 200 && (latestAuditAfterSame.data?.entries ?? [])[0]?.id === latestIdBeforeSame,
    `HTTP ${samePatch.status}`,
  );

  const latestAuditBeforeEmpty = await owner.req('/audit?action=steam-account.updated&limit=1');
  const latestIdBeforeEmpty = (latestAuditBeforeEmpty.data?.entries ?? [])[0]?.id;
  const emptyPatch = await owner.req(`/steam-accounts/${idA}`, { method: 'PATCH', body: {} });
  const latestAuditAfterEmpty = await owner.req('/audit?action=steam-account.updated&limit=1');
  check(
    'PATCH vide sans nouvel audit',
    emptyPatch.status === 200 && (latestAuditAfterEmpty.data?.entries ?? [])[0]?.id === latestIdBeforeEmpty,
    `HTTP ${emptyPatch.status}`,
  );

  const clearNotes = await owner.req(`/steam-accounts/${idA}`, { method: 'PATCH', body: { notes: null } });
  const auditClear = await owner.req('/audit?action=steam-account.updated&limit=10');
  const entryClear = (auditClear.data?.entries ?? []).find((item) => item.targetId === idA);
  check(
    'notes effacees (null) et audit limite au champ notes',
    clearNotes.status === 200 &&
      clearNotes.data?.account?.notes === null &&
      clearNotes.data?.account?.status === 'SUSPENDED' &&
      Array.isArray(entryClear?.metadata?.changedFields) &&
      entryClear.metadata.changedFields.length === 1 &&
      entryClear.metadata.changedFields[0] === 'notes',
    `HTTP ${clearNotes.status} ${JSON.stringify(entryClear?.metadata ?? null)}`,
  );

  const invalidPatches = [
    ['pseudo non modifiable', { displayName: 'Pseudo Interdit' }],
    ['steamId non modifiable', { steamId: sidB }],
    ['statut invalide', { status: 'BROKEN' }],
    ['statut nombre', { status: 42 }],
    ['notes trop longues', { notes: 'x'.repeat(1001) }],
    ['notes nombre', { notes: 42 }],
    ['champ supplementaire', { extra: true }],
  ];
  for (const [label, body] of invalidPatches) {
    const r = await owner.req(`/steam-accounts/${idA}`, { method: 'PATCH', body });
    check(`modification invalide refusee 400 (${label})`, r.status === 400, `HTTP ${r.status} ${r.text.slice(0, 120)}`);
  }
  const unknownPatch = await owner.req('/steam-accounts/inconnu-steam', {
    method: 'PATCH',
    body: { status: 'ACTIVE' },
  });
  check(
    'modification compte inexistant 404',
    unknownPatch.status === 404 && unknownPatch.data?.code === 'STEAM_ACCOUNT_NOT_FOUND',
    `HTTP ${unknownPatch.status}`,
  );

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
  const sorted = await owner.req(`/steam-accounts?q=${stamp}`);
  const idsSorted = (sorted.data?.accounts ?? []).map((item) => item.id);
  check(
    'tri actifs, puis suspendus, puis desactives',
    idsSorted.indexOf(idLinked) >= 0 &&
      idsSorted.indexOf(idA) > idsSorted.indexOf(idLinked) &&
      idsSorted.indexOf(idB) > idsSorted.indexOf(idA),
    JSON.stringify(idsSorted),
  );

  // --- 10. Dossier joueur et cloisonnement ---
  const linkedDossier = await owner.req(`/players/${linkPlayer.id}`);
  const dossierSteam = linkedDossier.data?.steamAccount;
  check(
    'dossier joueur expose le compte Steam et le statut Actif',
    linkedDossier.status === 200 &&
      dossierSteam?.id === idLinked &&
      dossierSteam?.steamId === sidLinked &&
      dossierSteam?.displayName === linkedName &&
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
    'statut Suspendu du compte reflete sur le dossier joueur',
    suspendLinked.status === 200 &&
      linkedDossierSuspended.status === 200 &&
      linkedDossierSuspended.data?.steamAccount?.status === 'SUSPENDED' &&
      linkedDossierSuspended.data?.steamAccount?.displayName === linkedName,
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
  const statsLinked = await owner.req('/steam-accounts?q=joueur lie');
  check('statistiques linked >= 1', (statsLinked.data?.stats?.linked ?? 0) >= 1);
} finally {
  try {
    const steamIds = [...seededSteamIds];
    await prisma.steamAccount.deleteMany({ where: { steamId: { in: steamIds } } });
    if (linkedPlayerId) {
      await prisma.playerSession.deleteMany({ where: { playerId: linkedPlayerId } });
      await prisma.playerIdentity.deleteMany({ where: { playerId: linkedPlayerId } });
      await prisma.player.deleteMany({ where: { id: linkedPlayerId } });
    }
    const cleanupCount = await prisma.steamAccount.count({ where: { steamId: { in: steamIds } } });
    check('nettoyage des comptes de test', cleanupCount === 0, `${cleanupCount} restant(s)`);
  } catch {
    // nettoyage best effort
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
