'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowUpRight, RefreshCw, Search, ShieldAlert, Store } from 'lucide-react';
import type { MarketplaceModule, MarketplaceView } from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { useToast } from '@/components/toast';
import { MODULE_ICONS } from '@/lib/module-icons';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  InlineNotice,
  Input,
  LoadingBlock,
  Select,
  StatCard,
  Switch,
} from '@/components/ui';

type StateFilter = 'all' | 'enabled' | 'disabled';

const STATUS_META: Record<
  MarketplaceModule['status'],
  { label: string; tone: 'success' | 'warning' | 'muted' }
> = {
  live: { label: 'Live', tone: 'success' },
  partial: { label: 'Partiel', tone: 'warning' },
  planned: { label: 'Prévu', tone: 'muted' },
};

function ModuleCard({
  module,
  canManage,
  locked,
  onToggle,
}: {
  module: MarketplaceModule;
  canManage: boolean;
  locked: boolean;
  onToggle: (enabled: boolean) => void;
}): React.ReactElement {
  const Icon = MODULE_ICONS[module.icon];
  const status = STATUS_META[module.status];
  return (
    <Card className={`h-full ${module.enabled ? '' : 'opacity-85'}`}>
      <CardBody className="flex h-full flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-base/50 text-accent-bright">
              {Icon ? <Icon className="h-4 w-4" /> : <Store className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-ink">{module.label}</p>
              <p className="mt-0.5 text-[10.5px] text-faint">
                {module.groupLabel} · Phase {module.phase}
              </p>
            </div>
          </div>
          <Badge tone={module.enabled ? 'success' : 'muted'}>
            {module.enabled ? 'Actif' : 'Inactif'}
          </Badge>
        </div>

        <p className="text-[11.5px] leading-relaxed text-muted">{module.summary}</p>
        {module.remaining.length > 0 ? (
          <p className="text-[10.5px] leading-relaxed text-faint">
            Limites : {module.remaining.join(' · ')}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="info">{module.permissionLabel}</Badge>
          <Badge tone={status.tone}>{status.label}</Badge>
          {module.accessible ? null : <Badge tone="warning">Accès restreint</Badge>}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
          <Switch
            checked={module.enabled}
            onChange={onToggle}
            label={module.enabled ? 'Activé' : 'Désactivé'}
            ariaLabel={`${module.enabled ? 'Désactiver' : 'Activer'} le module ${module.label}`}
            disabled={!canManage || locked}
          />
          {module.accessible ? (
            <Link
              href={module.href}
              className="flex shrink-0 items-center gap-1 text-[11px] text-muted hover:text-ink"
            >
              Ouvrir <ArrowUpRight className="h-3 w-3" />
            </Link>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}

export default function MarketplacePage(): React.ReactElement {
  const toast = useToast();
  const { can, user, reload: reloadSession } = useSession();
  const canView = can('marketplace.view');
  const canManage = can('marketplace.view') && can('marketplace.manage');
  const canViewAudit = can('audit.view');
  const data = useAsync<MarketplaceView | null>(
    () => (canView ? api<MarketplaceView>('/marketplace') : Promise.resolve(null)),
    [canView],
  );
  const [query, setQuery] = React.useState('');
  const [groupFilter, setGroupFilter] = React.useState('all');
  const [stateFilter, setStateFilter] = React.useState<StateFilter>('all');
  const [savingKey, setSavingKey] = React.useState<string | null>(null);

  if (user && !canView) {
    return (
      <div className="mx-auto max-w-[1500px]">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Acces refuse"
            description="Votre role ne dispose pas de la permission marketplace.view requise pour consulter le marketplace des modules."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const stats = data.data?.stats;
  const modules = data.data?.modules ?? [];
  const groups = data.data?.groups ?? [];
  const recentChanges = data.data?.recentChanges ?? [];
  const needle = query.trim().toLowerCase();
  const filtered = modules.filter((module) => {
    if (groupFilter !== 'all' && module.group !== groupFilter) return false;
    if (stateFilter === 'enabled' && !module.enabled) return false;
    if (stateFilter === 'disabled' && module.enabled) return false;
    if (!needle) return true;
    return `${module.label} ${module.summary} ${module.key} ${module.permissionLabel} ${module.groupLabel}`
      .toLowerCase()
      .includes(needle);
  });

  const toggle = async (module: MarketplaceModule, enabled: boolean) => {
    if (!canManage || savingKey !== null) return;
    setSavingKey(module.key);
    try {
      const result = await api<MarketplaceView>(`/marketplace/modules/${module.key}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      data.setData(result);
      void reloadSession();
      toast.success(
        enabled ? 'Module activé' : 'Module désactivé',
        `${module.label} — ${result.stats.enabled}/${result.stats.total} module(s) actif(s).`,
      );
    } catch (caught) {
      toast.error('Module non modifié', errorMessage(caught));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Système</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Store className="h-5 w-5 text-accent-bright" /> Marketplace de modules
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Catalogue local des modules REDCORE : découvrez les domaines disponibles, leur permission et choisissez
            ceux affichés dans la navigation.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
          <RefreshCw className="h-3.5 w-3.5" /> Actualiser
        </Button>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Instance auto-hébergée">
        Tous les modules sont déjà installés localement : aucun téléchargement ni paiement n’est effectué. Désactiver
        un module le masque de la navigation et des accès rapides pour tous les comptes ; l’accès direct par URL reste
        protégé par les permissions et chaque changement est audité.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission marketplace.manage est requise pour activer ou désactiver un
          module.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<Store className="h-5 w-5" />}
            title="Marketplace indisponible"
            description="Impossible de charger le catalogue des modules pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Modules"
              value={String(stats?.total ?? 0)}
              hint={`${stats?.live ?? 0} module(s) live`}
              tone="neutral"
            />
            <StatCard
              label="Actifs"
              value={String(stats?.enabled ?? 0)}
              hint="Affichés dans la navigation"
              tone="success"
            />
            <StatCard
              label="Inactifs"
              value={String(stats?.disabled ?? 0)}
              hint="Masqués de la navigation"
              tone="warning"
            />
            <StatCard
              label="Accessibles"
              value={String(stats?.accessible ?? 0)}
              hint="Selon vos permissions"
              tone="info"
            />
          </div>

          <Card>
            <CardHeader
              title="Catalogue des modules"
              subtitle="Recherchez par nom, description ou permission, puis affichez ou masquez un module dans la navigation."
              action={
                <Badge tone="muted">
                  {filtered.length}/{modules.length} affiché(s)
                </Badge>
              }
            />
            <CardBody className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Rechercher un module, une permission…"
                    aria-label="Rechercher un module"
                    className="pl-8"
                  />
                </div>
                <Select
                  value={groupFilter}
                  onChange={(event) => setGroupFilter(event.target.value)}
                  aria-label="Filtrer par groupe"
                  className="w-auto min-w-[180px]"
                >
                  <option value="all">Tous les groupes</option>
                  {groups.map((group) => (
                    <option key={group.key} value={group.key}>
                      {group.label} ({group.total})
                    </option>
                  ))}
                </Select>
                <Select
                  value={stateFilter}
                  onChange={(event) => setStateFilter(event.target.value as StateFilter)}
                  aria-label="Filtrer par état"
                  className="w-auto min-w-[150px]"
                >
                  <option value="all">Tous les états</option>
                  <option value="enabled">Actifs</option>
                  <option value="disabled">Inactifs</option>
                </Select>
              </div>

              {filtered.length === 0 ? (
                <EmptyState
                  icon={<Store className="h-5 w-5" />}
                  title="Aucun module"
                  description="Aucun module ne correspond à ces filtres."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {filtered.map((module) => (
                    <ModuleCard
                      key={module.key}
                      module={module}
                      canManage={canManage}
                      locked={savingKey !== null}
                      onToggle={(enabled) => void toggle(module, enabled)}
                    />
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          {canViewAudit ? (
            <Card>
              <CardHeader
                title="Derniers changements"
                subtitle="Activations et désactivations journalisées dans l’audit"
                action={<Badge tone="muted">{recentChanges.length}</Badge>}
              />
              <CardBody>
                {recentChanges.length === 0 ? (
                  <p className="py-2 text-center text-[11.5px] text-faint">
                    Aucun changement enregistré pour le moment.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {recentChanges.map((change) => (
                      <li key={change.id} className="flex flex-wrap items-center gap-2 text-[11.5px]">
                        <Badge tone={change.enabled ? 'success' : 'muted'}>
                          {change.enabled ? 'Activé' : 'Désactivé'}
                        </Badge>
                        <span className="font-medium text-ink">{change.moduleLabel}</span>
                        <span className="text-faint">par {change.actorLabel}</span>
                        <span className="ml-auto text-[10.5px] text-faint">{formatRelative(change.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
