import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Configuration factice : le service importe config/env au chargement.
// Aucun secret reel n'est utilise et aucune connexion base n'est ouverte.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'tests-non-regression-ecran-0123456789abcdef0123456789';
process.env.APP_ENCRYPTION_KEY = Buffer.from(
  Array.from({ length: 32 }, (_, index) => index + 1),
).toString('base64');
process.env.DATABASE_URL = 'mysql://redcore:redcore@127.0.0.1:3306/redcore_test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { BadRequestException } = require('@nestjs/common');
const { PlayerScreenService } = require('../dist/players/player-screen.service.js');
const { PERMISSIONS_KEY } = require('../dist/common/decorators/permissions.decorator.js');
const { PlayersController } = require('../dist/players/players.controller.js');
const { AgentController } = require('../dist/agent/agent.controller.js');

const PLAYER_ID = 'player-1';
const SERVER_ID = 'server-1';
const STEAM_ID = '76561198000000001';
const WATCH_TTL_SEC = 15;
const WATCH_TTL_MS = WATCH_TTL_SEC * 1000;
const FRAME_TTL_SEC = 10;
const FRAME_TTL_MS = FRAME_TTL_SEC * 1000;
const START_MS = Date.parse('2026-12-16T12:00:00.000Z');

const JPEG_RAW = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(125, 0x41)]);
const JPEG_BASE64 = JPEG_RAW.toString('base64');
const PNG_RAW = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(92, 0x42),
]);
const PNG_BASE64 = PNG_RAW.toString('base64');

let nowMs = START_MS;
const realDateNow = Date.now;

beforeEach(() => {
  nowMs = START_MS;
  Date.now = () => nowMs;
});

afterEach(() => {
  Date.now = realDateNow;
});

function makeActor(id) {
  return {
    id,
    email: `${id}@example.test`,
    username: id,
    displayName: id,
    avatarUrl: null,
    roleKey: 'MODERATOR',
    roleName: 'Moderateur',
    rolePriority: 20,
    permissions: ['players.screen'],
    sessionId: `session-${id}`,
    via: 'session',
    totpEnabled: false,
    mustChangePassword: false,
    lastLoginAt: null,
  };
}

const STAFF_A = makeActor('staff-a');
const STAFF_B = makeActor('staff-b');
const CONTEXT = { ip: '203.0.113.10', userAgent: 'REDCORE-test/1.0' };

function makeHarness({ online = true, agentVersion = '0.2.5', snapshotVersion = agentVersion } = {}) {
  const audits = [];
  const players = new Map([
    [PLAYER_ID, { id: PLAYER_ID, steamId: STEAM_ID, name: 'Joueur Test' }],
  ]);
  const livePlayers = new Map();
  if (online) {
    livePlayers.set(STEAM_ID, {
      serverId: SERVER_ID,
      player: { steamId: STEAM_ID, name: 'Joueur Test' },
    });
  }

  let playerLookups = 0;
  const prisma = {
    player: {
      findUnique: async ({ where }) => {
        playerLookups += 1;
        const player = players.get(where.id);
        return player ? { ...player } : null;
      },
    },
    gameServer: {
      findUnique: async () => ({ agentVersion }),
    },
  };
  const liveState = {
    findPlayer: (steamId) => livePlayers.get(steamId) ?? null,
    getSnapshot: () => ({ agentVersion: snapshotVersion, connected: true }),
  };
  const audit = {
    log: async (entry) => {
      audits.push(entry);
    },
  };

  const service = new PlayerScreenService(prisma, liveState, audit);
  return { service, audits, playerLookups: () => playerLookups };
}

function jpegFrame(overrides = {}) {
  return {
    steamId: STEAM_ID,
    image: JPEG_BASE64,
    mimeType: 'image/jpeg',
    width: 1920,
    height: 1080,
    ...overrides,
  };
}

function isHttpError(status, code) {
  return (error) => {
    assert.equal(typeof error.getStatus, 'function');
    assert.equal(error.getStatus(), status);
    assert.equal(error.getResponse().code, code);
    return true;
  };
}

