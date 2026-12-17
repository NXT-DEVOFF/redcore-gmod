import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'tests-non-regression-commandes-agent-0123456789abcdef';
process.env.APP_ENCRYPTION_KEY = Buffer.from(
  Array.from({ length: 32 }, (_, index) => index + 1),
).toString('base64');
process.env.DATABASE_URL = 'mysql://redcore:redcore@127.0.0.1:3306/redcore_test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const { AgentService } = require('../dist/agent/agent.service.js');

const SERVER_ID = 'server-1';

function makeHarness(rows = []) {
  const calls = { findMany: [], updateMany: [] };
  const prisma = {
    agentCommand: {
      findMany: async (args) => {
        calls.findMany.push(args);
        return rows;
      },
      updateMany: async (args) => {
        calls.updateMany.push(args);
        return { count: rows.length };
      },
    },
  };
  const service = new AgentService(prisma, {}, {}, {}, {}, {}, {});
  return { service, calls };
}

test('commandes agent : livraison initiale et reprise des commandes DELIVERED non confirmees', async () => {
  const createdAt = new Date('2026-12-17T10:00:00.000Z');
  const { service, calls } = makeHarness([
    {
      id: 'cmd-1',
      type: 'KICK',
      payload: { steamId: '76561198000000001', reason: 'test' },
      createdAt,
      status: 'PENDING',
    },
  ]);

  const before = Date.now();
  const result = await service.pollCommands({ id: SERVER_ID, name: 'Serveur', slug: 'rp' });
  const after = Date.now();

  assert.equal(calls.findMany.length, 1);
  const where = calls.findMany[0].where;
  assert.equal(where.serverId, SERVER_ID);
  assert.deepEqual(where.OR[0], { status: 'PENDING' });
  assert.equal(where.OR[1].status, 'DELIVERED');
  const staleBefore = where.OR[1].deliveredAt.lt;
  assert.ok(staleBefore instanceof Date);
  const age = before - staleBefore.getTime();
  const maxAge = after - staleBefore.getTime();
  assert.ok(age >= 29_000, 'seuil de reprise proche de 30 s');
  assert.ok(maxAge <= 31_000, 'seuil de reprise proche de 30 s');

  assert.equal(calls.updateMany.length, 1);
  assert.deepEqual(calls.updateMany[0].where.id.in, ['cmd-1']);
  assert.deepEqual(calls.updateMany[0].where.status.in, ['PENDING', 'DELIVERED']);
  assert.equal(calls.updateMany[0].data.status, 'DELIVERED');
  assert.ok(calls.updateMany[0].data.deliveredAt instanceof Date);

  assert.deepEqual(result.commands, [
    {
      id: 'cmd-1',
      type: 'kick',
      payload: { steamId: '76561198000000001', reason: 'test' },
      createdAt: createdAt.toISOString(),
    },
  ]);
});

test('commandes agent : aucune mise a jour quand la file est vide', async () => {
  const { service, calls } = makeHarness([]);
  const result = await service.pollCommands({ id: SERVER_ID, name: 'Serveur', slug: 'rp' });
  assert.deepEqual(result.commands, []);
  assert.equal(calls.updateMany.length, 0);
});
