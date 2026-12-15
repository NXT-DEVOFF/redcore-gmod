'use client';

import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  LayoutGrid,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  DASHBOARD_WIDGET_SECTION_LABELS,
  DEFAULT_DASHBOARD_WIDGETS,
  dashboardWidgetLabel,
  type DashboardWidgetDefinition,
  type DashboardWidgetsView,
} from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  InlineNotice,
  LoadingBlock,
} from '@/components/ui';

function WidgetRow({
  widget,
  index,
  total,
  canManage,
  saving,
  onUp,
  onDown,
  onToggle,
}: {
  widget: DashboardWidgetDefinition;
  index: number;
  total: number;
  canManage: boolean;
  saving: boolean;
  onUp: () => void;
  onDown: () => void;
  onToggle: () => void;
}): React.ReactElement {
  const enabled = index >= 0;
  return (
    <div
      className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${
        enabled ? 'border-accent/35 bg-accent-soft/15' : 'border-line bg-base/30'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {enabled ? <Badge tone="accent">#{index + 1}</Badge> : <Badge tone="muted">Masqué</Badge>}
          <Badge tone={widget.section === 'kpi' ? 'info' : 'neutral'}>
            {DASHBOARD_WIDGET_SECTION_LABELS[widget.section]}
          </Badge>
          <p className="text-[12.5px] font-medium text-ink">{widget.label}</p>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">{widget.description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {enabled ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={!canManage || saving || index === 0}
              onClick={onUp}
              title="Monter le widget"
              aria-label={`Monter ${widget.label}`}
            >
              <ArrowUp className="h-3.5 w-3.5" /> Monter
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!canManage || saving || index === total - 1}
              onClick={onDown}
              title="Descendre le widget"
              aria-label={`Descendre ${widget.label}`}
            >
              <ArrowDown className="h-3.5 w-3.5" /> Descendre
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!canManage || saving}
              onClick={onToggle}
              aria-label={`Retirer ${widget.label}`}
            >
              <EyeOff className="h-3.5 w-3.5" /> Retirer
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={!canManage || saving}
            onClick={onToggle}
            aria-label={`Ajouter ${widget.label}`}
          >
            <Plus className="h-3.5 w-3.5" /> Ajouter
          </Button>
        )}
      </div>
    </div>
  );
}

export default function WidgetsPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('widgets.view');
  const canManage = can('widgets.manage');
  const data = useAsync<DashboardWidgetsView | null>(
    () => (canView ? api<DashboardWidgetsView>('/widgets') : Promise.resolve(null)),
    [canView],
  );

  const [selected, setSelected] = React.useState<string[]>([]);
  const [applied, setApplied] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!data.data) return;
    setSelected([...data.data.widgets]);
    setApplied([...data.data.widgets]);
  }, [data.data]);

  if (user && !canView) {
    return (
      <div className="mx-auto max-w-[1500px]">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Acces refuse"
            description="Votre role ne dispose pas de la permission widgets.view requise pour consulter les widgets."
          />
        </Card>
      </div>
    );
  }

  const available = data.data?.available ?? [];
  const defaults = data.data?.defaults ?? DEFAULT_DASHBOARD_WIDGETS;
  const dirty = selected.join('|') !== applied.join('|');
  const atDefaults = selected.join('|') === defaults.join('|');
  const loading = data.loading && !data.data;

  const move = (key: string, direction: -1 | 1) => {
    setSelected((current) => {
      const index = current.indexOf(key);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const toggle = (key: string) => {
    setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  };

  const resetSelection = () => setSelected([...defaults]);

  const save = async () => {
    if (!canManage || !dirty || saving) return;
    setSaving(true);
    try {
      const result = await api<DashboardWidgetsView>('/widgets', {
        method: 'PUT',
        body: JSON.stringify({ widgets: selected }),
      });
      data.setData(result);
      setSelected([...result.widgets]);
      setApplied([...result.widgets]);
      toast.success('Widgets enregistrés', `${result.widgets.length} widget(s) actif(s) sur le tableau de bord.`);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Pilotage</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <LayoutGrid className="h-5 w-5 text-accent-bright" /> Widgets du tableau de bord
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Choisissez les blocs visibles sur votre dashboard, leur ordre et leur disposition par défaut.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
          <RefreshCw className="h-3.5 w-3.5" /> Actualiser
        </Button>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      {loading ? (
        <LoadingBlock />
      ) : available.length === 0 ? (
        <Card>
          <EmptyState
            icon={<LayoutGrid className="h-5 w-5" />}
            title="Widgets indisponibles"
            description="Impossible de charger le catalogue des widgets pour le moment."
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Card>
            <CardHeader
              title="Widgets disponibles"
              subtitle="Activez, masquez et ordonnez les blocs de votre tableau de bord."
              action={
                <Badge tone="muted">
                  {selected.length}/{available.length} actif(s)
                </Badge>
              }
            />
            <CardBody className="space-y-2">
              {available.map((widget) => {
                const index = selected.indexOf(widget.key);
                return (
                  <WidgetRow
                    key={widget.key}
                    widget={widget}
                    index={index}
                    total={selected.length}
                    canManage={canManage}
                    saving={saving}
                    onUp={() => move(widget.key, -1)}
                    onDown={() => move(widget.key, 1)}
                    onToggle={() => toggle(widget.key)}
                  />
                );
              })}
            </CardBody>
          </Card>

          <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <Card>
              <CardHeader
                title="Aperçu"
                subtitle={`${selected.length} widget(s) actif(s) sur ${available.length}`}
                action={dirty ? <Badge tone="warning">Non enregistré</Badge> : <Badge tone="muted">À jour</Badge>}
              />
              <CardBody className="space-y-3">
                {selected.length === 0 ? (
                  <InlineNotice tone="warning" title="Tableau de bord vide">
                    Aucun widget actif : votre dashboard affichera un message vous invitant à réactiver des widgets.
                  </InlineNotice>
                ) : (
                  <ol className="space-y-1.5">
                    {selected.map((key, index) => (
                      <li
                        key={key}
                        className="flex items-center gap-2 rounded-lg border border-line bg-base/30 px-2.5 py-2 text-[12px] text-ink"
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent-soft text-[10px] font-semibold text-accent-bright">
                          {index + 1}
                        </span>
                        <span className="truncate">{dashboardWidgetLabel(key)}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <InlineNotice tone="info">
                  La composition est personnelle à votre compte. Elle s’applique au tableau de bord sans modifier les
                  données des serveurs.
                </InlineNotice>
              </CardBody>
              {canManage ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
                  <p className="text-[10.5px] text-faint">
                    {selected.length === available.length
                      ? 'Tous les widgets sont actifs'
                      : `${available.length - selected.length} widget(s) masqué(s)`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      type="button"
                      disabled={saving || atDefaults}
                      title="Restaure la composition par défaut (à enregistrer)"
                      onClick={resetSelection}
                    >
                      <RotateCcw className="h-3 w-3" /> Réinitialiser
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={saving}
                      disabled={!dirty}
                      onClick={() => void save()}
                    >
                      <Save className="h-3.5 w-3.5" /> Enregistrer
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="border-t border-line p-3">
                  <InlineNotice tone="info">
                    Consultation uniquement : la permission widgets.manage est requise pour enregistrer une composition.
                  </InlineNotice>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
