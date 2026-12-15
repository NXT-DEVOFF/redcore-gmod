import { config as loadEnv } from 'dotenv';
import { chromium } from 'playwright-core';
import path from 'node:path';

loadEnv({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const baseUrl = (process.env.E2E_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const chromePath =
  process.env.CHROME_PATH ||
  'C:/Program Files/Google/Chrome/Application/chrome.exe';
const email = process.env.OWNER_EMAIL;
const password = process.env.OWNER_PASSWORD;

if (!email || !password) {
  console.error('E2E_CONFIG_MISSING: OWNER_EMAIL et OWNER_PASSWORD sont requis dans .env');
  process.exit(1);
}

const checks = [];
function record(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--disable-dev-shm-usage'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  try {
    const login = await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle', timeout: 30_000 });
    record('login accessible', login?.status() === 200, `HTTP ${login?.status() ?? 'none'}`);
    // Attendre l'hydratation React avant de soumettre le formulaire.
    await page.waitForTimeout(1_000);

    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(password);
    await page.locator('button[type="submit"]').click();
    // Next.js fait une navigation RSC : l'URL change sans evenement `load`.
    await page.waitForFunction(() => !window.location.pathname.startsWith('/login'), null, { timeout: 20_000 });
    await page.waitForTimeout(1_000);
    const dashboardText = await page.locator('body').innerText();
    record(
      'login proprietaire',
      page.url().includes('/') && !page.url().includes('/login') && dashboardText.length > 100,
      page.url(),
    );

    const routes = [
      ['dashboard', '/'],
      ['serveurs', '/servers'],
      ['joueurs', '/players'],
      ['console', '/console'],
      ['sanctions', '/modules/sanctions'],
      ['parametres', '/settings'],
      ['analytics', '/modules/analytics'],
      ['discord', '/modules/discord'],
    ];

    for (const [name, route] of routes) {
      const response = await page.goto(`${baseUrl}${route}`, {
        waitUntil: 'networkidle',
        timeout: 30_000,
      });
      await page.waitForFunction(() => document.body.innerText.trim().length > 50, null, { timeout: 10_000 }).catch(() => {});
      const text = await page.locator('body').innerText();
      const errorPage = /Application error|Internal Server Error|Unhandled Runtime Error/i.test(text);
      record(
        `${name} charge`,
        response?.status() === 200 && text.length > 50 && !errorPage,
        `HTTP ${response?.status() ?? 'none'}, ${text.trim().length} caracteres${errorPage ? ', page erreur' : ''}`,
      );
    }

    record('aucune erreur JavaScript non capturee', errors.length === 0, errors.slice(0, 2).join(' | '));
  } finally {
    await page.close();
    await browser.close();
  }

  const failed = checks.filter((check) => !check.ok);
  if (failed.length > 0) {
    console.error(`E2E_FAILED ${failed.length}/${checks.length}`);
    process.exit(1);
  }
  console.log(`E2E_OK ${checks.length}/${checks.length}`);
}

main().catch((error) => {
  console.error('E2E_ERROR=' + (error instanceof Error ? error.message : String(error)));
  process.exit(1);
});
