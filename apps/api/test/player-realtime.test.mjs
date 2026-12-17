import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'tests-non-regression-temps-reel-0123456789abcdef0123456789';
process.env.APP_ENCRYPTION_KEY = Buffer.from(
  Array.from({ length: 32 }, (_, index) => index + 1),
).toString('base64');
process.env.DATABASE_URL = 'mysql://redcore:redcore@127.0.0.1:3306/redcore_test';
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.AGENT_OFFLINE_AFTER_SEC = '90';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const shared = require('@redcore/shared');
const { PlayersService } = require('../dist/players/players.service.js');
const { SanctionsService } = require('../dist/sanctions/sanctions.service.js');
const { AgentService } = require('../dist/agent/agent.service.js');
const { MaintenanceService } = require('../dist/maintenance/maintenance.service.js');
const { RealtimeGateway } = require('../dist/realtime/realtime.gateway.js');

const PLAYER_ID = 'player-1';
const SERVER_ID = 'server-1';
const STEAM_ID = '76561198000000001';
const NOW_MS = Date.parse('2026-12-16T12:00:00.000Z');

const PLAYER = {
  id: PLAYER_ID,
  steamId: STEAM_ID,
  steamId32: '4382033',
  name: 'Joueur Test',
  avatarUrl: null,
  lastServerId: SERVER_ID,
  firstSeenAt: new Date('2026-12-01T10:00:00.000Z'),
  lastSeenAt: new Date('2026-12-16T11:30:00.000Z'),
  totalPlaytimeSec: 5400,
  riskScore: 20,
  notes: null,
  tags: null,
};

const LIVE_PLAYER = {
  steamId: STEAM_ID,
  name: 'Joueur Test',
  job: 'Citoyen',
  ping: 42,
  money: 1500,
  health: 100,
  isStaff: false,
  position: { x: 1, y: 2, z: 3 },
};

function makePlayerHarness({
  server: serverOverrides = {},
  live = LIVE_PLAYER,
  agentOnline = true,
  snapshot = { connected: true, lastSeenAt: new Date(NOW_MS - 5_000).toISOString(), agentVersion: '0.2.3' },
} = {}) {
  const server = {
    id: SERVER_ID,
    name: 'Serveur RP',
    slug: 'rp',
    agentLastSeenAt: new Date(NOW_MS - 5_000),
    agentVersion: '0.2.3',
    status: 'ONLINE',
    ...serverOverrides,
  };
  const prisma = {
    player: { findUnique: async ({ where }) => (where.id === PLAYER_ID ? { ...PLAYER, lastServerId: server.id } : null) },
    playerIdentity: { findMany: async () => [] },
    playerSession: { findMany: async () => [] },
    playerJobStat: { findMany: async () => [] },
    sanction: { findMany: async () => [] },
    steamAccount: { findUnique: async () => null },
    agentCommand: { findMany: async () => [] },
    auditLog: { findMany: async () => [] },
    gameServer: {
      findMany: async ({ where }) => (where?.id?.in?.includes(server.id) ? [server] : []),
    },
  };
  const liveState = {
    onlineAgents: () => (agentOnline ? [server.id] : []),
    getPlayers: () => (live ? [live] : []),
    findPlayer: () => null,
    isAgentOnline: () => agentOnline,
    getSnapshot: () => snapshot,
  };
  return new PlayersService(prisma, liveState);
}

test('versions agent : 0.2.10 est plus recente que 0.2.5 et une version inconnue est non supportee', () => {
  assert.equal(shared.MIN_AGENT_VERSION, '0.2.5');
  assert.equal(shared.isAgentVersionSupported('0.2.5'), true);
  assert.equal(shared.isAgentVersionOutdated('0.2.5'), false);
  assert.equal(shared.isAgentVersionOutdated('0.2.4'), true);
  assert.equal(shared.isAgentVersionSupported('0.2.4'), false);
  assert.equal(shared.isAgentVersionSupported('0.2.10'), true);
  assert.equal(shared.isAgentVersionSupported('0.3'), true);
  assert.equal(shared.isAgentVersionSupported('v0.2.5'), true);
  assert.equal(shared.isAgentVersionOutdated(null), false);
  assert.equal(shared.isAgentVersionSupported(null), false);
  assert.equal(shared.isAgentVersionSupported('version-inconnue'), false);
  assert.equal(shared.compareAgentVersions('0.2.10', '0.2.5'), 1);
});

