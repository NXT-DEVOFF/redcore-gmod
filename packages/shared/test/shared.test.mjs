import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PERMISSIONS,
  ANTICHEAT_RULES,
  CUSTOM_THEME_PRESET,
  DASHBOARD_WIDGETS,
  DASHBOARD_WIDGET_KEYS,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_DASHBOARD_WIDGETS,
  MIN_ACCENT_CONTRAST,
  THEME_PRESETS,
  APPEAL_MESSAGE_MAX,
  APPEAL_MESSAGE_MIN,
  APPEAL_NOTE_MAX,
  APPEAL_NOTE_MIN,
  BRANDING_LOGO_MAX_BYTES,
  DEFAULT_BRANDING,
  DEFAULT_PATCH_NOTE_AI_PROVIDER,
  HANDOVER_CATEGORIES,
  HANDOVER_CATEGORY_KEYS,
  HANDOVER_CONTENT_MAX,
  HANDOVER_CONTENT_MIN,
  HANDOVER_MAX_NOTES,
  HANDOVER_QUERY_MAX,
  HANDOVER_TITLE_MAX,
  HANDOVER_TITLE_MIN,
  handoverCategoryLabel,
  POLL_DESCRIPTION_MAX,
  POLL_OPTION_MAX,
  POLL_OPTION_MIN,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_QUESTION_MAX,
  POLL_QUESTION_MIN,
  POLL_STATUSES,
  POLL_STATUS_KEYS,
  pollOptionPercent,
  pollStatusLabel,
  EVENT_CAPACITY_MAX,
  EVENT_CAPACITY_MIN,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_KEYS,
  EVENT_DESCRIPTION_MAX,
  EVENT_DESCRIPTION_MIN,
  EVENT_LOCATION_MAX,
  EVENT_MAX_EVENTS,
  EVENT_SCOPES,
  EVENT_SCOPE_KEYS,
  EVENT_STATUSES,
  EVENT_STATUS_KEYS,
  EVENT_TITLE_MAX,
  EVENT_TITLE_MIN,
  eventCategoryLabel,
  eventStatusLabel,
  isEventUpcomingStatus,
  parseIsoInstant,
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_CATEGORY_KEYS,
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_CONTENT_MIN,
  KNOWLEDGE_MAX_ARTICLES,
  KNOWLEDGE_QUERY_MAX,
  KNOWLEDGE_STATUSES,
  KNOWLEDGE_STATUS_KEYS,
  KNOWLEDGE_TITLE_MAX,
  KNOWLEDGE_TITLE_MIN,
  knowledgeCategoryLabel,
  knowledgeStatusLabel,
  RECRUITMENT_CANDIDATE_NAME_MAX,
  RECRUITMENT_CANDIDATE_NAME_MIN,
  RECRUITMENT_CONTACT_MAX,
  RECRUITMENT_CONTACT_MIN,
  RECRUITMENT_MAX_CANDIDATES,
  RECRUITMENT_MOTIVATION_MAX,
  RECRUITMENT_MOTIVATION_MIN,
  RECRUITMENT_NOTE_MAX,
  RECRUITMENT_POSITION_MAX,
  RECRUITMENT_POSITION_MIN,
  RECRUITMENT_QUERY_MAX,
  RECRUITMENT_STATUSES,
  RECRUITMENT_STATUS_KEYS,
  recruitmentStatusLabel,
  PLANNING_ASSIGNEE_MAX,
  PLANNING_ASSIGNEE_MIN,
  PLANNING_MAX_SHIFTS,
  PLANNING_NOTES_MAX,
  PLANNING_QUERY_MAX,
  PLANNING_SCOPES,
  PLANNING_SCOPE_KEYS,
  PLANNING_STATUSES,
  PLANNING_STATUS_KEYS,
  PLANNING_TITLE_MAX,
  PLANNING_TITLE_MIN,
  planningShiftStatus,
  planningStatusLabel,
  GOAL_DESCRIPTION_MAX,
  GOAL_MAX_GOALS,
  GOAL_OWNER_MAX,
  GOAL_OWNER_MIN,
  GOAL_PROGRESS_MAX,
  GOAL_PROGRESS_MIN,
  GOAL_QUERY_MAX,
  GOAL_SCOPES,
  GOAL_SCOPE_KEYS,
  GOAL_STATUSES,
  GOAL_STATUS_KEYS,
  GOAL_TITLE_MAX,
  GOAL_TITLE_MIN,
  goalDueDateError,
  goalIsOverdue,
  goalStatusLabel,
  isGoalProgressConsistent,
  PLAYER_AUTH_DEFAULT_RETURN_TO,
  PLAYER_AUTH_RETURN_TO_MAX,
  PLAYER_STEAM_ERRORS,
  PLAYER_STEAM_OPENID_ENDPOINT,
  normalizePlayerReturnTo,
  parseSteamOpenIdIdentifier,
  playerSanctionScopeLabel,
  playerSanctionTypeLabel,
  playerSteamErrorMessage,
  sanctionAppealStatusLabel,
  STEAM_ACCOUNT_NAME_MAX,
  STEAM_ACCOUNT_NAME_MIN,
  STEAM_ACCOUNT_NOTES_MAX,
  STEAM_ACCOUNT_QUERY_MAX,
  STEAM_ACCOUNT_SCOPES,
  STEAM_ACCOUNT_SCOPE_KEYS,
  STEAM_ACCOUNT_STATUSES,
  STEAM_ACCOUNT_STATUS_KEYS,
  isValidSteamId64,
  parseSteamAccountId,
  steamAccountStatusLabel,
  steamProfileUrl,
  isValidGoalDueDate,
  resolveGoalProgress,
  PASSWORD_MIN_LENGTH,
  PATCH_NOTE_AI_PROVIDERS,
  PATCH_NOTE_CONTENT_MAX,
  PATCH_NOTE_SOURCE_MAX,
  PATCH_NOTE_TONES,
  PORTAL_POST_CONTENT_MAX,
  PORTAL_POST_STATUSES,
  PORTAL_POST_TITLE_MAX,
  REPORT_KINDS,
  REPORT_GROUP_KEYS,
  REPORT_NAME_MAX,
  REPORT_NAME_MIN,
  REPORT_PERIOD_DAYS_DEFAULT,
  REPORT_ROW_LIMIT_DEFAULT,
  SANCTION_APPEAL_STATUSES,
  SYSTEM_ROLES,
  REWARD_AMOUNT_MAX,
  REWARD_GRANT_STATUSES,
  REWARD_ITEM_CLASS_MAX,
  REWARD_ITEM_CLASS_REGEX,
  REWARD_ITEM_QUANTITY_MAX,
  REWARD_KINDS,
  REWARD_KIND_LABELS,
  REWARD_NAME_MAX,
  rewardKindLabel,
  patchNoteAiProvider,
  REDCORE_MODULES,
  MIN_BRIGHT_DARK_CONTRAST,
  accentContrastWithDark,
  accentContrastWithWhite,
  anticheatRuleLabel,
  csvCell,
  dashboardWidget,
  dashboardWidgetLabel,
  isReadableAccent,
  marketplaceGroupLabel,
  marketplaceGroups,
  marketplaceModuleView,
  marketplacePermissionLabel,
  marketplaceStats,
  normalizeDashboardWidgets,
  normalizeHexColor,
  resolveDashboardWidgets,
  resolveTheme,
  themePreset,
  reportColumnLabel,
  reportGroupByLabel,
  reportKind,
  checkPassword,
  detectionRisk,
  visibleModules,
} from '../dist/index.js';