test('bail actif : image diffusee au seul observateur et audit watch', async () => {
  const { service, audits } = makeHarness();

  assert.deepEqual(await service.getScreen(PLAYER_ID, STAFF_A), {
    online: true,
    serverId: SERVER_ID,
    frame: null,
    frameTtlSec: FRAME_TTL_SEC,
    revision: 0,
    unchanged: false,
  });
  assert.deepEqual(service.agentRequests(SERVER_ID), {
    requests: [],
    ttlSec: WATCH_TTL_SEC,
  });
  assert.deepEqual(service.ingestFrame(SERVER_ID, jpegFrame()), { ok: true, stored: false });

  const lease = await service.watch(PLAYER_ID, true, STAFF_A, CONTEXT);
  assert.deepEqual(lease, {
    watching: true,
    serverId: SERVER_ID,
    expiresAt: new Date(START_MS + WATCH_TTL_MS).toISOString(),
    ttlSec: WATCH_TTL_SEC,
  });
  assert.equal(audits.length, 1);
  assert.deepEqual(audits[0], {
    actorId: STAFF_A.id,
    actorLabel: STAFF_A.email,
    action: 'player.screen.watch',
    targetType: 'player',
    targetId: PLAYER_ID,
    metadata: { steamId: STEAM_ID, serverId: SERVER_ID },
    ip: CONTEXT.ip,
    userAgent: CONTEXT.userAgent,
  });
  assert.deepEqual(service.agentRequests(SERVER_ID), {
    requests: [STEAM_ID],
    ttlSec: WATCH_TTL_SEC,
  });
  assert.deepEqual(service.agentRequests('other-server'), {
    requests: [],
    ttlSec: WATCH_TTL_SEC,
  });

  assert.deepEqual(service.ingestFrame(SERVER_ID, jpegFrame()), { ok: true, stored: true });
  const viewer = await service.getScreen(PLAYER_ID, STAFF_A);
  const viewerRevision = viewer.revision;
  assert.ok(Number.isInteger(viewerRevision) && viewerRevision > 1_000_000_000_000);
  assert.equal(viewer.online, true);
  assert.equal(viewer.serverId, SERVER_ID);
  assert.deepEqual(viewer.frame, {
    imageBase64: JPEG_BASE64,
    mimeType: 'image/jpeg',
    capturedAt: new Date(START_MS).toISOString(),
    width: 1920,
    height: 1080,
    bytes: JPEG_RAW.length,
    revision: viewerRevision,
  });
  assert.equal(viewer.revision, viewerRevision);
  assert.equal(viewer.unchanged, false);

  // Sans bail actif pour cet acteur, l'image reste inaccessible.
  const otherStaff = await service.getScreen(PLAYER_ID, STAFF_B);
  assert.equal(otherStaff.online, true);
  assert.equal(otherStaff.frame, null);
  assert.equal(audits.length, 1);
});

test('renouvellement et expiration : bail prolonge, un seul audit watch, expiration auditee une fois', async () => {
  const { service, audits } = makeHarness();
  await service.watch(PLAYER_ID, true, STAFF_A, CONTEXT);
  assert.equal(audits.length, 1);

  nowMs += 4000;
  const renewed = await service.watch(PLAYER_ID, true, STAFF_A, CONTEXT);
  assert.equal(renewed.expiresAt, new Date(START_MS + 4000 + WATCH_TTL_MS).toISOString());
  assert.equal(audits.length, 1, 'le renouvellement ne cree pas un nouvel audit watch');
  assert.equal(service.ingestFrame(SERVER_ID, jpegFrame()).stored, true);

  // Le bail renouvele doit rester actif au-dela de l'ancienne expiration (T+15 s).
  nowMs = START_MS + 10_000;
  assert.ok((await service.getScreen(PLAYER_ID, STAFF_A)).frame);
  nowMs = START_MS + WATCH_TTL_MS;
  assert.deepEqual(service.agentRequests(SERVER_ID), {
    requests: [STEAM_ID],
    ttlSec: WATCH_TTL_SEC,
  });
  assert.equal(audits.length, 1, 'le bail renouvele ne doit pas expirer a T+15 s');

  nowMs = START_MS + 4000 + WATCH_TTL_MS;
  const expiredView = await service.getScreen(PLAYER_ID, STAFF_A);
  assert.deepEqual(expiredView, {
    online: true,
    serverId: SERVER_ID,
    frame: null,
    frameTtlSec: FRAME_TTL_SEC,
    revision: 0,
    unchanged: false,
  });
  assert.equal(audits.length, 2);
  assert.deepEqual(audits[1], {
    actorId: STAFF_A.id,
    actorLabel: STAFF_A.email,
    action: 'player.screen.stop',
    targetType: 'player',
    targetId: PLAYER_ID,
    metadata: { steamId: STEAM_ID, serverId: SERVER_ID, reason: 'lease_expired' },
    ip: CONTEXT.ip,
    userAgent: CONTEXT.userAgent,
  });

  assert.deepEqual(service.agentRequests(SERVER_ID), {
    requests: [],
    ttlSec: WATCH_TTL_SEC,
  });
  await service.getScreen(PLAYER_ID, STAFF_A);
  assert.equal(audits.length, 2, 'une expiration ne doit etre auditee qu\'une fois');
  assert.deepEqual(service.ingestFrame(SERVER_ID, jpegFrame()), { ok: true, stored: false });
});

