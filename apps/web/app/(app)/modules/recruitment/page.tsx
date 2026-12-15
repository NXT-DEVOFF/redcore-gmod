'use client';

import * as React from 'react';
import { Plus, RefreshCw, Search, ShieldAlert, UserPlus } from 'lucide-react';
import {
  RECRUITMENT_CANDIDATE_NAME_MAX,
  RECRUITMENT_CANDIDATE_NAME_MIN,
  RECRUITMENT_CONTACT_MAX,
  RECRUITMENT_CONTACT_MIN,
  RECRUITMENT_MOTIVATION_MAX,
  RECRUITMENT_MOTIVATION_MIN,
  RECRUITMENT_NOTE_MAX,
  RECRUITMENT_POSITION_MAX,
  RECRUITMENT_POSITION_MIN,
  RECRUITMENT_STATUS_KEYS,
  type RecruitmentCandidateView,
  type RecruitmentStatus,
  type RecruitmentView,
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
import { RecruitmentCandidateCard } from './recruitment-card';
import {
  EMPTY_RECRUITMENT_FORM,
  RecruitmentFormModal,
  type RecruitmentFormState,
} from './recruitment-form-modal';

type StatusFilter = 'all' | 'new' | 'review' | 'interview' | 'accepted' | 'rejected';
const PAGE_STEP = 30;
const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Toutes' },
  { value: 'new', label: 'Nouvelles' },
  { value: 'review', label: 'En revue' },
  { value: 'interview', label: 'Entretien' },
  { value: 'accepted', label: 'Acceptées' },
  { value: 'rejected', label: 'Refusées' },
];
const STATUS_BY_TAB: Record<Exclude<StatusFilter, 'all'>, RecruitmentStatus> = {
  new: 'NEW',
  review: 'REVIEW',
  interview: 'INTERVIEW',
  accepted: 'ACCEPTED',
  rejected: 'REJECTED',
};

