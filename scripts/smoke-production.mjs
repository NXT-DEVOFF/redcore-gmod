import { config as loadEnv } from 'dotenv';
import path from 'node:path';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const baseUrl = (process.env.REDCORE_URL || 'https://redcore.bl-host.site').replace(/\/+$/, '');
const ownerEmail = process.env.REDCORE_OWNER_EMAIL || process.env.OWNER_EMAIL;
const ownerPassword = process.env.REDCORE_OWNER_PASSWORD || process.env.OWNER_PASSWORD;

const checks = [];
let failed = false;

async function check(name, path, validate, options = {}) {
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      redirect: 'follow',
      ...options,
      headers: { 'user-agent': 'REDCORE-smoke/1.0', ...(options.headers || {}) },
    });
    const body = await response.text();
    const result = validate(response, body);
    checks.push({ name, path, status: response.status, contentType: response.headers.get('content-type'), ...result });
    if (!result.ok) failed = true;
  } catch (error) {
    checks.push({ name, path, ok: false, error: error instanceof Error ? error.message : String(error) });
    failed = true;
  }
}

function cookieHeader(response) {
  const entries = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  return entries
    .map((entry) => entry.split(';')[0])
    .filter(Boolean)
    .join('; ');
}

async function loginOwner() {
  if (!ownerEmail || !ownerPassword) {
    console.error('SMOKE_CONFIG_MISSING: OWNER_EMAIL / OWNER_PASSWORD (ou REDCORE_OWNER_EMAIL / REDCORE_OWNER_PASSWORD) requis pour les contrôles authentifiés');
    return null;
  }

  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: baseUrl,
      'user-agent': 'REDCORE-smoke/1.0',
    },
    body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
  });
  const body = await response.json().catch(() => null);
  const cookie = cookieHeader(response);
  if (response.status !== 200 || !cookie) {
    console.error(`SMOKE_LOGIN_FAILED: HTTP ${response.status}${body?.code ? ` (${body.code})` : ''}`);
    return null;
  }
  return cookie;
}

await check('Santé API', '/api/health', (response, body) => {
  const payload = JSON.parse(body);
  return {
    ok: response.status === 200 && payload.status === 'ok' && payload.database === 'up',
    detail: `${payload.status}/${payload.database}`,
  };
});

await check('Accueil', '/', (response, body) => ({
  ok: response.status === 200 && body.includes('og:image') && body.includes('redcore-banner-1200x630.png'),
  detail: 'HTML + og:image',
}));

await check('Login', '/login', (response, body) => ({
  ok: response.status === 200 && body.includes('REDCORE'),
  detail: 'page login accessible',
}));

await check('Favicon versionné', '/favicon.ico?v=20261113-2', (response) => ({
  ok: response.status === 200 && (response.headers.get('content-type') || '').includes('image'),
  detail: response.headers.get('content-type') || 'type absent',
}));

await check('Bannière OG versionnée', '/redcore-banner-1200x630.png?v=20261113-2', (response) => ({
  ok: response.status === 200 && (response.headers.get('content-type') || '').includes('image/png'),
  detail: response.headers.get('content-type') || 'type absent',
}));

await check('OpenAPI public', '/api/openapi.json', (response, body) => ({
  ok: response.status === 200 && body.includes('openapi'),
  detail: 'schéma accessible',
}));

await check(
  'Discord endpoint protégé',
  '/api/discord/interactions',
  (response) => ({
    ok: response.status === 401,
    detail: 'refus sans signature',
  }),
  { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
);

const cookie = await loginOwner();
if (cookie) {
  await check(
    'Facturation',
    '/api/billing/status',
    (response, body) => {
      const payload = JSON.parse(body);
      return {
        ok: response.status === 200 && Array.isArray(payload.plans),
        detail: `plans=${Array.isArray(payload.plans) ? payload.plans.length : 'absent'}`,
      };
    },
    { headers: { cookie } },
  );

  await check(
    'Export CSV authentifié',
    '/api/analytics/export.csv',
    (response, body) => {
      const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      return {
        ok: response.status === 200 && contentType === 'text/csv' && body.length > 0,
        detail: `MIME=${contentType || 'absent'}, ${body.length} caractères`,
      };
    },
    { headers: { cookie } },
  );
} else {
  failed = true;
}

for (const item of checks) {
  console.log(`${item.ok ? 'PASS' : 'FAIL'} ${item.name} (${item.path}) — ${item.detail || item.error || ''}`);
}

if (failed) {
  console.error('SMOKE_FAILED');
  process.exit(1);
}

console.log('SMOKE_OK');
