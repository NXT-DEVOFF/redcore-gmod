import type * as React from 'react';
import { REDCORE_MODULES } from '@redcore/shared';
import PlannedModuleView from './view';

/**
 * Export statique : le catalogue est connu. Les modules qui possedent une page
 * dediee sont exclus pour eviter un doublon de route.
 */
const DEDICATED_ROUTES = new Set([
  'anticheat',
  'sanctions',
  'logs',
  'audit',
  'monitor',
  'map',
  'heatmap',
  'tickets',
  'investigations',
  'economy',
  'darkrp',
  'addons',
  'studio',
  'ai',
  'deployments',
  'analytics',
  'automations',
  'backups',
  'discord',
  'portal',
  'steam-accounts',
  'appeals',
  'rewards',
  'reports',
  'themes',
  'widgets',
  'marketplace',
  'handover',
  'polls',
  'events',
  'knowledge',
  'recruitment',
  'planning',
  'goals',
]);

export function generateStaticParams(): Array<{ key: string }> {
  return REDCORE_MODULES.filter((module) => !DEDICATED_ROUTES.has(module.key)).map((module) => ({
    key: module.key,
  }));
}

export default function PlannedModulePage(): React.ReactElement {
  return <PlannedModuleView />;
}