test('arret manuel : audit stopped avec le contexte de la requete et purge', async () => {
  const { service, audits } = makeHarness();
  await service.watch(PLAYER_ID, true, STAFF_A, CONTEXT);
  assert.equal(service.ingestFrame(SERVER_ID, jpegFrame()).stored, true);

  nowMs += 1000;
  const stopContext = { ip: '198.51.100.7', userAgent: 'Navigateur-test/2.0' };
  const stopped = await service.watch(PLAYER_ID, false, STAFF_A, stopContext);
  assert.deepEqual(stopped, { watching: false, ttlSec: WATCH_TTL_SEC });
  assert.equal(audits.length, 2);
  assert.deepEqual(audits[1], {
    actorId: STAFF_A.id,
    actorLabel: STAFF_A.email,
    action: 'player.screen.stop',
    targetType: 'player',
    targetId: PLAYER_ID,
    metadata: { steamId: STEAM_ID, serverId: SERVER_ID, reason: 'stopped' },
    ip: stopContext.ip,
    userAgent: stopContext.userAgent,
  });

  assert.deepEqual(service.agentRequests(SERVER_ID), {
    requests: [],
    ttlSec: WATCH_TTL_SEC,
  });
  assert.equal((await service.getScreen(PLAYER_ID, STAFF_A)).frame, null);
  assert.deepEqual(service.ingestFrame(SERVER_ID, jpegFrame()), { ok: true, stored: false });

  await service.watch(PLAYER_ID, false, STAFF_A, stopContext);
  assert.equal(audits.length, 2, 'un second arret ne produit pas de nouvel audit');
});

test('plusieurs observateurs : l arret de l un laisse le bail et l image de l autre actifs', async () => {
  const { service, audits } = makeHarness();
  await service.watch(PLAYER_ID, true, STAFF_A, { ip: '203.0.113.10', userAgent: 'A' });
  await service.watch(PLAYER_ID, true, STAFF_B, { ip: '203.0.113.11', userAgent: 'B' });
  assert.equal(audits.length, 2);
  assert.equal(service.ingestFrame(SERVER_ID, jpegFrame()).stored, true);

  nowMs += 1000;
  await service.watch(PLAYER_ID, false, STAFF_A, { ip: '203.0.113.10', userAgent: 'A' });
  assert.equal(audits.length, 3);
  assert.equal((await service.getScreen(PLAYER_ID, STAFF_A)).frame, null);
  assert.ok((await service.getScreen(PLAYER_ID, STAFF_B)).frame);
  assert.deepEqual(service.agentRequests(SERVER_ID).requests, [STEAM_ID]);

  nowMs = START_MS + 2000;
  const freshBase64 = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff]),
    Buffer.alloc(125, 0x43),
  ]).toString('base64');
  assert.equal(service.ingestFrame(SERVER_ID, jpegFrame({ image: freshBase64 })).stored, true);
  assert.equal((await service.getScreen(PLAYER_ID, STAFF_B)).frame.imageBase64, freshBase64);

  nowMs = START_MS + WATCH_TTL_MS;
  await service.getScreen(PLAYER_ID, STAFF_B);
  assert.equal(audits.length, 4);
  assert.equal(audits[3].action, 'player.screen.stop');
  assert.equal(audits[3].actorId, STAFF_B.id);
  assert.equal(audits[3].metadata.reason, 'lease_expired');
  assert.deepEqual(service.agentRequests(SERVER_ID).requests, []);
  assert.deepEqual(service.ingestFrame(SERVER_ID, jpegFrame()), { ok: true, stored: false });
});