test('catalogue de modules coherent', () => {
  assert.equal(REDCORE_MODULES.length, 42);
  const keys = new Set(REDCORE_MODULES.map((module) => module.key));
  assert.equal(keys.size, REDCORE_MODULES.length);
  assert.equal(REDCORE_MODULES.filter((module) => module.status === 'live').length, 42);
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
  assert.equal(byKey['portal'].status, 'live');
  assert.equal(byKey['portal'].phase, 8);
  assert.equal(byKey['rewards'].status, 'live');
  assert.equal(byKey['rewards'].phase, 8);
  assert.equal(byKey['appeals'].status, 'live');
  assert.equal(byKey['appeals'].phase, 8);
  assert.equal(byKey['reports'].status, 'live');
  assert.equal(byKey['reports'].phase, 8);
  assert.equal(byKey['themes'].status, 'live');
  assert.equal(byKey['themes'].phase, 8);
  assert.equal(byKey['widgets'].status, 'live');
  assert.equal(byKey['widgets'].phase, 8);
  assert.equal(byKey['marketplace'].status, 'live');
  assert.equal(byKey['marketplace'].phase, 8);
  assert.equal(byKey['handover'].status, 'live');
  assert.equal(byKey['handover'].phase, 8);
  assert.equal(byKey['polls'].status, 'live');
  assert.equal(byKey['polls'].phase, 8);
  assert.equal(byKey['events'].status, 'live');
  assert.equal(byKey['events'].phase, 8);
  assert.equal(byKey['knowledge'].status, 'live');
  assert.equal(byKey['knowledge'].phase, 8);
  assert.equal(byKey['recruitment'].status, 'live');
  assert.equal(byKey['recruitment'].phase, 8);
});