export default function RecruitmentPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('recruitment.view');
  const canManage = can('recruitment.manage');

  const [query, setQuery] = React.useState('');
  const [debouncedQuery, setDebouncedQuery] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_STEP);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = React.useState<RecruitmentCandidateView | null>(null);
  const [form, setForm] = React.useState<RecruitmentFormState>(EMPTY_RECRUITMENT_FORM);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const params = new URLSearchParams();
  if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
  if (statusFilter !== 'all') params.set('status', STATUS_BY_TAB[statusFilter]);
  const queryString = params.toString();

  const data = useAsync<RecruitmentView | null>(
    () =>
      canView
        ? api<RecruitmentView>(`/recruitment${queryString ? `?${queryString}` : ''}`)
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
            description="Votre rôle ne dispose pas de la permission recruitment.view requise pour consulter les recrutements."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const candidates = data.data?.candidates ?? [];
  const stats = data.data?.stats;
  const totalCandidates = stats?.total ?? candidates.length;
  const pendingCount = (stats?.new ?? 0) + (stats?.review ?? 0) + (stats?.interview ?? 0);
  const visibleCandidates = candidates.slice(0, visibleCount);
  const filtersActive = Boolean(debouncedQuery.trim()) || statusFilter !== 'all';

  const startCreate = () => {
    setEditingId(null);
    setEditingBaseline(null);
    setForm(EMPTY_RECRUITMENT_FORM);
    setModalOpen(true);
  };

  const startEdit = (candidate: RecruitmentCandidateView) => {
    setEditingId(candidate.id);
    setEditingBaseline(candidate);
    setForm({
      candidateName: candidate.candidateName,
      position: candidate.position,
      contact: candidate.contact,
      motivation: candidate.motivation,
      internalNote: candidate.internalNote ?? '',
      status: candidate.status,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setEditingBaseline(null);
  };

  const trimmedName = form.candidateName.trim();
  const trimmedPosition = form.position.trim();
  const trimmedContact = form.contact.trim();
  const trimmedMotivation = form.motivation.trim();
  const trimmedNote = form.internalNote.trim();
  const statusValid = RECRUITMENT_STATUS_KEYS.includes(form.status);
  const canSubmit =
    canManage &&
    trimmedName.length >= RECRUITMENT_CANDIDATE_NAME_MIN &&
    trimmedName.length <= RECRUITMENT_CANDIDATE_NAME_MAX &&
    trimmedPosition.length >= RECRUITMENT_POSITION_MIN &&
    trimmedPosition.length <= RECRUITMENT_POSITION_MAX &&
    trimmedContact.length >= RECRUITMENT_CONTACT_MIN &&
    trimmedContact.length <= RECRUITMENT_CONTACT_MAX &&
    trimmedMotivation.length >= RECRUITMENT_MOTIVATION_MIN &&
    trimmedMotivation.length <= RECRUITMENT_MOTIVATION_MAX &&
    trimmedNote.length <= RECRUITMENT_NOTE_MAX &&
    statusValid;

  const submitCandidate = async () => {
    if (!canManage || !canSubmit) return;
    setSaving(true);
    try {
      let payload: Record<string, unknown>;
      if (editingId && editingBaseline) {
        payload = {};
        if (trimmedName !== editingBaseline.candidateName) payload.candidateName = trimmedName;
        if (trimmedPosition !== editingBaseline.position) payload.position = trimmedPosition;
        if (trimmedContact !== editingBaseline.contact) payload.contact = trimmedContact;
        if (trimmedMotivation !== editingBaseline.motivation) payload.motivation = trimmedMotivation;
        if (trimmedNote !== (editingBaseline.internalNote ?? '')) {
          payload.internalNote = trimmedNote || null;
        }
        if (form.status !== editingBaseline.status) payload.status = form.status;
        if (Object.keys(payload).length === 0) {
          toast.info('Aucune modification');
          closeModal();
          return;
        }
      } else {
        payload = {
          candidateName: trimmedName,
          position: trimmedPosition,
          contact: trimmedContact,
          motivation: trimmedMotivation,
          internalNote: trimmedNote || null,
        };
      }
      await api(editingId ? `/recruitment/${editingId}` : '/recruitment', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Candidature mise à jour' : 'Candidature ajoutée');
      closeModal();
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const removeCandidate = async (candidate: RecruitmentCandidateView) => {
    if (!canManage || busyId !== null) return;
    if (!window.confirm(`Supprimer la candidature de « ${candidate.candidateName} » ?`)) return;
    setBusyId(candidate.id);
    try {
      await api(`/recruitment/${candidate.id}`, { method: 'DELETE' });
      toast.success('Candidature supprimée');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const statusCount = (value: StatusFilter): number => {
    if (!stats) return 0;
    if (value === 'all') return stats.total;
    return stats[value];
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <UserPlus className="h-5 w-5 text-accent-bright" /> Recrutements
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Suivi interne des candidatures staff : poste visé, contact, motivation, note interne et étapes jusqu’à la décision.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouvelle candidature
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Suivi interne des candidatures">
        Visible uniquement par les porteurs de recruitment.view. Les candidatures passent de Nouvelle à En revue,
        Entretien puis Accepté ou Refusé ; chaque création, modification ou suppression est auditée.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission recruitment.manage est requise pour ajouter, modifier ou supprimer
          une candidature.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<UserPlus className="h-5 w-5" />}
            title="Recrutements indisponibles"
            description="Impossible de charger les candidatures pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Candidatures"
              value={String(stats?.total ?? 0)}
              hint="Sur tout le suivi"
              tone="neutral"
            />
            <StatCard
              label="À traiter"
              value={String(pendingCount)}
              hint="Nouvelles, en revue ou en entretien"
              tone="info"
            />
            <StatCard
              label="Acceptées"
              value={String(stats?.accepted ?? 0)}
              hint="Candidatures retenues"
              tone="success"
            />
            <StatCard
              label="Refusées"
              value={String(stats?.rejected ?? 0)}
              hint="Candidatures écartées"
              tone="danger"
            />
          </div>

          <Card>
            <CardHeader
              title="Candidatures"
              subtitle="Recherche et filtres appliqués côté serveur ; statistiques globales. Les candidatures mises à jour récemment sont affichées en premier."
              action={
                <Badge tone="muted">
                  {filtersActive
                    ? `${candidates.length} résultat(s) sur ${totalCandidates}`
                    : `${candidates.length}/${totalCandidates} affiché(s)`}
                </Badge>
              }
            />
            <CardBody className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Rechercher un candidat, un poste ou un contact…"
                  aria-label="Rechercher une candidature"
                  maxLength={100}
                  className="pl-8"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filtrer par statut">
                {STATUS_TABS.map((entry) => (
                  <Button
                    key={entry.value}
                    size="sm"
                    variant={statusFilter === entry.value ? 'primary' : 'ghost'}
                    role="tab"
                    aria-selected={statusFilter === entry.value}
                    onClick={() => setStatusFilter(entry.value)}
                  >
                    {entry.label} ({statusCount(entry.value)})
                  </Button>
                ))}
              </div>

              {candidates.length === 0 ? (
                <EmptyState
                  icon={<UserPlus className="h-5 w-5" />}
                  title={filtersActive ? 'Aucune candidature correspondante' : 'Aucune candidature'}
                  description={
                    filtersActive
                      ? 'Aucune candidature ne correspond à ces filtres.'
                      : canManage
                        ? 'Ajoutez la première candidature pour lancer le suivi des recrutements.'
                        : 'Aucune candidature n’a encore été enregistrée.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    {visibleCandidates.map((candidate) => (
                      <RecruitmentCandidateCard
                        key={candidate.id}
                        candidate={candidate}
                        canManage={canManage}
                        busy={busyId !== null}
                        onEdit={() => startEdit(candidate)}
                        onDelete={() => void removeCandidate(candidate)}
                      />
                    ))}
                  </div>
                  {candidates.length > visibleCount ? (
                    <div className="flex justify-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                      >
                        Afficher plus ({candidates.length - visibleCount} restant(s))
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <RecruitmentFormModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={closeModal}
        onSubmit={() => void submitCandidate()}
      />
    </div>
  );
}
