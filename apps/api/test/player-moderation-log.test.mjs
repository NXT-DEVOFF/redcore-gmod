import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'tests-non-regression-journal-0123456789abcdef0123456789';
process.env.APP_ENCRYPTION_KEY = Buffer.from(
  Array.from({ length: 32 }, (_, index) => index + 1),
).toString('base64');
process.env.DATABASE_URL = 'mysql://redcore:redcore@127.0.0.1:3306/redcore_test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { PlayersService } = require('../dist/players/players.service.js');
const { PlayersController } = require('../dist/players/players.controller.js');
const { PERMISSIONS_KEY } = require('../dist/common/decorators/permissions.decorator.js');

const PLAYER_ID = 'player-1';
const SERVER_ID = 'server-1';
const OTHER_SERVER_ID = 'server-2';
const STEAM_ID = '76561198000000001';
const OTHER_STEAM_ID = '76561198000000002';
const NOW_MS = Date.parse('2026-12-16T12:00:00.000Z');
const LOG_LIMIT = 60;

const PLAYER = {
  id: PLAYER_ID,
  steamId: STEAM_ID,
  steamId32: '4382033',
  name: 'Joueur Test',
  avatarUrl: null,
  firstSeenAt: new Date('2026-12-01T10:00:00.000Z'),
  lastSeenAt: new Date('2026-12-16T11:30:00.000Z'),
  totalPlaytimeSec: 5400,
  riskScore: 20,
  notes: null,
  tags: null,
};

function command(overrides = {}) {
  return {
    id: 'cmd-1',
    serverId: SERVER_ID,
    type: 'KICK',
    payload: { steamId: STEAM_ID, reason: 'Insultes' },
    status: 'DONE',
    output: 'Joueur expulse.',
    error: null,
    requestedById: 'user-alice',
    createdAt: new Date('2026-12-16T10:00:00.000Z'),
    deliveredAt: new Date('2026-12-16T10:00:01.000Z'),
    completedAt: new Date('2026-12-16T10:00:05.000Z'),
    requestedBy: { id: 'user-alice', displayName: 'Alice Modo', email: 'alice@example.test' },
    ...overrides,
  };
}

function sanction(overrides = {}) {
  return {
    id: 'sanction-1',
    type: 'TEMPBAN',
    scope: 'SERVER',
    steamId: STEAM_ID,
    playerId: PLAYER_ID,
    serverId: SERVER_ID,
    reason: 'Triche',
    evidence: null,
    ip: null,
    createdById: 'user-charlie',
    createdByLabel: 'Charlie Admin',
    expiresAt: new Date(NOW_MS + 72 * 3_600_000),
    revokedAt: null,
    revokedByLabel: null,
    revokedReason: null,
    createdAt: new Date('2026-12-16T09:55:00.000Z'),
    ...overrides,
  };
}

function screenAudit(overrides = {}) {
  return {
    id: 'audit-screen-1',
    actorId: 'user-alice',
    actorLabel: 'alice@example.test',
    action: 'player.screen.watch',
    targetType: 'player',
    targetId: PLAYER_ID,
    metadata: { steamId: STEAM_ID, serverId: SERVER_ID },
    ip: '203.0.113.10',
    userAgent: 'test',
    createdAt: new Date('2026-12-16T09:58:00.000Z'),
    actor: { id: 'user-alice', displayName: 'Alice Modo', email: 'alice@example.test' },
    ...overrides,
  };
}

