import fs from 'node:fs';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { REDCORE_MODULES } from '../packages/shared/dist/index.js';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const API = 'http://127.0.0.1:4000/api';
const ORIGIN = process.env.APP_ORIGIN || 'http://localhost:3000';
const stamp = Date.now().toString(36);
const results = [];
let cookies = '';

function cookieHeader() {
  return cookies;
}

async function request(urlPath, options = {}) {
  const headers = {
    Origin: ORIGIN,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(cookieHeader() ? { Cookie: cookieHeader() } : {}),
    ...(options.headers || {}),
  };
  const response = await fetch(`${API}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    redirect: 'manual',
  });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  if (setCookies.length > 0) {
    const jar = new Map(cookies ? cookies.split('; ').map((item) => item.split('=')) : []);
    for (const item of setCookies) {
      const pair = item.split(';')[0];
      const index = pair.indexOf('=');
      if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1));
    }
    cookies = [...jar.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { status: response.status, ok: response.ok, data, text };
}

function note(module, test, ok, detail = '') {
  results.push({ module, test, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${module}] ${test}${detail ? ` — ${detail}` : ''}`);
}

async function check(module, test, fn, expected = [200]) {
  try {
    const response = await fn();
    const ok = expected.includes(response.status);
    note(module, test, ok, `HTTP ${response.status}${ok ? '' : ` ${response.text.slice(0, 180)}`}`);
    return ok ? response : null;
  } catch (error) {
    note(module, test, false, error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function agent(serverId, token, urlPath, options = {}) {
  const headers = { 'x-redcore-server': serverId, 'x-redcore-token': token, ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API}${urlPath}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    redirect: 'manual',
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { status: response.status, data, text };
}

async function drainAgentCommands(serverId, token, module) {
  const poll = await agent(serverId, token, '/agent/commands');
  if (poll.status !== 200) {
    note(module, 'agent commandes livrees', false, `HTTP ${poll.status}`);
    return [];
  }
  const commands = poll.data?.commands ?? [];
  for (const command of commands) {
    const result = await agent(serverId, token, `/agent/commands/${command.id}/result`, {
      method: 'POST',
      body: { status: 'DONE', output: `audit local ${command.type}` },
    });
    note(module, `agent resultat ${command.type}`, result.status === 200, `HTTP ${result.status}`);
  }
  return commands;
}

function staticPageFor(href) {
  const clean = href.split('?')[0].replace(/^\//, '');
  if (!clean) return path.join('apps/web/out', 'index.html');
  const direct = path.join('apps/web/out', `${clean}.html`);
  if (fs.existsSync(direct)) return direct;
  return path.join('apps/web/out', clean, 'index.html');
}

async function login() {
  if (!process.env.OWNER_EMAIL || !process.env.OWNER_PASSWORD) {
    throw new Error('OWNER_EMAIL / OWNER_PASSWORD absents du .env local.');
  }
  const response = await check('auth', 'login proprietaire', () =>
    request('/auth/login', {
      method: 'POST',
      body: { email: process.env.OWNER_EMAIL, password: process.env.OWNER_PASSWORD },
    }),
  );
  if (!response) process.exit(1);
}

async function main() {
  console.log('REDCORE — audit local authentifie', new Date().toISOString());
  await login();

  await check('auth', 'session courante', () => request('/auth/me'));
  await check('auth', 'sessions actives', () => request('/auth/sessions'));
  await check('auth', 'protection sans session', () => fetch(`${API}/settings/modules`).then(async (r) => ({ status: r.status, text: await r.text() })), [401]);

  const reads = [
    ['dashboard', '/dashboard'],
    ['servers', '/servers'],
    ['players', '/players'],
    ['monitor', '/monitor'],
    ['map', '/map'],
    ['heatmap', '/heatmap'],
    ['staff', '/users'],
    ['staff', '/roles'],
    ['sanctions', '/sanctions'],
    ['tickets', '/tickets'],
    ['investigations', '/investigations'],
    ['anticheat', '/anticheat'],
    ['anticheat', '/anticheat/rules'],
    ['economy', '/economy'],
    ['darkrp', '/darkrp/jobs'],
    ['addons', '/addons'],
    ['analytics', '/analytics?days=7'],
    ['automations', '/automations'],
    ['backups', '/backups'],
    ['discord', '/discord/status'],
    ['studio', '/studio/snippets'],
    ['ai', '/assistant/status'],
    ['deployments', '/deployments'],
    ['logs', '/logs'],
    ['logs', '/logs/summary'],
    ['audit', '/audit'],
    ['api', '/api-keys'],
    ['settings', '/settings/modules'],
    ['settings', '/settings/branding'],
    ['notifications', '/notifications'],
    ['discord', '/patch-notes/config'],
  ];
  for (const [module, url] of reads) {
    await check(module, `lecture ${url}`, () => request(url));
  }
  const catalogue = await request('/settings/modules');
  const catalogueCounts = { live: 0, partial: 0, planned: 0 };
  for (const entry of catalogue.data?.modules ?? []) {
    if (entry.status in catalogueCounts) catalogueCounts[entry.status] += 1;
  }
  note(
    'catalogue',
    'statuts modules',
    catalogue.status === 200 && catalogueCounts.live === 27 && catalogueCounts.partial === 0 && catalogueCounts.planned === 0,
    `${catalogueCounts.live} live / ${catalogueCounts.partial} partial / ${catalogueCounts.planned} planned`,
  );
  await check('api', 'OpenAPI locale', () => fetch('http://127.0.0.1:4000/api/docs').then((r) => ({ status: r.status, text: '' })));
  await check('api', 'OpenAPI publique', async () => {
    const r = await fetch('http://127.0.0.1:4000/api/openapi.json');
    const data = await r.json().catch(() => null);
    return { status: r.status === 200 && data?.openapi ? 200 : 500, text: r.status === 200 ? 'document openapi servi' : '' };
  });

  const serverCreate = await check('servers', 'creation serveur de test', () =>
    request('/servers', {
      method: 'POST',
      body: { name: `Audit ${stamp}`, environment: 'TEST', maxPlayers: 32, description: 'Audit local' },
    }),
    [201],
  );
  const serverId = serverCreate?.data?.server?.id;
  const agentToken = serverCreate?.data?.agentToken;
  if (!serverId || !agentToken) {
    note('servers', 'serveur de test disponible', false, 'reponse de creation incomplete');
  } else {
    note('servers', 'jeton agent retourne', agentToken.startsWith('rcag_'), `prefixe ${agentToken.slice(0, 8)}`);
    await check('servers', 'lecture serveur', () => request(`/servers/${serverId}`));
    await check('servers', 'mise a jour serveur', () =>
      request(`/servers/${serverId}`, { method: 'PATCH', body: { mapName: 'rp_audit' } }),
    );

    await check('agent', 'heartbeat agent', () =>
      agent(serverId, agentToken, '/agent/heartbeat', {
        method: 'POST',
        body: {
          agentVersion: 'audit-1.0.0',
          map: 'rp_audit',
          gamemode: 'DarkRP',
          metrics: { cpuPercent: 12, ramMb: 512, players: 2, maxPlayers: 32, fps: 60, tickrate: 66, uptimeSec: 120, luaErrors: 0 },
        },
      }),
    );
    await check('agent', 'joueurs + positions', () =>
      agent(serverId, agentToken, '/agent/players', {
        method: 'POST',
        body: {
          players: [
            { steamId: '76561198000000001', name: 'Audit Alpha', job: 'Citoyen', ping: 24, money: 500, health: 100, position: { x: 120, y: -80, z: 0 }, isStaff: false },
            { steamId: '76561198000000002', name: 'Audit Bravo', job: 'Police', ping: 31, money: 900, health: 85, position: { x: -40, y: 160, z: 0 }, isStaff: true },
          ],
        },
      }),
    );
    await check('agent', 'console serveur', () =>
      agent(serverId, agentToken, '/agent/console', {
        method: 'POST',
        body: { lines: [{ stream: 'SERVER', line: 'Audit console locale' }] },
      }),
    );
    await check('agent', 'evenements serveur', () =>
      agent(serverId, agentToken, '/agent/events', {
        method: 'POST',
        body: { events: [{ type: 'CONFIG', severity: 'INFO', message: 'Audit evenement local', metadata: { audit: true } }] },
      }),
    );
    await check('agent', 'inventaire addons', () =>
      agent(serverId, agentToken, '/agent/addons', {
        method: 'POST',
        body: { addons: [{ name: 'audit_addon', version: '1.0.0', workshopId: '123456' }] },
      }),
    );
    await check('agent', 'transactions economie', () =>
      agent(serverId, agentToken, '/agent/economy', {
        method: 'POST',
        body: { transactions: [{ steamId: '76561198000000001', playerName: 'Audit Alpha', amount: 250, balanceAfter: 750, kind: 'salary', reason: 'audit local' }] },
      }),
    );
    await check('agent', 'ticket en jeu', () =>
      agent(serverId, agentToken, '/agent/tickets', {
        method: 'POST',
        body: { playerName: 'Audit Alpha', steamId: '76561198000000001', message: 'Audit ticket en jeu' },
      }),
      [200, 201],
    );

    const rules = await request('/anticheat/rules');
    const ruleKey = rules.data?.rules?.[0]?.key || 'movement.speed';
    await check('agent', 'detection anticheat', () =>
      agent(serverId, agentToken, '/agent/detections', {
        method: 'POST',
        body: {
          detections: [{
            ruleKey,
            steamId: '76561198000000001',
            playerName: 'Audit Alpha',
            severity: 'MEDIUM',
            score: 30,
            message: 'Audit detection locale',
            evidence: { audit: true },
          }],
        },
      }),
    );

    await check('dashboard', 'agents connectes visibles', async () => {
      const r = await request('/dashboard');
      const online = r.data?.kpis?.agentsOnline ?? r.data?.stats?.agentsOnline ?? 0;
      return { ...r, status: r.status === 200 && online >= 1 ? 200 : 500 };
    });
    await check('monitor', 'joueurs live visibles', async () => {
      const r = await request('/monitor');
      const text = JSON.stringify(r.data);
      return { ...r, status: r.status === 200 && text.includes('Audit Alpha') ? 200 : 500 };
    });
    await check('map', 'positions visibles', async () => {
      const r = await request('/map');
      const text = JSON.stringify(r.data);
      return { ...r, status: r.status === 200 && text.includes('Audit Alpha') ? 200 : 500 };
    });
    await check('heatmap', 'echantillons positions', async () => {
      const r = await request('/heatmap?hours=24');
      const maps = Array.isArray(r.data?.maps) ? r.data.maps : [];
      const samples = maps.reduce((total, entry) => total + (entry.sampleCount ?? 0), 0);
      return { ...r, status: r.status === 200 && samples >= 2 ? 200 : 500, text: `sampleCount=${samples}` };
    });
    await check('logs', 'ligne console visible', async () => {
      const r = await request(`/servers/${serverId}/logs`);
      const text = JSON.stringify(r.data);
      return { ...r, status: r.status === 200 && text.includes('Audit console locale') ? 200 : 500 };
    });
    await check('addons', 'addon visible', async () => {
      const r = await request('/addons');
      return { ...r, status: r.status === 200 && JSON.stringify(r.data).includes('audit_addon') ? 200 : 500 };
    });
    const addonScan = await check('addons', 'exploration distante demandee', () =>
      request('/addons/scan', { method: 'POST', body: { serverId } }),
    );
    if (addonScan) {
      await drainAgentCommands(serverId, agentToken, 'addons');
      await check('addons', 'sortie explorateur', async () => {
        const r = await request(`/addons/files?serverId=${serverId}`);
        return { ...r, status: r.status === 200 && JSON.stringify(r.data).toLowerCase().includes('audit local files') ? 200 : 500 };
      });
    }
    await check('economy', 'transaction visible', async () => {
      const r = await request('/economy?hours=24');
      return { ...r, status: r.status === 200 && JSON.stringify(r.data).includes('Audit Alpha') ? 200 : 500 };
    });
    await check('economy', 'correction controlee', () =>
      request('/economy/corrections', {
        method: 'POST',
        body: { steamId: '76561198000000001', amount: -100, reason: 'Audit correction locale' },
      }),
    [201, 200]);
    await check('economy', 'classes de richesse et anomalies', async () => {
      const r = await request('/economy?hours=24');
      const ok = r.status === 200 && Array.isArray(r.data?.summary?.wealth) && Array.isArray(r.data?.summary?.anomalies);
      return { ...r, status: ok ? 200 : 500 };
    });
    await check('analytics', 'agregations', async () => {
      const r = await request('/analytics?days=7');
      const ok = r.status === 200 && Array.isArray(r.data?.series) && Array.isArray(r.data?.servers);
      return { ...r, status: ok ? 200 : 500 };
    });
    await check('analytics', 'export CSV', async () => {
      const r = await fetch(`${API}/analytics/export.csv?days=7`, { headers: { Cookie: cookieHeader(), Origin: ORIGIN } });
      const text = await r.text();
      return { status: r.status === 200 && text.startsWith('jour,') ? 200 : 500, text: text.slice(0, 40) };
    });
    await check('anticheat', 'detection visible', async () => {
      const r = await request('/anticheat/detections');
      return { ...r, status: r.status === 200 ? 200 : 500 };
    });

    const consoleCommand = await check('console', 'commande console agent', () =>
      request(`/servers/${serverId}/console`, { method: 'POST', body: { command: 'say audit' } }),
      [200, 201],
    );
    if (consoleCommand) {
      await drainAgentCommands(serverId, agentToken, 'console');
      await check('console', 'historique commande', async () => {
        const r = await request(`/servers/${serverId}/commands`);
        return { ...r, status: r.status === 200 && JSON.stringify(r.data).includes('CONSOLE') ? 200 : 500 };
      });
    }

    const playerCommand = await check('players', 'commande joueur KICK', () =>
      request(`/servers/${serverId}/commands`, {
        method: 'POST',
        body: { type: 'KICK', payload: { steamId: '76561198000000002', reason: 'audit local' } },
      }),
      [200, 201, 202],
    );
    if (playerCommand) await drainAgentCommands(serverId, agentToken, 'players');

    const sanction = await check('sanctions', 'creation WARN', () =>
      request('/sanctions', {
        method: 'POST',
        body: {
          type: 'WARN',
          scope: 'SERVER',
          steamId: '76561198000000001',
          reason: 'Audit sanction locale',
          serverId,
          applyImmediately: true,
        },
      }),
      [201],
    );
    if (sanction?.data?.sanction?.id) {
      await check('agent', 'sanctions actives', () => agent(serverId, agentToken, '/agent/sanctions'));
      await drainAgentCommands(serverId, agentToken, 'sanctions');
      await check('sanctions', 'revocation', () =>
        request(`/sanctions/${sanction.data.sanction.id}/revoke`, { method: 'POST', body: { reason: 'audit termine' } }),
      );
    }

    const ticket = await check('tickets', 'creation ticket web', () =>
      request('/tickets', { method: 'POST', body: { subject: `Audit ticket ${stamp}`, category: 'GENERAL', body: 'Ticket audit local' } }),
      [201],
    );
    if (ticket?.data?.ticket?.id) {
      const id = ticket.data.ticket.id;
      await check('tickets', 'detail + message', async () => {
        await request(`/tickets/${id}`);
        return request(`/tickets/${id}/messages`, { method: 'POST', body: { body: 'Message audit local' } });
      }, [201]);
      await check('tickets', 'changement statut', () => request(`/tickets/${id}`, { method: 'PATCH', body: { status: 'IN_PROGRESS' } }));
    }

    const caseCreate = await check('investigations', 'creation dossier', () =>
      request('/investigations', { method: 'POST', body: { title: `Audit dossier ${stamp}`, summary: 'Dossier audit local', priority: 'NORMAL' } }),
      [201],
    );
    if (caseCreate?.data?.case?.id) {
      const id = caseCreate.data.case.id;
      await check('investigations', 'detail dossier', () => request(`/investigations/${id}`));
      await check('investigations', 'acces nominatifs', () => request(`/investigations/${id}/access`));
      await check('investigations', 'export PDF', async () => {
        const r = await fetch(`${API}/investigations/${id}/export.pdf`, { headers: { Cookie: cookieHeader(), Origin: ORIGIN } });
        const buffer = Buffer.from(await r.arrayBuffer());
        return {
          status: r.status === 200 && buffer.subarray(0, 4).toString() === '%PDF' ? 200 : 500,
          text: `${buffer.length} octets`,
        };
      });
      await check('investigations', 'ajout preuve', () =>
        request(`/investigations/${id}/entries`, { method: 'POST', body: { kind: 'EVIDENCE', body: 'Preuve audit locale', url: 'https://example.com/audit' } }),
      [201]);
      await check('investigations', 'changement statut', () => request(`/investigations/${id}`, { method: 'PATCH', body: { status: 'IN_PROGRESS' } }));
    }

    const job = await check('darkrp', 'creation metier', () =>
      request('/darkrp/jobs', { method: 'POST', body: { key: `audit_job_${stamp}`, name: 'Audit Job', category: 'Audit', salary: 100, maxPlayers: 2, weapons: ['weapon_pistol'], commands: [] } }),
      [201],
    );
    if (job?.data?.job?.id) {
      const id = job.data.job.id;
      await check('darkrp', 'modification metier', () => request(`/darkrp/jobs/${id}`, { method: 'PATCH', body: { salary: 150 } }));
      await check('darkrp', 'publication locale', () => request(`/darkrp/jobs/${id}/status`, { method: 'POST', body: { status: 'LIVE' } }));
      const darkrpDeploy = await check('darkrp', 'deploiement agent', () =>
        request('/darkrp/deploy', { method: 'POST', body: { serverId } }),
      );
      if (darkrpDeploy) {
        await drainAgentCommands(serverId, agentToken, 'darkrp');
        await check('darkrp', 'deploiement reussi', async () => {
          const r = await request('/deployments');
          const row = r.data?.deployments?.find((item) => item.version?.startsWith('darkrp-'));
          return { ...r, status: r.status === 200 && row?.status === 'SUCCEEDED' ? 200 : 500, text: JSON.stringify(row) };
        });
      }
    }

    const snippet = await check('studio', 'creation extrait', () =>
      request('/studio/snippets', { method: 'POST', body: { name: `Audit snippet ${stamp}`, content: 'print("audit local")\n' } }),
      [201],
    );
    const snippetId = snippet?.data?.snippet?.id;
    if (snippetId) {
      await check('studio', 'analyse extrait', () => request('/studio/analyze', { method: 'POST', body: { content: 'print("audit")\n' } }), [200, 201]);
      await check('studio', 'modification extrait', () => request(`/studio/snippets/${snippetId}`, { method: 'PATCH', body: { content: 'print("audit v2")\n' } }));
    }

    if (snippetId) {
      const deployment = await check('deployments', 'creation deploiement', () =>
        request('/deployments', { method: 'POST', body: { environment: 'TEST', version: `audit-${stamp}-a`, serverId, snippetId } }),
        [201],
      );
      const deploymentId = deployment?.data?.deployment?.id;
      if (deploymentId) {
        await check('deployments', 'approbation', () => request(`/deployments/${deploymentId}/approve`, { method: 'POST' }));
        await check('deployments', 'execution agent', () => request(`/deployments/${deploymentId}/execute`, { method: 'POST' }));
        await drainAgentCommands(serverId, agentToken, 'deployments');
        await check('deployments', 'statut SUCCEEDED', async () => {
          const r = await request('/deployments');
          const row = r.data?.deployments?.find((item) => item.id === deploymentId);
          return { ...r, status: r.status === 200 && row?.status === 'SUCCEEDED' ? 200 : 500, text: JSON.stringify(row) };
        });
      }

      const second = await check('deployments', 'second deploiement', () =>
        request('/deployments', { method: 'POST', body: { environment: 'TEST', version: `audit-${stamp}-b`, serverId, snippetId } }),
        [201],
      );
      const secondId = second?.data?.deployment?.id;
      if (secondId) {
        await check('deployments', 'seconde approbation', () => request(`/deployments/${secondId}/approve`, { method: 'POST' }));
        await check('deployments', 'seconde execution', () => request(`/deployments/${secondId}/execute`, { method: 'POST' }));
        await drainAgentCommands(serverId, agentToken, 'deployments');
        await check('deployments', 'rollback', () => request(`/deployments/${secondId}/rollback`, { method: 'POST' }));
        await drainAgentCommands(serverId, agentToken, 'deployments');
        await check('deployments', 'statut ROLLED_BACK', async () => {
          const r = await request('/deployments');
          const row = r.data?.deployments?.find((item) => item.id === secondId);
          return { ...r, status: r.status === 200 && row?.status === 'ROLLED_BACK' ? 200 : 500, text: JSON.stringify(row) };
        });
      }
    }

    const apiKey = await check('api', 'creation cle API TEST', () =>
      request('/api-keys', {
        method: 'POST',
        body: {
          name: `Audit key ${stamp}`,
          permissions: ['dashboard.view'],
          environment: 'TEST',
          quotaPerHour: 120,
        },
      }),
      [201],
    );
    const apiKeyId = apiKey?.data?.id;
    const apiKeyToken = apiKey?.data?.token;
    if (apiKeyId && apiKeyToken) {
      const read = await fetch(`${API}/dashboard`, {
        headers: { Authorization: `Bearer ${apiKeyToken}`, Origin: ORIGIN },
      });
      note('api', 'cle TEST en lecture', read.status === 200, `HTTP ${read.status}`);
      const write = await fetch(`${API}/notifications/read-all`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKeyToken}`, Origin: ORIGIN },
      });
      note('api', 'cle TEST en lecture seule', write.status === 403, `HTTP ${write.status}`);
      await check('api', 'quota et environnement modifiables', () =>
        request(`/api-keys/${apiKeyId}`, { method: 'PATCH', body: { quotaPerHour: 90, environment: 'TEST' } }),
      );
      await check('api', 'revocation cle API', () => request(`/api-keys/${apiKeyId}`, { method: 'DELETE' }));
    }

    const role = await check('staff', 'creation role de test', () =>
      request('/roles', { method: 'POST', body: { name: `Audit Role ${stamp}`, description: 'Audit local', permissions: ['dashboard.view'], priority: 1 } }),
      [201],
    );
    const roleId = role?.data?.role?.id;
    if (roleId) {
      const user = await check('staff', 'creation utilisateur de test', () =>
        request('/users', {
          method: 'POST',
          body: { email: `audit-${stamp}@example.com`, displayName: 'Audit User', roleId, password: `Audit!${stamp}Aa1` },
        }),
        [201],
      );
      if (user?.data?.user?.id) {
        await check('staff', 'modification utilisateur', () => request(`/users/${user.data.user.id}`, { method: 'PATCH', body: { displayName: 'Audit User 2' } }));
        await check('staff', 'suppression utilisateur', () => request(`/users/${user.data.user.id}`, { method: 'DELETE' }));
      }
      await check('staff', 'suppression role', () => request(`/roles/${roleId}`, { method: 'DELETE' }));
    }

    const automation = await check('automations', 'creation regle', () =>
      request('/automations', {
        method: 'POST',
        body: {
          name: `Audit auto ${stamp}`,
          enabled: true,
          trigger: { type: 'INTERVAL', everyMinutes: 60 },
          actions: [{ type: 'NOTIFY', title: 'Audit auto', body: 'Audit local', level: 'INFO' }],
        },
      }),
      [201],
    );
    if (automation?.data?.automation?.id) {
      const id = automation.data.automation.id;
      await check('automations', 'execution manuelle', () => request(`/automations/${id}/run`, { method: 'POST', body: {} }), [200]);
      await check('automations', 'journal execution', async () => {
        const r = await request(`/automations/${id}`);
        return { ...r, status: r.status === 200 && (r.data?.runs ?? []).length >= 1 ? 200 : 500 };
      });
      await check('automations', 'suppression regle', () => request(`/automations/${id}`, { method: 'DELETE' }));
    }

    const backup = await check('backups', 'creation archive', () =>
      request('/backups', { method: 'POST', body: { label: `Audit backup ${stamp}`, scope: 'CONFIG' } }),
      [201],
    );
    if (backup?.data?.backup?.id) {
      const id = backup.data.backup.id;
      await check('backups', 'verification empreinte', () => request(`/backups/${id}/verify`, { method: 'POST' }));
      await check('backups', 'restauration selective', () =>
        request(`/backups/${id}/restore`, { method: 'POST', body: { confirm: `Audit backup ${stamp}` } }),
      [200, 201]);
      await check('backups', 'suppression archive', () => request(`/backups/${id}`, { method: 'DELETE' }));
    }

    await check('discord', 'envoi sans webhook = erreur explicite', () =>
      request('/discord/test', { method: 'POST', body: {} }),
      [503, 400, 429],
    );

    await check('settings', 'desactivation module', () => request('/settings/modules/studio', { method: 'PATCH', body: { enabled: false } }));
    await check('settings', 'reactivation module', () => request('/settings/modules/studio', { method: 'PATCH', body: { enabled: true } }));
    await check('notifications', 'marquer tout lu', () => request('/notifications/read-all', { method: 'POST' }), [200, 201]);
    await check('realtime', 'ticket websocket', () => request('/realtime/ticket', { method: 'POST' }), [200, 201]);
    await check('ai', 'assistant sans cle = erreur explicite', () => request('/assistant/chat', { method: 'POST', body: { messages: [{ role: 'user', content: 'audit' }] } }), [503]);
    await check('discord', 'generation IA sans cle = erreur explicite', () => request('/patch-notes/generate', { method: 'POST', body: { source: 'audit local' } }), [503, 400]);
    await check('servers', 'Pterodactyl non configure = etat explicite', () => request(`/servers/${serverId}/resources`));
    await check('servers', 'alimentation sans Pterodactyl refusee', () => request(`/servers/${serverId}/power`, { method: 'POST', body: { action: 'restart' } }), [400, 409]);

    await check('servers', 'suppression serveur de test', () => request(`/servers/${serverId}`, { method: 'DELETE' }));
  }

  for (const module of REDCORE_MODULES) {
    const file = staticPageFor(module.href);
    note(module.key, `page exportee ${module.href}`, fs.existsSync(file), file);
  }
}

try {
  await main();
} catch (error) {
  console.error('AUDIT FATAL', error instanceof Error ? error.stack : error);
  process.exitCode = 1;
} finally {
  const groups = new Map();
  for (const result of results) {
    const current = groups.get(result.module) || { pass: 0, fail: 0 };
    current[result.ok ? 'pass' : 'fail'] += 1;
    groups.set(result.module, current);
  }
  console.log('\n=== BILAN PAR MODULE ===');
  for (const [module, count] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${module}: ${count.pass} OK, ${count.fail} echec(s)`);
  }
  const failed = results.filter((result) => !result.ok);
  console.log(`\nTOTAL: ${results.length - failed.length}/${results.length} OK, ${failed.length} echec(s)`);
  if (failed.length > 0) {
    console.log('\nECHECS:');
    for (const failure of failed) console.log(`- [${failure.module}] ${failure.test}: ${failure.detail}`);
    process.exitCode = 1;
  }
}