test('detail joueur : agent en ligne anterieur a 0.2.5 signale comme obsolete', async () => {
  const service = makePlayerHarness({
    server: { agentVersion: '0.2.3', agentLastSeenAt: new Date(NOW_MS - 4_000) },
    snapshot: { connected: true, lastSeenAt: new Date(NOW_MS - 4_000).toISOString(), agentVersion: '0.2.3' },
    agentOnline: true,
  });
  const detail = await service.detail(PLAYER_ID);
  assert.equal(detail.player.online, true);
  assert.equal(detail.agent.serverId, SERVER_ID);
  assert.equal(detail.agent.serverName, 'Serveur RP');
  assert.equal(detail.agent.online, true);
  assert.equal(detail.agent.version, '0.2.3');
  assert.equal(detail.agent.minimumVersion, '0.2.5');
  assert.equal(detail.agent.outdated, true);
  assert.equal(detail.agent.versionSupported, false);
  assert.equal(detail.agent.offlineAfterSec, 90);
  assert.equal(detail.agent.lastSeenAt, new Date(NOW_MS - 4_000).toISOString());
});

test('detail joueur : agent hors ligne sur le dernier serveur conserve sa derniere version', async () => {
  const oldSeen = new Date(NOW_MS - 600_000);
  const service = makePlayerHarness({
    server: { agentVersion: '0.2.5', agentLastSeenAt: oldSeen },
    snapshot: { connected: false, lastSeenAt: null, agentVersion: null },
    agentOnline: false,
    live: null,
  });
  const detail = await service.detail(PLAYER_ID);
  assert.equal(detail.player.online, false);
  assert.equal(detail.agent.serverId, SERVER_ID);
  assert.equal(detail.agent.online, false);
  assert.equal(detail.agent.version, '0.2.5');
  assert.equal(detail.agent.outdated, false);
  assert.equal(detail.agent.versionSupported, true);
  assert.equal(detail.agent.lastSeenAt, oldSeen.toISOString());
});

test('detail joueur : version live prioritaire, 0.2.10 supportee, version absente non supportee', async () => {
  const supported = makePlayerHarness({
    server: { agentVersion: '0.2.3' },
    snapshot: { connected: true, lastSeenAt: new Date(NOW_MS).toISOString(), agentVersion: '0.2.10' },
    agentOnline: true,
  });
  const supportedDetail = await supported.detail(PLAYER_ID);
  assert.equal(supportedDetail.agent.version, '0.2.10');
  assert.equal(supportedDetail.agent.outdated, false);
  assert.equal(supportedDetail.agent.versionSupported, true);

  const unknown = makePlayerHarness({
    server: { agentVersion: null },
    snapshot: { connected: true, lastSeenAt: new Date(NOW_MS).toISOString(), agentVersion: null },
    agentOnline: true,
  });
  const unknownDetail = await unknown.detail(PLAYER_ID);
  assert.equal(unknownDetail.agent.version, null);
  assert.equal(unknownDetail.agent.outdated, false);
  assert.equal(unknownDetail.agent.versionSupported, false);
  assert.equal(unknownDetail.agent.online, true);
});