function makeHarness({
  commands = [],
  sanctions = [],
  screenLogs = [],
  authorAudits = [],
  sessions = [],
} = {}) {
  const calls = {
    commands: null,
    sanctions: null,
    screenAuditLogs: 0,
    screenAuditArgs: null,
    authorAuditLogs: 0,
    authorAuditArgs: null,
  };
  const prisma = {
    player: {
      findUnique: async ({ where }) => (where.id === PLAYER_ID ? { ...PLAYER } : null),
    },
    playerIdentity: { findMany: async () => [] },
    playerSession: { findMany: async () => sessions },
    playerJobStat: { findMany: async () => [] },
    sanction: {
      findMany: async (args) => {
        calls.sanctions = args;
        return sanctions;
      },
    },
    steamAccount: { findUnique: async () => null },
    agentCommand: {
      findMany: async (args) => {
        calls.commands = args;
        return commands;
      },
    },
    auditLog: {
      findMany: async (args) => {
        if (Array.isArray(args?.where?.OR)) {
          calls.authorAuditLogs += 1;
          calls.authorAuditArgs = args;
          return authorAudits;
        }
        calls.screenAuditLogs += 1;
        calls.screenAuditArgs = args;
        return screenLogs;
      },
    },
    gameServer: {
      findMany: async ({ where }) => {
        const ids = where?.id?.in ?? [];
        return [
          { id: SERVER_ID, name: 'Serveur RP', slug: 'rp', agentLastSeenAt: null, agentVersion: null, status: 'ONLINE' },
          { id: OTHER_SERVER_ID, name: 'Serveur Test', slug: 'test', agentLastSeenAt: null, agentVersion: null, status: 'ONLINE' },
        ].filter((server) => ids.includes(server.id));
      },
    },
  };
  const liveState = {
    onlineAgents: () => [],
    getPlayers: () => [],
    findPlayer: () => null,
    isAgentOnline: () => false,
    getSnapshot: () => ({ connected: false, lastSeenAt: null, agentVersion: null }),
  };
  const service = new PlayersService(prisma, liveState);
  return { service, calls };
}

function actor(permissions) {
  return {
    id: 'viewer-1',
    email: 'viewer@example.test',
    permissions,
  };
}

