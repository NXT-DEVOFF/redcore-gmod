import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'tests-resilience-api-0123456789abcdef0123456789abcdef';
process.env.APP_ENCRYPTION_KEY = Buffer.from(
  Array.from({ length: 32 }, (_, index) => index + 1),
).toString('base64');
process.env.DATABASE_URL = 'mysql://redcore:redcore@127.0.0.1:3306/redcore_test';
process.env.APP_ORIGIN = 'http://localhost:3000';

const require = createRequire(import.meta.url);
require('reflect-metadata');
const {
  configureHttpServer,
  installProcessErrorHandlers,
  HTTP_HEADERS_TIMEOUT_MS,
  HTTP_KEEP_ALIVE_TIMEOUT_MS,
  HTTP_REQUEST_TIMEOUT_MS,
} = require('../dist/common/runtime.js');
const { withTimeout } = require('../dist/common/timeout.js');
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const { HealthController } = require('../dist/health/health.controller.js');
const { MaintenanceService } = require('../dist/maintenance/maintenance.service.js');
const { AutomationsService } = require('../dist/automations/automations.service.js');
const { BackupsService } = require('../dist/backups/backups.service.js');
const { AllExceptionsFilter } = require('../dist/common/filters/all-exceptions.filter.js');
const { Prisma } = require('@prisma/client');

test('serveur HTTP : timeouts keep-alive coherents avec nginx', () => {
  const server = createServer();
  configureHttpServer(server);
  assert.equal(server.keepAliveTimeout, HTTP_KEEP_ALIVE_TIMEOUT_MS);
  assert.equal(server.headersTimeout, HTTP_HEADERS_TIMEOUT_MS);
  assert.equal(server.requestTimeout, HTTP_REQUEST_TIMEOUT_MS);
  assert.equal(server.timeout, 0);
  assert.ok(server.keepAliveTimeout > 60_000, 'plus long que le keepalive_timeout nginx par defaut');
  assert.ok(server.headersTimeout > server.keepAliveTimeout);
  server.close();
});

test('withTimeout : rejette une operation bloquee sans attendre indefiniment', async () => {
  const start = Date.now();
  await assert.rejects(
    () => withTimeout(new Promise(() => {}), 25, 'test'),
    /test : delai de 25 ms depasse/,
  );
  assert.ok(Date.now() - start < 500);
  assert.equal(await withTimeout(Promise.resolve('ok'), 100, 'test'), 'ok');
});

test('PrismaService.ping : renvoie false si la base ne repond pas dans le delai', async () => {
  const fake = Object.create(PrismaService.prototype);
  fake.$queryRaw = () => new Promise(() => {});
  const start = Date.now();
  assert.equal(await fake.ping(30), false);
  assert.ok(Date.now() - start < 500);
});

test('PrismaService.ping : mutualise les sondes concurrentes', async () => {
  const fake = Object.create(PrismaService.prototype);
  let calls = 0;
  fake.$queryRaw = () => {
    calls += 1;
    return new Promise(() => {});
  };
  const [first, second] = await Promise.all([fake.ping(30), fake.ping(30)]);
  assert.equal(first, false);
  assert.equal(second, false);
  assert.equal(calls, 1);
});

test('erreurs Prisma : une panne de base renvoie 503 DATABASE_UNAVAILABLE', () => {
  const filter = new AllExceptionsFilter();
  const run = (error) => {
    let statusCode = 0;
    let body = null;
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({
          headersSent: false,
          status(code) {
            statusCode = code;
            return {
              json(payload) {
                body = payload;
              },
            };
          },
        }),
        getRequest: () => ({
          method: 'GET',
          path: '/api/agent/commands',
          originalUrl: '/api/agent/commands',
          headers: {},
        }),
      }),
    };
    filter.catch(error, host);
    return { statusCode, body };
  };

  for (const code of ['P1001', 'P1002', 'P1008', 'P1017', 'P2024']) {
    const result = run(
      new Prisma.PrismaClientKnownRequestError('db down', { code, clientVersion: '6.16.2' }),
    );
    assert.equal(result.statusCode, 503, code);
    assert.equal(result.body.code, 'DATABASE_UNAVAILABLE', code);
  }
});

test('processus : les rejets isoles sont journalises, trois exceptions forcent un arret propre', () => {
  const target = new EventEmitter();
  const logged = [];
  let fatal = 0;
  installProcessErrorHandlers(
    { error: (message) => logged.push(message) },
    () => {
      fatal += 1;
    },
    target,
  );
  target.emit('unhandledRejection', new Error('rejet isole'));
  assert.equal(fatal, 0);
  assert.equal(logged.length, 1);
  target.emit('uncaughtException', new Error('erreur 1'));
  target.emit('uncaughtException', new Error('erreur 2'));
  assert.equal(fatal, 0);
  target.emit('uncaughtException', new Error('erreur 3'));
  assert.equal(fatal, 1);
});

test('sante : etat degrade si la base est down, sans bloquer', async () => {
  const controller = new HealthController(
    { ping: async () => false },
    { status: async () => 'disabled' },
  );
  const result = await controller.health();
  assert.equal(result.status, 'degraded');
  assert.equal(result.database, 'down');
  assert.equal(result.redis, 'disabled');
});

test('maintenance : une erreur base n empeche pas le nettoyage memoire', async () => {
  let pruned = 0;
  const service = new MaintenanceService(
    {
      gameServer: {
        findMany: async () => {
          throw new Error('db down');
        },
      },
    },
    {
      prune: () => {
        pruned += 1;
      },
      isAgentOnline: () => false,
    },
    { isConfigured: async () => false },
    {},
    { notifyPermission: async () => undefined },
  );
  await service.tick();
  assert.equal(pruned, 1);
});

test('maintenance : la retention echouee est journalisee sans rejet non gere', async () => {
  const prisma = new Proxy(
    {},
    {
      get: (_target, property) =>
        property === 'consoleLog'
          ? {
              deleteMany: async () => {
                throw new Error('db down');
              },
            }
          : { deleteMany: async () => ({ count: 0 }) },
    },
  );
  const service = new MaintenanceService(prisma, {}, {}, {}, {});
  await service.applyRetention();
  await service.applyRetention();
});

test('automatisations : une automatisation en echec n arrete pas les suivantes', async () => {
  const automations = [
    { id: 'a1', trigger: { type: 'INTERVAL', everyMinutes: 1 }, actions: [], lastRunAt: null },
    { id: 'a2', trigger: { type: 'INTERVAL', everyMinutes: 1 }, actions: [], lastRunAt: null },
  ];
  const created = [];
  const prisma = {
    automation: {
      findMany: async () => automations,
      update: async ({ where }) => ({ id: where.id }),
    },
    automationRun: {
      create: async ({ data }) => {
        if (data.automationId === 'a1') throw new Error('db fail');
        created.push(data.automationId);
        return {
          id: 'run-2',
          status: data.status,
          triggerLabel: data.triggerLabel,
          detail: data.detail,
          actionsRun: data.actionsRun,
          startedAt: data.startedAt,
          finishedAt: data.finishedAt,
        };
      },
      findMany: async () => [],
      deleteMany: async () => ({ count: 0 }),
    },
  };
  const service = new AutomationsService(prisma, {}, {}, {});
  await service.scheduledTick();
  assert.deepEqual(created, ['a2']);
});

test('sauvegardes : une erreur de lecture du planning ne fait pas planter le cron', async () => {
  const service = new BackupsService(
    {
      moduleState: {
        findUnique: async () => {
          throw new Error('db down');
        },
      },
    },
    {},
  );
  await service.scheduledTick();
});
