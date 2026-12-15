'use client';

import * as React from 'react';
import { Plus, RefreshCw, ShieldAlert, Vote } from 'lucide-react';
import {
  POLL_DESCRIPTION_MAX,
  POLL_OPTION_MAX,
  POLL_OPTION_MIN,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_QUESTION_MAX,
  POLL_QUESTION_MIN,
  type PollView,
  type PollsView,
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
  StatCard,
} from '@/components/ui';
import { PollCard } from './poll-card';
import {
  EMPTY_POLL_FORM,
  PollFormModal,
  pollToForm,
  toDateTimeLocal,
  type PollFormState,
} from './poll-form-modal';

type StatusFilter = 'all' | 'open' | 'closed';

const FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'open', label: 'Ouverts' },
  { value: 'closed', label: 'Fermés' },
];

export default function PollsPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('polls.view');
  const canVote = can('polls.vote');
  const canManage = can('polls.manage');

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = React.useState<PollView | null>(null);
  const [form, setForm] = React.useState<PollFormState>(EMPTY_POLL_FORM);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const data = useAsync<PollsView | null>(
    () => (canView ? api<PollsView>('/polls') : Promise.resolve(null)),
    [canView],
  );

  if (user && !canView) {
    return (
      <div className="mx-auto max-w-[1500px]">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Accès refusé"
            description="Votre rôle ne dispose pas de la permission polls.view requise pour consulter les sondages."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const polls = data.data?.polls ?? [];
  const stats = data.data?.stats;
  const filteredPolls = polls.filter((poll) =>
    statusFilter === 'all' ? true : statusFilter === 'open' ? poll.isOpen : !poll.isOpen,
  );
  const filterCount = (value: StatusFilter): number =>
    value === 'all' ? (stats?.total ?? 0) : value === 'open' ? (stats?.open ?? 0) : (stats?.closed ?? 0);

  const startCreate = () => {
    setEditingId(null);
    setEditingBaseline(null);
    setForm(EMPTY_POLL_FORM);
    setModalOpen(true);
  };

  const startEdit = (poll: PollView) => {
    setEditingId(poll.id);
    setEditingBaseline(poll);
    setForm(pollToForm(poll));
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setEditingBaseline(null);
  };

  const trimmedQuestion = form.question.trim();
  const trimmedDescription = form.description.trim();
  const trimmedOptions = form.options.map((option) => option.trim());
  const optionsValid =
    editingId !== null ||
    (trimmedOptions.length >= POLL_OPTIONS_MIN &&
      trimmedOptions.length <= POLL_OPTIONS_MAX &&
      trimmedOptions.every(
        (option) => option.length >= POLL_OPTION_MIN && option.length <= POLL_OPTION_MAX,
      ) &&
      new Set(trimmedOptions.map((option) => option.toLowerCase())).size === trimmedOptions.length);
  const closesAtTime = form.closesAt ? new Date(form.closesAt).getTime() : null;
  // En edition, une date inchangee n'est ni renvoyee ni revalidee : un sondage
  // expire reste modifiable et les secondes de la date d'origine sont conservees.
  const baselineClosesAt = editingBaseline ? toDateTimeLocal(editingBaseline.closesAt) : '';
  const closesAtDirty = editingId === null || form.closesAt !== baselineClosesAt;
  const closesAtValid =
    !closesAtDirty ||
    form.closesAt === '' ||
    (closesAtTime !== null && Number.isFinite(closesAtTime) && closesAtTime > Date.now());
  const canSubmit =
    canManage &&
    trimmedQuestion.length >= POLL_QUESTION_MIN &&
    trimmedQuestion.length <= POLL_QUESTION_MAX &&
    trimmedDescription.length <= POLL_DESCRIPTION_MAX &&
    optionsValid &&
    closesAtValid;

  const submitPoll = async () => {
    if (!canManage || !canSubmit) return;
    setSaving(true);
    try {
      let payload: Record<string, unknown>;
      if (editingId && editingBaseline) {
        // N'envoyer que les champs reellement modifies : un PATCH partiel ne
        // touche ni a la date de cloture ni au statut d'origine.
        payload = {};
        if (trimmedQuestion !== editingBaseline.question) payload.question = trimmedQuestion;
        const nextDescription = trimmedDescription || null;
        if (nextDescription !== editingBaseline.description) payload.description = nextDescription;
        if (form.status !== editingBaseline.status) payload.status = form.status;
        if (closesAtDirty) {
          payload.closesAt = closesAtTime !== null ? new Date(closesAtTime).toISOString() : null;
        }
        if (Object.keys(payload).length === 0) {
          toast.info('Aucune modification');
          closeModal();
          return;
        }
      } else {
        payload = {
          question: trimmedQuestion,
          description: trimmedDescription || null,
          closesAt: closesAtTime !== null ? new Date(closesAtTime).toISOString() : null,
          options: trimmedOptions,
        };
      }
      await api(editingId ? `/polls/${editingId}` : '/polls', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Sondage mis à jour' : 'Sondage publié');
      closeModal();
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const vote = async (poll: PollView, optionId: string) => {
    if (!canVote || busyId !== null) return;
    const option = poll.options.find((item) => item.id === optionId);
    const confirmed = window.confirm(
      `Confirmer votre vote « ${option?.label ?? ''} » pour « ${poll.question} » ? Ce vote est définitif et ne pourra pas être modifié.`,
    );
    if (!confirmed) return;
    setBusyId(poll.id);
    try {
      await api(`/polls/${poll.id}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      toast.success('Vote enregistré');
      await data.reload(true);
    } catch (caught) {
      toast.error('Vote impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const toggleStatus = async (poll: PollView) => {
    if (!canManage || busyId !== null) return;
    const reopen = !poll.isOpen;
    setBusyId(poll.id);
    try {
      // Le serveur efface lui-meme une date de cloture passee lors d'une reouverture.
      await api(`/polls/${poll.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: reopen ? 'OPEN' : 'CLOSED' }),
      });
      toast.success(reopen ? 'Sondage rouvert' : 'Sondage clôturé');
      await data.reload(true);
    } catch (caught) {
      toast.error('Changement impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const removePoll = async (poll: PollView) => {
    if (!canManage || busyId !== null) return;
    if (!window.confirm(`Supprimer le sondage « ${poll.question} » et tous ses votes ?`)) return;
    setBusyId(poll.id);
    try {
      await api(`/polls/${poll.id}`, { method: 'DELETE' });
      toast.success('Sondage supprimé');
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
            <Vote className="h-5 w-5 text-accent-bright" /> Sondages
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Questions posées à l’équipe : vote unique par compte, clôture manuelle ou datée et résultats en direct.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouveau sondage
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Sondages internes">
        Visibles uniquement par les porteurs de polls.view. Un seul vote par compte et par sondage ; chaque création,
        modification, clôture, vote et suppression est audité.
      </InlineNotice>

      {!canVote ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission polls.vote est requise pour voter.
        </InlineNotice>
      ) : null}
      {!canManage ? (
        <InlineNotice tone="info">
          Gestion réservée : la permission polls.manage est requise pour créer, modifier, clôturer ou supprimer un
          sondage.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<Vote className="h-5 w-5" />}
            title="Sondages indisponibles"
            description="Impossible de charger les sondages pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard
              label="Sondages"
              value={String(stats?.total ?? 0)}
              hint={`${stats?.open ?? 0} ouvert(s) · ${stats?.closed ?? 0} fermé(s)`}
              tone="neutral"
            />
            <StatCard
              label="Ouverts"
              value={String(stats?.open ?? 0)}
              hint="Votes encore possibles"
              tone="success"
            />
            <StatCard
              label="Votes exprimés"
              value={String(stats?.votes ?? 0)}
              hint="Tous sondages confondus"
              tone="info"
            />
          </div>

          <Card>
            <CardHeader
              title="Sondages de l’équipe"
              subtitle="Un seul vote par compte ; les résultats restent visibles après clôture."
              action={
                <Badge tone="muted">
                  {filteredPolls.length}/{polls.length} sondage(s)
                </Badge>
              }
            />
            <CardBody className="space-y-3">
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filtrer les sondages">
                {FILTERS.map((filter) => (
                  <Button
                    key={filter.value}
                    size="sm"
                    variant={statusFilter === filter.value ? 'primary' : 'ghost'}
                    role="tab"
                    aria-selected={statusFilter === filter.value}
                    onClick={() => setStatusFilter(filter.value)}
                  >
                    {filter.label} ({filterCount(filter.value)})
                  </Button>
                ))}
              </div>

              {filteredPolls.length === 0 ? (
                <EmptyState
                  icon={<Vote className="h-5 w-5" />}
                  title={statusFilter === 'all' ? 'Aucun sondage' : 'Aucun sondage dans ce filtre'}
                  description={
                    statusFilter === 'all'
                      ? canManage
                        ? 'Publiez le premier sondage pour consulter l’équipe.'
                        : 'Aucun sondage n’a encore été publié.'
                      : 'Changez de filtre pour voir les autres sondages.'
                  }
                />
              ) : (
                <div className="grid gap-3 xl:grid-cols-2">
                  {filteredPolls.map((poll) => (
                    <PollCard
                      key={poll.id}
                      poll={poll}
                      canVote={canVote}
                      canManage={canManage}
                      busy={busyId !== null}
                      onVote={(optionId) => void vote(poll, optionId)}
                      onToggleStatus={() => void toggleStatus(poll)}
                      onEdit={() => startEdit(poll)}
                      onDelete={() => void removePoll(poll)}
                    />
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <PollFormModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={closeModal}
        onSubmit={() => void submitPoll()}
      />
    </div>
  );
}