test('journal unifie : actions avec resultat, sanctions et observations tries par date avec auteur', async () => {
  const realNow = Date.now;
  Date.now = () => NOW_MS;
  try {
    const { service, calls } = makeHarness({
      sessions: [
        {
          id: 'session-1',
          serverId: SERVER_ID,
          startedAt: new Date('2026-12-16T08:00:00.000Z'),
          endedAt: null,
          durationSec: 600,
        },
      ],
      commands: [
        command(),
        command({
          id: 'cmd-message',
          type: 'MESSAGE',
          payload: { steamId: STEAM_ID, text: 'Bonjour en jeu' },
          status: 'FAILED',
          output: 'Joueur introuvable ou deconnecte.',
          error: null,
          requestedById: 'user-bob',
          requestedBy: { id: 'user-bob', displayName: '', email: 'bob@example.test' },
          createdAt: new Date('2026-12-16T09:50:00.000Z'),
          completedAt: new Date('2026-12-16T09:50:02.000Z'),
        }),
        command({
          id: 'cmd-other-player',
          payload: { steamId: OTHER_STEAM_ID, reason: 'Autre joueur' },
          createdAt: new Date('2026-12-16T09:59:30.000Z'),
        }),
      ],
      sanctions: [
        sanction(),
        sanction({
          id: 'sanction-revoked',
          type: 'BAN',
          scope: 'NETWORK',
          serverId: null,
          reason: 'Comportement toxique',
          createdAt: new Date('2026-12-16T09:40:00.000Z'),
          expiresAt: null,
          revokedAt: new Date('2026-12-16T09:45:00.000Z'),
          revokedByLabel: 'Alice Modo',
          revokedReason: 'Appel accepte',
        }),
        sanction({
          id: 'sanction-expired',
          type: 'WARN',
          scope: 'NETWORK',
          serverId: null,
          reason: 'Rappel des regles',
          createdAt: new Date('2026-12-16T09:30:00.000Z'),
          expiresAt: new Date('2026-12-16T09:31:00.000Z'),
        }),
      ],
      screenLogs: [
        screenAudit({
          id: 'audit-stop',
          action: 'player.screen.stop',
          metadata: { steamId: STEAM_ID, serverId: SERVER_ID, reason: 'stopped' },
          createdAt: new Date('2026-12-16T09:59:00.000Z'),
        }),
        screenAudit(),
        screenAudit({
          id: 'audit-expired',
          action: 'player.screen.stop',
          metadata: { steamId: STEAM_ID, serverId: SERVER_ID, reason: 'lease_expired' },
          createdAt: new Date('2026-12-16T09:20:00.000Z'),
        }),
      ],
    });

    const detail = await service.detail(PLAYER_ID, { includeScreenLog: true });

    assert.equal(calls.commands.where.payload.path, '$.steamId');
    assert.equal(calls.commands.where.payload.equals, STEAM_ID);
    assert.equal(calls.commands.take, LOG_LIMIT);
    assert.equal(calls.sanctions.take, LOG_LIMIT);
    assert.equal(calls.screenAuditLogs, 1);
    assert.equal(calls.authorAuditLogs, 0);
    assert.equal(calls.screenAuditArgs.where.targetId, PLAYER_ID);
    assert.deepEqual(calls.screenAuditArgs.where.action.in, ['player.screen.watch', 'player.screen.stop']);

    assert.equal(detail.sanctions.length, 3);
    assert.deepEqual(
      detail.moderationLog.map((entry) => entry.id),
      [
        'action:cmd-1',
        'screen:audit-stop',
        'screen:audit-screen-1',
        'sanction:sanction-1',
        'action:cmd-message',
        'sanction:sanction-revoked',
        'sanction:sanction-expired',
        'screen:audit-expired',
      ],
    );

    const action = detail.moderationLog.find((entry) => entry.id === 'action:cmd-1');
    assert.deepEqual(action, {
      id: 'action:cmd-1',
      kind: 'ACTION',
      at: '2026-12-16T10:00:00.000Z',
      completedAt: '2026-12-16T10:00:05.000Z',
      authorLabel: 'Alice Modo',
      commandId: 'cmd-1',
      title: 'Expulsion',
      detail: 'Motif : Insultes',
      status: 'DONE',
      statusLabel: 'Terminée',
      result: 'Joueur expulse.',
      serverName: 'Serveur RP',
    });

    const failedMessage = detail.moderationLog.find((entry) => entry.id === 'action:cmd-message');
    assert.equal(failedMessage.statusLabel, 'Échec');
    assert.equal(failedMessage.result, 'Joueur introuvable ou deconnecte.');
    assert.equal(failedMessage.authorLabel, 'bob@example.test');
    assert.equal(failedMessage.detail, 'Message : « Bonjour en jeu »');

    const activeSanction = detail.moderationLog.find((entry) => entry.id === 'sanction:sanction-1');
    assert.equal(activeSanction.kind, 'SANCTION');
    assert.equal(activeSanction.title, 'Bannissement temporaire');
    assert.equal(activeSanction.status, 'ACTIVE');
    assert.equal(activeSanction.statusLabel, 'Active');
    assert.equal(activeSanction.authorLabel, 'Charlie Admin');
    assert.equal(activeSanction.scope, 'SERVER');
    assert.equal(activeSanction.serverName, 'Serveur RP');

    const revoked = detail.moderationLog.find((entry) => entry.id === 'sanction:sanction-revoked');
    assert.equal(revoked.status, 'REVOKED');
    assert.equal(revoked.statusLabel, 'Levée');
    assert.equal(revoked.revokedByLabel, 'Alice Modo');
    assert.equal(revoked.revokedReason, 'Appel accepte');
    assert.equal(revoked.serverName, null);

    const expired = detail.moderationLog.find((entry) => entry.id === 'sanction:sanction-expired');
    assert.equal(expired.status, 'EXPIRED');
    assert.equal(expired.statusLabel, 'Expirée');

    const watch = detail.moderationLog.find((entry) => entry.id === 'screen:audit-screen-1');
    assert.deepEqual(watch, {
      id: 'screen:audit-screen-1',
      kind: 'SCREEN',
      at: '2026-12-16T09:58:00.000Z',
      authorLabel: 'Alice Modo',
      title: 'Observation d’écran',
      detail: 'Début de l’observation de l’écran en jeu.',
      status: 'WATCH',
      statusLabel: 'Début',
      serverName: 'Serveur RP',
    });

    const stop = detail.moderationLog.find((entry) => entry.id === 'screen:audit-stop');
    assert.equal(stop.status, 'STOPPED');
    assert.equal(stop.statusLabel, 'Arrêt');
    assert.equal(stop.detail, 'Fin de l’observation demandée par le staff.');

    const expiredWatch = detail.moderationLog.find((entry) => entry.id === 'screen:audit-expired');
    assert.equal(expiredWatch.status, 'EXPIRED');
    assert.equal(expiredWatch.statusLabel, 'Expirée');
    assert.equal(expiredWatch.detail, 'Fin automatique : bail d’observation expiré.');
  } finally {
    Date.now = realNow;
  }
});