test('journal de bord : categories, constantes et permissions', () => {
  assert.equal(HANDOVER_CATEGORIES.length, 4);
  assert.deepEqual([...HANDOVER_CATEGORY_KEYS], ['HANDOVER', 'INCIDENT', 'INFO', 'DECISION']);
  assert.equal(handoverCategoryLabel('INCIDENT'), 'Incident');
  assert.equal(handoverCategoryLabel('inconnu'), 'inconnu');
  assert.equal(HANDOVER_TITLE_MIN, 3);
  assert.equal(HANDOVER_TITLE_MAX, 120);
  assert.equal(HANDOVER_CONTENT_MIN, 10);
  assert.equal(HANDOVER_CONTENT_MAX, 4000);
  assert.equal(HANDOVER_QUERY_MAX, 100);
  assert.equal(HANDOVER_MAX_NOTES, 500);
  const entry = REDCORE_MODULES.find((module) => module.key === 'handover');
  assert.ok(entry);
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.permission, 'handover.view');
  assert.ok(visibleModules(['handover.view']).some((module) => module.key === 'handover'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'handover'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  assert.ok(admin?.permissions.includes('handover.view'));
  assert.ok(admin?.permissions.includes('handover.manage'));
  assert.ok(moderator?.permissions.includes('handover.view'));
  assert.ok(moderator?.permissions.includes('handover.manage'));
  assert.ok(support?.permissions.includes('handover.view'));
  assert.ok(!support?.permissions.includes('handover.manage'));
  assert.ok(!developer?.permissions.includes('handover.view'));
  assert.ok(!developer?.permissions.includes('handover.manage'));
});

test('sondages : statuts, constantes, calcul et permissions', () => {
  assert.deepEqual([...POLL_STATUSES], ['OPEN', 'CLOSED']);
  assert.deepEqual([...POLL_STATUS_KEYS], ['OPEN', 'CLOSED']);
  assert.equal(pollStatusLabel('OPEN'), 'Ouvert');
  assert.equal(pollStatusLabel('CLOSED'), 'Fermé');
  assert.equal(pollStatusLabel('inconnu'), 'inconnu');
  assert.equal(POLL_QUESTION_MIN, 5);
  assert.equal(POLL_QUESTION_MAX, 200);
  assert.equal(POLL_DESCRIPTION_MAX, 2000);
  assert.equal(POLL_OPTION_MIN, 1);
  assert.equal(POLL_OPTION_MAX, 120);
  assert.equal(POLL_OPTIONS_MIN, 2);
  assert.equal(POLL_OPTIONS_MAX, 8);
  assert.equal(pollOptionPercent(1, 4), 25);
  assert.equal(pollOptionPercent(1, 3), 33.3);
  assert.equal(pollOptionPercent(2, 3), 66.7);
  assert.equal(pollOptionPercent(0, 0), 0);
  assert.equal(pollOptionPercent(1, 0), 0);
  const entry = REDCORE_MODULES.find((module) => module.key === 'polls');
  assert.ok(entry);
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.group, 'commandement');
  assert.equal(entry.permission, 'polls.view');
  assert.ok(visibleModules(['polls.view']).some((module) => module.key === 'polls'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'polls'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  for (const role of [admin, moderator]) {
    assert.ok(role?.permissions.includes('polls.view'));
    assert.ok(role?.permissions.includes('polls.vote'));
    assert.ok(role?.permissions.includes('polls.manage'));
  }
  for (const role of [developer, support]) {
    assert.ok(role?.permissions.includes('polls.view'));
    assert.ok(role?.permissions.includes('polls.vote'));
    assert.ok(!role?.permissions.includes('polls.manage'));
  }
});

test('evenements RP : categories, statuts, constantes et permissions', () => {
  assert.deepEqual([...EVENT_STATUSES], ['PLANNED', 'ONGOING', 'COMPLETED', 'CANCELLED']);
  assert.deepEqual([...EVENT_STATUS_KEYS], ['PLANNED', 'ONGOING', 'COMPLETED', 'CANCELLED']);
  assert.equal(eventStatusLabel('PLANNED'), 'Planifié');
  assert.equal(eventStatusLabel('ONGOING'), 'En cours');
  assert.equal(eventStatusLabel('COMPLETED'), 'Terminé');
  assert.equal(eventStatusLabel('CANCELLED'), 'Annulé');
  assert.equal(eventStatusLabel('inconnu'), 'inconnu');
  assert.equal(EVENT_CATEGORIES.length, 5);
  assert.deepEqual([...EVENT_CATEGORY_KEYS], ['ANIMATION', 'COMPETITION', 'HISTORY', 'TRAINING', 'OTHER']);
  assert.equal(eventCategoryLabel('COMPETITION'), 'Compétition');
  assert.equal(eventCategoryLabel('inconnu'), 'inconnu');
  assert.deepEqual([...EVENT_SCOPES], ['all', 'upcoming', 'archived']);
  assert.deepEqual([...EVENT_SCOPE_KEYS], ['all', 'upcoming', 'archived']);
  assert.equal(isEventUpcomingStatus('PLANNED'), true);
  assert.equal(isEventUpcomingStatus('ONGOING'), true);
  assert.equal(isEventUpcomingStatus('COMPLETED'), false);
  assert.equal(isEventUpcomingStatus('CANCELLED'), false);
  assert.equal(parseIsoInstant('2027-06-10T10:00:00.000Z')?.toISOString(), '2027-06-10T10:00:00.000Z');
  assert.equal(parseIsoInstant('2027-06-10T10:00:00+02:00')?.toISOString(), '2027-06-10T08:00:00.000Z');
  assert.equal(parseIsoInstant('2027-06-10T10:00Z')?.toISOString(), '2027-06-10T10:00:00.000Z');
  assert.equal(parseIsoInstant('2027-02-30T10:00:00.000Z'), null);
  assert.equal(parseIsoInstant('2027-04-31T10:00:00.000Z'), null);
  assert.equal(parseIsoInstant('2027-06-10'), null);
  assert.equal(parseIsoInstant('2027-06-10T10:00'), null);
  assert.equal(parseIsoInstant('2027-06-10T24:00:00Z'), null);
  assert.equal(parseIsoInstant('2027-06-10T10:00:00+25:00'), null);
  assert.equal(parseIsoInstant('2027-06-10T10:00:00+14:30'), null);
  assert.equal(parseIsoInstant('2027-06-10T10:00:00.1234Z'), null);
  assert.equal(parseIsoInstant('demain'), null);
  assert.equal(parseIsoInstant('0000-01-01T00:00:00Z'), null);
  assert.equal(EVENT_TITLE_MIN, 3);
  assert.equal(EVENT_TITLE_MAX, 120);
  assert.equal(EVENT_DESCRIPTION_MIN, 10);
  assert.equal(EVENT_DESCRIPTION_MAX, 4000);
  assert.equal(EVENT_LOCATION_MAX, 160);
  assert.equal(EVENT_CAPACITY_MIN, 1);
  assert.equal(EVENT_CAPACITY_MAX, 500);
  assert.equal(EVENT_MAX_EVENTS, 300);
  const entry = REDCORE_MODULES.find((module) => module.key === 'events');
  assert.ok(entry);
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.group, 'commandement');
  assert.equal(entry.permission, 'events.view');
  assert.ok(visibleModules(['events.view']).some((module) => module.key === 'events'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'events'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  for (const role of [admin, moderator]) {
    assert.ok(role?.permissions.includes('events.view'));
    assert.ok(role?.permissions.includes('events.manage'));
  }
  for (const role of [developer, support]) {
    assert.ok(role?.permissions.includes('events.view'));
    assert.ok(!role?.permissions.includes('events.manage'));
  }
});

test('base de connaissances : categories, statuts, constantes et permissions', () => {
  assert.deepEqual([...KNOWLEDGE_STATUSES], ['DRAFT', 'PUBLISHED', 'ARCHIVED']);
  assert.deepEqual([...KNOWLEDGE_STATUS_KEYS], ['DRAFT', 'PUBLISHED', 'ARCHIVED']);
  assert.equal(knowledgeStatusLabel('DRAFT'), 'Brouillon');
  assert.equal(knowledgeStatusLabel('PUBLISHED'), 'Publié');
  assert.equal(knowledgeStatusLabel('ARCHIVED'), 'Archivé');
  assert.equal(knowledgeStatusLabel('inconnu'), 'inconnu');
  assert.equal(KNOWLEDGE_CATEGORIES.length, 5);
  assert.deepEqual([...KNOWLEDGE_CATEGORY_KEYS], ['PROCEDURE', 'RULE', 'TUTORIAL', 'FAQ', 'OTHER']);
  assert.equal(knowledgeCategoryLabel('PROCEDURE'), 'Procédure');
  assert.equal(knowledgeCategoryLabel('RULE'), 'Règlement');
  assert.equal(knowledgeCategoryLabel('inconnu'), 'inconnu');
  assert.equal(KNOWLEDGE_TITLE_MIN, 3);
  assert.equal(KNOWLEDGE_TITLE_MAX, 140);
  assert.equal(KNOWLEDGE_CONTENT_MIN, 20);
  assert.equal(KNOWLEDGE_CONTENT_MAX, 8000);
  assert.equal(KNOWLEDGE_QUERY_MAX, 100);
  assert.equal(KNOWLEDGE_MAX_ARTICLES, 300);
  const entry = REDCORE_MODULES.find((module) => module.key === 'knowledge');
  assert.ok(entry);
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.group, 'commandement');
  assert.equal(entry.icon, 'BookOpen');
  assert.equal(entry.permission, 'knowledge.view');
  assert.ok(visibleModules(['knowledge.view']).some((module) => module.key === 'knowledge'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'knowledge'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  for (const role of [admin, moderator]) {
    assert.ok(role?.permissions.includes('knowledge.view'));
    assert.ok(role?.permissions.includes('knowledge.manage'));
  }
  for (const role of [developer, support]) {
    assert.ok(role?.permissions.includes('knowledge.view'));
    assert.ok(!role?.permissions.includes('knowledge.manage'));
  }
});

test('recrutements : statuts, constantes et permissions', () => {
  assert.deepEqual([...RECRUITMENT_STATUSES], ['NEW', 'REVIEW', 'INTERVIEW', 'ACCEPTED', 'REJECTED']);
  assert.deepEqual([...RECRUITMENT_STATUS_KEYS], ['NEW', 'REVIEW', 'INTERVIEW', 'ACCEPTED', 'REJECTED']);
  assert.equal(recruitmentStatusLabel('NEW'), 'Nouvelle');
  assert.equal(recruitmentStatusLabel('REVIEW'), 'En revue');
  assert.equal(recruitmentStatusLabel('INTERVIEW'), 'Entretien');
  assert.equal(recruitmentStatusLabel('ACCEPTED'), 'Accepté');
  assert.equal(recruitmentStatusLabel('REJECTED'), 'Refusé');
  assert.equal(recruitmentStatusLabel('inconnu'), 'inconnu');
  assert.equal(RECRUITMENT_CANDIDATE_NAME_MIN, 3);
  assert.equal(RECRUITMENT_CANDIDATE_NAME_MAX, 80);
  assert.equal(RECRUITMENT_POSITION_MIN, 3);
  assert.equal(RECRUITMENT_POSITION_MAX, 100);
  assert.equal(RECRUITMENT_CONTACT_MIN, 3);
  assert.equal(RECRUITMENT_CONTACT_MAX, 160);
  assert.equal(RECRUITMENT_MOTIVATION_MIN, 20);
  assert.equal(RECRUITMENT_MOTIVATION_MAX, 4000);
  assert.equal(RECRUITMENT_NOTE_MAX, 2000);
  assert.equal(RECRUITMENT_QUERY_MAX, 100);
  assert.equal(RECRUITMENT_MAX_CANDIDATES, 300);
  const entry = REDCORE_MODULES.find((module) => module.key === 'recruitment');
  assert.ok(entry);
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.group, 'commandement');
  assert.equal(entry.icon, 'UserPlus');
  assert.equal(entry.permission, 'recruitment.view');
  assert.ok(visibleModules(['recruitment.view']).some((module) => module.key === 'recruitment'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'recruitment'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  for (const role of [admin, moderator]) {
    assert.ok(role?.permissions.includes('recruitment.view'));
    assert.ok(role?.permissions.includes('recruitment.manage'));
  }
  assert.ok(support?.permissions.includes('recruitment.view'));
  assert.ok(!support?.permissions.includes('recruitment.manage'));
  assert.ok(!developer?.permissions.includes('recruitment.view'));
  assert.ok(!developer?.permissions.includes('recruitment.manage'));
});

test('planning staff : statuts derives, constantes et permissions', () => {
  assert.deepEqual([...PLANNING_STATUSES], ['UPCOMING', 'ONGOING', 'PAST']);
  assert.deepEqual([...PLANNING_STATUS_KEYS], ['UPCOMING', 'ONGOING', 'PAST']);
  assert.equal(planningStatusLabel('UPCOMING'), 'À venir');
  assert.equal(planningStatusLabel('ONGOING'), 'En cours');
  assert.equal(planningStatusLabel('PAST'), 'Passé');
  assert.equal(planningStatusLabel('inconnu'), 'inconnu');
  assert.deepEqual([...PLANNING_SCOPES], ['all', 'upcoming', 'ongoing', 'past']);
  assert.deepEqual([...PLANNING_SCOPE_KEYS], ['all', 'upcoming', 'ongoing', 'past']);
  assert.equal(PLANNING_TITLE_MIN, 3);
  assert.equal(PLANNING_TITLE_MAX, 100);
  assert.equal(PLANNING_ASSIGNEE_MIN, 3);
  assert.equal(PLANNING_ASSIGNEE_MAX, 80);
  assert.equal(PLANNING_NOTES_MAX, 1000);
  assert.equal(PLANNING_QUERY_MAX, 100);
  assert.equal(PLANNING_MAX_SHIFTS, 300);
  const start = '2026-12-20T18:00:00.000Z';
  const end = '2026-12-20T22:00:00.000Z';
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  assert.equal(planningShiftStatus(start, end, startMs - 1), 'UPCOMING');
  assert.equal(planningShiftStatus(start, end, startMs), 'ONGOING');
  assert.equal(planningShiftStatus(start, end, startMs + 60_000), 'ONGOING');
  assert.equal(planningShiftStatus(start, end, endMs - 1), 'ONGOING');
  assert.equal(planningShiftStatus(start, end, endMs), 'PAST');
  assert.equal(planningShiftStatus(start, end, endMs + 60_000), 'PAST');
  const entry = REDCORE_MODULES.find((module) => module.key === 'planning');
  assert.ok(entry);
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.group, 'commandement');
  assert.equal(entry.icon, 'CalendarClock');
  assert.equal(entry.permission, 'planning.view');
  assert.ok(visibleModules(['planning.view']).some((module) => module.key === 'planning'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'planning'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  for (const role of [admin, moderator]) {
    assert.ok(role?.permissions.includes('planning.view'));
    assert.ok(role?.permissions.includes('planning.manage'));
  }
  assert.ok(support?.permissions.includes('planning.view'));
  assert.ok(!support?.permissions.includes('planning.manage'));
  assert.ok(!developer?.permissions.includes('planning.view'));
  assert.ok(!developer?.permissions.includes('planning.manage'));
});

test('objectifs d equipe : statuts, echeances et permissions', () => {
  assert.deepEqual([...GOAL_STATUSES], ['ACTIVE', 'DONE', 'CANCELLED']);
  assert.deepEqual([...GOAL_STATUS_KEYS], ['ACTIVE', 'DONE', 'CANCELLED']);
  assert.equal(goalStatusLabel('ACTIVE'), 'En cours');
  assert.equal(goalStatusLabel('DONE'), 'Atteint');
  assert.equal(goalStatusLabel('CANCELLED'), 'Abandonné');
  assert.equal(goalStatusLabel('inconnu'), 'inconnu');
  assert.deepEqual([...GOAL_SCOPES], ['all', 'active', 'done', 'cancelled']);
  assert.deepEqual([...GOAL_SCOPE_KEYS], ['all', 'active', 'done', 'cancelled']);
  assert.equal(GOAL_TITLE_MIN, 3);
  assert.equal(GOAL_TITLE_MAX, 120);
  assert.equal(GOAL_DESCRIPTION_MAX, 1000);
  assert.equal(GOAL_OWNER_MIN, 3);
  assert.equal(GOAL_OWNER_MAX, 80);
  assert.equal(GOAL_PROGRESS_MIN, 0);
  assert.equal(GOAL_PROGRESS_MAX, 100);
  assert.equal(GOAL_QUERY_MAX, 100);
  assert.equal(GOAL_MAX_GOALS, 200);
  assert.equal(isValidGoalDueDate('2026-12-31'), true);
  assert.equal(isValidGoalDueDate('2028-02-29'), true);
  assert.equal(isValidGoalDueDate('2027-02-29'), false);
  assert.equal(isValidGoalDueDate('2030-02-30'), false);
  assert.equal(isValidGoalDueDate('2026-13-01'), false);
  assert.equal(isValidGoalDueDate('2026-1-1'), false);
  assert.equal(isValidGoalDueDate('2026-12-31T00:00:00Z'), false);
  assert.equal(isValidGoalDueDate('1999-12-31'), false);
  assert.equal(isValidGoalDueDate('3000-01-01'), false);
  assert.equal(goalIsOverdue('ACTIVE', '2026-12-14', '2026-12-15'), true);
  assert.equal(goalIsOverdue('ACTIVE', '2026-12-15', '2026-12-15'), false);
  assert.equal(goalIsOverdue('ACTIVE', '2026-12-16', '2026-12-15'), false);
  assert.equal(goalIsOverdue('ACTIVE', null, '2026-12-15'), false);
  assert.equal(goalIsOverdue('DONE', '2026-12-14', '2026-12-15'), false);
  assert.equal(goalIsOverdue('CANCELLED', '2026-12-14', '2026-12-15'), false);
  const entry = REDCORE_MODULES.find((module) => module.key === 'goals');
  assert.ok(entry);
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.group, 'commandement');
  assert.equal(entry.icon, 'Target');
  assert.equal(entry.permission, 'goals.view');
  assert.ok(visibleModules(['goals.view']).some((module) => module.key === 'goals'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'goals'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  for (const role of [admin, moderator]) {
    assert.ok(role?.permissions.includes('goals.view'));
    assert.ok(role?.permissions.includes('goals.manage'));
  }
  assert.ok(support?.permissions.includes('goals.view'));
  assert.ok(!support?.permissions.includes('goals.manage'));
  assert.ok(!developer?.permissions.includes('goals.view'));
  assert.ok(!developer?.permissions.includes('goals.manage'));
});

test('objectifs d equipe : transitions de statut et echeances', () => {
  assert.equal(goalDueDateError(null, null, '2026-12-15'), null);
  assert.equal(goalDueDateError(null, '2026-12-15', '2026-12-15'), null);
  assert.equal(goalDueDateError(null, '2026-12-16', '2026-12-15'), null);
  assert.equal(goalDueDateError(null, '2026-12-14', '2026-12-15'), 'PAST');
  assert.equal(goalDueDateError(null, '2030-02-30', '2026-12-15'), 'INVALID');
  assert.equal(goalDueDateError('2026-12-14', '2026-12-14', '2026-12-15'), null);
  assert.equal(goalDueDateError('2026-12-14', '2026-12-13', '2026-12-15'), 'PAST');
  assert.equal(goalDueDateError('2026-12-14', '2026-12-15', '2026-12-15'), null);
  assert.equal(goalDueDateError('2026-12-14', null, '2026-12-15'), null);

  assert.equal(isGoalProgressConsistent('ACTIVE', 0), true);
  assert.equal(isGoalProgressConsistent('ACTIVE', 99), true);
  assert.equal(isGoalProgressConsistent('ACTIVE', 100), false);
  assert.equal(isGoalProgressConsistent('ACTIVE', -1), false);
  assert.equal(isGoalProgressConsistent('ACTIVE', 50.5), false);
  assert.equal(isGoalProgressConsistent('DONE', 100), true);
  assert.equal(isGoalProgressConsistent('DONE', 90), false);
  assert.equal(isGoalProgressConsistent('CANCELLED', 0), true);
  assert.equal(isGoalProgressConsistent('CANCELLED', 80), true);
  assert.equal(isGoalProgressConsistent('CANCELLED', 100), true);
  assert.equal(isGoalProgressConsistent('CANCELLED', 101), false);

  const doneAuto = resolveGoalProgress({ status: 'ACTIVE', progress: 20 }, { status: 'DONE' });
  assert.equal(doneAuto.ok, true);
  assert.equal(doneAuto.status, 'DONE');
  assert.equal(doneAuto.progress, 100);
  assert.equal(doneAuto.autoProgress, true);

  const unchangedDone = resolveGoalProgress({ status: 'DONE', progress: 100 }, {});
  assert.equal(unchangedDone.ok, true);
  assert.equal(unchangedDone.status, 'DONE');
  assert.equal(unchangedDone.progress, 100);
  assert.equal(unchangedDone.autoProgress, false);

  const donePartial = resolveGoalProgress({ status: 'DONE', progress: 100 }, { progress: 90 });
  assert.equal(donePartial.ok, false);
  assert.equal(donePartial.code, 'GOAL_PROGRESS_CONFLICT');

  const activeFull = resolveGoalProgress({ status: 'ACTIVE', progress: 20 }, { progress: 100 });
  assert.equal(activeFull.ok, false);
  assert.equal(activeFull.code, 'GOAL_PROGRESS_CONFLICT');

  const reopenWithoutDrop = resolveGoalProgress({ status: 'DONE', progress: 100 }, { status: 'ACTIVE' });
  assert.equal(reopenWithoutDrop.ok, false);
  assert.equal(reopenWithoutDrop.code, 'GOAL_PROGRESS_CONFLICT');

  const reopenWithDrop = resolveGoalProgress(
    { status: 'DONE', progress: 100 },
    { status: 'ACTIVE', progress: 80 },
  );
  assert.equal(reopenWithDrop.ok, true);
  assert.equal(reopenWithDrop.status, 'ACTIVE');
  assert.equal(reopenWithDrop.progress, 80);
  assert.equal(reopenWithDrop.autoProgress, false);

  const cancel = resolveGoalProgress({ status: 'ACTIVE', progress: 20 }, { status: 'CANCELLED' });
  assert.equal(cancel.ok, true);
  assert.equal(cancel.status, 'CANCELLED');
  assert.equal(cancel.progress, 20);

  const doneFromCancelled = resolveGoalProgress({ status: 'CANCELLED', progress: 80 }, { status: 'DONE' });
  assert.equal(doneFromCancelled.ok, true);
  assert.equal(doneFromCancelled.status, 'DONE');
  assert.equal(doneFromCancelled.progress, 100);
  assert.equal(doneFromCancelled.autoProgress, true);

  const cancelledFullToActive = resolveGoalProgress(
    { status: 'CANCELLED', progress: 100 },
    { status: 'ACTIVE' },
  );
  assert.equal(cancelledFullToActive.ok, false);
  assert.equal(cancelledFullToActive.code, 'GOAL_PROGRESS_CONFLICT');

  const doneWithPartial = resolveGoalProgress(
    { status: 'ACTIVE', progress: 60 },
    { status: 'DONE', progress: 90 },
  );
  assert.equal(doneWithPartial.ok, false);
  assert.equal(doneWithPartial.code, 'GOAL_PROGRESS_CONFLICT');
});

test('widgets de tableau de bord : catalogue, normalisation et permissions', () => {
  assert.ok(DASHBOARD_WIDGETS.length >= 12);
  assert.equal(DASHBOARD_WIDGET_KEYS.length, DASHBOARD_WIDGETS.length);
  assert.equal(new Set(DASHBOARD_WIDGET_KEYS).size, DASHBOARD_WIDGET_KEYS.length);
  assert.equal(DEFAULT_DASHBOARD_WIDGETS.length, DASHBOARD_WIDGET_KEYS.length);
  assert.ok(
    DASHBOARD_WIDGETS.every(
      (widget) =>
        widget.label.length > 0 &&
        widget.description.length > 0 &&
        (widget.section === 'kpi' || widget.section === 'panel') &&
        (widget.size === 'kpi' || widget.size === 'wide' || widget.size === 'narrow'),
    ),
  );
  assert.equal(dashboardWidget('kpi_servers')?.label, 'Serveurs en ligne');
  assert.equal(dashboardWidget('inconnu'), null);
  assert.equal(dashboardWidgetLabel('inconnu'), 'Widget inconnu');
  assert.deepEqual(normalizeDashboardWidgets([' quick_actions ', 'kpi_servers']), ['quick_actions', 'kpi_servers']);
  assert.deepEqual(normalizeDashboardWidgets([]), []);
  assert.equal(normalizeDashboardWidgets(['inconnu']), null);
  assert.equal(normalizeDashboardWidgets(['kpi_servers', 'kpi_servers']), null);
  assert.equal(normalizeDashboardWidgets('kpi_servers'), null);
  assert.equal(normalizeDashboardWidgets([1]), null);
  assert.deepEqual(resolveDashboardWidgets(['inconnu', 'kpi_alerts', 'kpi_alerts', 'quick_actions']), [
    'kpi_alerts',
    'quick_actions',
  ]);
  assert.deepEqual(resolveDashboardWidgets('corrompu'), DEFAULT_DASHBOARD_WIDGETS);
  assert.deepEqual(resolveDashboardWidgets([]), []);
  assert.ok(visibleModules(['widgets.view']).some((module) => module.key === 'widgets'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'widgets'));
  for (const key of ['ADMIN', 'MODERATOR', 'DEVELOPER', 'SUPPORT']) {
    const role = SYSTEM_ROLES.find((entry) => entry.key === key);
    assert.ok(role?.permissions.includes('widgets.view'));
    assert.ok(role?.permissions.includes('widgets.manage'));
  }
});

test('marketplace de modules : catalogue, permissions et etat', () => {
  assert.equal(marketplaceGroupLabel('pilotage'), 'Pilotage');
  assert.equal(marketplacePermissionLabel('widgets.view'), 'Consulter ses widgets de tableau de bord');
  assert.equal(marketplacePermissionLabel(null), 'Aucune permission requise');
  const listing = REDCORE_MODULES.find((module) => module.key === 'marketplace');
  assert.ok(listing);
  assert.equal(listing.status, 'live');
  assert.equal(listing.phase, 8);
  assert.ok(visibleModules(['marketplace.view']).some((module) => module.key === 'marketplace'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'marketplace'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  assert.ok(admin?.permissions.includes('marketplace.view'));
  assert.ok(admin?.permissions.includes('marketplace.manage'));
  for (const role of [moderator, developer, support]) {
    assert.ok(role?.permissions.includes('marketplace.view'));
    assert.ok(!role?.permissions.includes('marketplace.manage'));
  }
  const sample = REDCORE_MODULES.find((module) => module.key === 'widgets');
  assert.ok(sample);
  const entry = marketplaceModuleView(sample, { enabled: false, updatedAt: '2026-12-15T20:00:00.000Z' }, ['widgets.view']);
  assert.equal(entry.enabled, false);
  assert.equal(entry.updatedAt, '2026-12-15T20:00:00.000Z');
  assert.equal(entry.accessible, true);
  assert.equal(entry.permissionLabel, 'Consulter ses widgets de tableau de bord');
  const hidden = marketplaceModuleView(sample, null, []);
  assert.equal(hidden.enabled, true);
  assert.equal(hidden.updatedAt, null);
  assert.equal(hidden.accessible, false);
  const allEntries = REDCORE_MODULES.map((module) => marketplaceModuleView(module, null, ['*']));
  const stats = marketplaceStats(allEntries);
  assert.equal(stats.total, 42);
  assert.equal(stats.enabled, 42);
  assert.equal(stats.disabled, 0);
  assert.equal(stats.accessible, 42);
  assert.equal(stats.live, 42);
  assert.equal(stats.partial, 0);
  assert.equal(stats.planned, 0);
  const groups = marketplaceGroups(allEntries);
  assert.equal(groups.reduce((sum, group) => sum + group.total, 0), 42);
  assert.equal(groups.reduce((sum, group) => sum + group.enabled, 0), 42);
  const systemGroup = groups.find((group) => group.key === 'systeme');
  assert.ok(systemGroup && systemGroup.total >= 7);
});

test('themes personnalises : palettes, contraste et permissions', () => {
  assert.ok(THEME_PRESETS.length >= 6);
  assert.equal(new Set(THEME_PRESETS.map((preset) => preset.id)).size, THEME_PRESETS.length);
  for (const preset of THEME_PRESETS) {
    assert.ok(preset.accent.startsWith('#'));
    assert.ok(accentContrastWithWhite(preset.accent) >= MIN_ACCENT_CONTRAST);
    assert.ok(accentContrastWithWhite(preset.accentBright) >= MIN_ACCENT_CONTRAST);
    assert.ok(accentContrastWithDark(preset.accentBright) >= MIN_BRIGHT_DARK_CONTRAST);
  }
  for (const accent of ['#336699', '#226688', '#000000', '#d97706', '#7f1d1d']) {
    const palette = resolveTheme(CUSTOM_THEME_PRESET, accent);
    assert.equal(palette.accent, accent);
    assert.notEqual(palette.accentBright, accent);
    assert.ok(/^#[0-9a-f]{6}$/.test(palette.accentBright));
    assert.ok(accentContrastWithWhite(palette.accentBright) >= MIN_ACCENT_CONTRAST);
    assert.ok(accentContrastWithDark(palette.accentBright) >= MIN_BRIGHT_DARK_CONTRAST);
    assert.ok(/^#[0-9a-f]{6}$/.test(palette.accentDeep));
    assert.ok(/^#[0-9a-f]{6}$/.test(palette.accentSoft));
  }
  assert.equal(resolveTheme('redcore').accent, DEFAULT_ACCENT_COLOR);
  assert.equal(resolveTheme(CUSTOM_THEME_PRESET, '#336699').accentRgb, '51 102 153');
  assert.notEqual(resolveTheme(CUSTOM_THEME_PRESET, '#000000').accentBright, '#000000');
  assert.ok(/^#[0-9a-f]{6}$/.test(resolveTheme(CUSTOM_THEME_PRESET, '#336699').accentBright));
  assert.equal(resolveTheme('inconnu').presetId, 'redcore');
  assert.equal(normalizeHexColor(' #AABBCC '), '#aabbcc');
  assert.equal(normalizeHexColor('bleu'), null);
  assert.equal(isReadableAccent('#ffff00'), false);
  assert.equal(isReadableAccent('#336699'), true);
  assert.equal(themePreset('ocean')?.accent, '#1d4ed8');
  assert.equal(themePreset('inconnu'), null);
  assert.equal(DEFAULT_BRANDING.themePreset, 'redcore');
  assert.equal(DEFAULT_BRANDING.accentColor, DEFAULT_ACCENT_COLOR);
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  assert.ok(admin?.permissions.includes('themes.view'));
  assert.ok(!admin?.permissions.includes('themes.manage'));
  assert.ok(!moderator?.permissions.includes('themes.view'));
  assert.ok(!support?.permissions.includes('themes.view'));
  assert.ok(visibleModules(['themes.view']).some((module) => module.key === 'themes'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'themes'));
});

test('rapports personnalises : constantes, permissions et roles', () => {
  assert.equal(REPORT_KINDS.length, 5);
  assert.equal(REPORT_NAME_MIN, 3);
  assert.equal(REPORT_NAME_MAX, 80);
  assert.equal(REPORT_PERIOD_DAYS_DEFAULT, 30);
  assert.equal(REPORT_ROW_LIMIT_DEFAULT, 25);
  assert.equal(reportKind('TICKETS')?.permission, 'tickets.view');
  assert.equal(reportKind('INCONNU'), null);
  assert.equal(reportGroupByLabel('TICKETS', 'STATUS'), 'Par statut');
  assert.ok(visibleModules(['reports.view']).some((module) => module.key === 'reports'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'reports'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  assert.ok(admin?.permissions.includes('reports.view'));
  assert.ok(admin?.permissions.includes('reports.manage'));
  assert.ok(moderator?.permissions.includes('reports.view'));
  assert.ok(!moderator?.permissions.includes('reports.manage'));
  assert.ok(!support?.permissions.includes('reports.view'));
});

test('rapports personnalises : regroupements et echappement CSV', () => {
  assert.equal(REPORT_GROUP_KEYS.length, 9);
  assert.deepEqual(reportKind('SANCTIONS')?.groupBy.map((option) => option.key), ['TYPE', 'SCOPE']);
  assert.equal(reportColumnLabel('STAFF_ACTIVITY', 'ACTION'), 'Action');
  assert.equal(reportColumnLabel('TICKETS', 'PRIORITY'), 'Priorité');
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('  =SUM(A1)'), "'  =SUM(A1)");
  assert.equal(csvCell('\t+cmd'), "'\t+cmd");
  assert.equal(csvCell('-1'), "'-1");
  assert.equal(csvCell('@SUM'), "'@SUM");
  assert.equal(csvCell('bonjour'), 'bonjour');
  assert.equal(csvCell(42), '42');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('ligne\nsuivante'), '"ligne\nsuivante"');
});

test('appels de sanctions : constantes et permission', () => {
  assert.equal(APPEAL_MESSAGE_MIN, 10);
  assert.equal(APPEAL_MESSAGE_MAX, 2000);
  assert.equal(APPEAL_NOTE_MIN, 3);
  assert.equal(APPEAL_NOTE_MAX, 400);
  assert.deepEqual([...SANCTION_APPEAL_STATUSES], ['PENDING', 'ACCEPTED', 'REJECTED']);
  assert.ok(visibleModules(['appeals.view']).some((module) => module.key === 'appeals'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'appeals'));
});

test('recompenses : constantes et permission', () => {
  assert.equal(REWARD_NAME_MAX, 80);
  assert.equal(REWARD_AMOUNT_MAX, 10_000_000);
  assert.equal(REWARD_ITEM_CLASS_MAX, 80);
  assert.equal(REWARD_ITEM_QUANTITY_MAX, 10);
  assert.deepEqual([...REWARD_KINDS], ['MONEY', 'ITEM', 'VEHICLE']);
  assert.equal(REWARD_KIND_LABELS.ITEM, 'Objet');
  assert.equal(rewardKindLabel('VEHICLE'), 'Véhicule');
  assert.ok(REWARD_ITEM_CLASS_REGEX.test('prop_vehicle_jeep'));
  assert.ok(!REWARD_ITEM_CLASS_REGEX.test('prop vehicle'));
  assert.deepEqual([...REWARD_GRANT_STATUSES], ['PENDING', 'COMPLETED', 'FAILED']);
  assert.ok(visibleModules(['rewards.view']).some((module) => module.key === 'rewards'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'rewards'));
});

test('portail joueur : constantes et permission', () => {
  assert.equal(PORTAL_POST_TITLE_MAX, 160);
  assert.equal(PORTAL_POST_CONTENT_MAX, 8000);
  assert.deepEqual([...PORTAL_POST_STATUSES], ['DRAFT', 'PUBLISHED']);
  assert.ok(visibleModules(['portal.view']).some((module) => module.key === 'portal'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'portal'));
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

test('comptes joueurs Steam : identifiants, constantes et permissions', () => {
  assert.deepEqual([...STEAM_ACCOUNT_STATUSES], ['ACTIVE', 'SUSPENDED', 'DISABLED']);
  assert.deepEqual([...STEAM_ACCOUNT_STATUS_KEYS], ['ACTIVE', 'SUSPENDED', 'DISABLED']);
  assert.equal(steamAccountStatusLabel('ACTIVE'), 'Actif');
  assert.equal(steamAccountStatusLabel('SUSPENDED'), 'Suspendu');
  assert.equal(steamAccountStatusLabel('DISABLED'), 'Désactivé');
  assert.equal(steamAccountStatusLabel('inconnu'), 'inconnu');
  assert.deepEqual([...STEAM_ACCOUNT_SCOPES], ['all', 'active', 'suspended', 'disabled']);
  assert.deepEqual([...STEAM_ACCOUNT_SCOPE_KEYS], ['all', 'active', 'suspended', 'disabled']);
  assert.equal(STEAM_ACCOUNT_NAME_MIN, 3);
  assert.equal(STEAM_ACCOUNT_NAME_MAX, 120);
  assert.equal(STEAM_ACCOUNT_NOTES_MAX, 1000);
  assert.equal(STEAM_ACCOUNT_QUERY_MAX, 100);

  const parsed = parseSteamAccountId('76561198000000001');
  assert.equal(parsed?.steamId, '76561198000000001');
  assert.equal(parsed?.steamId32, '39734273');
  assert.equal(parsed?.profileUrl, 'https://steamcommunity.com/profiles/76561198000000001');
  assert.deepEqual(parseSteamAccountId('  76561198000000001  '), parsed);
  assert.equal(parseSteamAccountId('76561197960265728')?.steamId32, '0');
  assert.equal(parseSteamAccountId('76561202255233023')?.steamId32, '4294967295');
  for (const invalid of [
    '76561197960265727',
    '76561202255233024',
    '7656119800000000',
    '765611980000000000',
    '7656119800000000a',
    '7656119 8000000001',
    '0',
    '',
  ]) {
    assert.equal(parseSteamAccountId(invalid), null, invalid);
  }
  assert.equal(isValidSteamId64('76561198000000002'), true);
  assert.equal(isValidSteamId64('123'), false);
  assert.equal(steamProfileUrl('76561198000000001'), 'https://steamcommunity.com/profiles/76561198000000001');
  assert.equal(steamProfileUrl('inconnu'), null);

  const entry = REDCORE_MODULES.find((module) => module.key === 'steam-accounts');
  assert.ok(entry);
  assert.equal(entry.label, 'Comptes joueurs Steam');
  assert.equal(entry.href, '/modules/steam-accounts');
  assert.equal(entry.status, 'live');
  assert.equal(entry.phase, 8);
  assert.equal(entry.group, 'commandement');
  assert.equal(entry.icon, 'Gamepad2');
  assert.equal(entry.permission, 'steam-accounts.view');
  assert.equal(entry.remaining, undefined);
  assert.ok(visibleModules(['steam-accounts.view']).some((module) => module.key === 'steam-accounts'));
  assert.ok(!visibleModules(['dashboard.view']).some((module) => module.key === 'steam-accounts'));
  const portal = REDCORE_MODULES.find((module) => module.key === 'portal');
  assert.equal(portal?.remaining, undefined);

  assert.ok(ALL_PERMISSIONS.includes('steam-accounts.view'));
  assert.ok(ALL_PERMISSIONS.includes('steam-accounts.manage'));
  const admin = SYSTEM_ROLES.find((role) => role.key === 'ADMIN');
  const moderator = SYSTEM_ROLES.find((role) => role.key === 'MODERATOR');
  const developer = SYSTEM_ROLES.find((role) => role.key === 'DEVELOPER');
  const support = SYSTEM_ROLES.find((role) => role.key === 'SUPPORT');
  for (const role of [admin, moderator]) {
    assert.ok(role?.permissions.includes('steam-accounts.view'));
    assert.ok(role?.permissions.includes('steam-accounts.manage'));
  }
  assert.ok(support?.permissions.includes('steam-accounts.view'));
  assert.ok(!support?.permissions.includes('steam-accounts.manage'));
  assert.ok(!developer?.permissions.includes('steam-accounts.view'));
  assert.ok(!developer?.permissions.includes('steam-accounts.manage'));
});

test('espace joueur Steam : retour interne, identité OpenID et libellés', () => {
  assert.equal(PLAYER_STEAM_OPENID_ENDPOINT, 'https://steamcommunity.com/openid/login');
  assert.equal(PLAYER_AUTH_DEFAULT_RETURN_TO, '/compte');
  assert.equal(PLAYER_AUTH_RETURN_TO_MAX, 512);
  assert.ok(PLAYER_STEAM_ERRORS.includes('account_suspended'));
  assert.ok(PLAYER_STEAM_ERRORS.includes('account_disabled'));
  assert.ok(playerSteamErrorMessage('account_suspended')?.includes('suspendu'));
  assert.ok(playerSteamErrorMessage('account_disabled')?.includes('désactivé'));
  assert.equal(playerSteamErrorMessage('inconnu'), playerSteamErrorMessage('unexpected'));
  assert.equal(playerSteamErrorMessage(null), null);
  assert.equal(playerSteamErrorMessage(''), null);

  assert.equal(normalizePlayerReturnTo('/compte'), '/compte');
  assert.equal(normalizePlayerReturnTo(' /compte?onglet=appels#bas '), '/compte?onglet=appels');
  assert.equal(normalizePlayerReturnTo('/portal'), '/portal');
  for (const bad of [
    undefined,
    null,
    42,
    '',
    'compte',
    '//evil.example',
    'https://evil.example/compte',
    'http://evil.example',
    '/\\evil.example',
    '/%2fevil.example',
    '/%5cevil.example',
    '/compte\nSet-Cookie: x=1',
    `/${'a'.repeat(PLAYER_AUTH_RETURN_TO_MAX)}`,
  ]) {
    assert.equal(normalizePlayerReturnTo(bad), '/compte', String(bad));
  }

  const steamId = '76561198000000001';
  const identifier = `https://steamcommunity.com/openid/id/${steamId}`;
  assert.equal(parseSteamOpenIdIdentifier(identifier)?.steamId, steamId);
  assert.equal(parseSteamOpenIdIdentifier(identifier)?.steamId32, '39734273');
  assert.equal(parseSteamOpenIdIdentifier(identifier)?.profileUrl, `https://steamcommunity.com/profiles/${steamId}`);
  for (const bad of [
    undefined,
    null,
    42,
    'http://steamcommunity.com/openid/id/76561198000000001',
    'https://steamcommunity.com/openid/id/7656119800000000',
    'https://steamcommunity.com/openid/id/76561198000000001/extra',
    'https://steamcommunity.com/openid/id/ 76561198000000001',
    'https://steamcommunity.com/openid/id/76561197960265727',
    'https://evil.example/openid/id/76561198000000001',
    `https://steamcommunity.com/openid/id/${steamId}x`,
  ]) {
    assert.equal(parseSteamOpenIdIdentifier(bad), null, String(bad));
  }

  assert.equal(playerSanctionTypeLabel('BAN'), 'Bannissement définitif');
  assert.equal(playerSanctionTypeLabel('BLACKLIST'), 'Blacklist réseau');
  assert.equal(playerSanctionTypeLabel('AUTRE'), 'AUTRE');
  assert.equal(playerSanctionScopeLabel('NETWORK'), 'Réseau');
  assert.equal(playerSanctionScopeLabel('SERVER'), 'Serveur');
  assert.equal(playerSanctionScopeLabel('AUTRE'), 'AUTRE');
  assert.equal(sanctionAppealStatusLabel('PENDING'), 'En attente');
  assert.equal(sanctionAppealStatusLabel('ACCEPTED'), 'Acceptée');
  assert.equal(sanctionAppealStatusLabel('REJECTED'), 'Refusée');
  assert.equal(sanctionAppealStatusLabel('AUTRE'), 'AUTRE');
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
