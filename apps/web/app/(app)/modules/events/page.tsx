'use client';

import * as React from 'react';
import { CalendarDays, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  EVENT_CAPACITY_MAX,
  EVENT_CAPACITY_MIN,
  EVENT_CATEGORY_KEYS,
  EVENT_DESCRIPTION_MAX,
  EVENT_DESCRIPTION_MIN,
  EVENT_LOCATION_MAX,
  EVENT_STATUS_KEYS,
  EVENT_TITLE_MAX,
  EVENT_TITLE_MIN,
  type EventScope,
  type EventsView,
  type RpEventView,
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
  Select,
  StatCard,
} from '@/components/ui';
import { EventCard } from './event-card';
import {
  EMPTY_EVENT_FORM,
  EventFormModal,
  eventToForm,
  toDateTimeLocal,
  type EventFormState,
} from './event-form-modal';

const PAGE_STEP = 30;
const SCOPES: Array<{ value: EventScope; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'upcoming', label: 'Actifs' },
  { value: 'archived', label: 'Archivés' },
];

export default function EventsPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('events.view');
  const canManage = can('events.manage');
  const canViewServers = can('servers.view');

  const [scope, setScope] = React.useState<EventScope>('all');
  const [serverFilter, setServerFilter] = React.useState('all');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_STEP);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = React.useState<RpEventView | null>(null);
  const [form, setForm] = React.useState<EventFormState>(EMPTY_EVENT_FORM);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const params = new URLSearchParams();
  if (scope !== 'all') params.set('scope', scope);
  if (serverFilter !== 'all') params.set('serverId', serverFilter);
  const queryString = params.toString();

  const data = useAsync<EventsView | null>(
    () =>
      canView
        ? api<EventsView>(`/events${queryString ? `?${queryString}` : ''}`)
        : Promise.resolve(null),
    [canView, queryString],
  );

  React.useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [queryString]);

  // Si le serveur filtre disparait (suppression ou perte de servers.view), le
  // filtre est reinitialise pour ne pas masquer la liste sans controle visible.
  React.useEffect(() => {
    if (serverFilter !== 'all' && data.data && (data.data.servers ?? []).length === 0) {
      setServerFilter('all');
    }
  }, [data.data, serverFilter]);

  if (user && !canView) {
    return (
      <div className="mx-auto max-w-[1500px]">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Accès refusé"
            description="Votre rôle ne dispose pas de la permission events.view requise pour consulter les événements RP."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const events = data.data?.events ?? [];
  const servers = data.data?.servers ?? [];
  const stats = data.data?.stats;
  const totalEvents = stats?.total ?? events.length;
  const visibleEvents = events.slice(0, visibleCount);

  const startCreate = () => {
    setEditingId(null);
    setEditingBaseline(null);
    setForm(EMPTY_EVENT_FORM);
    setModalOpen(true);
  };

  const startEdit = (event: RpEventView) => {
    setEditingId(event.id);
    setEditingBaseline(event);
    setForm(eventToForm(event));
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setEditingBaseline(null);
  };

  const trimmedTitle = form.title.trim();
  const trimmedDescription = form.description.trim();
  const trimmedLocation = form.location.trim();
  const capacityText = form.capacity.trim();
  const capacityValue = capacityText === '' ? null : Number(capacityText);
  const capacityValid =
    capacityValue === null ||
    (Number.isInteger(capacityValue) &&
      capacityValue >= EVENT_CAPACITY_MIN &&
      capacityValue <= EVENT_CAPACITY_MAX);

  // En edition, seules les dates modifiees sont envoyees : les dates d'origine
  // (y compris passees) restent intactes et a la milliseconde pres.
  const baselineStartsAt = editingBaseline ? toDateTimeLocal(editingBaseline.startsAt) : '';
  const baselineEndsAt = editingBaseline ? toDateTimeLocal(editingBaseline.endsAt) : '';
  const startsDirty = editingId === null || form.startsAt !== baselineStartsAt;
  const endsDirty = editingId === null || form.endsAt !== baselineEndsAt;
  const startTime = form.startsAt ? new Date(form.startsAt).getTime() : Number.NaN;
  const endTime = form.endsAt ? new Date(form.endsAt).getTime() : Number.NaN;
  const startValid =
    !startsDirty || (Number.isFinite(startTime) && startTime > Date.now());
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
  const categoryValid = EVENT_CATEGORY_KEYS.includes(form.category);
  const statusValid = EVENT_STATUS_KEYS.includes(form.status);
  const canSubmit =
    canManage &&
    trimmedTitle.length >= EVENT_TITLE_MIN &&
    trimmedTitle.length <= EVENT_TITLE_MAX &&
    trimmedDescription.length >= EVENT_DESCRIPTION_MIN &&
    trimmedDescription.length <= EVENT_DESCRIPTION_MAX &&
    trimmedLocation.length <= EVENT_LOCATION_MAX &&
    categoryValid &&
    statusValid &&
    startValid &&
    periodValid &&
    capacityValid;

  const submitEvent = async () => {
    if (!canManage || !canSubmit) return;
    setSaving(true);
    try {
      let payload: Record<string, unknown>;
      if (editingId && editingBaseline) {
        payload = {};
        if (trimmedTitle !== editingBaseline.title) payload.title = trimmedTitle;
        if (trimmedDescription !== editingBaseline.description) {
          payload.description = trimmedDescription;
        }
        if (form.category !== editingBaseline.category) payload.category = form.category;
        if (form.status !== editingBaseline.status) payload.status = form.status;
        if (startsDirty) payload.startsAt = new Date(startTime).toISOString();
        if (endsDirty) payload.endsAt = new Date(endTime).toISOString();
        const nextLocation = trimmedLocation || null;
        if (nextLocation !== editingBaseline.location) payload.location = nextLocation;
        if (capacityValue !== editingBaseline.capacity) payload.capacity = capacityValue;
        if (
          servers.length > 0 &&
          form.serverId !== (editingBaseline.serverId ?? '')
        ) {
          payload.serverId = form.serverId || null;
        }
        if (Object.keys(payload).length === 0) {
          toast.info('Aucune modification');
          closeModal();
          return;
        }
      } else {
        payload = {
          title: trimmedTitle,
          description: trimmedDescription,
          category: form.category,
          startsAt: new Date(startTime).toISOString(),
          endsAt: new Date(endTime).toISOString(),
          location: trimmedLocation || null,
          capacity: capacityValue,
        };
        if (servers.length > 0) payload.serverId = form.serverId || null;
      }
      await api(editingId ? `/events/${editingId}` : '/events', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Événement mis à jour' : 'Événement publié');
      closeModal();
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const removeEvent = async (event: RpEventView) => {
    if (!canManage || busyId !== null) return;
    if (!window.confirm(`Supprimer l’événement « ${event.title} » de l’agenda ?`)) return;
    setBusyId(event.id);
    try {
      await api(`/events/${event.id}`, { method: 'DELETE' });
      toast.success('Événement supprimé');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const scopeCount = (value: EventScope): number => {
    if (!stats) return 0;
    if (value === 'upcoming') return stats.upcoming + stats.ongoing;
    if (value === 'archived') return stats.archived;
    return stats.total;
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <CalendarDays className="h-5 w-5 text-accent-bright" /> Événements RP
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Agenda des animations, compétitions et histoires du réseau : période, lieu, serveur, capacité et statut.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouvel événement
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Agenda interne">
        Visible uniquement par les porteurs de events.view. Les statuts Planifié et En cours apparaissent dans
        « Actifs » ; Terminé et Annulé dans « Archivés ». Chaque création, modification ou suppression est auditée.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission events.manage est requise pour créer, modifier ou supprimer un
          événement.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title="Agenda indisponible"
            description="Impossible de charger les événements RP pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Événements"
              value={String(totalEvents)}
              hint="Sur tout l’agenda"
              tone="neutral"
            />
            <StatCard
              label="Planifiés"
              value={String(stats?.upcoming ?? 0)}
              hint="À venir"
              tone="info"
            />
            <StatCard
              label="En cours"
              value={String(stats?.ongoing ?? 0)}
              hint="En ce moment"
              tone="success"
            />
            <StatCard
              label="Archivés"
              value={String(stats?.archived ?? 0)}
              hint="Terminés ou annulés"
              tone="warning"
            />
          </div>

          <Card>
            <CardHeader
              title="Agenda des événements"
              subtitle="Filtres d’agenda appliqués côté serveur ; compteurs et statistiques globaux. Les événements actifs sont triés du plus proche au plus lointain."
              action={
                <Badge tone="muted">
                  {events.length}/{totalEvents} affiché(s)
                </Badge>
              }
            />
            <CardBody className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filtrer l’agenda">
                  {SCOPES.map((entry) => (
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
                {servers.length > 0 ? (
                  <Select
                    value={serverFilter}
                    onChange={(event) => setServerFilter(event.target.value)}
                    aria-label="Filtrer par serveur"
                    className="w-auto min-w-[170px]"
                  >
                    <option value="all">Tous les serveurs</option>
                    {servers.map((server) => (
                      <option key={server.id} value={server.id}>
                        {server.name}
                      </option>
                    ))}
                  </Select>
                ) : null}
              </div>
              {serverFilter !== 'all' ? (
                <p className="text-[10.5px] text-faint">
                  Filtre serveur actif : {events.length} événement(s) affiché(s) sur un total global de{' '}
                  {totalEvents}.
                </p>
              ) : null}

              {events.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays className="h-5 w-5" />}
                  title="Aucun événement"
                  description={
                    scope !== 'all' || serverFilter !== 'all'
                      ? 'Aucun événement ne correspond à ces filtres.'
                      : canManage
                        ? 'Créez le premier événement RP pour lancer l’agenda de l’équipe.'
                        : 'Aucun événement n’est encore inscrit à l’agenda.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-3 xl:grid-cols-2">
                    {visibleEvents.map((event) => (
                      <EventCard
                        key={event.id}
                        event={event}
                        canManage={canManage}
                        busy={busyId !== null}
                        onEdit={() => startEdit(event)}
                        onDelete={() => void removeEvent(event)}
                      />
                    ))}
                  </div>
                  {events.length > visibleCount ? (
                    <div className="flex justify-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                      >
                        Afficher plus ({events.length - visibleCount} restant(s))
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <EventFormModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        servers={servers}
        canViewServers={canViewServers}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={closeModal}
        onSubmit={() => void submitEvent()}
      />
    </div>
  );
}
