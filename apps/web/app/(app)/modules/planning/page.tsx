'use client';

import * as React from 'react';
import { CalendarClock, Plus, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import {
  PLANNING_ASSIGNEE_MAX,
  PLANNING_ASSIGNEE_MIN,
  PLANNING_NOTES_MAX,
  PLANNING_QUERY_MAX,
  PLANNING_TITLE_MAX,
  PLANNING_TITLE_MIN,
  type PlanningScope,
  type PlanningView,
  type StaffShiftView,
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
import { StaffShiftCard } from './shift-card';
import {
  EMPTY_SHIFT_FORM,
  ShiftFormModal,
  shiftToForm,
  toDateTimeLocal,
  type ShiftFormState,
} from './shift-form-modal';

const PAGE_STEP = 30;
const SCOPE_TABS: Array<{ value: PlanningScope; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'upcoming', label: 'À venir' },
  { value: 'ongoing', label: 'En cours' },
  { value: 'past', label: 'Passés' },
];

export default function PlanningPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('planning.view');
  const canManage = can('planning.manage');

  const [query, setQuery] = React.useState('');
  const [debouncedQuery, setDebouncedQuery] = React.useState('');
  const [scope, setScope] = React.useState<PlanningScope>('all');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_STEP);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = React.useState<StaffShiftView | null>(null);
  const [form, setForm] = React.useState<ShiftFormState>(EMPTY_SHIFT_FORM);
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

  const data = useAsync<PlanningView | null>(
    () =>
      canView
        ? api<PlanningView>(`/planning${queryString ? `?${queryString}` : ''}`)
        : Promise.resolve(null),
    [canView, queryString],
  );

  React.useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [queryString]);

  // Rafraichissement silencieux periodique : le statut derive des horaires
  // (A venir, En cours, Passe) et les compteurs suivent sans action manuelle.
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
            description="Votre rôle ne dispose pas de la permission planning.view requise pour consulter le planning staff."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const shifts = data.data?.shifts ?? [];
  const stats = data.data?.stats;
  const totalShifts = stats?.total ?? shifts.length;
  const visibleShifts = shifts.slice(0, visibleCount);
  const filtersActive = Boolean(debouncedQuery.trim()) || scope !== 'all';

  const startCreate = () => {
    setEditingId(null);
    setEditingBaseline(null);
    setForm(EMPTY_SHIFT_FORM);
    setModalOpen(true);
  };

  const startEdit = (shift: StaffShiftView) => {
    setEditingId(shift.id);
    setEditingBaseline(shift);
    setForm(shiftToForm(shift));
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setEditingBaseline(null);
  };

  const trimmedTitle = form.title.trim();
  const trimmedAssignee = form.assignee.trim();
  const trimmedNotes = form.notes.trim();

  // En édition, seules les dates modifiées sont envoyées : les dates d'origine
  // (y compris passées) restent intactes et à la milliseconde près.
  const baselineStartsAt = editingBaseline ? toDateTimeLocal(editingBaseline.startsAt) : '';
  const baselineEndsAt = editingBaseline ? toDateTimeLocal(editingBaseline.endsAt) : '';
  const startsDirty = editingId === null || form.startsAt !== baselineStartsAt;
  const endsDirty = editingId === null || form.endsAt !== baselineEndsAt;
  const startTime = form.startsAt ? new Date(form.startsAt).getTime() : Number.NaN;
  const endTime = form.endsAt ? new Date(form.endsAt).getTime() : Number.NaN;
  const startValid = !startsDirty || (Number.isFinite(startTime) && startTime > Date.now());
  const finalStart = startsDirty
    ? startTime
    : editingBaseline
      ? new Date(editingBaseline.startsAt).getTime()
      : Number.NaN;
  const finalEnd = endsDirty
    ? endTime
    : editingBaseline
      ? new Date(editingBaseline.endsAt).getTime()
      : Number.NaN;
  const periodValid =
    Number.isFinite(finalStart) && Number.isFinite(finalEnd) && finalEnd > finalStart;
  const canSubmit =
    canManage &&
    trimmedTitle.length >= PLANNING_TITLE_MIN &&
    trimmedTitle.length <= PLANNING_TITLE_MAX &&
    trimmedAssignee.length >= PLANNING_ASSIGNEE_MIN &&
    trimmedAssignee.length <= PLANNING_ASSIGNEE_MAX &&
    trimmedNotes.length <= PLANNING_NOTES_MAX &&
    startValid &&
    periodValid;

  const submitShift = async () => {
    if (!canManage || !canSubmit) return;
    setSaving(true);
    try {
      let payload: Record<string, unknown>;
      if (editingId && editingBaseline) {
        payload = {};
        if (trimmedTitle !== editingBaseline.title) payload.title = trimmedTitle;
        if (trimmedAssignee !== editingBaseline.assignee) payload.assignee = trimmedAssignee;
        if (startsDirty) payload.startsAt = new Date(startTime).toISOString();
        if (endsDirty) payload.endsAt = new Date(endTime).toISOString();
        const nextNotes = trimmedNotes || null;
        if (nextNotes !== editingBaseline.notes) payload.notes = nextNotes;
        if (Object.keys(payload).length === 0) {
          toast.info('Aucune modification');
          closeModal();
          return;
        }
      } else {
        payload = {
          title: trimmedTitle,
          assignee: trimmedAssignee,
          startsAt: new Date(startTime).toISOString(),
          endsAt: new Date(endTime).toISOString(),
          notes: trimmedNotes || null,
        };
      }
      await api(editingId ? `/planning/${editingId}` : '/planning', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Créneau mis à jour' : 'Créneau ajouté');
      closeModal();
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const removeShift = async (shift: StaffShiftView) => {
    if (!canManage || busyId !== null) return;
    if (!window.confirm(`Supprimer le créneau « ${shift.title} » ?`)) return;
    setBusyId(shift.id);
    try {
      await api(`/planning/${shift.id}`, { method: 'DELETE' });
      toast.success('Créneau supprimé');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const scopeCount = (value: PlanningScope): number => {
    if (!stats) return 0;
    if (value === 'upcoming') return stats.upcoming;
    if (value === 'ongoing') return stats.ongoing;
    if (value === 'past') return stats.past;
    return stats.total;
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <CalendarClock className="h-5 w-5 text-accent-bright" /> Planning staff
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Créneaux de garde de l’équipe : membre assigné, horaires, notes et suivi des créneaux à venir, en cours et passés.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouveau créneau
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Planning interne de l’équipe">
        Visible uniquement par les porteurs de planning.view. Le statut (À venir, En cours, Passé) est calculé
        automatiquement à partir des horaires ; chaque création, modification ou suppression est auditée.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission planning.manage est requise pour ajouter, modifier ou supprimer un
          créneau de garde.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title="Planning indisponible"
            description="Impossible de charger les créneaux de garde pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Créneaux"
              value={String(stats?.total ?? 0)}
              hint="Sur tout le planning"
              tone="neutral"
            />
            <StatCard
              label="À venir"
              value={String(stats?.upcoming ?? 0)}
              hint="Créneaux pas encore commencés"
              tone="info"
            />
            <StatCard
              label="En cours"
              value={String(stats?.ongoing ?? 0)}
              hint="Gardes en ce moment"
              tone="success"
            />
            <StatCard
              label="Passés"
              value={String(stats?.past ?? 0)}
              hint="Créneaux terminés"
              tone="neutral"
            />
          </div>

          <Card>
            <CardHeader
              title="Créneaux de garde"
              subtitle="Recherche et filtre appliqués côté serveur ; statistiques globales et actualisation silencieuse toutes les 30 s. Les créneaux à venir et en cours sont affichés en premier."
              action={
                <Badge tone="muted">
                  {filtersActive
                    ? `${shifts.length} résultat(s) sur ${totalShifts}`
                    : `${shifts.length}/${totalShifts} affiché(s)`}
                </Badge>
              }
            />
            <CardBody className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Rechercher un créneau ou un membre…"
                  aria-label="Rechercher dans le planning"
                  maxLength={PLANNING_QUERY_MAX}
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

              {shifts.length === 0 ? (
                <EmptyState
                  icon={<CalendarClock className="h-5 w-5" />}
                  title={filtersActive ? 'Aucun créneau correspondant' : 'Aucun créneau'}
                  description={
                    filtersActive
                      ? 'Aucun créneau de garde ne correspond à ces filtres.'
                      : canManage
                        ? 'Ajoutez le premier créneau pour organiser les gardes de l’équipe.'
                        : 'Aucun créneau de garde n’a encore été planifié.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    {visibleShifts.map((shift) => (
                      <StaffShiftCard
                        key={shift.id}
                        shift={shift}
                        canManage={canManage}
                        busy={busyId !== null}
                        onEdit={() => startEdit(shift)}
                        onDelete={() => void removeShift(shift)}
                      />
                    ))}
                  </div>
                  {shifts.length > visibleCount ? (
                    <div className="flex justify-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                      >
                        Afficher plus ({shifts.length - visibleCount} restant(s))
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <ShiftFormModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={closeModal}
        onSubmit={() => void submitShift()}
      />
    </div>
  );
}