function makeSanctionHarness() {
  const emitted = [];
  const row = {
    id: 'sanction-1',
    type: 'WARN',
    scope: 'NETWORK',
    steamId: STEAM_ID,
    playerId: PLAYER_ID,
    serverId: null,
    reason: 'Rappel des regles',
    evidence: null,
    createdById: 'user-alice',
    createdByLabel: 'Alice Modo',
    expiresAt: null,
    revokedAt: null,
    revokedByLabel: null,
    revokedReason: null,
    createdAt: new Date(NOW_MS),
  };
  const prisma = {
    player: { findUnique: async () => ({ id: PLAYER_ID }) },
    sanction: {
      create: async ({ data }) => ({ ...row, ...data, id: row.id }),
      findUnique: async () => row,
      update: async ({ data }) => ({ ...row, ...data }),
    },
  };
  const liveState = {
    onlineAgents: () => [],
    getPlayers: () => [],
  };
  const realtime = {
    emitSanctionsChanged: (steamId, playerId) => emitted.push({ steamId, playerId }),
  };
  const service = new SanctionsService(
    prisma,
    { log: async () => undefined },
    liveState,
    { notifyPermission: async () => undefined },
    realtime,
  );
  return { service, emitted };
}

test('sanctions : creation et levee diffusent sanctions:updated avec steamId et playerId', async () => {
  const { service, emitted } = makeSanctionHarness();
  const actor = { id: 'user-alice', email: 'alice@example.test', displayName: 'Alice Modo' };
  await service.create(
    { scope: 'NETWORK', type: 'WARN', steamId: STEAM_ID, reason: 'Rappel des regles', applyImmediately: false },
    actor,
  );
  assert.deepEqual(emitted, [{ steamId: STEAM_ID, playerId: PLAYER_ID }]);

  await service.revoke('sanction-1', { reason: 'Erreur de moderation' }, actor);
  assert.deepEqual(emitted, [
    { steamId: STEAM_ID, playerId: PLAYER_ID },
    { steamId: STEAM_ID, playerId: PLAYER_ID },
  ]);
});

test('passerelle temps reel : joueurs, sanctions et presence agent diffusent aux permissions adaptees', () => {
  const events = [];
  const gateway = new RealtimeGateway(null, null, null);
  gateway.server = {
    to: (rooms) => ({
      emit: (event, payload) => events.push({ rooms, event, payload }),
    }),
  };

  gateway.emitPlayers(SERVER_ID, [LIVE_PLAYER], '0.2.5');
  assert.equal(events[0].event, 'players:updated');
  assert.ok(events[0].rooms.includes('perm:players.view'));
  assert.ok(events[0].rooms.includes(`server:${SERVER_ID}:players`));
  assert.equal(events[0].payload.serverId, SERVER_ID);
  assert.equal(events[0].payload.agentVersion, '0.2.5');
  assert.ok(Number.isFinite(Date.parse(events[0].payload.at)));

  gateway.emitSanctionsChanged(STEAM_ID, PLAYER_ID);
  assert.equal(events[1].event, 'sanctions:updated');
  assert.ok(events[1].rooms.includes('perm:players.view'));
  assert.ok(events[1].rooms.includes('perm:sanctions.view'));
  assert.equal(events[1].payload.steamId, STEAM_ID);
  assert.equal(events[1].payload.playerId, PLAYER_ID);

  gateway.emitAgentPresence(SERVER_ID, {
    online: false,
    version: '0.2.5',
    minimumVersion: '0.2.5',
    outdated: false,
    versionSupported: true,
    lastSeenAt: new Date(NOW_MS).toISOString(),
  });
  assert.equal(events[2].event, 'agent:presence');
  assert.ok(events[2].rooms.includes('perm:players.view'));
  assert.ok(events[2].rooms.includes('perm:servers.view'));
  assert.equal(events[2].payload.serverId, SERVER_ID);
  assert.equal(events[2].payload.online, false);
});

