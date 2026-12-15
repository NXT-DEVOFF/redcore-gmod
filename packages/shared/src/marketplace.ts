/**
 * REDCORE — marketplace de modules.
 *
 * Catalogue local des modules REDCORE : chaque entree du registre est enrichie
 * de son etat d'activation persiste (ModuleState), de sa permission requise et
 * de sa visibilite pour le compte courant. Aucun catalogue externe ni
 * telechargement n'est simule.
 */

import { MODULE_GROUPS, type ModuleGroup, type ModuleStatus, type RedcoreModule } from './modules';
import { PERMISSION_LABELS, hasPermission } from './permissions';

export interface MarketplaceModuleState {
  enabled: boolean;
  updatedAt: string | null;
}

export interface MarketplaceModule
  extends Omit<RedcoreModule, 'permission' | 'remaining' | 'quickAction'> {
  groupLabel: string;
  permission: string | null;
  permissionLabel: string;
  remaining: string[];
  quickAction: boolean;
  enabled: boolean;
  updatedAt: string | null;
  accessible: boolean;
}

export interface MarketplaceGroupCount {
  key: ModuleGroup;
  label: string;
  total: number;
  enabled: number;
}

export interface MarketplaceStats {
  total: number;
  enabled: number;
  disabled: number;
  accessible: number;
  live: number;
  partial: number;
  planned: number;
}

export interface MarketplaceChange {
  id: string;
  actorLabel: string;
  moduleKey: string;
  moduleLabel: string;
  enabled: boolean;
  at: string;
}

export interface MarketplaceView {
  modules: MarketplaceModule[];
  groups: MarketplaceGroupCount[];
  stats: MarketplaceStats;
  recentChanges: MarketplaceChange[];
}

export function marketplaceGroupLabel(group: ModuleGroup): string {
  return MODULE_GROUPS.find((entry) => entry.key === group)?.label ?? group;
}

export function marketplacePermissionLabel(permission: string | null | undefined): string {
  if (!permission) return 'Aucune permission requise';
  return PERMISSION_LABELS[permission] ?? permission;
}

export function marketplaceModuleView(
  module: RedcoreModule,
  state: MarketplaceModuleState | null | undefined,
  granted: readonly string[],
): MarketplaceModule {
  return {
    key: module.key,
    label: module.label,
    summary: module.summary,
    href: module.href,
    icon: module.icon,
    group: module.group,
    groupLabel: marketplaceGroupLabel(module.group),
    status: module.status,
    phase: module.phase,
    permission: module.permission ?? null,
    permissionLabel: marketplacePermissionLabel(module.permission),
    remaining: module.remaining ?? [],
    quickAction: module.quickAction === true,
    enabled: state?.enabled ?? true,
    updatedAt: state?.updatedAt ?? null,
    accessible: !module.permission || hasPermission(granted, module.permission),
  };
}

export function marketplaceStats(modules: readonly MarketplaceModule[]): MarketplaceStats {
  return {
    total: modules.length,
    enabled: modules.filter((module) => module.enabled).length,
    disabled: modules.filter((module) => !module.enabled).length,
    accessible: modules.filter((module) => module.accessible).length,
    live: modules.filter((module) => module.status === 'live').length,
    partial: modules.filter((module) => module.status === 'partial').length,
    planned: modules.filter((module) => module.status === 'planned').length,
  };
}

export function marketplaceGroups(modules: readonly MarketplaceModule[]): MarketplaceGroupCount[] {
  return MODULE_GROUPS.flatMap((group) => {
    const entries = modules.filter((module) => module.group === group.key);
    if (entries.length === 0) return [];
    return [
      {
        key: group.key,
        label: group.label,
        total: entries.length,
        enabled: entries.filter((module) => module.enabled).length,
      },
    ];
  });
}
