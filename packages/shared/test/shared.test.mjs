import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANTICHEAT_RULES,
  BRANDING_LOGO_MAX_BYTES,
  DEFAULT_BRANDING,
  DEFAULT_PATCH_NOTE_AI_PROVIDER,
  PASSWORD_MIN_LENGTH,
  PATCH_NOTE_AI_PROVIDERS,
  PATCH_NOTE_CONTENT_MAX,
  PATCH_NOTE_SOURCE_MAX,
  PATCH_NOTE_TONES,
  patchNoteAiProvider,
  REDCORE_MODULES,
  anticheatRuleLabel,
  checkPassword,
  detectionRisk,
  visibleModules,
} from '../dist/index.js';

test('catalogue de modules coherent', () => {
  assert.equal(REDCORE_MODULES.length, 27);
  const keys = new Set(REDCORE_MODULES.map((module) => module.key));
  assert.equal(keys.size, REDCORE_MODULES.length);
  assert.equal(REDCORE_MODULES.filter((module) => module.status === 'live').length, 27);
  assert.equal(REDCORE_MODULES.filter((module) => module.status === 'partial').length, 0);
  assert.equal(REDCORE_MODULES.filter((module) => module.status === 'planned').length, 0);
});

test('modules phase 3-5 branches', () => {
  const byKey = Object.fromEntries(REDCORE_MODULES.map((module) => [module.key, module]));
  for (const key of ['monitor', 'heatmap', 'tickets']) assert.equal(byKey[key].status, 'live');
  for (const key of ['map', 'investigations', 'economy', 'darkrp', 'addons', 'api']) assert.equal(byKey[key].status, 'live');
  for (const key of ['analytics', 'automations', 'backups']) assert.equal(byKey[key].status, 'live');
  assert.equal(byKey['discord'].status, 'live');
  for (const key of ['studio', 'ai', 'deployments', 'staff', 'console', 'settings']) assert.equal(byKey[key].status, 'live');
});

test('permissions de modules', () => {
  assert.equal(visibleModules(['*']).length, REDCORE_MODULES.length);
  assert.ok(visibleModules(['servers.*']).some((module) => module.key === 'servers'));
  assert.ok(visibleModules(['servers.*']).some((module) => module.key === 'console'));
  assert.ok(visibleModules(['servers.*']).some((module) => module.key === 'logs'));
  assert.ok(visibleModules(['anticheat.view']).some((module) => module.key === 'anticheat'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'anticheat'));
});

test('catalogue anticheat : 15 regles explicables et manuelles', () => {
  assert.equal(ANTICHEAT_RULES.length, 15);
  const keys = new Set(ANTICHEAT_RULES.map((rule) => rule.key));
  assert.equal(keys.size, ANTICHEAT_RULES.length);
  assert.ok(ANTICHEAT_RULES.every((rule) => rule.defaultAction === 'NONE'));
  assert.ok(ANTICHEAT_RULES.every((rule) => rule.defaultWeight > 0));
  assert.equal(anticheatRuleLabel('movement.speed'), 'Vitesse anormale');
  assert.equal(anticheatRuleLabel('rule.inconnue'), 'rule.inconnue');
});

test('score de risque progressif et plafonne par le service', () => {
  assert.equal(detectionRisk('LOW', 10), 9);
  assert.equal(detectionRisk('CRITICAL', 20), 38);
  assert.ok(detectionRisk('CRITICAL', 20) > detectionRisk('LOW', 10));
  assert.ok(detectionRisk('HIGH', 5) >= 1);
});

test('marque par defaut coherente', () => {
  assert.equal(DEFAULT_BRANDING.name, 'REDCORE');
  assert.equal(DEFAULT_BRANDING.shortName, 'RC');
  assert.equal(BRANDING_LOGO_MAX_BYTES, 262144);
});

test('catalogue patch notes coherent', () => {
  assert.equal(DEFAULT_PATCH_NOTE_AI_PROVIDER, 'zai');
  assert.equal(PATCH_NOTE_AI_PROVIDERS.length, 2);
  assert.equal(patchNoteAiProvider('openai')?.defaultModel, 'gpt-4o-mini');
  assert.equal(patchNoteAiProvider('zai')?.baseUrl, 'https://api.z.ai/api/paas/v4');
  assert.equal(patchNoteAiProvider('inconnu'), null);
  assert.equal(PATCH_NOTE_CONTENT_MAX, 2000);
  assert.equal(PATCH_NOTE_SOURCE_MAX, 8000);
  assert.ok(PATCH_NOTE_TONES.some((tone) => tone.key === 'community'));
});

test('politique de mot de passe', () => {
  assert.equal(PASSWORD_MIN_LENGTH, 12);
  assert.equal(checkPassword('Nxt!2026Secure').valid, true);

  const short = checkPassword('Short!1A');
  assert.equal(short.valid, false);
  assert.ok(short.issues.some((issue) => issue.includes('12')));

  const missingSpecial = checkPassword('NoSpecial1234A');
  assert.equal(missingSpecial.valid, false);

  const productName = checkPassword('redcore!2026Aa');
  assert.equal(productName.valid, false);
  assert.ok(productName.issues.some((issue) => issue.includes('redcore')));
});
