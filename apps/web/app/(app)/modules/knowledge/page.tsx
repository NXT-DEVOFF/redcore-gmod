'use client';

import * as React from 'react';
import { BookOpen, Plus, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_CATEGORY_KEYS,
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_CONTENT_MIN,
  KNOWLEDGE_STATUS_KEYS,
  KNOWLEDGE_TITLE_MAX,
  KNOWLEDGE_TITLE_MIN,
  type KnowledgeArticleView,
  type KnowledgeCategory,
  type KnowledgeView,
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
import { KnowledgeArticleCard } from './knowledge-card';
import {
  EMPTY_KNOWLEDGE_FORM,
  KnowledgeFormModal,
  type KnowledgeFormState,
} from './knowledge-form-modal';

type CategoryFilter = 'all' | KnowledgeCategory;
type StatusFilter = 'all' | 'published' | 'draft' | 'archived';
const PAGE_STEP = 30;
const STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'published', label: 'Publiés' },
  { value: 'draft', label: 'Brouillons' },
  { value: 'archived', label: 'Archivés' },
];
const STATUS_BY_TAB: Record<Exclude<StatusFilter, 'all'>, 'PUBLISHED' | 'DRAFT' | 'ARCHIVED'> = {
  published: 'PUBLISHED',
  draft: 'DRAFT',
  archived: 'ARCHIVED',
};

