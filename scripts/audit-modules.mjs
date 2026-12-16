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
    ['portal', '/portal/posts'],
    ['appeals', '/appeals'],
    ['rewards', '/rewards'],
    ['reports', '/reports'],
    ['themes', '/themes'],
    ['widgets', '/widgets'],
    ['marketplace', '/marketplace'],
    ['handover', '/handover'],
    ['polls', '/polls'],
    ['events', '/events'],
    ['knowledge', '/knowledge'],
    ['recruitment', '/recruitment'],
    ['planning', '/planning'],
    ['goals', '/goals'],
    ['steam-accounts', '/steam-accounts'],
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
    catalogue.status === 200 && catalogueCounts.live === 42 && catalogueCounts.partial === 0 && catalogueCounts.planned === 0,
    `${catalogueCounts.live} live / ${catalogueCounts.partial} partial / ${catalogueCounts.planned} planned`,
  );
  await check('api', 'OpenAPI locale', () => fetch('http://127.0.0.1:4000/api/docs').then((r) => ({ status: r.status, text: '' })));
  await check('api', 'OpenAPI publique', async () => {
    const r = await fetch('http://127.0.0.1:4000/api/openapi.json');
    const data = await r.json().catch(() => null);
    return { status: r.status === 200 && data?.openapi ? 200 : 500, text: r.status === 200 ? 'document openapi servi' : '' };
  });

  await check('portal', 'portail public sans session', async () => {
    const r = await fetch(`${API}/portal`);
    const data = await r.json().catch(() => null);
    return {
      status: r.status === 200 && Array.isArray(data?.servers) && Array.isArray(data?.posts) ? 200 : 500,
      text: r.status === 200 ? `${data.servers.length} serveur(s), ${data.posts.length} actualite(s)` : '',
    };
  });
  await check('portal', 'lecture des posts refusee sans session', async () => {
    const r = await fetch(`${API}/portal/posts`);
    return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
  });
  const portalPost = await check('portal', 'creation actualite brouillon', () =>
    request('/portal/posts', {
      method: 'POST',
      body: {
        title: `Audit portail ${stamp}`,
        excerpt: 'Resume de test',
        content: 'Contenu de test pour le portail joueur.',
        pinned: true,
        status: 'DRAFT',
      },
    }),
    [201],
  );
  const portalPostId = portalPost?.data?.post?.id;
  if (portalPostId) {
    await check('portal', 'refus titre nul en modification', () =>
      request(`/portal/posts/${portalPostId}`, { method: 'PATCH', body: { title: null } }),
      [400],
    );
    await check('portal', 'brouillon absent du portail public', async () => {
      const r = await fetch(`${API}/portal`);
      const data = await r.json().catch(() => null);
      const hidden = Array.isArray(data?.posts) && !data.posts.some((post) => post.id === portalPostId);
      return { status: hidden ? 200 : 500, text: hidden ? 'absent' : 'visible' };
    });
    await check('portal', 'publication actualite', () =>
      request(`/portal/posts/${portalPostId}`, { method: 'PATCH', body: { status: 'PUBLISHED' } }),
    );
    await check('portal', 'actualite publiee visible sur le portail public', async () => {
      const r = await fetch(`${API}/portal`);
      const data = await r.json().catch(() => null);
      const visible = Array.isArray(data?.posts) && data.posts.some((post) => post.id === portalPostId);
      return { status: visible ? 200 : 500, text: visible ? 'visible' : 'absente' };
    });
    await check('portal', 'suppression actualite', () => request(`/portal/posts/${portalPostId}`, { method: 'DELETE' }));
  }

  const serverCreate = await check('servers', 'creation serveur de test', () =>
    request('/servers', {
      method: 'POST',
      body: { name: `Audit ${stamp}`, environment: 'TEST', maxPlayers: 32, description: 'Audit local' },
    }),
    [201],
  );
  const serverId = serverCreate?.data?.server?.id;
  const agentToken = serverCreate?.data?.agentToken;
  const portalTestSlug = serverCreate?.data?.server?.slug;
  if (!serverId || !agentToken) {
    note('servers', 'serveur de test disponible', false, 'reponse de creation incomplete');
  } else {
    note('servers', 'jeton agent retourne', agentToken.startsWith('rcag_'), `prefixe ${agentToken.slice(0, 8)}`);
    const steamBase = 76561197960265728n;
    const steamNumeric = steamBase + BigInt(3_000_000_000 + (Date.now() % 900_000_000));
    const steamIdValue = steamNumeric.toString();
    const steamId32Value = (steamNumeric - steamBase).toString();
    await check('portal', 'serveur TEST absent du portail public', async () => {
      const r = await fetch(`${API}/portal`);
      const data = await r.json().catch(() => null);
      const hidden = Array.isArray(data?.servers) && !data.servers.some((server) => server.slug === portalTestSlug);
      return { status: hidden ? 200 : 500, text: hidden ? 'absent' : 'visible' };
    });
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
          metrics: { cpuPercent: 12, ramMb: 512, players: 3, maxPlayers: 32, fps: 60, tickrate: 66, uptimeSec: 120, luaErrors: 0 },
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
            { steamId: steamIdValue, name: 'Audit Steam Player', job: 'Citoyen', ping: 28, money: 100, health: 100, position: { x: 10, y: 20, z: 0 }, isStaff: false },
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
    const rewardCatalog = await check('rewards', 'creation prime catalogue', () =>
      request('/rewards/catalog', {
        method: 'POST',
        body: { name: `Audit prime ${stamp}`, description: 'Prime audit local', amount: 1500 },
      }),
      [201],
    );
    const rewardId = rewardCatalog?.data?.reward?.id;
    const itemRewardCatalog = await check('rewards', 'creation prime objet', () =>
      request('/rewards/catalog', {
        method: 'POST',
        body: {
          name: `Audit objet ${stamp}`,
          description: 'Prime objet audit local',
          kind: 'ITEM',
          itemClass: 'weapon_pistol',
          quantity: 3,
          enabled: true,
        },
      }),
      [201],
    );
    const itemRewardId = itemRewardCatalog?.data?.reward?.id;
    const vehicleRewardCatalog = await check('rewards', 'creation prime vehicule', () =>
      request('/rewards/catalog', {
        method: 'POST',
        body: {
          name: `Audit vehicule ${stamp}`,
          description: 'Prime vehicule audit local',
          kind: 'VEHICLE',
          itemClass: 'prop_vehicle_jeep',
          quantity: 1,
          enabled: true,
        },
      }),
      [201],
    );
    const vehicleRewardId = vehicleRewardCatalog?.data?.reward?.id;
    await check('rewards', 'creation objet sans classe refusee', () =>
      request('/rewards/catalog', {
        method: 'POST',
        body: { name: `Audit objet invalide ${stamp}`, kind: 'ITEM', quantity: 1 },
      }),
      [400],
    );
    await check('rewards', 'creation vehicule avec montant refusee', () =>
      request('/rewards/catalog', {
        method: 'POST',
        body: { name: `Audit vehicule invalide ${stamp}`, kind: 'VEHICLE', itemClass: 'prop_vehicle_jeep', amount: 500 },
      }),
      [400],
    );
    const switchRewardCatalog = await check('rewards', 'creation prime pour changement de type', () =>
      request('/rewards/catalog', {
        method: 'POST',
        body: {
          kind: 'MONEY',
          name: `Audit transition ${stamp}`,
          description: '',
          amount: 500,
          enabled: true,
        },
      }),
      [201],
    );
    const switchRewardId = switchRewardCatalog?.data?.reward?.id;
    if (switchRewardId) {
      await check('rewards', 'changement type argent vers objet', async () => {
        const r = await request(`/rewards/catalog/${switchRewardId}`, {
          method: 'PATCH',
          body: {
            kind: 'ITEM',
            name: `Audit transition ${stamp}`,
            description: '',
            itemClass: 'weapon_pistol',
            quantity: 2,
            enabled: true,
          },
        });
        const ok =
          r.status === 200 &&
          r.data?.reward?.kind === 'ITEM' &&
          r.data?.reward?.itemClass === 'weapon_pistol' &&
          r.data?.reward?.quantity === 2 &&
          r.data?.reward?.amount === 0;
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('rewards', 'changement type objet vers vehicule', async () => {
        const r = await request(`/rewards/catalog/${switchRewardId}`, {
          method: 'PATCH',
          body: {
            kind: 'VEHICLE',
            name: `Audit transition ${stamp}`,
            description: '',
            itemClass: 'prop_vehicle_jeep',
            quantity: 1,
            enabled: true,
          },
        });
        const ok =
          r.status === 200 &&
          r.data?.reward?.kind === 'VEHICLE' &&
          r.data?.reward?.itemClass === 'prop_vehicle_jeep' &&
          r.data?.reward?.quantity === 1 &&
          r.data?.reward?.amount === 0;
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('rewards', 'changement type vehicule vers argent', async () => {
        const r = await request(`/rewards/catalog/${switchRewardId}`, {
          method: 'PATCH',
          body: {
            kind: 'MONEY',
            name: `Audit transition ${stamp}`,
            description: '',
            amount: 750,
            enabled: true,
          },
        });
        const ok =
          r.status === 200 &&
          r.data?.reward?.kind === 'MONEY' &&
          r.data?.reward?.itemClass === null &&
          r.data?.reward?.quantity === 1 &&
          r.data?.reward?.amount === 750;
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('rewards', 'suppression prime changement de type', () =>
        request(`/rewards/catalog/${switchRewardId}`, { method: 'DELETE' }),
      );
    }
    await check('rewards', 'commande GIVE_MONEY refusee par endpoint generique', () =>
      request(`/servers/${serverId}/commands`, {
        method: 'POST',
        body: { type: 'GIVE_MONEY', payload: { grantId: 'audit', steamId: '76561198000000001', amount: 1, reason: 'audit' } },
      }),
      [400],
    );
    await check('rewards', 'commande GIVE_ITEM refusee par endpoint generique', () =>
      request(`/servers/${serverId}/commands`, {
        method: 'POST',
        body: { type: 'GIVE_ITEM', payload: { grantId: 'audit', steamId: '76561198000000001', itemClass: 'weapon_pistol', quantity: 1, reason: 'audit' } },
      }),
      [400],
    );
    await check('rewards', 'commande GIVE_VEHICLE refusee par endpoint generique', () =>
      request(`/servers/${serverId}/commands`, {
        method: 'POST',
        body: { type: 'GIVE_VEHICLE', payload: { grantId: 'audit', steamId: '76561198000000001', itemClass: 'prop_vehicle_jeep', quantity: 1, reason: 'audit' } },
      }),
      [400],
    );
    if (rewardId && itemRewardId && vehicleRewardId) {
      await check('rewards', 'modification prime catalogue', () =>
        request(`/rewards/catalog/${rewardId}`, { method: 'PATCH', body: { amount: 2000, enabled: true } }),
      );
      await check('rewards', 'modification prime objet', () =>
        request(`/rewards/catalog/${itemRewardId}`, { method: 'PATCH', body: { quantity: 2, enabled: true } }),
      );
      await check('rewards', 'attribution refusee joueur hors ligne', () =>
        request('/rewards/grants', {
          method: 'POST',
          body: { rewardId, steamId: '76561198000000009', serverId, reason: 'Audit joueur hors ligne' },
        }),
        [400],
      );
      const rewardGrant = await check('rewards', 'attribution recompense joueur connecte', () =>
        request('/rewards/grants', {
          method: 'POST',
          body: { rewardId, steamId: '76561198000000001', serverId, reason: 'Audit recompense locale' },
        }),
        [201],
      );
      const rewardGrantId = rewardGrant?.data?.grant?.id;
      const itemGrant = await check('rewards', 'attribution objet joueur connecte', () =>
        request('/rewards/grants', {
          method: 'POST',
          body: { rewardId: itemRewardId, steamId: '76561198000000001', serverId, reason: 'Audit objet local' },
        }),
        [201],
      );
      const itemGrantId = itemGrant?.data?.grant?.id;
      const vehicleGrant = await check('rewards', 'attribution vehicule joueur connecte', () =>
        request('/rewards/grants', {
          method: 'POST',
          body: { rewardId: vehicleRewardId, steamId: '76561198000000001', serverId, reason: 'Audit vehicule local' },
        }),
        [201],
      );
      const vehicleGrantId = vehicleGrant?.data?.grant?.id;
      if (rewardGrantId && itemGrantId && vehicleGrantId) {
        const rewardCommands = await drainAgentCommands(serverId, agentToken, 'rewards');
        await check('rewards', 'commandes agent GIVE_MONEY, GIVE_ITEM et GIVE_VEHICLE livrees', () =>
          Promise.resolve({
            status:
              rewardCommands.some((command) => command.type === 'give_money') &&
              rewardCommands.some((command) => command.type === 'give_item') &&
              rewardCommands.some((command) => command.type === 'give_vehicle')
                ? 200
                : 500,
            text: `commandes=${rewardCommands.length}`,
          }),
        );
        await check('rewards', 'statuts recompenses termines apres agent', async () => {
          const r = await request('/rewards');
          const money = (r.data?.grants ?? []).find((entry) => entry.id === rewardGrantId);
          const item = (r.data?.grants ?? []).find((entry) => entry.id === itemGrantId);
          const vehicle = (r.data?.grants ?? []).find((entry) => entry.id === vehicleGrantId);
          const ok =
            r.status === 200 &&
            money?.status === 'COMPLETED' &&
            money?.kind === 'MONEY' &&
            money?.amount === 2000 &&
            item?.status === 'COMPLETED' &&
            item?.kind === 'ITEM' &&
            item?.itemClass === 'weapon_pistol' &&
            item?.quantity === 2 &&
            item?.amount === 0 &&
            vehicle?.status === 'COMPLETED' &&
            vehicle?.kind === 'VEHICLE' &&
            vehicle?.itemClass === 'prop_vehicle_jeep' &&
            vehicle?.quantity === 1 &&
            vehicle?.amount === 0 &&
            (r.data?.stats?.completedItems ?? 0) >= 1 &&
            (r.data?.stats?.completedVehicles ?? 0) >= 1;
          return {
            ...r,
            status: ok ? 200 : 500,
            text: `argent=${money?.status ?? 'absent'},objet=${item?.status ?? 'absent'},vehicule=${vehicle?.status ?? 'absent'}`,
          };
        });
      }
      await check('rewards', 'suppression prime catalogue', () => request(`/rewards/catalog/${rewardId}`, { method: 'DELETE' }));
      await check('rewards', 'suppression prime objet', () => request(`/rewards/catalog/${itemRewardId}`, { method: 'DELETE' }));
      await check('rewards', 'suppression prime vehicule', () => request(`/rewards/catalog/${vehicleRewardId}`, { method: 'DELETE' }));
    }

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

    const appealSanction = await check('appeals', 'creation sanction liee pour appel', () =>
      request('/sanctions', {
        method: 'POST',
        body: {
          type: 'WARN',
          scope: 'NETWORK',
          steamId: '76561198000000031',
          reason: `Audit appel sanction ${stamp}`,
          applyImmediately: false,
        },
      }),
      [201],
    );
    if (appealSanction?.data?.sanction?.id) {
      const appealSanctionId = appealSanction.data.sanction.id;
      const appealMessage = `Audit appel public ${stamp} — erreur de moderation.`;
      await check('appeals', 'depot public appel sans session', async () => {
        const r = await fetch(`${API}/appeals`, {
          method: 'POST',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ steamId: '76561198000000031', message: appealMessage }),
        });
        const data = await r.json().catch(() => null);
        const safe = r.status === 201 && data?.received === true && !JSON.stringify(data ?? {}).includes('76561198000000031');
        return { status: safe ? 200 : 500, data, text: JSON.stringify(data) };
      });
      await check('appeals', 'depot public steamId invalide refuse', async () => {
        const r = await fetch(`${API}/appeals`, {
          method: 'POST',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ steamId: '123', message: 'Message suffisamment long pour audit.' }),
        });
        return { status: r.status === 400 ? 200 : 500, text: `HTTP ${r.status}` };
      });
      await check('appeals', 'depot public message trop court refuse', async () => {
        const r = await fetch(`${API}/appeals`, {
          method: 'POST',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ steamId: '76561198000000031', message: 'court' }),
        });
        return { status: r.status === 400 ? 200 : 500, text: `HTTP ${r.status}` };
      });
      await check('appeals', 'lecture appels refusee sans session', async () => {
        const r = await fetch(`${API}/appeals`);
        return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
      });
      const appealList = await check('appeals', 'appel en attente lie a la sanction', async () => {
        const r = await request('/appeals?state=PENDING&q=76561198000000031');
        const appeal = (r.data?.appeals ?? []).find((entry) => entry.message === appealMessage);
        const ok = r.status === 200 && appeal?.status === 'PENDING' && appeal?.sanction?.id === appealSanctionId;
        return { ...r, data: { ...r.data, appeals: appeal ? [appeal] : [] }, status: ok ? 200 : 500, text: JSON.stringify(appeal ?? null).slice(0, 160) };
      });
      const appealId = appealList?.data?.appeals?.[0]?.id;
      if (appealId) {
        await check('appeals', 'decision statut invalide refusee', () =>
          request(`/appeals/${appealId}`, { method: 'PATCH', body: { status: 'PENDING', note: 'Audit statut invalide' } }),
          [400],
        );
        await check('appeals', 'acceptation appel et levee sanction', () =>
          request(`/appeals/${appealId}`, {
            method: 'PATCH',
            body: { status: 'ACCEPTED', note: 'Appel accepte par audit local', revokeSanction: true },
          }),
        );
        await check('appeals', 'appel accepte et sanction levee', async () => {
          const r = await request('/sanctions/player/76561198000000031');
          const revoked = (r.data?.sanctions ?? []).some((entry) => entry.id === appealSanctionId && Boolean(entry.revokedAt));
          return { ...r, status: r.status === 200 && revoked ? 200 : 500, text: `revoked=${revoked}` };
        });
      }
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

    await check('reports', 'creation rapport nom invalide refusee', () =>
      request('/reports', {
        method: 'POST',
        body: { name: 'ab', kind: 'TICKETS', groupBy: 'STATUS', periodDays: 30, rowLimit: 25 },
      }),
      [400],
    );
    await check('reports', 'creation rapport type invalide refuse', () =>
      request('/reports', {
        method: 'POST',
        body: { name: `Audit rapport ${stamp}`, kind: 'INCONNU', groupBy: 'STATUS', periodDays: 30, rowLimit: 25 },
      }),
      [400],
    );
    await check('reports', 'creation rapport regroupement invalide refuse', () =>
      request('/reports', {
        method: 'POST',
        body: { name: `Audit rapport ${stamp}`, kind: 'TICKETS', groupBy: 'TYPE', periodDays: 30, rowLimit: 25 },
      }),
      [400],
    );
    await check('reports', 'creation rapport periode invalide refusee', () =>
      request('/reports', {
        method: 'POST',
        body: { name: `Audit rapport ${stamp}`, kind: 'TICKETS', groupBy: 'STATUS', periodDays: 0, rowLimit: 25 },
      }),
      [400],
    );
    const reportCreate = await check('reports', 'creation rapport valide', () =>
      request('/reports', {
        method: 'POST',
        body: {
          name: `Audit rapport ${stamp}`,
          kind: 'TICKETS',
          groupBy: 'STATUS',
          periodDays: 30,
          rowLimit: 25,
        },
      }),
      [201],
    );
    const reportId = reportCreate?.data?.report?.id;
    if (reportId) {
      await check('reports', 'execution rapport sur donnees reelles', async () => {
        const r = await request(`/reports/${reportId}/run`);
        const ok =
          r.status === 200 &&
          Array.isArray(r.data?.columns) &&
          Array.isArray(r.data?.rows) &&
          r.data.rows.length >= 1 &&
          r.data.rows.every((row) => typeof row.label === 'string' && typeof row.count === 'number');
        return { ...r, status: ok ? 200 : 500, text: `lignes=${r.data?.rows?.length ?? 0}` };
      });
      await check('reports', 'modification rapport et audit avant/apres', async () => {
        const updated = await request(`/reports/${reportId}`, {
          method: 'PATCH',
          body: { name: `Audit rapport ${stamp} modifie`, groupBy: 'PRIORITY', periodDays: 7, rowLimit: 10 },
        });
        const audit = await request('/audit?action=report.updated&limit=20');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === reportId);
        const ok =
          updated.status === 200 &&
          Boolean(entry) &&
          entry.metadata?.before?.name === `Audit rapport ${stamp}` &&
          entry.metadata?.after?.name === `Audit rapport ${stamp} modifie` &&
          entry.metadata?.after?.groupBy === 'PRIORITY';
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'audit avant/apres conforme' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('reports', 'export CSV rapport', async () => {
        const r = await fetch(`${API}/reports/${reportId}/export.csv`, {
          headers: { Cookie: cookieHeader(), Origin: ORIGIN },
        });
        const text = await r.text();
        const lines = text.trim().split('\n');
        const contentType = r.headers.get('content-type') ?? '';
        const ok = r.status === 200 && contentType.includes('text/csv') && lines.length >= 2 && lines[0].includes(',');
        return { status: ok ? 200 : 500, text: `${contentType} ${lines.length} ligne(s)` };
      });
      await check('reports', 'suppression rapport', () => request(`/reports/${reportId}`, { method: 'DELETE' }));
    }

    await check('reports', 'second indicateur SANCTIONS execute', async () => {
      const created = await request('/reports', {
        method: 'POST',
        body: { name: `Audit sanctions ${stamp}`, kind: 'SANCTIONS', groupBy: 'TYPE', periodDays: 30, rowLimit: 25 },
      });
      const secondId = created.data?.report?.id;
      if (created.status !== 201 || !secondId) {
        return { status: 500, text: `creation HTTP ${created.status}` };
      }
      const run = await request(`/reports/${secondId}/run`);
      await request(`/reports/${secondId}`, { method: 'DELETE' });
      const ok =
        run.status === 200 &&
        run.data?.columns?.[0]?.label === 'Type' &&
        Array.isArray(run.data?.rows) &&
        run.data.rows.length >= 1 &&
        run.data.rows.every((row) => typeof row.label === 'string' && typeof row.count === 'number');
      return { ...run, status: ok ? 200 : 500, text: `lignes=${run.data?.rows?.length ?? 0}` };
    });

    await check('themes', 'theme public sans session', async () => {
      const r = await fetch(`${API}/themes`);
      const data = await r.json().catch(() => null);
      const ok =
        r.status === 200 &&
        Array.isArray(data?.presets) &&
        data.presets.length >= 6 &&
        typeof data?.resolved?.accent === 'string' &&
        /^\d+ \d+ \d+$/.test(data?.resolved?.accentRgb ?? '');
      return { status: ok ? 200 : 500, text: `${data?.presets?.length ?? 0} preset(s), theme=${data?.presetId ?? 'absent'}` };
    });
    await check('themes', 'enregistrement theme refuse sans session', async () => {
      const r = await fetch(`${API}/themes`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ presetId: 'ocean' }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('themes', 'preset inconnu refuse', () =>
      request('/themes', { method: 'PUT', body: { presetId: 'inconnu' } }),
      [400],
    );
    await check('themes', 'couleur personnalisee invalide refusee', () =>
      request('/themes', { method: 'PUT', body: { presetId: 'custom', accentColor: 'bleu' } }),
      [400],
    );
    await check('themes', 'couleur personnalisee trop claire refusee', () =>
      request('/themes', { method: 'PUT', body: { presetId: 'custom', accentColor: '#ffff00' } }),
      [400],
    );
    await check('themes', 'enregistrement preset ocean', async () => {
      const r = await request('/themes', { method: 'PUT', body: { presetId: 'ocean' } });
      const pub = await fetch(`${API}/themes`);
      const data = await pub.json().catch(() => null);
      const ok =
        r.status === 200 &&
        r.data?.resolved?.accent === '#1d4ed8' &&
        data?.presetId === 'ocean' &&
        data?.resolved?.accent === '#1d4ed8' &&
        data?.resolved?.accentRgb === '29 78 216';
      return { ...r, status: ok ? 200 : 500, text: `accent=${data?.resolved?.accent ?? 'absent'}` };
    });
    await check('themes', 'enregistrement couleur personnalisee', async () => {
      const r = await request('/themes', { method: 'PUT', body: { presetId: 'custom', accentColor: '#226688' } });
      const resolved = r.data?.resolved;
      const palette = resolved ? [resolved.accentBright, resolved.accentDeep, resolved.accentSoft] : [];
      const ok =
        r.status === 200 &&
        r.data?.presetId === 'custom' &&
        r.data?.accentColor === '#226688' &&
        resolved?.accentRgb === '34 102 136' &&
        resolved?.custom === true &&
        palette.length === 3 &&
        palette.every((color) => /^#[0-9a-f]{6}$/.test(color));
      return { ...r, status: ok ? 200 : 500, text: `palette=${resolved?.accent ?? 'absente'}` };
    });
    await check('themes', 'marque publique reflete le theme', async () => {
      const r = await request('/settings/branding');
      const ok = r.status === 200 && r.data?.themePreset === 'custom' && r.data?.accentColor === '#226688';
      return { ...r, status: ok ? 200 : 500, text: `theme=${r.data?.themePreset ?? 'absent'}` };
    });
    await check('themes', 'audit theme.updated avant/apres', async () => {
      const r = await request('/audit?action=theme.updated&limit=10');
      const entry = (r.data?.entries ?? [])[0];
      const ok =
        r.status === 200 &&
        entry?.targetId === 'primary' &&
        entry?.metadata?.before?.presetId === 'ocean' &&
        entry?.metadata?.after?.presetId === 'custom' &&
        entry?.metadata?.after?.accentColor === '#226688';
      return { ...r, status: ok ? 200 : 500, text: ok ? 'avant/apres conforme' : JSON.stringify(entry?.metadata ?? null) };
    });
    await check('themes', 'retour theme par defaut', async () => {
      const r = await request('/themes', { method: 'PUT', body: { presetId: 'redcore' } });
      const ok = r.status === 200 && r.data?.presetId === 'redcore' && r.data?.accentColor === '#e11d2e';
      return { ...r, status: ok ? 200 : 500, text: `accent=${r.data?.accentColor ?? 'absent'}` };
    });

    await check('widgets', 'composition personnelle accessible', async () => {
      const r = await request('/widgets');
      const ok =
        r.status === 200 &&
        Array.isArray(r.data?.widgets) &&
        Array.isArray(r.data?.available) &&
        r.data.available.length >= 12 &&
        Array.isArray(r.data?.defaults) &&
        r.data.defaults.length === r.data.available.length;
      return { ...r, status: ok ? 200 : 500, text: `${r.data?.widgets?.length ?? 0} actif(s)/${r.data?.available?.length ?? 0}` };
    });
    await check('widgets', 'lecture widgets refusee sans session', async () => {
      const r = await fetch(`${API}/widgets`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('widgets', 'ecriture widgets refusee sans session', async () => {
      const r = await fetch(`${API}/widgets`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ widgets: [] }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('widgets', 'widget inconnu refuse', () =>
      request('/widgets', { method: 'PUT', body: { widgets: ['inconnu'] } }),
      [400],
    );
    await check('widgets', 'widgets dupliques refuses', () =>
      request('/widgets', { method: 'PUT', body: { widgets: ['kpi_servers', 'kpi_servers'] } }),
      [400],
    );
    await check('widgets', 'format widgets invalide refuse', () =>
      request('/widgets', { method: 'PUT', body: { widgets: null } }),
      [400],
    );
    await check('widgets', 'corps sans widgets refuse', () =>
      request('/widgets', { method: 'PUT', body: {} }),
      [400],
    );
    await check('widgets', 'doublon apres espaces refuse', () =>
      request('/widgets', { method: 'PUT', body: { widgets: ['kpi_servers', ' kpi_servers '] } }),
      [400],
    );
    await check('widgets', 'casse de cle refusee', () =>
      request('/widgets', { method: 'PUT', body: { widgets: ['KPI_SERVERS'] } }),
      [400],
    );
    await check('widgets', 'entree non texte refusee', () =>
      request('/widgets', { method: 'PUT', body: { widgets: [42] } }),
      [400],
    );
    await check('widgets', 'champ supplementaire refuse', () =>
      request('/widgets', { method: 'PUT', body: { widgets: ['kpi_servers'], extra: true } }),
      [400],
    );
    const auditWidgets = ['kpi_alerts', 'quick_actions', 'kpi_servers'];
    await check('widgets', 'enregistrement ordre personnalise', async () => {
      const r = await request('/widgets', { method: 'PUT', body: { widgets: auditWidgets } });
      const saved = await request('/widgets');
      const ok =
        r.status === 200 &&
        JSON.stringify(r.data?.widgets) === JSON.stringify(auditWidgets) &&
        JSON.stringify(saved.data?.widgets) === JSON.stringify(auditWidgets) &&
        typeof saved.data?.updatedAt === 'string';
      return { ...r, status: ok ? 200 : 500, text: r.data?.widgets?.join(', ') ?? '' };
    });
    await check('widgets', 'audit widgets.updated avant/apres', async () => {
      const r = await request('/audit?action=widgets.updated&limit=10');
      const entry = (r.data?.entries ?? [])[0];
      const beforeWidgets = entry?.metadata?.before?.widgets;
      const ok =
        r.status === 200 &&
        entry?.targetType === 'dashboard_layout' &&
        Array.isArray(beforeWidgets) &&
        beforeWidgets.length === 12 &&
        JSON.stringify(entry?.metadata?.after?.widgets) === JSON.stringify(auditWidgets);
      return { ...r, status: ok ? 200 : 500, text: ok ? 'avant/apres conforme' : JSON.stringify(entry?.metadata ?? null) };
    });
    await check('widgets', 'tableau vide accepte', async () => {
      const r = await request('/widgets', { method: 'PUT', body: { widgets: [] } });
      const saved = await request('/widgets');
      const ok = r.status === 200 && Array.isArray(saved.data?.widgets) && saved.data.widgets.length === 0;
      return { ...r, status: ok ? 200 : 500, text: `${saved.data?.widgets?.length ?? 'absent'} widget(s)` };
    });
    await check('widgets', 'normalisation des espaces acceptee', async () => {
      const r = await request('/widgets', {
        method: 'PUT',
        body: { widgets: [' kpi_alerts ', '  quick_actions', 'kpi_servers '] },
      });
      const ok =
        r.status === 200 &&
        JSON.stringify(r.data?.widgets) === JSON.stringify(['kpi_alerts', 'quick_actions', 'kpi_servers']);
      return { ...r, status: ok ? 200 : 500, text: r.data?.widgets?.join(', ') ?? '' };
    });
    await check('widgets', 'retour widgets par defaut', async () => {
      const current = await request('/widgets');
      const defaults = current.data?.defaults ?? [];
      const r = await request('/widgets', { method: 'PUT', body: { widgets: defaults } });
      const saved = await request('/widgets');
      const ok =
        defaults.length === 12 &&
        r.status === 200 &&
        JSON.stringify(saved.data?.widgets) === JSON.stringify(defaults);
      return { ...r, status: ok ? 200 : 500, text: `${saved.data?.widgets?.length ?? 0} widget(s)` };
    });

    await check('marketplace', 'lecture marketplace refusee sans session', async () => {
      const r = await fetch(`${API}/marketplace`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('marketplace', 'ecriture marketplace refusee sans session', async () => {
      const r = await fetch(`${API}/marketplace/modules/analytics`, {
        method: 'PATCH',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('marketplace', 'module inconnu refuse', () =>
      request('/marketplace/modules/inconnu', { method: 'PATCH', body: { enabled: false } }),
      [404],
    );
    await check('marketplace', 'cle en majuscules refusee', () =>
      request('/marketplace/modules/ANALYTICS', { method: 'PATCH', body: { enabled: false } }),
      [404],
    );
    await check('marketplace', 'enabled non booleen refuse', () =>
      request('/marketplace/modules/analytics', { method: 'PATCH', body: { enabled: 'false' } }),
      [400],
    );
    await check('marketplace', 'enabled absent refuse', () =>
      request('/marketplace/modules/analytics', { method: 'PATCH', body: {} }),
      [400],
    );
    await check('marketplace', 'champ supplementaire refuse', () =>
      request('/marketplace/modules/analytics', { method: 'PATCH', body: { enabled: false, extra: true } }),
      [400],
    );
    await check('marketplace', 'desactivation module analytics', async () => {
      const r = await request('/marketplace/modules/analytics', { method: 'PATCH', body: { enabled: false } });
      const row = (r.data?.modules ?? []).find((item) => item.key === 'analytics');
      const ok = r.status === 200 && row?.enabled === false && r.data?.stats?.disabled >= 1;
      return { ...r, status: ok ? 200 : 500, text: `enabled=${row?.enabled ?? 'absent'}` };
    });
    await check('marketplace', 'etat desactive relu', async () => {
      const r = await request('/marketplace');
      const row = (r.data?.modules ?? []).find((item) => item.key === 'analytics');
      const ok = r.status === 200 && row?.enabled === false && row?.updatedAt !== null;
      return { ...r, status: ok ? 200 : 500, text: `enabled=${row?.enabled ?? 'absent'}` };
    });
    const marketplaceAudit = await check('marketplace', 'audit module.toggled', async () => {
      const r = await request('/audit?action=module.toggled&limit=10');
      const entry = (r.data?.entries ?? [])[0];
      const ok =
        r.status === 200 &&
        entry?.targetId === 'analytics' &&
        entry?.metadata?.source === 'marketplace' &&
        entry?.metadata?.enabled === false &&
        entry?.metadata?.previous === true;
      return {
        ...r,
        status: ok ? 200 : 500,
        text: ok ? 'source marketplace, avant/apres conforme' : JSON.stringify(entry?.metadata ?? null),
        auditId: entry?.id,
      };
    });
    await check('marketplace', 'toggle identique sans double audit', async () => {
      const r = await request('/marketplace/modules/analytics', { method: 'PATCH', body: { enabled: false } });
      const audit = await request('/audit?action=module.toggled&limit=10');
      const entry = (audit.data?.entries ?? [])[0];
      const ok = r.status === 200 && entry?.id === marketplaceAudit?.auditId;
      return {
        ...r,
        status: ok ? 200 : 500,
        text: ok ? 'aucun nouvel audit' : 'audit modifie',
      };
    });
    await check('marketplace', 'reactivation module analytics', async () => {
      const r = await request('/marketplace/modules/analytics', { method: 'PATCH', body: { enabled: true } });
      const saved = await request('/marketplace');
      const row = (saved.data?.modules ?? []).find((item) => item.key === 'analytics');
      const ok = r.status === 200 && row?.enabled === true;
      return { ...r, status: ok ? 200 : 500, text: `enabled=${row?.enabled ?? 'absent'}` };
    });

    await check('handover', 'lecture handover refusee sans session', async () => {
      const r = await fetch(`${API}/handover`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('handover', 'ecriture handover refusee sans session', async () => {
      const r = await fetch(`${API}/handover`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Sans session', content: 'Contenu refuse sans session', category: 'INFO' }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('handover', 'creation champs invalides refusee', () =>
      request('/handover', { method: 'POST', body: { title: 'ab', content: 'court', category: 'INCONNU' } }),
      [400],
    );
    await check('handover', 'filtre categorie invalide refuse', () => request('/handover?category=INCONNU'), [400]);
    await check('handover', 'parametres de requete invalides refuses', async () => {
      const repeated = await request('/handover?q=a&q=b');
      const nested = await request('/handover?q[x]=y');
      const categoryRepeated = await request('/handover?category=INFO&category=INFO');
      const ok = repeated.status === 400 && categoryRepeated.status === 400 && nested.status < 500;
      return {
        ...repeated,
        status: ok ? 200 : 500,
        text: `repetes=${repeated.status} categorie=${categoryRepeated.status} imbrique=${nested.status}`,
      };
    });
    await check('handover', 'champ supplementaire refuse', () =>
      request('/handover', {
        method: 'POST',
        body: {
          title: `Audit extra ${stamp}`,
          content: 'Contenu avec un champ supplementaire refuse.',
          category: 'INFO',
          extra: true,
        },
      }),
      [400],
    );
    const handoverNote = await check('handover', 'creation note journal', () =>
      request('/handover', {
        method: 'POST',
        body: {
          title: `Audit passation ${stamp}`,
          content: 'Passation audit local : verification du journal de bord.',
          category: 'INCIDENT',
          pinned: true,
          serverId,
        },
      }),
      [201],
    );
    const handoverId = handoverNote?.data?.note?.id;
    if (handoverId) {
      await check('handover', 'note epinglee en tete', async () => {
        const r = await request('/handover');
        const first = (r.data?.notes ?? [])[0];
        const ok = r.status === 200 && first?.id === handoverId && first?.pinned === true && first?.categoryLabel === 'Incident';
        return { ...r, status: ok ? 200 : 500, text: `premiere=${first?.id === handoverId}` };
      });
      await check('handover', 'filtre recherche et categorie', async () => {
        const r = await request(`/handover?q=${encodeURIComponent(`Audit passation ${stamp}`)}&category=INCIDENT`);
        const ok = r.status === 200 && (r.data?.notes ?? []).some((note) => note.id === handoverId);
        return { ...r, status: ok ? 200 : 500, text: `${r.data?.notes?.length ?? 0} note(s)` };
      });
      await check('handover', 'modification note et audit avant/apres', async () => {
        const nextContent = 'Passation audit local modifiee : contenu apres modification.';
        const updated = await request(`/handover/${handoverId}`, {
          method: 'PATCH',
          body: {
            title: `Audit passation ${stamp} modifiee`,
            content: nextContent,
            pinned: false,
          },
        });
        const audit = await request('/audit?action=handover.note.updated&limit=10');
        const entry = (audit.data?.entries ?? [])[0];
        const ok =
          updated.status === 200 &&
          updated.data?.note?.pinned === false &&
          updated.data?.note?.content === nextContent &&
          updated.data?.note?.editedAt !== null &&
          entry?.targetId === handoverId &&
          entry?.metadata?.changedFields?.includes('content') &&
          entry?.metadata?.changedFields?.includes('pinned') &&
          entry?.metadata?.before?.pinned === true &&
          entry?.metadata?.after?.pinned === false &&
          entry?.metadata?.before?.content === 'Passation audit local : verification du journal de bord.' &&
          entry?.metadata?.after?.content === nextContent;
        return {
          ...updated,
          status: ok ? 200 : 500,
          text: ok ? 'avant/apres et contenu conformes' : JSON.stringify(entry?.metadata ?? null),
        };
      });
      await check('handover', 'pinned non booleen refuse', () =>
        request(`/handover/${handoverId}`, { method: 'PATCH', body: { pinned: 'false' } }),
        [400],
      );
      await check('handover', 'serveur inconnu refuse', () =>
        request(`/handover/${handoverId}`, { method: 'PATCH', body: { serverId: 'serveur-inconnu' } }),
        [400],
      );
      await check('handover', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=handover.note.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/handover/${handoverId}`, { method: 'PATCH', body: { pinned: false } });
        const after = await request('/audit?action=handover.note.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      await check('handover', 'suppression note', () => request(`/handover/${handoverId}`, { method: 'DELETE' }));
      await check('handover', 'note supprimee absente', async () => {
        const r = await request('/handover');
        const ok = r.status === 200 && !(r.data?.notes ?? []).some((note) => note.id === handoverId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('handover', 'suppression note inexistante refusee', () =>
        request(`/handover/${handoverId}`, { method: 'DELETE' }),
        [404],
      );
    }

    await check('polls', 'lecture polls refusee sans session', async () => {
      const r = await fetch(`${API}/polls`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('polls', 'ecriture polls refusee sans session', async () => {
      const r = await fetch(`${API}/polls`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Sans session', options: ['A', 'B'] }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('polls', 'vote polls refuse sans session', async () => {
      const r = await fetch(`${API}/polls/sans-session/vote`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ optionId: 'option' }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('polls', 'creation champs invalides refusee', () =>
      request('/polls', { method: 'POST', body: { question: 'ab', options: ['seule'] } }),
      [400],
    );
    await check('polls', 'question non textuelle refusee', () =>
      request('/polls', { method: 'POST', body: { question: 123456, options: ['A', 'B'] } }),
      [400],
    );
    await check('polls', 'options dupliquees refusees', () =>
      request('/polls', {
        method: 'POST',
        body: { question: `Audit doublon ${stamp}`, options: ['Oui', ' oui '] },
      }),
      [400],
    );
    await check('polls', 'option vide refusee', () =>
      request('/polls', {
        method: 'POST',
        body: { question: `Audit option vide ${stamp}`, options: ['Oui', '   '] },
      }),
      [400],
    );
    await check('polls', 'date de cloture invalide refusee', () =>
      request('/polls', {
        method: 'POST',
        body: { question: `Audit date ${stamp}`, options: ['A', 'B'], closesAt: 'demain' },
      }),
      [400],
    );
    await check('polls', 'champ supplementaire refuse', () =>
      request('/polls', {
        method: 'POST',
        body: { question: `Audit extra ${stamp}`, options: ['A', 'B'], extra: true },
      }),
      [400],
    );
    const pollCreate = await check('polls', 'creation sondage', () =>
      request('/polls', {
        method: 'POST',
        body: {
          question: `Audit sondage ${stamp}`,
          description: 'Sondage audit local',
          options: ['Option A', 'Option B', 'Option C'],
        },
      }),
      [201],
    );
    const pollId = pollCreate?.data?.poll?.id;
    const pollOptionId = pollCreate?.data?.poll?.options?.[0]?.id;
    const pollSecondOptionId = pollCreate?.data?.poll?.options?.[1]?.id;
    if (pollId && pollOptionId && pollSecondOptionId) {
      await check('polls', 'sondage cree ouvert sans vote', async () => {
        const r = await request('/polls');
        const poll = (r.data?.polls ?? []).find((item) => item.id === pollId);
        const ok =
          r.status === 200 &&
          poll?.isOpen === true &&
          poll?.statusLabel === 'Ouvert' &&
          poll?.options?.length === 3 &&
          poll?.totalVotes === 0 &&
          poll?.userVoteOptionId === null &&
          r.data?.stats?.open >= 1;
        return { ...r, status: ok ? 200 : 500, text: `ouvert=${poll?.isOpen} options=${poll?.options?.length}` };
      });
      await check('polls', 'statut invalide refuse', () =>
        request(`/polls/${pollId}`, { method: 'PATCH', body: { status: 'BROKEN' } }),
        [400],
      );
      const secondPoll = await check('polls', 'second sondage pour controle croise', () =>
        request('/polls', {
          method: 'POST',
          body: { question: `Audit second sondage ${stamp}`, options: ['Oui', 'Non'] },
        }),
        [201],
      );
      const secondPollId = secondPoll?.data?.poll?.id;
      const foreignOptionId = secondPoll?.data?.poll?.options?.[0]?.id;
      if (secondPollId && foreignOptionId) {
        await check('polls', 'option d un autre sondage refusee', () =>
          request(`/polls/${pollId}/vote`, { method: 'POST', body: { optionId: foreignOptionId } }),
          [400],
        );
      }
      await check('polls', 'vote option inconnue refuse', () =>
        request(`/polls/${pollId}/vote`, { method: 'POST', body: { optionId: 'option-inconnue' } }),
        [400],
      );
      await check('polls', 'vote valide', async () => {
        const r = await request(`/polls/${pollId}/vote`, {
          method: 'POST',
          body: { optionId: pollOptionId },
        });
        const poll = r.data?.poll;
        const chosen = (poll?.options ?? []).find((option) => option.id === pollOptionId);
        const ok =
          r.status === 200 &&
          poll?.totalVotes === 1 &&
          chosen?.votes === 1 &&
          chosen?.percent === 100 &&
          poll?.userVoteOptionId === pollOptionId;
        return { ...r, status: ok ? 200 : 500, text: `votes=${poll?.totalVotes} part=${chosen?.percent}` };
      });
      await check('polls', 'double vote refuse', () =>
        request(`/polls/${pollId}/vote`, { method: 'POST', body: { optionId: pollSecondOptionId } }),
        [409],
      );
      await check('polls', 'audit vote enregistre', async () => {
        const audit = await request('/audit?action=poll.voted&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === pollId);
        const ok =
          audit.status === 200 &&
          entry?.metadata?.optionId === pollOptionId &&
          typeof entry?.metadata?.question === 'string' &&
          entry?.actorId !== null;
        return { ...audit, status: ok ? 200 : 500 };
      });
      await check('polls', 'cloture sondage', async () => {
        const r = await request(`/polls/${pollId}`, { method: 'PATCH', body: { status: 'CLOSED' } });
        const poll = r.data?.poll;
        const ok = r.status === 200 && poll?.isOpen === false && poll?.statusLabel === 'Fermé';
        return { ...r, status: ok ? 200 : 500, text: `ouvert=${poll?.isOpen}` };
      });
      await check('polls', 'vote apres cloture refuse', async () => {
        const r = await request(`/polls/${pollId}/vote`, {
          method: 'POST',
          body: { optionId: pollSecondOptionId },
        });
        const ok = r.status === 409 && r.data?.code === 'POLL_CLOSED';
        return { ...r, status: ok ? 200 : 500, text: `code=${r.data?.code ?? 'absent'}` };
      });
      await check('polls', 'reouverture avec date passee refusee', async () => {
        const r = await request(`/polls/${pollId}`, {
          method: 'PATCH',
          body: { status: 'OPEN', closesAt: new Date(Date.now() - 60_000).toISOString() },
        });
        return { ...r, status: r.status === 400 && r.data?.code === 'INVALID_CLOSES_AT' ? 200 : 500 };
      });
      const renamedQuestion = `Audit sondage ${stamp} modifie`;
      await check('polls', 'modification et audit avant/apres', async () => {
        const updated = await request(`/polls/${pollId}`, {
          method: 'PATCH',
          body: {
            question: renamedQuestion,
            description: 'Description audit modifiee',
            status: 'OPEN',
          },
        });
        const audit = await request('/audit?action=poll.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === pollId);
        const poll = updated.data?.poll;
        const ok =
          updated.status === 200 &&
          poll?.question === renamedQuestion &&
          poll?.description === 'Description audit modifiee' &&
          poll?.isOpen === true &&
          entry?.metadata?.changedFields?.includes('question') &&
          entry?.metadata?.changedFields?.includes('description') &&
          entry?.metadata?.changedFields?.includes('status') &&
          entry?.metadata?.before?.question === `Audit sondage ${stamp}` &&
          entry?.metadata?.before?.status === 'CLOSED' &&
          entry?.metadata?.after?.question === renamedQuestion &&
          entry?.metadata?.after?.status === 'OPEN' &&
          entry?.metadata?.after?.description === 'Description audit modifiee';
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'avant/apres conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('polls', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=poll.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/polls/${pollId}`, {
          method: 'PATCH',
          body: { question: renamedQuestion },
        });
        const after = await request('/audit?action=poll.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      if (secondPollId) {
        await check('polls', 'suppression second sondage', () =>
          request(`/polls/${secondPollId}`, { method: 'DELETE' }),
        );
      }
      await check('polls', 'suppression sondage', () => request(`/polls/${pollId}`, { method: 'DELETE' }));
      await check('polls', 'sondage supprime absent', async () => {
        const r = await request('/polls');
        const ok = r.status === 200 && !(r.data?.polls ?? []).some((poll) => poll.id === pollId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('polls', 'suppression sondage inexistant refusee', () =>
        request(`/polls/${pollId}`, { method: 'DELETE' }),
        [404],
      );
    }

    await check('events', 'lecture events refusee sans session', async () => {
      const r = await fetch(`${API}/events`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('events', 'ecriture events refusee sans session', async () => {
      const r = await fetch(`${API}/events`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Sans session',
          description: 'Description sans session',
          category: 'ANIMATION',
          startsAt: new Date(Date.now() + 3_600_000).toISOString(),
          endsAt: new Date(Date.now() + 7_200_000).toISOString(),
        }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    const evStart = new Date(Date.now() + 3_600_000);
    const evEnd = new Date(Date.now() + 7_200_000);
    await check('events', 'creation champs invalides refusee', () =>
      request('/events', {
        method: 'POST',
        body: { title: 'ab', description: 'court', category: 'INCONNU', startsAt: 'demain', endsAt: 'demain' },
      }),
      [400],
    );
    await check('events', 'dates calendaires impossibles ou sans fuseau refusees', async () => {
      const impossible = await request('/events', {
        method: 'POST',
        body: {
          title: `Audit date impossible ${stamp}`,
          description: 'Description audit local',
          category: 'ANIMATION',
          startsAt: '2027-02-30T10:00:00.000Z',
          endsAt: '2027-03-05T10:00:00.000Z',
        },
      });
      const noZone = await request('/events', {
        method: 'POST',
        body: {
          title: `Audit date sans fuseau ${stamp}`,
          description: 'Description audit local',
          category: 'ANIMATION',
          startsAt: '2027-06-10T10:00',
          endsAt: '2027-06-10T12:00',
        },
      });
      const ok = impossible.status === 400 && noZone.status === 400;
      return { ...impossible, status: ok ? 200 : 500, text: `calendaire=${impossible.status} sans_fuseau=${noZone.status}` };
    });
    await check('events', 'categorie invalide refusee', () =>
      request('/events', {
        method: 'POST',
        body: { title: 'Audit categorie', description: 'Description audit local', category: 'INCONNU', startsAt: evStart.toISOString(), endsAt: evEnd.toISOString() },
      }),
      [400],
    );
    await check('events', 'periode invalide refusee', () =>
      request('/events', {
        method: 'POST',
        body: { title: `Audit periode ${stamp}`, description: 'Description audit local', category: 'ANIMATION', startsAt: evStart.toISOString(), endsAt: evStart.toISOString() },
      }),
      [400],
    );
    await check('events', 'debut dans le passe refuse', () =>
      request('/events', {
        method: 'POST',
        body: { title: `Audit passe ${stamp}`, description: 'Description audit local', category: 'ANIMATION', startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: evEnd.toISOString() },
      }),
      [400],
    );
    await check('events', 'capacite texte refusee', () =>
      request('/events', {
        method: 'POST',
        body: { title: `Audit capacite ${stamp}`, description: 'Description audit local', category: 'ANIMATION', startsAt: evStart.toISOString(), endsAt: evEnd.toISOString(), capacity: '32' },
      }),
      [400],
    );
    await check('events', 'capacite zero refusee', () =>
      request('/events', {
        method: 'POST',
        body: { title: `Audit capacite ${stamp}`, description: 'Description audit local', category: 'ANIMATION', startsAt: evStart.toISOString(), endsAt: evEnd.toISOString(), capacity: 0 },
      }),
      [400],
    );
    await check('events', 'champ supplementaire refuse', () =>
      request('/events', {
        method: 'POST',
        body: { title: `Audit extra ${stamp}`, description: 'Description audit local', category: 'ANIMATION', startsAt: evStart.toISOString(), endsAt: evEnd.toISOString(), extra: true },
      }),
      [400],
    );
    const eventCreate = await check('events', 'creation evenement', () =>
      request('/events', {
        method: 'POST',
        body: {
          title: `Audit evenement ${stamp}`,
          description: 'Evenement audit local pour le controle.',
          category: 'COMPETITION',
          startsAt: evStart.toISOString(),
          endsAt: evEnd.toISOString(),
          location: 'Downtown',
          capacity: 32,
          serverId,
        },
      }),
      [201],
    );
    const eventId = eventCreate?.data?.event?.id;
    if (eventId) {
      await check('events', 'evenement present avec libelles et serveur', async () => {
        const r = await request('/events?scope=upcoming');
        const event = (r.data?.events ?? []).find((item) => item.id === eventId);
        const ok =
          r.status === 200 &&
          event?.title === `Audit evenement ${stamp}` &&
          event?.categoryLabel === 'Compétition' &&
          event?.statusLabel === 'Planifié' &&
          event?.serverId === serverId &&
          event?.serverName === `Audit ${stamp}` &&
          event?.capacity === 32 &&
          event?.location === 'Downtown' &&
          typeof r.data?.stats?.total === 'number';
        return { ...r, status: ok ? 200 : 500, text: `statut=${event?.statusLabel} serveur=${event?.serverName}` };
      });
      await check('events', 'filtre historique exclut l evenement planifie', async () => {
        const r = await request('/events?scope=archived');
        const ok = r.status === 200 && !(r.data?.events ?? []).some((item) => item.id === eventId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('events', 'filtre agenda invalide refuse', () => request('/events?scope=inconnu'), [400]);
      await check('events', 'parametres de requete repetes refuses', async () => {
        const repeated = await request('/events?scope=all&scope=upcoming');
        const nested = await request('/events?scope[x]=y');
        const ok = repeated.status === 400 && nested.status < 500;
        return { ...repeated, status: ok ? 200 : 500, text: `repetes=${repeated.status} imbrique=${nested.status}` };
      });
      await check('events', 'statut invalide refuse', () =>
        request(`/events/${eventId}`, { method: 'PATCH', body: { status: 'BROKEN' } }),
        [400],
      );
      await check('events', 'capacite non entiere refusee', () =>
        request(`/events/${eventId}`, { method: 'PATCH', body: { capacity: 12.5 } }),
        [400],
      );
      await check('events', 'modification evenement et audit avant/apres', async () => {
        const nextTitle = `Audit evenement ${stamp} modifie`;
        const updated = await request(`/events/${eventId}`, {
          method: 'PATCH',
          body: { title: nextTitle, status: 'ONGOING', capacity: 40 },
        });
        const audit = await request('/audit?action=event.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === eventId);
        const event = updated.data?.event;
        const ok =
          updated.status === 200 &&
          event?.title === nextTitle &&
          event?.statusLabel === 'En cours' &&
          event?.capacity === 40 &&
          entry?.metadata?.changedFields?.includes('title') &&
          entry?.metadata?.changedFields?.includes('status') &&
          entry?.metadata?.changedFields?.includes('capacity') &&
          entry?.metadata?.before?.title === `Audit evenement ${stamp}` &&
          entry?.metadata?.before?.status === 'PLANNED' &&
          entry?.metadata?.after?.title === nextTitle &&
          entry?.metadata?.after?.status === 'ONGOING' &&
          entry?.metadata?.after?.capacity === 40 &&
          Array.isArray(entry?.metadata?.changedFields);
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'avant/apres conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('events', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=event.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/events/${eventId}`, {
          method: 'PATCH',
          body: { title: `Audit evenement ${stamp} modifie` },
        });
        const after = await request('/audit?action=event.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      await check('events', 'fin avant debut refusee en modification', () =>
        request(`/events/${eventId}`, {
          method: 'PATCH',
          body: { endsAt: new Date(evStart.getTime() - 1000).toISOString() },
        }),
        [400],
      );
      await check('events', 'debut passe refuse en modification', () =>
        request(`/events/${eventId}`, {
          method: 'PATCH',
          body: { startsAt: new Date(Date.now() - 60_000).toISOString() },
        }),
        [400],
      );
      await check('events', 'serveur inconnu refuse', () =>
        request(`/events/${eventId}`, { method: 'PATCH', body: { serverId: 'serveur-inconnu' } }),
        [400],
      );
      await check('events', 'suppression evenement', () => request(`/events/${eventId}`, { method: 'DELETE' }));
      await check('events', 'evenement supprime absent', async () => {
        const r = await request('/events');
        const ok = r.status === 200 && !(r.data?.events ?? []).some((item) => item.id === eventId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('events', 'suppression evenement inexistant refusee', () =>
        request(`/events/${eventId}`, { method: 'DELETE' }),
        [404],
      );
    }

    await check('knowledge', 'lecture knowledge refusee sans session', async () => {
      const r = await fetch(`${API}/knowledge`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('knowledge', 'ecriture knowledge refusee sans session', async () => {
      const r = await fetch(`${API}/knowledge`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Sans session',
          content: 'Contenu sans session pour le controle.',
          category: 'PROCEDURE',
        }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('knowledge', 'creation champs invalides refusee', () =>
      request('/knowledge', {
        method: 'POST',
        body: { title: 'ab', content: 'court', category: 'INCONNU', status: 'BROKEN', pinned: 'oui' },
      }),
      [400],
    );
    await check('knowledge', 'categorie invalide refusee', () =>
      request('/knowledge', {
        method: 'POST',
        body: { title: `Audit categorie ${stamp}`, content: 'Contenu audit local pour la base de connaissances.', category: 'INCONNU' },
      }),
      [400],
    );
    await check('knowledge', 'statut invalide refuse', () =>
      request('/knowledge', {
        method: 'POST',
        body: { title: `Audit statut ${stamp}`, content: 'Contenu audit local pour la base de connaissances.', category: 'PROCEDURE', status: 'BROKEN' },
      }),
      [400],
    );
    await check('knowledge', 'contenu trop court refuse', () =>
      request('/knowledge', {
        method: 'POST',
        body: { title: `Audit court ${stamp}`, content: 'trop court', category: 'PROCEDURE' },
      }),
      [400],
    );
    await check('knowledge', 'pinned texte refuse', () =>
      request('/knowledge', {
        method: 'POST',
        body: { title: `Audit pinned ${stamp}`, content: 'Contenu audit local pour la base de connaissances.', category: 'PROCEDURE', pinned: 'false' },
      }),
      [400],
    );
    await check('knowledge', 'champ supplementaire refuse', () =>
      request('/knowledge', {
        method: 'POST',
        body: { title: `Audit extra ${stamp}`, content: 'Contenu audit local pour la base de connaissances.', category: 'PROCEDURE', extra: true },
      }),
      [400],
    );
    const knowledgeCreate = await check('knowledge', 'creation article brouillon', () =>
      request('/knowledge', {
        method: 'POST',
        body: {
          title: `Audit article ${stamp}`,
          content: 'Contenu audit local pour la base de connaissances.',
          category: 'TUTORIAL',
        },
      }),
      [201],
    );
    const knowledgeId = knowledgeCreate?.data?.article?.id;
    if (knowledgeId) {
      await check('knowledge', 'creation article auditee', async () => {
        const r = await request('/audit?action=knowledge.article.created&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === knowledgeId);
        const ok = r.status === 200 && entry?.metadata?.title === `Audit article ${stamp}` && entry?.metadata?.status === 'DRAFT';
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('knowledge', 'article present avec libelles et statistiques', async () => {
        const r = await request('/knowledge?status=DRAFT');
        const article = (r.data?.articles ?? []).find((item) => item.id === knowledgeId);
        const ok =
          r.status === 200 &&
          article?.title === `Audit article ${stamp}` &&
          article?.categoryLabel === 'Tutoriel' &&
          article?.statusLabel === 'Brouillon' &&
          article?.pinned === false &&
          typeof article?.authorLabel === 'string' &&
          article.authorLabel.length > 0 &&
          typeof r.data?.stats?.total === 'number' &&
          typeof r.data?.stats?.draft === 'number' &&
          typeof r.data?.stats?.published === 'number' &&
          typeof r.data?.stats?.archived === 'number';
        return { ...r, status: ok ? 200 : 500, text: `statut=${article?.statusLabel} categorie=${article?.categoryLabel}` };
      });
      await check('knowledge', 'filtre statut publie exclut le brouillon', async () => {
        const r = await request('/knowledge?status=PUBLISHED');
        const ok = r.status === 200 && !(r.data?.articles ?? []).some((item) => item.id === knowledgeId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('knowledge', 'filtre categorie et recherche', async () => {
        const r = await request(`/knowledge?category=tutorial&q=${encodeURIComponent(`Audit article ${stamp}`)}`);
        const ok = r.status === 200 && (r.data?.articles ?? []).some((item) => item.id === knowledgeId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('knowledge', 'filtre statut invalide refuse', () => request('/knowledge?status=inconnu'), [400]);
      await check('knowledge', 'parametres de requete repetes refuses', async () => {
        const repeated = await request('/knowledge?status=DRAFT&status=PUBLISHED');
        const nested = await request('/knowledge?category[x]=y');
        const ok = repeated.status === 400 && nested.status < 500;
        return { ...repeated, status: ok ? 200 : 500, text: `repetes=${repeated.status} imbrique=${nested.status}` };
      });
      await check('knowledge', 'modification article et audit avant/apres', async () => {
        const nextTitle = `Audit article ${stamp} modifie`;
        const nextContent = 'Contenu modifie et publie pour le controle de la base de connaissances.';
        const updated = await request(`/knowledge/${knowledgeId}`, {
          method: 'PATCH',
          body: { title: nextTitle, content: nextContent, category: 'FAQ', status: 'PUBLISHED', pinned: true },
        });
        const audit = await request('/audit?action=knowledge.article.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === knowledgeId);
        const article = updated.data?.article;
        const ok =
          updated.status === 200 &&
          article?.title === nextTitle &&
          article?.categoryLabel === 'FAQ' &&
          article?.statusLabel === 'Publié' &&
          article?.pinned === true &&
          entry?.metadata?.changedFields?.includes('title') &&
          entry?.metadata?.changedFields?.includes('content') &&
          entry?.metadata?.changedFields?.includes('category') &&
          entry?.metadata?.changedFields?.includes('status') &&
          entry?.metadata?.changedFields?.includes('pinned') &&
          entry?.metadata?.before?.title === `Audit article ${stamp}` &&
          entry?.metadata?.before?.status === 'DRAFT' &&
          entry?.metadata?.before?.pinned === false &&
          entry?.metadata?.after?.title === nextTitle &&
          entry?.metadata?.after?.status === 'PUBLISHED' &&
          entry?.metadata?.after?.pinned === true &&
          Array.isArray(entry?.metadata?.changedFields);
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'avant/apres conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('knowledge', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=knowledge.article.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/knowledge/${knowledgeId}`, {
          method: 'PATCH',
          body: { title: `Audit article ${stamp} modifie` },
        });
        const after = await request('/audit?action=knowledge.article.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      await check('knowledge', 'contenu nul refuse en modification', () =>
        request(`/knowledge/${knowledgeId}`, { method: 'PATCH', body: { content: null } }),
        [400],
      );
      await check('knowledge', 'titre trop long refuse en modification', () =>
        request(`/knowledge/${knowledgeId}`, { method: 'PATCH', body: { title: 'x'.repeat(141) } }),
        [400],
      );
      await check('knowledge', 'statut invalide refuse en modification', () =>
        request(`/knowledge/${knowledgeId}`, { method: 'PATCH', body: { status: 'BROKEN' } }),
        [400],
      );
      await check('knowledge', 'suppression article', () => request(`/knowledge/${knowledgeId}`, { method: 'DELETE' }));
      await check('knowledge', 'suppression article auditee', async () => {
        const r = await request('/audit?action=knowledge.article.deleted&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === knowledgeId);
        const ok = r.status === 200 && entry?.metadata?.title === `Audit article ${stamp} modifie`;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('knowledge', 'article supprime absent', async () => {
        const r = await request('/knowledge');
        const ok = r.status === 200 && !(r.data?.articles ?? []).some((item) => item.id === knowledgeId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('knowledge', 'suppression article inexistant refusee', () =>
        request(`/knowledge/${knowledgeId}`, { method: 'DELETE' }),
        [404],
      );
    }

    await check('recruitment', 'lecture recrutements refusee sans session', async () => {
      const r = await fetch(`${API}/recruitment`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('recruitment', 'ecriture recrutements refusee sans session', async () => {
      const r = await fetch(`${API}/recruitment`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateName: 'Sans session',
          position: 'Moderateur',
          contact: 'discord:sanssession',
          motivation: 'Motivation sans session pour le controle.',
        }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('recruitment', 'creation champs invalides refusee', () =>
      request('/recruitment', {
        method: 'POST',
        body: { candidateName: 'ab', position: 'ab', contact: 'x', motivation: 'court', status: 'BROKEN' },
      }),
      [400],
    );
    await check('recruitment', 'statut invalide refuse', () =>
      request('/recruitment', {
        method: 'POST',
        body: {
          candidateName: `Audit statut ${stamp}`,
          position: 'Moderateur',
          contact: 'discord:audit',
          motivation: 'Motivation audit local pour le module recrutement.',
          status: 'BROKEN',
        },
      }),
      [400],
    );
    await check('recruitment', 'statut explicite refuse a la creation', () =>
      request('/recruitment', {
        method: 'POST',
        body: {
          candidateName: `Audit statut explicite ${stamp}`,
          position: 'Moderateur',
          contact: 'discord:audit',
          motivation: 'Motivation audit local pour le module recrutement.',
          status: 'ACCEPTED',
        },
      }),
      [400],
    );
    await check('recruitment', 'motivation trop courte refusee', () =>
      request('/recruitment', {
        method: 'POST',
        body: {
          candidateName: `Audit motivation ${stamp}`,
          position: 'Moderateur',
          contact: 'discord:audit',
          motivation: 'trop courte',
        },
      }),
      [400],
    );
    await check('recruitment', 'note interne trop longue refusee', () =>
      request('/recruitment', {
        method: 'POST',
        body: {
          candidateName: `Audit note ${stamp}`,
          position: 'Moderateur',
          contact: 'discord:audit',
          motivation: 'Motivation audit local pour le module recrutement.',
          internalNote: 'x'.repeat(2001),
        },
      }),
      [400],
    );
    await check('recruitment', 'champ supplementaire refuse', () =>
      request('/recruitment', {
        method: 'POST',
        body: {
          candidateName: `Audit extra ${stamp}`,
          position: 'Moderateur',
          contact: 'discord:audit',
          motivation: 'Motivation audit local pour le module recrutement.',
          extra: true,
        },
      }),
      [400],
    );
    const candidateCreate = await check('recruitment', 'creation candidature', () =>
      request('/recruitment', {
        method: 'POST',
        body: {
          candidateName: `Audit candidat ${stamp}`,
          position: 'Moderateur',
          contact: 'discord:audit#0001',
          motivation: 'Motivation audit local pour le module recrutement.',
          internalNote: 'Note interne audit',
        },
      }),
      [201],
    );
    const candidateId = candidateCreate?.data?.candidate?.id;
    if (candidateId) {
      await check('recruitment', 'creation candidature auditee', async () => {
        const r = await request('/audit?action=recruitment.candidate.created&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === candidateId);
        const ok =
          r.status === 200 &&
          entry?.metadata?.candidateName === `Audit candidat ${stamp}` &&
          entry?.metadata?.position === 'Moderateur' &&
          entry?.metadata?.status === 'NEW';
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('recruitment', 'candidature presente avec libelles et statistiques', async () => {
        const r = await request('/recruitment?status=NEW');
        const candidate = (r.data?.candidates ?? []).find((item) => item.id === candidateId);
        const ok =
          r.status === 200 &&
          candidate?.candidateName === `Audit candidat ${stamp}` &&
          candidate?.statusLabel === 'Nouvelle' &&
          candidate?.position === 'Moderateur' &&
          candidate?.contact === 'discord:audit#0001' &&
          candidate?.internalNote === 'Note interne audit' &&
          typeof candidate?.createdByLabel === 'string' &&
          candidate.createdByLabel.length > 0 &&
          typeof r.data?.stats?.total === 'number' &&
          typeof r.data?.stats?.new === 'number';
        return { ...r, status: ok ? 200 : 500, text: `statut=${candidate?.statusLabel}` };
      });
      await check('recruitment', 'filtre statut refuse exclut la nouvelle candidature', async () => {
        const r = await request('/recruitment?status=REJECTED');
        const ok = r.status === 200 && !(r.data?.candidates ?? []).some((item) => item.id === candidateId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('recruitment', 'recherche candidat', async () => {
        const r = await request(`/recruitment?q=${encodeURIComponent(`Audit candidat ${stamp}`)}`);
        const ok = r.status === 200 && (r.data?.candidates ?? []).some((item) => item.id === candidateId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('recruitment', 'filtre statut invalide refuse', () => request('/recruitment?status=inconnu'), [400]);
      await check('recruitment', 'parametres de requete repetes refuses', async () => {
        const repeated = await request('/recruitment?status=NEW&status=REJECTED');
        const nested = await request('/recruitment?status[x]=y');
        const ok = repeated.status === 400 && nested.status < 500;
        return { ...repeated, status: ok ? 200 : 500, text: `repetes=${repeated.status} imbrique=${nested.status}` };
      });
      await check('recruitment', 'modification candidature et audit avant/apres', async () => {
        const updated = await request(`/recruitment/${candidateId}`, {
          method: 'PATCH',
          body: { status: 'INTERVIEW', position: 'Administrateur', internalNote: 'Note interne audit modifiee' },
        });
        const audit = await request('/audit?action=recruitment.candidate.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === candidateId);
        const candidate = updated.data?.candidate;
        const ok =
          updated.status === 200 &&
          candidate?.statusLabel === 'Entretien' &&
          candidate?.position === 'Administrateur' &&
          candidate?.internalNote === 'Note interne audit modifiee' &&
          Array.isArray(entry?.metadata?.changedFields) &&
          entry.metadata.changedFields.includes('status') &&
          entry.metadata.changedFields.includes('position') &&
          entry.metadata.changedFields.includes('internalNote') &&
          entry.metadata.before?.status === 'NEW' &&
          entry.metadata.before?.position === 'Moderateur' &&
          entry.metadata.before?.internalNote === 'Note interne audit' &&
          entry.metadata.after?.status === 'INTERVIEW' &&
          entry.metadata.after?.position === 'Administrateur' &&
          entry.metadata.after?.internalNote === 'Note interne audit modifiee';
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'avant/apres conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('recruitment', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=recruitment.candidate.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/recruitment/${candidateId}`, {
          method: 'PATCH',
          body: { position: 'Administrateur' },
        });
        const after = await request('/audit?action=recruitment.candidate.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      await check('recruitment', 'statut invalide refuse en modification', () =>
        request(`/recruitment/${candidateId}`, { method: 'PATCH', body: { status: 'BROKEN' } }),
        [400],
      );
      await check('recruitment', 'nom candidat nul refuse en modification', () =>
        request(`/recruitment/${candidateId}`, { method: 'PATCH', body: { candidateName: null } }),
        [400],
      );
      await check('recruitment', 'suppression candidature', () => request(`/recruitment/${candidateId}`, { method: 'DELETE' }));
      await check('recruitment', 'suppression candidature auditee', async () => {
        const r = await request('/audit?action=recruitment.candidate.deleted&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === candidateId);
        const ok = r.status === 200 && entry?.metadata?.candidateName === `Audit candidat ${stamp}` && entry?.metadata?.status === 'INTERVIEW';
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('recruitment', 'candidature supprimee absente', async () => {
        const r = await request('/recruitment');
        const ok = r.status === 200 && !(r.data?.candidates ?? []).some((item) => item.id === candidateId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('recruitment', 'suppression candidature inexistante refusee', () =>
        request(`/recruitment/${candidateId}`, { method: 'DELETE' }),
        [404],
      );
    }

    await check('planning', 'lecture planning refusee sans session', async () => {
      const r = await fetch(`${API}/planning`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('planning', 'ecriture planning refusee sans session', async () => {
      const r = await fetch(`${API}/planning`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Sans session',
          assignee: 'Sans session',
          startsAt: new Date(Date.now() + 3600_000).toISOString(),
          endsAt: new Date(Date.now() + 7200_000).toISOString(),
        }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('planning', 'filtre scope invalide refuse', () => request('/planning?scope=inconnu'), [400]);
    await check('planning', 'parametres de requete repetes ou imbriques refuses', async () => {
      const repeated = await request('/planning?scope=all&scope=past');
      const nested = await request('/planning?scope[x]=y');
      const ok = repeated.status === 400 && nested.status === 200;
      return { ...repeated, status: ok ? 200 : 500, text: `repetes=${repeated.status} imbrique=${nested.status}` };
    });
    const planNow = Date.now();
    const planStart = new Date(planNow + 3600_000).toISOString();
    const planEnd = new Date(planNow + 7200_000).toISOString();
    const planTitle = `Audit creneau ${stamp}`;
    await check('planning', 'creation champs invalides refusee', () =>
      request('/planning', {
        method: 'POST',
        body: { title: 'ab', assignee: 'x', startsAt: 'bad', endsAt: 'bad' },
      }),
      [400],
    );
    await check('planning', 'date sans fuseau refusee', () =>
      request('/planning', {
        method: 'POST',
        body: {
          title: `Audit date ${stamp}`,
          assignee: 'Audit Membre',
          startsAt: '2030-01-01T10:00',
          endsAt: '2030-01-01T12:00',
        },
      }),
      [400],
    );
    await check('planning', 'fin avant debut refusee', () =>
      request('/planning', {
        method: 'POST',
        body: { title: `Audit periode ${stamp}`, assignee: 'Audit Membre', startsAt: planStart, endsAt: planStart },
      }),
      [400],
    );
    await check('planning', 'debut passe refuse', () =>
      request('/planning', {
        method: 'POST',
        body: {
          title: `Audit passe ${stamp}`,
          assignee: 'Audit Membre',
          startsAt: new Date(planNow - 3600_000).toISOString(),
          endsAt: planEnd,
        },
      }),
      [400],
    );
    await check('planning', 'champ supplementaire refuse', () =>
      request('/planning', {
        method: 'POST',
        body: {
          title: `Audit extra ${stamp}`,
          assignee: 'Audit Membre',
          startsAt: planStart,
          endsAt: planEnd,
          extra: true,
        },
      }),
      [400],
    );
    const shiftCreate = await check('planning', 'creation creneau', () =>
      request('/planning', {
        method: 'POST',
        body: {
          title: planTitle,
          assignee: 'Audit Membre',
          startsAt: planStart,
          endsAt: planEnd,
          notes: 'Note audit planning',
        },
      }),
      [201],
    );
    const shiftId = shiftCreate?.data?.shift?.id;
    if (shiftId) {
      await check('planning', 'creation creneau auditee', async () => {
        const r = await request('/audit?action=planning.shift.created&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === shiftId);
        const ok =
          r.status === 200 &&
          entry?.metadata?.title === planTitle &&
          entry?.metadata?.assignee === 'Audit Membre' &&
          entry?.metadata?.startsAt === planStart &&
          entry?.metadata?.endsAt === planEnd &&
          entry?.metadata?.notes === 'Note audit planning';
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('planning', 'creneau present avec statut a venir et statistiques', async () => {
        const r = await request(`/planning?scope=upcoming&q=${encodeURIComponent(planTitle)}`);
        const shift = (r.data?.shifts ?? []).find((item) => item.id === shiftId);
        const ok =
          r.status === 200 &&
          shift?.status === 'UPCOMING' &&
          shift?.statusLabel === 'À venir' &&
          shift?.assignee === 'Audit Membre' &&
          shift?.notes === 'Note audit planning' &&
          (r.data?.stats?.upcoming ?? 0) >= 1 &&
          (r.data?.stats?.total ?? 0) >= 1;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'statut a venir conforme' : JSON.stringify(shift ?? null) };
      });
      await check('planning', 'filtre passe exclut un creneau a venir', async () => {
        const r = await request(`/planning?scope=past&q=${encodeURIComponent(planTitle)}`);
        const ok = r.status === 200 && !(r.data?.shifts ?? []).some((item) => item.id === shiftId);
        return { ...r, status: ok ? 200 : 500 };
      });
      const updatedPlanTitle = `${planTitle} modifie`;
      await check('planning', 'modification creneau et audit avant/apres', async () => {
        const updated = await request(`/planning/${shiftId}`, {
          method: 'PATCH',
          body: { title: updatedPlanTitle, assignee: 'Audit Membre 2', notes: 'Note audit planning modifiee' },
        });
        const audit = await request('/audit?action=planning.shift.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === shiftId);
        const shift = updated.data?.shift;
        const ok =
          updated.status === 200 &&
          shift?.title === updatedPlanTitle &&
          shift?.assignee === 'Audit Membre 2' &&
          shift?.notes === 'Note audit planning modifiee' &&
          Array.isArray(entry?.metadata?.changedFields) &&
          entry.metadata.changedFields.includes('title') &&
          entry.metadata.changedFields.includes('assignee') &&
          entry.metadata.changedFields.includes('notes') &&
          entry.metadata.before?.title === planTitle &&
          entry.metadata.before?.assignee === 'Audit Membre' &&
          entry.metadata.before?.notes === 'Note audit planning' &&
          entry.metadata.after?.title === updatedPlanTitle &&
          entry.metadata.after?.assignee === 'Audit Membre 2' &&
          entry.metadata.after?.notes === 'Note audit planning modifiee';
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'avant/apres conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('planning', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=planning.shift.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/planning/${shiftId}`, {
          method: 'PATCH',
          body: { assignee: 'Audit Membre 2' },
        });
        const after = await request('/audit?action=planning.shift.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      await check('planning', 'titre nul refuse en modification', () =>
        request(`/planning/${shiftId}`, { method: 'PATCH', body: { title: null } }),
        [400],
      );
      await check('planning', 'periode invalide refusee en modification', () =>
        request(`/planning/${shiftId}`, { method: 'PATCH', body: { startsAt: planEnd, endsAt: planStart } }),
        [400],
      );
      await check('planning', 'nouveau debut passe refuse en modification', () =>
        request(`/planning/${shiftId}`, {
          method: 'PATCH',
          body: { startsAt: new Date(planNow - 3600_000).toISOString() },
        }),
        [400],
      );
      await check('planning', 'effacement des notes audite', async () => {
        const before = await request('/audit?action=planning.shift.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const cleared = await request(`/planning/${shiftId}`, { method: 'PATCH', body: { notes: null } });
        const after = await request('/audit?action=planning.shift.updated&limit=10');
        const entry = (after.data?.entries ?? []).find((item) => item.targetId === shiftId);
        const ok =
          cleared.status === 200 &&
          cleared.data?.shift?.notes === null &&
          entry?.id !== beforeId &&
          Array.isArray(entry?.metadata?.changedFields) &&
          entry.metadata.changedFields.length === 1 &&
          entry.metadata.changedFields[0] === 'notes' &&
          entry.metadata.before?.notes === 'Note audit planning modifiee' &&
          entry.metadata.after?.notes === null;
        return { ...cleared, status: ok ? 200 : 500, text: ok ? 'effacement audite' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('planning', 'suppression creneau', () => request(`/planning/${shiftId}`, { method: 'DELETE' }));
      await check('planning', 'suppression creneau auditee', async () => {
        const r = await request('/audit?action=planning.shift.deleted&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === shiftId);
        const ok =
          r.status === 200 &&
          entry?.metadata?.title === updatedPlanTitle &&
          entry?.metadata?.assignee === 'Audit Membre 2' &&
          entry?.metadata?.notes === null;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('planning', 'creneau supprime absent', async () => {
        const r = await request('/planning');
        const ok = r.status === 200 && !(r.data?.shifts ?? []).some((item) => item.id === shiftId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('planning', 'suppression creneau inexistant refusee', () =>
        request(`/planning/${shiftId}`, { method: 'DELETE' }),
        [404],
      );
    }
    await check('planning', 'statut en cours calcule apres le debut', async () => {
      const ongoingTitle = `Audit creneau en cours ${stamp}`;
      const created = await request('/planning', {
        method: 'POST',
        body: {
          title: ongoingTitle,
          assignee: 'Audit Membre',
          startsAt: new Date(Date.now() + 1500).toISOString(),
          endsAt: new Date(Date.now() + 3600_000).toISOString(),
        },
      });
      const createdId = created.data?.shift?.id;
      if (created.status !== 201 || !createdId) {
        return { ...created, status: 500, text: `creation=${created.status}` };
      }
      await new Promise((resolve) => setTimeout(resolve, 1700));
      const listing = await request(`/planning?scope=ongoing&q=${encodeURIComponent(ongoingTitle)}`);
      const row = (listing.data?.shifts ?? []).find((item) => item.id === createdId);
      const cleanup = await request(`/planning/${createdId}`, { method: 'DELETE' });
      const ok =
        listing.status === 200 &&
        row?.status === 'ONGOING' &&
        row?.statusLabel === 'En cours' &&
        cleanup.status === 200;
      return { ...listing, status: ok ? 200 : 500, text: ok ? 'statut en cours conforme' : JSON.stringify(row ?? null) };
    });

    const goalDay = (offsetDays) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
    const goalDueInitial = goalDay(7);
    const goalDueUpdated = goalDay(14);
    const goalTitle = `Audit objectif ${stamp}`;
    const goalUpdatedTitle = `${goalTitle} modifie`;
    await check('goals', 'lecture objectifs refusee sans session', async () => {
      const r = await fetch(`${API}/goals`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('goals', 'ecriture objectifs refusee sans session', async () => {
      const r = await fetch(`${API}/goals`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Sans session', owner: 'Sans session' }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('goals', 'filtre scope invalide refuse', () => request('/goals?scope=inconnu'), [400]);
    await check('goals', 'parametres de requete repetes ou imbriques refuses', async () => {
      const repeated = await request('/goals?scope=all&scope=done');
      const nested = await request('/goals?scope[x]=y');
      const ok = repeated.status === 400 && nested.status === 200;
      return { ...repeated, status: ok ? 200 : 500, text: `repetes=${repeated.status} imbrique=${nested.status}` };
    });
    await check('goals', 'creation champs invalides refusee', () =>
      request('/goals', { method: 'POST', body: { title: 'ab', owner: 'x', progress: 'abc' } }),
      [400],
    );
    await check('goals', 'date d echeance invalide refusee', () =>
      request('/goals', {
        method: 'POST',
        body: { title: `Audit echeance ${stamp}`, owner: 'Audit Membre', dueDate: '2030-02-30' },
      }),
      [400],
    );
    await check('goals', 'date d echeance passee refusee', () =>
      request('/goals', {
        method: 'POST',
        body: { title: `Audit echeance passee ${stamp}`, owner: 'Audit Membre', dueDate: '2020-01-01' },
      }),
      [400],
    );
    await check('goals', 'progression 100 refusee a la creation', () =>
      request('/goals', {
        method: 'POST',
        body: { title: `Audit progression ${stamp}`, owner: 'Audit Membre', progress: 100 },
      }),
      [400],
    );
    await check('goals', 'champ supplementaire refuse', () =>
      request('/goals', {
        method: 'POST',
        body: { title: `Audit extra ${stamp}`, owner: 'Audit Membre', extra: true },
      }),
      [400],
    );
    await check('goals', 'statut fourni refuse a la creation', () =>
      request('/goals', {
        method: 'POST',
        body: { title: `Audit statut ${stamp}`, owner: 'Audit Membre', status: 'DONE' },
      }),
      [400],
    );
    const goalCreate = await check('goals', 'creation objectif', () =>
      request('/goals', {
        method: 'POST',
        body: {
          title: goalTitle,
          description: 'Description audit objectif',
          owner: 'Audit Membre',
          dueDate: goalDueInitial,
          progress: 25,
        },
      }),
      [201],
    );
    const goalId = goalCreate?.data?.goal?.id;
    if (goalId) {
      await check('goals', 'creation objectif auditee', async () => {
        const r = await request('/audit?action=goal.created&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === goalId);
        const ok =
          r.status === 200 &&
          entry?.metadata?.title === goalTitle &&
          entry?.metadata?.owner === 'Audit Membre' &&
          entry?.metadata?.status === 'ACTIVE' &&
          entry?.metadata?.progress === 25 &&
          entry?.metadata?.dueDate === goalDueInitial;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('goals', 'objectif present avec statut en cours et statistiques', async () => {
        const r = await request(`/goals?scope=active&q=${encodeURIComponent(goalTitle)}`);
        const goal = (r.data?.goals ?? []).find((item) => item.id === goalId);
        const ok =
          r.status === 200 &&
          goal?.status === 'ACTIVE' &&
          goal?.statusLabel === 'En cours' &&
          goal?.progress === 25 &&
          goal?.owner === 'Audit Membre' &&
          goal?.dueDate === goalDueInitial &&
          (r.data?.stats?.active ?? 0) >= 1 &&
          (r.data?.stats?.total ?? 0) >= 1;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'objectif conforme' : JSON.stringify(goal ?? null) };
      });
      await check('goals', 'filtre atteint exclut un objectif en cours', async () => {
        const r = await request(`/goals?scope=done&q=${encodeURIComponent(goalTitle)}`);
        const ok = r.status === 200 && !(r.data?.goals ?? []).some((item) => item.id === goalId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('goals', 'modification objectif et audit avant/apres', async () => {
        const updated = await request(`/goals/${goalId}`, {
          method: 'PATCH',
          body: {
            title: goalUpdatedTitle,
            description: 'Description audit objectif modifiee',
            owner: 'Audit Membre 2',
            dueDate: goalDueUpdated,
            progress: 60,
          },
        });
        const audit = await request('/audit?action=goal.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === goalId);
        const goal = updated.data?.goal;
        const ok =
          updated.status === 200 &&
          goal?.title === goalUpdatedTitle &&
          goal?.description === 'Description audit objectif modifiee' &&
          goal?.owner === 'Audit Membre 2' &&
          goal?.dueDate === goalDueUpdated &&
          goal?.progress === 60 &&
          Array.isArray(entry?.metadata?.changedFields) &&
          ['title', 'description', 'owner', 'dueDate', 'progress'].every((field) =>
            entry.metadata.changedFields.includes(field),
          ) &&
          entry.metadata.before?.title === goalTitle &&
          entry.metadata.before?.owner === 'Audit Membre' &&
          entry.metadata.before?.progress === 25 &&
          entry.metadata.before?.dueDate === goalDueInitial &&
          entry.metadata.after?.title === goalUpdatedTitle &&
          entry.metadata.after?.owner === 'Audit Membre 2' &&
          entry.metadata.after?.progress === 60 &&
          entry.metadata.after?.dueDate === goalDueUpdated;
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'avant/apres conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('goals', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=goal.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/goals/${goalId}`, { method: 'PATCH', body: { owner: 'Audit Membre 2' } });
        const after = await request('/audit?action=goal.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      await check('goals', 'statut atteint fixe la progression a 100 et audite', async () => {
        const done = await request(`/goals/${goalId}`, { method: 'PATCH', body: { status: 'DONE' } });
        const audit = await request('/audit?action=goal.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === goalId);
        const goal = done.data?.goal;
        const ok =
          done.status === 200 &&
          goal?.status === 'DONE' &&
          goal?.statusLabel === 'Atteint' &&
          goal?.progress === 100 &&
          Array.isArray(entry?.metadata?.changedFields) &&
          entry.metadata.changedFields.length === 2 &&
          entry.metadata.changedFields.includes('status') &&
          entry.metadata.changedFields.includes('progress') &&
          entry.metadata.before?.status === 'ACTIVE' &&
          entry.metadata.before?.progress === 60 &&
          entry.metadata.after?.status === 'DONE' &&
          entry.metadata.after?.progress === 100;
        return { ...done, status: ok ? 200 : 500, text: ok ? 'statut et progression conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('goals', 'progression non conforme refusee sur objectif atteint', () =>
        request(`/goals/${goalId}`, { method: 'PATCH', body: { progress: 90 } }),
        [400],
      );
      await check('goals', 'reouverture en cours sans baisser la progression refusee', () =>
        request(`/goals/${goalId}`, { method: 'PATCH', body: { status: 'ACTIVE' } }),
        [400],
      );
      await check('goals', 'reouverture en cours avec progression 80 acceptee', async () => {
        const r = await request(`/goals/${goalId}`, {
          method: 'PATCH',
          body: { status: 'ACTIVE', progress: 80 },
        });
        const goal = r.data?.goal;
        const ok = r.status === 200 && goal?.status === 'ACTIVE' && goal?.progress === 80;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'reouverture conforme' : JSON.stringify(goal ?? null) };
      });
      await check('goals', 'progression 100 refusee sur objectif en cours', () =>
        request(`/goals/${goalId}`, { method: 'PATCH', body: { progress: 100 } }),
        [400],
      );
      await check('goals', 'annulation conserve la progression', async () => {
        const r = await request(`/goals/${goalId}`, { method: 'PATCH', body: { status: 'CANCELLED' } });
        const goal = r.data?.goal;
        const ok =
          r.status === 200 &&
          goal?.status === 'CANCELLED' &&
          goal?.statusLabel === 'Abandonné' &&
          goal?.progress === 80;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'annulation conforme' : JSON.stringify(goal ?? null) };
      });
      await check('goals', 'titre nul refuse en modification', () =>
        request(`/goals/${goalId}`, { method: 'PATCH', body: { title: null } }),
        [400],
      );
      await check('goals', 'date d echeance passee refusee en modification', () =>
        request(`/goals/${goalId}`, { method: 'PATCH', body: { dueDate: '2020-01-01' } }),
        [400],
      );
      await check('goals', 'suppression objectif', () => request(`/goals/${goalId}`, { method: 'DELETE' }));
      await check('goals', 'suppression objectif auditee', async () => {
        const r = await request('/audit?action=goal.deleted&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === goalId);
        const ok =
          r.status === 200 &&
          entry?.metadata?.title === goalUpdatedTitle &&
          entry?.metadata?.owner === 'Audit Membre 2' &&
          entry?.metadata?.status === 'CANCELLED' &&
          entry?.metadata?.progress === 80 &&
          entry?.metadata?.dueDate === goalDueUpdated;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('goals', 'objectif supprime absent', async () => {
        const r = await request('/goals');
        const ok = r.status === 200 && !(r.data?.goals ?? []).some((item) => item.id === goalId);
        return { ...r, status: ok ? 200 : 500 };
      });
      await check('goals', 'suppression objectif inexistant refusee', () =>
        request(`/goals/${goalId}`, { method: 'DELETE' }),
        [404],
      );
    }

    const steamName = `Audit Steam ${stamp}`;
    const steamNameUpdated = `${steamName} maj`;
    const steamNotes = 'Note interne audit Steam';
    const steamNotesUpdated = 'Note audit Steam modifiee';
    await check('steam-accounts', 'lecture comptes steam refusee sans session', async () => {
      const r = await fetch(`${API}/steam-accounts`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('steam-accounts', 'ecriture comptes steam refusee sans session', async () => {
      const r = await fetch(`${API}/steam-accounts`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ steamId: steamIdValue, displayName: 'Sans session' }),
      });
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('steam-accounts', 'filtre scope invalide refuse', () => request('/steam-accounts?scope=inconnu'), [400]);
    await check('steam-accounts', 'espace joueur protege sans session', async () => {
      const r = await fetch(`${API}/player-auth/me`);
      return { status: r.status === 401 ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('steam-accounts', 'OpenAPI expose les routes espace joueur', async () => {
      const r = await fetch(`${API}/openapi.json`).then((response) => response.json()).catch(() => null);
      const ok =
        Boolean(r?.paths?.['/api/player-auth/steam/login']) &&
        Boolean(r?.paths?.['/api/player-auth/steam/callback']) &&
        Boolean(r?.paths?.['/api/player-auth/me']) &&
        Boolean(r?.paths?.['/api/player-auth/logout']);
      return { status: ok ? 200 : 500, text: ok ? 'routes presentes' : 'routes absentes' };
    });
    await check('steam-accounts', 'connexion Steam OpenID initiee avec cookie d’etat', async () => {
      const r = await fetch(`${API}/player-auth/steam/login?returnTo=%2Fcompte`, { redirect: 'manual' });
      const location = r.headers.get('location') ?? '';
      const setCookies = r.headers.getSetCookie?.() ?? [];
      const stateCookie = setCookies.some(
        (item) => item.startsWith('rc_psteam=') && /HttpOnly/i.test(item) && /SameSite=Lax/i.test(item),
      );
      const ok =
        r.status === 302 &&
        location.includes('openid.mode=checkid_setup') &&
        location.includes('openid.return_to=') &&
        location.includes('identifier_select') &&
        stateCookie;
      return { status: ok ? 200 : 500, text: `HTTP ${r.status}` };
    });
    await check('steam-accounts', 'steamid hors plage refuse', () =>
      request('/steam-accounts', {
        method: 'POST',
        body: { steamId: '76561197960265727', displayName: 'Audit Steam Hors Plage' },
      }),
      [400],
    );
    await check('steam-accounts', 'creation pseudo court refuse', () =>
      request('/steam-accounts', {
        method: 'POST',
        body: { steamId: steamIdValue, displayName: 'ab' },
      }),
      [400],
    );
    await check('steam-accounts', 'creation statut fourni refuse', () =>
      request('/steam-accounts', {
        method: 'POST',
        body: { steamId: steamIdValue, displayName: steamName, status: 'SUSPENDED' },
      }),
      [400],
    );
    await check('steam-accounts', 'creation champ supplementaire refuse', () =>
      request('/steam-accounts', {
        method: 'POST',
        body: { steamId: steamIdValue, displayName: steamName, extra: true },
      }),
      [400],
    );
    const steamCreate = await check('steam-accounts', 'creation compte steam', () =>
      request('/steam-accounts', {
        method: 'POST',
        body: { steamId: ` ${steamIdValue} `, displayName: ` ${steamName} `, notes: ` ${steamNotes} ` },
      }),
      [201],
    );
    const steamAccountId = steamCreate?.data?.account?.id;
    if (steamAccountId) {
      await check('steam-accounts', 'creation compte steam auditee', async () => {
        const r = await request('/audit?action=steam-account.created&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === steamAccountId);
        const ok =
          r.status === 200 &&
          entry?.metadata?.displayName === steamName &&
          entry?.metadata?.status === 'ACTIVE' &&
          entry?.metadata?.steamId32 === steamId32Value &&
          entry?.metadata?.notes === steamNotes &&
          entry?.metadata?.steamId === undefined;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('steam-accounts', 'compte steam present avec identifiants derives et dossier lie', async () => {
        const r = await request(`/steam-accounts?scope=active&q=${encodeURIComponent(steamName)}`);
        const account = (r.data?.accounts ?? []).find((item) => item.id === steamAccountId);
        const ok =
          r.status === 200 &&
          account?.steamId === steamIdValue &&
          account?.steamId32 === steamId32Value &&
          account?.profileUrl === `https://steamcommunity.com/profiles/${steamIdValue}` &&
          account?.displayName === steamName &&
          account?.status === 'ACTIVE' &&
          account?.statusLabel === 'Actif' &&
          account?.notes === steamNotes &&
          account?.linkedPlayer?.name === 'Audit Steam Player' &&
          (account?.lastLoginAt === null || typeof account?.lastLoginAt === 'string') &&
          typeof account?.createdByLabel === 'string' &&
          (r.data?.stats?.total ?? 0) >= 1 &&
          (r.data?.stats?.active ?? 0) >= 1 &&
          (r.data?.stats?.linked ?? 0) >= 1;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'compte conforme' : JSON.stringify(account ?? null) };
      });
      await check('steam-accounts', 'doublon steamid refuse', () =>
        request('/steam-accounts', {
          method: 'POST',
          body: { steamId: steamIdValue, displayName: 'Audit Steam Doublon' },
        }),
        [409],
      );
      await check('steam-accounts', 'modification compte steam et audit avant/apres', async () => {
        const updated = await request(`/steam-accounts/${steamAccountId}`, {
          method: 'PATCH',
          body: { displayName: steamNameUpdated, status: 'SUSPENDED', notes: ` ${steamNotesUpdated} ` },
        });
        const audit = await request('/audit?action=steam-account.updated&limit=10');
        const entry = (audit.data?.entries ?? []).find((item) => item.targetId === steamAccountId);
        const account = updated.data?.account;
        const changed = Array.isArray(entry?.metadata?.changedFields) ? entry.metadata.changedFields : [];
        const ok =
          updated.status === 200 &&
          account?.displayName === steamNameUpdated &&
          account?.status === 'SUSPENDED' &&
          account?.statusLabel === 'Suspendu' &&
          account?.notes === steamNotesUpdated &&
          ['displayName', 'notes', 'status'].every((field) => changed.includes(field)) &&
          entry.metadata.before?.displayName === steamName &&
          entry.metadata.before?.status === 'ACTIVE' &&
          entry.metadata.before?.notes === steamNotes &&
          entry.metadata.after?.displayName === steamNameUpdated &&
          entry.metadata.after?.status === 'SUSPENDED' &&
          entry.metadata.after?.notes === steamNotesUpdated &&
          entry.metadata.steamId32 === steamId32Value &&
          entry.metadata.steamId === undefined;
        return { ...updated, status: ok ? 200 : 500, text: ok ? 'avant/apres conformes' : JSON.stringify(entry?.metadata ?? null) };
      });
      await check('steam-accounts', 'modification identique sans audit', async () => {
        const before = await request('/audit?action=steam-account.updated&limit=1');
        const beforeId = (before.data?.entries ?? [])[0]?.id;
        const same = await request(`/steam-accounts/${steamAccountId}`, {
          method: 'PATCH',
          body: { status: 'suspended' },
        });
        const after = await request('/audit?action=steam-account.updated&limit=1');
        const ok = same.status === 200 && (after.data?.entries ?? [])[0]?.id === beforeId;
        return { ...same, status: ok ? 200 : 500, text: ok ? 'aucun nouvel audit' : 'audit modifie' };
      });
      await check('steam-accounts', 'filtre suspendu inclut le compte', async () => {
        const r = await request(`/steam-accounts?scope=suspended&q=${encodeURIComponent(steamNameUpdated)}`);
        const found = (r.data?.accounts ?? []).some((item) => item.id === steamAccountId);
        return { ...r, status: r.status === 200 && found ? 200 : 500 };
      });
      await check('steam-accounts', 'filtre actif exclut le compte suspendu', async () => {
        const r = await request(`/steam-accounts?scope=active&q=${encodeURIComponent(steamNameUpdated)}`);
        const absent = !(r.data?.accounts ?? []).some((item) => item.id === steamAccountId);
        return { ...r, status: r.status === 200 && absent ? 200 : 500 };
      });
      await check('steam-accounts', 'steamid non modifiable refuse', () =>
        request(`/steam-accounts/${steamAccountId}`, {
          method: 'PATCH',
          body: { steamId: '76561198000000002' },
        }),
        [400],
      );
      await check('steam-accounts', 'statut invalide refuse', () =>
        request(`/steam-accounts/${steamAccountId}`, { method: 'PATCH', body: { status: 'BROKEN' } }),
        [400],
      );
      await check('steam-accounts', 'notes trop longues refusees', () =>
        request(`/steam-accounts/${steamAccountId}`, {
          method: 'PATCH',
          body: { notes: 'x'.repeat(1001) },
        }),
        [400],
      );
      await check('steam-accounts', 'suppression compte steam', () =>
        request(`/steam-accounts/${steamAccountId}`, { method: 'DELETE' }),
      );
      await check('steam-accounts', 'suppression compte steam auditee', async () => {
        const r = await request('/audit?action=steam-account.deleted&limit=10');
        const entry = (r.data?.entries ?? []).find((item) => item.targetId === steamAccountId);
        const ok =
          r.status === 200 &&
          entry?.metadata?.displayName === steamNameUpdated &&
          entry?.metadata?.status === 'SUSPENDED' &&
          entry?.metadata?.steamId32 === steamId32Value;
        return { ...r, status: ok ? 200 : 500, text: ok ? 'audit present' : 'audit absent' };
      });
      await check('steam-accounts', 'compte steam supprime absent', async () => {
        const r = await request(`/steam-accounts?q=${steamIdValue}`);
        const absent = !(r.data?.accounts ?? []).some((item) => item.id === steamAccountId);
        return { ...r, status: r.status === 200 && absent ? 200 : 500 };
      });
      await check('steam-accounts', 'suppression compte steam inexistant refusee', () =>
        request(`/steam-accounts/${steamAccountId}`, { method: 'DELETE' }),
        [404],
      );
    }
    const comptePage = staticPageFor('/compte');
    note('steam-accounts', 'page portail joueur /compte exportee', fs.existsSync(comptePage), comptePage);

    const blockedSteam = await check('steam-accounts', 'creation compte suspendu pour recompense', () =>
      request('/steam-accounts', {
        method: 'POST',
        body: { steamId: steamIdValue, displayName: `Audit Steam Bloque ${stamp}` },
      }),
      [201],
    );
    const blockedSteamId = blockedSteam?.data?.account?.id;
    if (blockedSteamId) {
      await check('steam-accounts', 'passage compte suspendu', () =>
        request(`/steam-accounts/${blockedSteamId}`, { method: 'PATCH', body: { status: 'SUSPENDED' } }),
      );
      const blockedReward = await check('steam-accounts', 'creation prime pour compte suspendu', () =>
        request('/rewards/catalog', {
          method: 'POST',
          body: { name: `Audit prime suspendue ${stamp}`, description: 'Prime audit compte suspendu', amount: 100 },
        }),
        [201],
      );
      const blockedRewardId = blockedReward?.data?.reward?.id;
      if (blockedRewardId) {
        await check('steam-accounts', 'recompense refusee pour compte suspendu', () =>
          request('/rewards/grants', {
            method: 'POST',
            body: { rewardId: blockedRewardId, steamId: steamIdValue, serverId, reason: 'Audit compte suspendu' },
          }),
          [400],
        );
        await check('steam-accounts', 'suppression prime compte suspendu', () =>
          request(`/rewards/catalog/${blockedRewardId}`, { method: 'DELETE' }),
        );
      }
      await check('steam-accounts', 'suppression compte suspendu', () =>
        request(`/steam-accounts/${blockedSteamId}`, { method: 'DELETE' }),
      );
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
