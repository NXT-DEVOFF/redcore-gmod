'use client';

import * as React from 'react';
import { Plus, RefreshCw, Search, ShieldAlert, Target } from 'lucide-react';
import {
  GOAL_DESCRIPTION_MAX,
  GOAL_OWNER_MAX,
  GOAL_OWNER_MIN,
  GOAL_QUERY_MAX,
  GOAL_STATUS_KEYS,
  GOAL_TITLE_MAX,
  GOAL_TITLE_MIN,
  goalDueDateError,
  isGoalProgressConsistent,
  type GoalScope,
  type GoalsView,
  type GoalStatus,
  type TeamGoalView,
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
  Input,
  LoadingBlock,
  StatCard,
} from '@/components/ui';
import { GoalCard } from './goal-card';
import {
  EMPTY_GOAL_FORM,
  GoalFormModal,
  goalToForm,
  type GoalFormState,
} from './goal-form-modal';

const PAGE_STEP = 30;
const SCOPE_TABS: Array<{ value: GoalScope; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'active', label: 'En cours' },
  { value: 'done', label: 'Atteints' },
  { value: 'cancelled', label: 'Abandonnés' },
];

export default function GoalsPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('goals.view');
  const canManage = can('goals.manage');

  const [query, setQuery] = React.useState('');
  const [debouncedQuery, setDebouncedQuery] = React.useState('');
  const [scope, setScope] = React.useState<GoalScope>('all');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_STEP);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = React.useState<TeamGoalView | null>(null);
  const [form, setForm] = React.useState<GoalFormState>(EMPTY_GOAL_FORM);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const params = new URLSearchParams();
  if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
  if (scope !== 'all') params.set('scope', scope);
  const queryString = params.toString();

  const data = useAsync<GoalsView | null>(
    () =>
      canView
        ? api<GoalsView>(`/goals${queryString ? `?${queryString}` : ''}`)
        : Promise.resolve(null),
    [canView, queryString],
  );

  React.useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [queryString]);

  // Rafraichissement silencieux periodique : les badges d'echeance depassee
  // et les statistiques suivent sans action manuelle.
  React.useEffect(() => {
    if (!canView) return undefined;
    const timer = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void data.reload(true);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [canView, data.reload]);

  if (user && !canView) {
    return (
      <div className="mx-auto max-w-[1500px]">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Accès refusé"
            description="Votre rôle ne dispose pas de la permission goals.view requise pour consulter les objectifs d’équipe."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const goals = data.data?.goals ?? [];
  const stats = data.data?.stats;
  const totalGoals = stats?.total ?? goals.length;
  const visibleGoals = goals.slice(0, visibleCount);
  const filtersActive = Boolean(debouncedQuery.trim()) || scope !== 'all';

  const startCreate = () => {
    setEditingId(null);
    setEditingBaseline(null);
    setForm(EMPTY_GOAL_FORM);
    setModalOpen(true);
  };

  const startEdit = (goal: TeamGoalView) => {
    setEditingId(goal.id);
    setEditingBaseline(goal);
    setForm(goalToForm(goal));
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setEditingBaseline(null);
  };

  const trimmedTitle = form.title.trim();
  const trimmedDescription = form.description.trim();
  const trimmedOwner = form.owner.trim();
  const trimmedProgress = form.progress.trim();
  const progressNumeric = /^\d{1,3}$/.test(trimmedProgress);
  const progressValue = progressNumeric ? Number(trimmedProgress) : Number.NaN;
  const effectiveStatus: GoalStatus = editingId === null ? 'ACTIVE' : form.status;
  const statusValid = GOAL_STATUS_KEYS.includes(form.status);
  const progressCoherent =
    progressNumeric && isGoalProgressConsistent(effectiveStatus, progressValue);

  // En edition, une echeance inchangee reste valide meme si elle est passee.
  const baselineDueDate = editingBaseline?.dueDate ?? '';
  const dueDirty = editingId === null || form.dueDate !== baselineDueDate;
  const dueValid =
    goalDueDateError(editingBaseline?.dueDate ?? null, form.dueDate || null) === null;

  const canSubmit =
    canManage &&
    trimmedTitle.length >= GOAL_TITLE_MIN &&
    trimmedTitle.length <= GOAL_TITLE_MAX &&
    trimmedDescription.length <= GOAL_DESCRIPTION_MAX &&
    trimmedOwner.length >= GOAL_OWNER_MIN &&
    trimmedOwner.length <= GOAL_OWNER_MAX &&
    dueValid &&
    statusValid &&
    progressCoherent;

  const submitGoal = async () => {
    if (!canManage || !canSubmit) return;
    setSaving(true);
    try {
      let payload: Record<string, unknown>;
      if (editingId && editingBaseline) {
        payload = {};
        if (trimmedTitle !== editingBaseline.title) payload.title = trimmedTitle;
        const nextDescription = trimmedDescription || null;
        if (nextDescription !== editingBaseline.description) payload.description = nextDescription;
        if (trimmedOwner !== editingBaseline.owner) payload.owner = trimmedOwner;
        if (dueDirty) payload.dueDate = form.dueDate || null;
        if (progressValue !== editingBaseline.progress) payload.progress = progressValue;
        if (form.status !== editingBaseline.status) payload.status = form.status;
        if (Object.keys(payload).length === 0) {
          toast.info('Aucune modification');
          closeModal();
          return;
        }
      } else {
        payload = {
          title: trimmedTitle,
          description: trimmedDescription || null,
          owner: trimmedOwner,
          dueDate: form.dueDate || null,
          progress: progressValue,
        };
      }
      await api(editingId ? `/goals/${editingId}` : '/goals', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Objectif mis à jour' : 'Objectif créé');
      closeModal();
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const removeGoal = async (goal: TeamGoalView) => {
    if (!canManage || busyId !== null) return;
    if (!window.confirm(`Supprimer l’objectif « ${goal.title} » ?`)) return;
    setBusyId(goal.id);
    try {
      await api(`/goals/${goal.id}`, { method: 'DELETE' });
      toast.success('Objectif supprimé');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const scopeCount = (value: GoalScope): number => {
    if (!stats) return 0;
    if (value === 'active') return stats.active;
    if (value === 'done') return stats.done;
    if (value === 'cancelled') return stats.cancelled;
    return stats.total;
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Target className="h-5 w-5 text-accent-bright" /> Objectifs d’équipe
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Objectifs internes du staff : responsable, échéance, progression et statut jusqu’à l’atteinte ou l’abandon.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouvel objectif
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Objectifs internes de l’équipe">
        Visible uniquement par les porteurs de goals.view. Un objectif En cours reste entre 0 et 99 % ; le statut
        Atteint fixe la progression à 100 % et Abandonné la conserve. Chaque création, modification ou suppression
        est auditée.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission goals.manage est requise pour créer, modifier ou supprimer un
          objectif.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<Target className="h-5 w-5" />}
            title="Objectifs indisponibles"
            description="Impossible de charger les objectifs d’équipe pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Objectifs"
              value={String(stats?.total ?? 0)}
              hint="Sur tout le suivi"
              tone="neutral"
            />
            <StatCard
              label="En cours"
              value={String(stats?.active ?? 0)}
              hint="Objectifs actifs"
              tone="info"
            />
            <StatCard
              label="Atteints"
              value={String(stats?.done ?? 0)}
              hint="Objectifs clôturés à 100 %"
              tone="success"
            />
            <StatCard
              label="Progression moyenne"
              value={`${stats?.averageProgress ?? 0} %`}
              hint="Moyenne de tous les objectifs"
              tone="neutral"
            />
          </div>

          <Card>
            <CardHeader
              title="Objectifs"
              subtitle="Recherche et filtre appliqués côté serveur ; statistiques globales et actualisation silencieuse toutes les 30 s. Les objectifs En cours sont classés par échéance la plus proche."
              action={
                <Badge tone="muted">
                  {filtersActive
                    ? `${goals.length} résultat(s) sur ${totalGoals}`
                    : `${goals.length}/${totalGoals} affiché(s)`}
                </Badge>
              }
            />
            <CardBody className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Rechercher un objectif, un responsable ou une description…"
                  aria-label="Rechercher un objectif"
                  maxLength={GOAL_QUERY_MAX}
                  className="pl-8"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filtrer par statut">
                {SCOPE_TABS.map((entry) => (
                  <Button
                    key={entry.value}
                    size="sm"
                    variant={scope === entry.value ? 'primary' : 'ghost'}
                    role="tab"
                    aria-selected={scope === entry.value}
                    onClick={() => setScope(entry.value)}
                  >
                    {entry.label} ({scopeCount(entry.value)})
                  </Button>
                ))}
              </div>

              {goals.length === 0 ? (
                <EmptyState
                  icon={<Target className="h-5 w-5" />}
                  title={filtersActive ? 'Aucun objectif correspondant' : 'Aucun objectif'}
                  description={
                    filtersActive
                      ? 'Aucun objectif ne correspond à ces filtres.'
                      : canManage
                        ? 'Créez le premier objectif pour lancer le suivi de l’équipe.'
                        : 'Aucun objectif d’équipe n’a encore été enregistré.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    {visibleGoals.map((goal) => (
                      <GoalCard
                        key={goal.id}
                        goal={goal}
                        canManage={canManage}
                        busy={busyId !== null}
                        onEdit={() => startEdit(goal)}
                        onDelete={() => void removeGoal(goal)}
                      />
                    ))}
                  </div>
                  {goals.length > visibleCount ? (
                    <div className="flex justify-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                      >
                        Afficher plus ({goals.length - visibleCount} restant(s))
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <GoalFormModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={closeModal}
        onSubmit={() => void submitGoal()}
      />
    </div>
  );
}
