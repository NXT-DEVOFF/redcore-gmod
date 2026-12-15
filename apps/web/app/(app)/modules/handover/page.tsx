'use client';

import * as React from 'react';
import {
  NotebookPen,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  HANDOVER_CATEGORIES,
  HANDOVER_CONTENT_MAX,
  HANDOVER_CONTENT_MIN,
  HANDOVER_MAX_NOTES,
  HANDOVER_TITLE_MAX,
  HANDOVER_TITLE_MIN,
  type HandoverCategory,
  type HandoverNoteView,
  type HandoverView,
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
  Select,
  StatCard,
} from '@/components/ui';
import { HandoverNoteCard } from './note-card';
import {
  EMPTY_HANDOVER_FORM,
  HandoverNoteModal,
  type HandoverFormState,
} from './note-form-modal';

type CategoryFilter = 'all' | HandoverCategory;
const PAGE_STEP = 30;

export default function HandoverPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('handover.view');
  const canManage = can('handover.manage');

  const [query, setQuery] = React.useState('');
  const [debouncedQuery, setDebouncedQuery] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<CategoryFilter>('all');
  const [serverFilter, setServerFilter] = React.useState('all');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_STEP);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<HandoverFormState>(EMPTY_HANDOVER_FORM);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const params = new URLSearchParams();
  if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
  if (categoryFilter !== 'all') params.set('category', categoryFilter);
  if (serverFilter !== 'all') params.set('serverId', serverFilter);
  const queryString = params.toString();

  const data = useAsync<HandoverView | null>(
    () =>
      canView
        ? api<HandoverView>(`/handover${queryString ? `?${queryString}` : ''}`)
        : Promise.resolve(null),
    [canView, queryString],
  );

  React.useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [queryString]);

  if (user && !canView) {
    return (
      <div className="mx-auto max-w-[1500px]">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Accès refusé"
            description="Votre rôle ne dispose pas de la permission handover.view requise pour consulter le journal de bord."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const notes = data.data?.notes ?? [];
  const servers = data.data?.servers ?? [];
  const stats = data.data?.stats;
  const totalNotes = stats?.total ?? notes.length;
  const visibleNotes = notes.slice(0, visibleCount);
  const filtersActive = Boolean(debouncedQuery.trim()) || categoryFilter !== 'all' || serverFilter !== 'all';

  const startCreate = () => {
    setEditingId(null);
    setForm(EMPTY_HANDOVER_FORM);
    setModalOpen(true);
  };

  const startEdit = (note: HandoverNoteView) => {
    setEditingId(note.id);
    setForm({
      title: note.title,
      content: note.content,
      category: note.category,
      pinned: note.pinned,
      serverId: note.serverId ?? '',
    });
    setModalOpen(true);
  };

  const trimmedTitle = form.title.trim();
  const trimmedContent = form.content.trim();
  const canSubmit =
    trimmedTitle.length >= HANDOVER_TITLE_MIN &&
    trimmedTitle.length <= HANDOVER_TITLE_MAX &&
    trimmedContent.length >= HANDOVER_CONTENT_MIN &&
    trimmedContent.length <= HANDOVER_CONTENT_MAX;

  const submitNote = async () => {
    if (!canManage || !canSubmit) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: trimmedTitle,
        content: trimmedContent,
        category: form.category,
        pinned: form.pinned,
      };
      // Sans servers.view, le serveur n'est pas propose et n'est pas modifie.
      if (servers.length > 0) payload.serverId = form.serverId || null;
      await api(editingId ? `/handover/${editingId}` : '/handover', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Note mise à jour' : 'Note ajoutée au journal');
      setModalOpen(false);
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (note: HandoverNoteView) => {
    if (!canManage || busyId !== null) return;
    setBusyId(note.id);
    try {
      await api(`/handover/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned: !note.pinned }),
      });
      toast.success(note.pinned ? 'Note désépinglée' : 'Note épinglée');
      await data.reload(true);
    } catch (caught) {
      toast.error('Changement impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const removeNote = async (note: HandoverNoteView) => {
    if (!canManage || busyId !== null) return;
    if (!window.confirm(`Supprimer la note « ${note.title} » du journal de bord ?`)) return;
    setBusyId(note.id);
    try {
      await api(`/handover/${note.id}`, { method: 'DELETE' });
      toast.success('Note supprimée');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <NotebookPen className="h-5 w-5 text-accent-bright" /> Journal de bord
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Passations, incidents, informations et décisions de l’équipe, épinglés ou rattachés à un serveur.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouvelle note
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Journal interne">
        Notes visibles uniquement par les porteurs de handover.view. Épingler une note la place en tête de liste ;
        chaque création, modification ou suppression est auditée.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission handover.manage est requise pour rédiger, épingler, modifier ou
          supprimer une note.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<NotebookPen className="h-5 w-5" />}
            title="Journal indisponible"
            description="Impossible de charger le journal de bord pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Notes"
              value={String(totalNotes)}
              hint={`${notes.length} affichée(s) avec les filtres`}
              tone="neutral"
            />
            <StatCard
              label="Épinglées"
              value={String(stats?.pinned ?? 0)}
              hint="Sur tout le journal"
              tone="warning"
            />
            <StatCard
              label="Passations"
              value={String(stats?.byCategory.HANDOVER ?? 0)}
              hint={`${stats?.byCategory.INCIDENT ?? 0} incident(s)`}
              tone="info"
            />
            <StatCard
              label="Décisions"
              value={String(stats?.byCategory.DECISION ?? 0)}
              hint={`${stats?.byCategory.INFO ?? 0} information(s)`}
              tone="success"
            />
          </div>

          <Card>
            <CardHeader
              title="Notes de l’équipe"
              subtitle="Recherche et filtres appliqués côté serveur ; les notes épinglées restent en tête."
              action={
                <Badge tone="muted">
                  {notes.length}/{totalNotes} note(s)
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
                    placeholder="Rechercher une note, un auteur, un serveur…"
                    aria-label="Rechercher une note"
                    className="pl-8"
                  />
                </div>
                <Select
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value as CategoryFilter)}
                  aria-label="Filtrer par catégorie"
                  className="w-auto min-w-[170px]"
                >
                  <option value="all">Toutes les catégories</option>
                  {HANDOVER_CATEGORIES.map((category) => (
                    <option key={category.key} value={category.key}>
                      {category.label}
                    </option>
                  ))}
                </Select>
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

              {notes.length === 0 ? (
                <EmptyState
                  icon={<NotebookPen className="h-5 w-5" />}
                  title={filtersActive ? 'Aucune note correspondante' : 'Aucune note'}
                  description={
                    filtersActive
                      ? 'Aucune note ne correspond à ces filtres.'
                      : canManage
                        ? 'Rédigez la première note de passation ou d’incident pour l’équipe.'
                        : 'Aucune note n’a encore été publiée dans le journal de bord.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    {visibleNotes.map((note) => (
                      <HandoverNoteCard
                        key={note.id}
                        note={note}
                        canManage={canManage}
                        busy={busyId !== null}
                        onTogglePin={() => void togglePin(note)}
                        onEdit={() => startEdit(note)}
                        onDelete={() => void removeNote(note)}
                      />
                    ))}
                  </div>
                  {notes.length > visibleCount ? (
                    <div className="flex justify-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                      >
                        Afficher plus ({notes.length - visibleCount} restante(s))
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <HandoverNoteModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        servers={servers}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={() => setModalOpen(false)}
        onSubmit={() => void submitNote()}
      />
    </div>
  );
}