test('TTL image : 10 s atteintes encore diffusee, au-dela retiree sans arreter le bail', async () => {
  const { service, audits } = makeHarness();
  await service.watch(PLAYER_ID, true, STAFF_A, CONTEXT);
  assert.equal(service.ingestFrame(SERVER_ID, jpegFrame()).stored, true);

  nowMs += FRAME_TTL_MS;
  assert.ok((await service.getScreen(PLAYER_ID, STAFF_A)).frame);

  nowMs += 1;
  const afterFrameTtl = await service.getScreen(PLAYER_ID, STAFF_A);
  assert.equal(afterFrameTtl.online, true);
  assert.equal(afterFrameTtl.frame, null);
  assert.equal(audits.length, 1, 'la purge de l\'image ne produit pas d\'audit d\'arret');
  assert.deepEqual(service.agentRequests(SERVER_ID).requests, [STEAM_ID]);

  nowMs = START_MS + WATCH_TTL_MS;
  assert.deepEqual(service.agentRequests(SERVER_ID).requests, []);
  assert.equal(audits.length, 2);
  assert.equal(audits[1].action, 'player.screen.stop');
  assert.equal(audits[1].metadata.reason, 'lease_expired');
});

test('joueur hors ligne ou inconnu : refus explicite et aucun audit', async () => {
  const offline = makeHarness({ online: false });
  await assert.rejects(
    () => offline.service.watch(PLAYER_ID, true, STAFF_A, CONTEXT),
    isHttpError(409, 'PLAYER_OFFLINE'),
  );
  assert.equal(offline.audits.length, 0);
  assert.deepEqual(await offline.service.getScreen(PLAYER_ID, STAFF_A), {
    online: false,
    serverId: null,
    frame: null,
    frameTtlSec: FRAME_TTL_SEC,
    revision: 0,
    unchanged: false,
  });
  assert.deepEqual(offline.service.agentRequests(SERVER_ID), {
    requests: [],
    ttlSec: WATCH_TTL_SEC,
  });

  const harness = makeHarness();
  for (const active of [true, false]) {
    await assert.rejects(
      () => harness.service.watch('absent', active, STAFF_A, CONTEXT),
      isHttpError(404, 'PLAYER_NOT_FOUND'),
    );
  }
  await assert.rejects(
    () => harness.service.getScreen('absent', STAFF_A),
    isHttpError(404, 'PLAYER_NOT_FOUND'),
  );
  assert.equal(harness.audits.length, 0);
});

test('agent obsolete ou version inconnue : observation refusee cote serveur sans audit', async () => {
  const outdated = makeHarness({ agentVersion: '0.2.3' });
  await assert.rejects(
    () => outdated.service.watch(PLAYER_ID, true, STAFF_A, CONTEXT),
    isHttpError(409, 'AGENT_VERSION_UNSUPPORTED'),
  );
  assert.equal(outdated.audits.length, 0);
  assert.deepEqual(outdated.service.agentRequests(SERVER_ID), {
    requests: [],
    ttlSec: WATCH_TTL_SEC,
  });

  // Version absente de l'etat memoire : repli sur la version enregistree en base.
  const dbOutdated = makeHarness({ snapshotVersion: null, agentVersion: '0.2.3' });
  await assert.rejects(
    () => dbOutdated.service.watch(PLAYER_ID, true, STAFF_A, CONTEXT),
    isHttpError(409, 'AGENT_VERSION_UNSUPPORTED'),
  );
  assert.equal(dbOutdated.audits.length, 0);

  const unknown = makeHarness({ agentVersion: null });
  await assert.rejects(
    () => unknown.service.watch(PLAYER_ID, true, STAFF_A, CONTEXT),
    isHttpError(409, 'AGENT_VERSION_UNSUPPORTED'),
  );
  assert.equal(unknown.audits.length, 0);
});

test('ingestion image : format, taille, signature et metadonnees validees', async () => {
  const { service, audits } = makeHarness();
  await service.watch(PLAYER_ID, true, STAFF_A, CONTEXT);

  const reject = (dto, label) => {
    assert.throws(
      () => service.ingestFrame(SERVER_ID, dto),
      (error) => {
        assert.ok(error instanceof BadRequestException, label);
        assert.equal(error.getStatus(), 400, label);
        assert.equal(error.getResponse().code, 'SCREEN_IMAGE_INVALID', label);
        return true;
      },
      label,
    );
  };

  reject(jpegFrame({ image: 'not-base64!' }), 'base64 invalide');
  reject(jpegFrame({ image: 'QUJD' }), 'image trop petite');
  reject(jpegFrame({ image: PNG_BASE64 }), 'signature JPEG attendue');
  reject(jpegFrame({ image: JPEG_BASE64, mimeType: 'image/png' }), 'signature PNG attendue');
  reject(
    jpegFrame({
      image: Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff]),
        Buffer.alloc(600000, 0x45),
      ]).toString('base64'),
    }),
    'image trop volumineuse',
  );
  assert.equal((await service.getScreen(PLAYER_ID, STAFF_A)).frame, null);

  assert.deepEqual(
    service.ingestFrame(SERVER_ID, {
      steamId: STEAM_ID,
      image: `  ${PNG_BASE64}\n`,
      mimeType: 'image/png',
      width: 0,
      height: 0,
    }),
    { ok: true, stored: true },
  );
  const view = await service.getScreen(PLAYER_ID, STAFF_A);
  assert.ok(view.frame);
  assert.equal(view.frame.mimeType, 'image/png');
  assert.equal(view.frame.imageBase64, PNG_BASE64);
  assert.equal(view.frame.width, null);
  assert.equal(view.frame.height, null);
  assert.equal(view.frame.bytes, PNG_RAW.length);
  assert.equal(audits.length, 1);
});