test('statuts d action : en attente, transmise, expiree et auteur supprime retrouve par l audit', async () => {
  const { service, calls } = makeHarness({
    commands: [
      command({
        id: 'cmd-pending',
        type: 'FREEZE',
        payload: { steamId: STEAM_ID },
        status: 'PENDING',
        output: null,
        completedAt: null,
        // Etat reel apres suppression du compte : la FK onDelete SetNull a efface l'identifiant.
        requestedById: null,
        requestedBy: null,
        createdAt: new Date('2026-12-16T10:10:00.000Z'),
      }),
      command({
        id: 'cmd-delivered',
        type: 'TELEPORT',
        payload: { steamId: STEAM_ID, x: 12, y: -4, z: 88 },
        status: 'DELIVERED',
        output: null,
        completedAt: null,
        requestedById: 'user-alice',
        requestedBy: { id: 'user-alice', displayName: 'Alice Modo', email: 'alice@example.test' },
        createdAt: new Date('2026-12-16T10:09:00.000Z'),
      }),
      command({
        id: 'cmd-expired',
        type: 'SLAY',
        payload: { steamId: STEAM_ID },
        status: 'EXPIRED',
        output: null,
        error: null,
        requestedById: null,
        requestedBy: null,
        createdAt: new Date('2026-12-16T10:08:00.000Z'),
      }),
      command({
        id: 'cmd-failed',
        type: 'SET_JOB',
        payload: { steamId: STEAM_ID, job: 'police' },
        status: 'FAILED',
        output: null,
        error: 'Metier inconnu : police',
        requestedById: 'user-alice',
        requestedBy: { id: 'user-alice', displayName: 'Alice Modo', email: 'alice@example.test' },
        createdAt: new Date('2026-12-16T10:07:00.000Z'),
      }),
    ],
    authorAudits: [
      { actorLabel: 'ancien.modo@example.test', metadata: { commandId: 'cmd-pending' } },
      { actorLabel: 'autre@example.test', metadata: { commandId: 'cmd-inconnu' } },
    ],
  });

  const detail = await service.detail(PLAYER_ID);

  assert.equal(calls.authorAuditLogs, 1);
  assert.equal(calls.screenAuditLogs, 0);
  assert.deepEqual(
    calls.authorAuditArgs.where.OR.map((clause) => clause.metadata.equals).sort(),
    ['cmd-expired', 'cmd-pending'],
  );
  assert.equal(calls.authorAuditArgs.where.OR[0].metadata.path, '$.commandId');

  const pending = detail.moderationLog.find((entry) => entry.id === 'action:cmd-pending');
  assert.equal(pending.statusLabel, 'En attente');
  assert.equal(pending.result, 'En attente de prise en charge par l’agent.');
  assert.equal(pending.authorLabel, 'ancien.modo@example.test');
  assert.equal(pending.detail, null);

  const delivered = detail.moderationLog.find((entry) => entry.id === 'action:cmd-delivered');
  assert.equal(delivered.statusLabel, 'Transmise');
  assert.equal(delivered.result, 'Transmise à l’agent, résultat en attente.');
  assert.equal(delivered.detail, 'Destination : 12, -4, 88');

  const expired = detail.moderationLog.find((entry) => entry.id === 'action:cmd-expired');
  assert.equal(expired.statusLabel, 'Expirée');
  assert.equal(expired.result, 'Commande expirée avant exécution.');
  assert.equal(expired.authorLabel, 'Auteur inconnu');

  const failed = detail.moderationLog.find((entry) => entry.id === 'action:cmd-failed');
  assert.equal(failed.statusLabel, 'Échec');
  assert.equal(failed.result, 'Metier inconnu : police');
  assert.equal(failed.detail, 'Métier : police');
});