export default function KnowledgePage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('knowledge.view');
  const canManage = can('knowledge.manage');

  const [query, setQuery] = React.useState('');
  const [debouncedQuery, setDebouncedQuery] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<CategoryFilter>('all');
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_STEP);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = React.useState<KnowledgeArticleView | null>(null);
  const [form, setForm] = React.useState<KnowledgeFormState>(EMPTY_KNOWLEDGE_FORM);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const params = new URLSearchParams();
  if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
  if (categoryFilter !== 'all') params.set('category', categoryFilter);
  if (statusFilter !== 'all') params.set('status', STATUS_BY_TAB[statusFilter]);
  const queryString = params.toString();

  const data = useAsync<KnowledgeView | null>(
    () =>
      canView
        ? api<KnowledgeView>(`/knowledge${queryString ? `?${queryString}` : ''}`)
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
            description="Votre rôle ne dispose pas de la permission knowledge.view requise pour consulter la base de connaissances."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const articles = data.data?.articles ?? [];
  const stats = data.data?.stats;
  const totalArticles = stats?.total ?? articles.length;
  const visibleArticles = articles.slice(0, visibleCount);
  const filtersActive =
    Boolean(debouncedQuery.trim()) || categoryFilter !== 'all' || statusFilter !== 'all';

  const startCreate = () => {
    setEditingId(null);
    setEditingBaseline(null);
    setForm(EMPTY_KNOWLEDGE_FORM);
    setModalOpen(true);
  };

  const startEdit = (article: KnowledgeArticleView) => {
    setEditingId(article.id);
    setEditingBaseline(article);
    setForm({
      title: article.title,
      content: article.content,
      category: article.category,
      status: article.status,
      pinned: article.pinned,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setEditingBaseline(null);
  };

  const trimmedTitle = form.title.trim();
  const trimmedContent = form.content.trim();
  const categoryValid = KNOWLEDGE_CATEGORY_KEYS.includes(form.category);
  const statusValid = KNOWLEDGE_STATUS_KEYS.includes(form.status);
  const canSubmit =
    canManage &&
    trimmedTitle.length >= KNOWLEDGE_TITLE_MIN &&
    trimmedTitle.length <= KNOWLEDGE_TITLE_MAX &&
    trimmedContent.length >= KNOWLEDGE_CONTENT_MIN &&
    trimmedContent.length <= KNOWLEDGE_CONTENT_MAX &&
    categoryValid &&
    statusValid;

  const submitArticle = async () => {
    if (!canManage || !canSubmit) return;
    setSaving(true);
    try {
      let payload: Record<string, unknown>;
      if (editingId && editingBaseline) {
        payload = {};
        if (trimmedTitle !== editingBaseline.title) payload.title = trimmedTitle;
        if (trimmedContent !== editingBaseline.content) payload.content = trimmedContent;
        if (form.category !== editingBaseline.category) payload.category = form.category;
        if (form.status !== editingBaseline.status) payload.status = form.status;
        if (form.pinned !== editingBaseline.pinned) payload.pinned = form.pinned;
        if (Object.keys(payload).length === 0) {
          toast.info('Aucune modification');
          closeModal();
          return;
        }
      } else {
        payload = {
          title: trimmedTitle,
          content: trimmedContent,
          category: form.category,
          status: form.status,
          pinned: form.pinned,
        };
      }
      await api(editingId ? `/knowledge/${editingId}` : '/knowledge', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Article mis à jour' : 'Article créé');
      closeModal();
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (article: KnowledgeArticleView) => {
    if (!canManage || busyId !== null) return;
    setBusyId(article.id);
    try {
      await api(`/knowledge/${article.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned: !article.pinned }),
      });
      toast.success(article.pinned ? 'Article désépinglé' : 'Article épinglé');
      await data.reload(true);
    } catch (caught) {
      toast.error('Changement impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const removeArticle = async (article: KnowledgeArticleView) => {
    if (!canManage || busyId !== null) return;
    if (!window.confirm(`Supprimer l’article « ${article.title} » de la base de connaissances ?`)) return;
    setBusyId(article.id);
    try {
      await api(`/knowledge/${article.id}`, { method: 'DELETE' });
      toast.success('Article supprimé');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const statusCount = (value: StatusFilter): number => {
    if (!stats) return 0;
    if (value === 'published') return stats.published;
    if (value === 'draft') return stats.draft;
    if (value === 'archived') return stats.archived;
    return stats.total;
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <BookOpen className="h-5 w-5 text-accent-bright" /> Base de connaissances
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Procédures, règlement, tutoriels et FAQ internes de l’équipe : brouillons, publication, épinglage et recherche.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouvel article
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Base documentaire interne">
        {canManage
          ? 'Les articles publiés et archivés sont visibles par les porteurs de knowledge.view ; les brouillons sont réservés aux porteurs de knowledge.manage. Les articles épinglés restent en tête et chaque écriture est auditée.'
          : 'Les brouillons ne sont pas visibles avec votre rôle : seuls les articles publiés et archivés sont affichés. Les articles épinglés restent en tête.'}
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission knowledge.manage est requise pour rédiger, modifier ou supprimer un
          article.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="Base de connaissances indisponible"
            description="Impossible de charger les articles pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className={`grid gap-3 sm:grid-cols-2 ${canManage ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}>
            <StatCard
              label="Articles"
              value={String(stats?.total ?? 0)}
              hint={canManage ? 'Sur toute la base' : 'Articles visibles avec votre rôle'}
              tone="neutral"
            />
            <StatCard
              label="Publiés"
              value={String(stats?.published ?? 0)}
              hint="Validés pour l’équipe"
              tone="success"
            />
            {canManage ? (
              <StatCard
                label="Brouillons"
                value={String(stats?.draft ?? 0)}
                hint="Visibles par knowledge.manage"
                tone="warning"
              />
            ) : null}
            <StatCard
              label="Archivés"
              value={String(stats?.archived ?? 0)}
              hint="Conservés hors publication"
              tone="neutral"
            />
          </div>

          <Card>
            <CardHeader
              title="Articles"
              subtitle={
                canManage
                  ? 'Recherche et filtres appliqués côté serveur ; statistiques globales, brouillons compris. Les articles épinglés sont affichés en premier.'
                  : 'Recherche et filtres appliqués côté serveur ; statistiques des articles visibles avec votre rôle. Les brouillons sont masqués.'
              }
              action={
                <Badge tone="muted">
                  {filtersActive
                    ? `${articles.length} résultat(s) sur ${totalArticles}`
                    : `${articles.length}/${totalArticles} affiché(s)`}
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
                    placeholder="Rechercher un titre, un contenu, un auteur…"
                    aria-label="Rechercher un article"
                    maxLength={100}
                    className="pl-8"
                  />
                </div>
                <Select
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value as CategoryFilter)}
                  aria-label="Filtrer par catégorie"
                  className="w-auto min-w-[160px]"
                >
                  <option value="all">Toutes les catégories</option>
                  {KNOWLEDGE_CATEGORIES.map((category) => (
                    <option key={category.key} value={category.key}>
                      {category.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filtrer par statut">
                {STATUS_TABS.filter((entry) => canManage || entry.value !== 'draft').map((entry) => (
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

              {articles.length === 0 ? (
                <EmptyState
                  icon={<BookOpen className="h-5 w-5" />}
                  title={filtersActive ? 'Aucun article correspondant' : 'Aucun article'}
                  description={
                    filtersActive
                      ? 'Aucun article ne correspond à ces filtres.'
                      : canManage
                        ? 'Rédigez le premier article pour partager les procédures de l’équipe.'
                        : 'Aucun article n’a encore été rédigé dans la base de connaissances.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    {visibleArticles.map((article) => (
                      <KnowledgeArticleCard
                        key={article.id}
                        article={article}
                        canManage={canManage}
                        busy={busyId !== null}
                        onTogglePin={() => void togglePin(article)}
                        onEdit={() => startEdit(article)}
                        onDelete={() => void removeArticle(article)}
                      />
                    ))}
                  </div>
                  {articles.length > visibleCount ? (
                    <div className="flex justify-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                      >
                        Afficher plus ({articles.length - visibleCount} restant(s))
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <KnowledgeFormModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={closeModal}
        onSubmit={() => void submitArticle()}
      />
    </div>
  );
}