test('since : reponse allegee sans image inchangee, nouvelle revision apres ingestion', async () => {
  const { service, playerLookups } = makeHarness();
  await service.watch(PLAYER_ID, true, STAFF_A, CONTEXT);
  assert.equal(service.ingestFrame(SERVER_ID, jpegFrame()).stored, true);
  const lookupsBeforePoll = playerLookups();
  const first = await service.getScreen(PLAYER_ID, STAFF_A);
  const firstRevision = first.revision;
  // Base horodatee : une nouvelle instance API ne reutilise pas les petites revisions.
  assert.ok(Number.isInteger(firstRevision) && firstRevision > 1_000_000_000_000);
  assert.equal(first.unchanged, false);
  assert.equal(first.frame.revision, firstRevision);

  const compact = await service.getScreen(PLAYER_ID, STAFF_A, firstRevision);
  assert.equal(playerLookups(), lookupsBeforePoll, 'les polls successifs ne relisent pas la base');
  assert.deepEqual(compact, {
    online: true,
    serverId: SERVER_ID,
    frame: null,
    frameTtlSec: FRAME_TTL_SEC,
    revision: firstRevision,
    unchanged: true,
  });

  nowMs += 500;
  const secondBase64 = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff]),
    Buffer.alloc(125, 0x44),
  ]).toString('base64');
  assert.equal(service.ingestFrame(SERVER_ID, jpegFrame({ image: secondBase64 })).stored, true);
  const second = await service.getScreen(PLAYER_ID, STAFF_A, firstRevision);
  const secondRevision = firstRevision + 1;
  assert.equal(second.revision, secondRevision);
  assert.equal(second.unchanged, false);
  assert.equal(second.frame.revision, secondRevision);
  assert.equal(second.frame.imageBase64, secondBase64);

  // Une revision inconnue ou absente renvoie toujours l'image courante.
  assert.equal((await service.getScreen(PLAYER_ID, STAFF_A, 999)).frame.revision, secondRevision);
  assert.equal((await service.getScreen(PLAYER_ID, STAFF_A, null)).frame.revision, secondRevision);

  // Sans bail actif, aucune image ni revision n'est exposee.
  await service.watch(PLAYER_ID, false, STAFF_A, CONTEXT);
  const stopped = await service.getScreen(PLAYER_ID, STAFF_A, secondRevision);
  assert.equal(stopped.frame, null);
  assert.equal(stopped.revision, 0);
  assert.equal(stopped.unchanged, false);
});

test('controleur joueurs : observation reservee a la permission players.screen', () => {
  for (const method of ['watchScreen', 'screenFrame']) {
    assert.deepEqual(
      Reflect.getMetadata(PERMISSIONS_KEY, PlayersController.prototype[method]),
      ['players.screen'],
      `${method} doit exiger players.screen`,
    );
  }
});

test('controleur joueurs : since transmis uniquement si entier positif valide', async () => {
  const calls = [];
  const controller = new PlayersController(
    {},
    {
      getScreen: async (...args) => {
        calls.push(args);
        return args;
      },
    },
  );
  await controller.screenFrame(PLAYER_ID, STAFF_A, '12');
  await controller.screenFrame(PLAYER_ID, STAFF_A, 'abc');
  await controller.screenFrame(PLAYER_ID, STAFF_A, '-3');
  await controller.screenFrame(PLAYER_ID, STAFF_A, undefined);
  assert.deepEqual(calls.map((call) => call[2]), [12, null, null, null]);
});

test('quotas : polling ecran et envoi agent compatibles avec 2 images/s', () => {
  // Cle de metadonnees posee par le decorateur @Throttle de @nestjs/throttler.
  const key = 'THROTTLER:LIMITdefault';
  assert.equal(Reflect.getMetadata(key, PlayersController.prototype.screenFrame), 1200);
  assert.equal(Reflect.getMetadata(key, AgentController.prototype.screenFrame), 3000);
});