test('heartbeat agent : presence diffusee au retour et au changement de version uniquement', async () => {
  const presence = [];
  const makeService = ({ wasOnline, previousVersion, dbVersion }) => {
    const liveState = {
      isAgentOnline: () => wasOnline,
      getSnapshot: () => ({ connected: wasOnline, lastSeenAt: null, agentVersion: previousVersion }),
      recordHeartbeat: () => ({ shouldPersistMetric: false }),
    };
    const prisma = {
      gameServer: {
        findUnique: async () => ({ maintenance: false, status: 'ONLINE', agentVersion: dbVersion }),
        update: async () => ({}),
      },
      serverEvent: { create: async () => ({}) },
      serverMetric: { create: async () => ({}) },
    };
    const realtime = {
      emitServersChanged: () => undefined,
      emitServerStatus: () => undefined,
      emitMetrics: () => undefined,
      emitAgentPresence: (serverId, payload) => presence.push({ serverId, payload }),
    };
    return new AgentService(
      prisma,
      liveState,
      realtime,
      {},
      {},
      { onMetrics: async () => undefined },
      {},
    );
  };
  const agent = { id: SERVER_ID, name: 'Serveur RP', slug: 'rp' };
  const dto = (agentVersion) => ({
    agentVersion,
    map: 'rp_downtown',
    gamemode: 'DarkRP',
    metrics: { players: 2, maxPlayers: 32, cpuPercent: 10, ramMb: 512, fps: 60 },
  });

  await makeService({ wasOnline: false, previousVersion: null, dbVersion: null }).heartbeat(agent, dto('0.2.3'));
  assert.equal(presence.length, 1);
  assert.equal(presence[0].serverId, SERVER_ID);
  assert.equal(presence[0].payload.online, true);
  assert.equal(presence[0].payload.version, '0.2.3');
  assert.equal(presence[0].payload.outdated, true);
  assert.equal(presence[0].payload.versionSupported, false);

  await makeService({ wasOnline: true, previousVersion: '0.2.3', dbVersion: '0.2.3' }).heartbeat(agent, dto('0.2.3'));
  assert.equal(presence.length, 1);

  await makeService({ wasOnline: true, previousVersion: '0.2.3', dbVersion: '0.2.3' }).heartbeat(agent, dto('0.2.5'));
  assert.equal(presence.length, 2);
  assert.equal(presence[1].payload.version, '0.2.5');
  assert.equal(presence[1].payload.outdated, false);
  assert.equal(presence[1].payload.versionSupported, true);
});

test('maintenance : la bascule hors ligne diffuse agent:presence une seule fois', async () => {
  const presence = [];
  const server = {
    id: SERVER_ID,
    name: 'Serveur RP',
    status: 'OFFLINE',
    maintenance: false,
    agentLastSeenAt: new Date(Date.now() - 120_000),
    agentVersion: '0.2.3',
    agentTokenHash: 'hash',
    pterodactylIdentifier: null,
  };
  let serverUpdates = 0;
  const makeService = (alreadySignalled, liveOnline = false) =>
    new MaintenanceService(
      {
        gameServer: {
          findMany: async () => [server],
          update: async () => {
            serverUpdates += 1;
            return {};
          },
        },
        serverEvent: {
          findFirst: async () => (alreadySignalled ? { id: 'event-offline' } : null),
          create: async () => ({}),
        },
      },
      { isAgentOnline: () => liveOnline },
      {},
      {
        emitAgentPresence: (serverId, payload) => presence.push({ serverId, payload }),
        emitServerStatus: () => undefined,
      },
      { notifyPermission: async () => undefined },
    );

  await makeService(false).detectOfflineAgents();
  assert.equal(presence.length, 1);
  assert.equal(presence[0].serverId, SERVER_ID);
  assert.equal(presence[0].payload.online, false);
  assert.equal(presence[0].payload.version, '0.2.3');
  assert.equal(presence[0].payload.outdated, true);
  assert.equal(presence[0].payload.lastSeenAt, server.agentLastSeenAt.toISOString());

  await makeService(true).detectOfflineAgents();
  assert.equal(presence.length, 1);

  // Un etat memoire encore frais (snapshots joueurs recus) ne doit pas etre declare hors ligne.
  await makeService(false, true).detectOfflineAgents();
  assert.equal(presence.length, 1);
  assert.equal(serverUpdates, 0);
});