test('limite du journal : plus de 50 sanctions retournees, 65 ramenees aux 60 plus recentes', async () => {
  const manySanctions = (count) =>
    Array.from({ length: count }, (_, index) =>
      sanction({
        id: `sanction-${index}`,
        type: 'WARN',
        scope: 'NETWORK',
        serverId: null,
        createdAt: new Date(NOW_MS - (index + 1) * 60_000),
        expiresAt: null,
        revokedAt: null,
      }),
    );

  const under = makeHarness({ sanctions: manySanctions(57) });
  const underDetail = await under.service.detail(PLAYER_ID);
  assert.equal(under.calls.sanctions.take, LOG_LIMIT);
  assert.equal(underDetail.moderationLog.length, 57);
  assert.equal(underDetail.moderationLog[56].id, 'sanction:sanction-56');
  assert.equal(underDetail.sanctions.length, 25);

  const over = makeHarness({ sanctions: manySanctions(65) });
  const overDetail = await over.service.detail(PLAYER_ID);
  assert.equal(overDetail.moderationLog.length, LOG_LIMIT);
  assert.equal(overDetail.moderationLog[0].id, 'sanction:sanction-0');
  assert.equal(overDetail.moderationLog[59].id, 'sanction:sanction-59');
  assert.equal(overDetail.moderationLog.some((entry) => entry.id === 'sanction:sanction-60'), false);
});

test('observations d ecran masquees sans permission players.screen', async () => {
  const { service, calls } = makeHarness({
    commands: [command()],
    sanctions: [sanction()],
    screenLogs: [screenAudit()],
  });

  const detail = await service.detail(PLAYER_ID, {
    includeSteamAccount: false,
    includeScreenLog: false,
  });

  assert.equal(calls.screenAuditLogs, 0);
  assert.equal(calls.authorAuditLogs, 0);
  assert.deepEqual(
    detail.moderationLog.map((entry) => entry.kind),
    ['ACTION', 'SANCTION'],
  );
  assert.equal(detail.moderationLog.some((entry) => entry.kind === 'SCREEN'), false);
});

test('le controleur transmet les permissions steam et ecran au journal, detail reserve a players.view', async () => {
  assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, PlayersController.prototype.detail), ['players.view']);

  const calls = [];
  const controller = new PlayersController(
    {
      detail: async (id, options) => {
        calls.push({ id, options });
        return { ok: true };
      },
    },
    {},
  );

  await controller.detail(PLAYER_ID, actor(['players.view']));
  await controller.detail(
    PLAYER_ID,
    actor(['players.view', 'steam-accounts.view', 'players.screen']),
  );
  await controller.detail(PLAYER_ID, actor(['*']));

  assert.deepEqual(calls, [
    {
      id: PLAYER_ID,
      options: { includeSteamAccount: false, includeScreenLog: false },
    },
    {
      id: PLAYER_ID,
      options: { includeSteamAccount: true, includeScreenLog: true },
    },
    {
      id: PLAYER_ID,
      options: { includeSteamAccount: true, includeScreenLog: true },
    },
  ]);
});

test('joueur inconnu : 404 et aucune lecture du journal', async () => {
  const { service, calls } = makeHarness();
  await assert.rejects(
    () => service.detail('absent', { includeScreenLog: true }),
    (error) => {
      assert.equal(error.getStatus(), 404);
      assert.equal(error.getResponse().code, 'PLAYER_NOT_FOUND');
      return true;
    },
  );
  assert.equal(calls.commands, null);
  assert.equal(calls.screenAuditLogs, 0);
  assert.equal(calls.authorAuditLogs, 0);
});
