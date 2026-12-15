'use client';

import * as React from 'react';
import Link from 'next/link';
import { ExternalLink, Globe, Pencil, Pin, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  PORTAL_POST_CONTENT_MAX,
  PORTAL_POST_EXCERPT_MAX,
  PORTAL_POST_TITLE_MAX,
} from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Modal,
  Select,
  StatCard,
  Switch,
  Textarea,
} from '@/components/ui';

interface PortalPost {
  id: string;
  title: string;
  excerpt: string | null;
  content: string;
  status: 'DRAFT' | 'PUBLISHED';
  pinned: boolean;
  authorLabel: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PortalPostsData {
  posts: PortalPost[];
  stats: { total: number; published: number; drafts: number };
}

const EMPTY_FORM = {
  title: '',
  excerpt: '',
  content: '',
  pinned: false,
  status: 'DRAFT' as 'DRAFT' | 'PUBLISHED',
};

type FormState = typeof EMPTY_FORM;

export default function PortalAdminPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('portal.manage');
  const data = useAsync<PortalPostsData>(() => api('/portal/posts'), []);
  const [open, setOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = React.useState(false);

  const startCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setOpen(true);
  };

  const startEdit = (post: PortalPost) => {
    setEditingId(post.id);
    setForm({
      title: post.title,
      excerpt: post.excerpt ?? '',
      content: post.content,
      pinned: post.pinned,
      status: post.status,
    });
    setOpen(true);
  };

  const submit = async () => {
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        excerpt: form.excerpt.trim(),
        content: form.content.trim(),
        pinned: form.pinned,
        status: form.status,
      };
      await api(editingId ? `/portal/posts/${editingId}` : '/portal/posts', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Actualité mise à jour' : 'Actualité créée');
      setOpen(false);
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (post: PortalPost) => {
    try {
      await api(`/portal/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: post.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED' }),
      });
      toast.success(post.status === 'PUBLISHED' ? 'Actualité dépubliée' : 'Actualité publiée');
      await data.reload(true);
    } catch (caught) {
      toast.error('Changement impossible', errorMessage(caught));
    }
  };

  const remove = async (post: PortalPost) => {
    if (!window.confirm(`Supprimer l’actualité « ${post.title} » ?`)) return;
    try {
      await api(`/portal/posts/${post.id}`, { method: 'DELETE' });
      toast.success('Actualité supprimée');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    }
  };

  const canSubmit = form.title.trim().length >= 3 && form.content.trim().length > 0;

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Globe className="h-5 w-5 text-accent-bright" /> Portail joueur
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Actualités publiques et état réel des serveurs de production sur la page <code>/portal</code>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          <Link
            href="/portal"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium text-muted transition-colors hover:bg-raised hover:text-ink"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Voir le portail
          </Link>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouvelle actualité
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Actualités" value={String(data.data?.stats.total ?? '—')} />
        <StatCard label="Publiées" value={String(data.data?.stats.published ?? '—')} tone="success" />
        <StatCard label="Brouillons" value={String(data.data?.stats.drafts ?? '—')} tone="neutral" />
      </div>

      <Card>
        <CardHeader
          title="Actualités"
          subtitle="Seules les actualités publiées sont visibles sur le portail public."
        />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (data.data?.posts ?? []).length === 0 ? (
          <EmptyState
            icon={<Globe className="h-5 w-5" />}
            title="Aucune actualité"
            description="Rédigez une annonce pour tenir les joueurs informés des mises à jour et des événements du réseau."
          />
        ) : (
          <div className="space-y-2 p-3">
            {(data.data?.posts ?? []).map((post) => (
              <article key={post.id} className="rounded-lg border border-line bg-base/30 p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[12.5px] font-medium text-ink">{post.title}</p>
                      <Badge tone={post.status === 'PUBLISHED' ? 'success' : 'muted'}>
                        {post.status === 'PUBLISHED' ? 'Publiée' : 'Brouillon'}
                      </Badge>
                      {post.pinned ? (
                        <Badge tone="accent">
                          <Pin className="h-3 w-3" /> Épinglée
                        </Badge>
                      ) : null}
                    </div>
                    {post.excerpt ? (
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-faint">{post.excerpt}</p>
                    ) : null}
                  </div>
                  {canManage ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant={post.status === 'PUBLISHED' ? 'ghost' : 'primary'} onClick={() => void toggleStatus(post)}>
                        {post.status === 'PUBLISHED' ? 'Dépublier' : 'Publier'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => startEdit(post)}>
                        <Pencil className="h-3 w-3" /> Modifier
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void remove(post)}>
                        <Trash2 className="h-3 w-3" /> Supprimer
                      </Button>
                    </div>
                  ) : null}
                </div>
                <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-[11.5px] leading-relaxed text-muted">
                  {post.content}
                </p>
                <p className="mt-2 text-[10.5px] text-faint">
                  {post.authorLabel} · créée {formatRelative(post.createdAt)}
                  {post.status === 'PUBLISHED' && post.publishedAt
                    ? ` · publiée le ${formatDateTime(post.publishedAt)}`
                    : ''}
                </p>
              </article>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editingId ? 'Modifier l’actualité' : 'Nouvelle actualité'}
        description="Les brouillons restent internes jusqu’à leur publication."
        wide
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={() => void submit()}>
              {editingId ? 'Enregistrer' : 'Créer'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Titre" required>
            <Input
              value={form.title}
              maxLength={PORTAL_POST_TITLE_MAX}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="Mise à jour du serveur DarkRP"
            />
          </Field>
          <Field label="Résumé" hint="Affiché sur le portail avant le contenu. Facultatif (400 caractères max).">
            <Input
              value={form.excerpt}
              maxLength={PORTAL_POST_EXCERPT_MAX}
              onChange={(event) => setForm({ ...form, excerpt: event.target.value })}
            />
          </Field>
          <Field label="Contenu" required hint="Texte brut : les retours à la ligne sont conservés, le HTML n’est pas interprété.">
            <Textarea
              value={form.content}
              maxLength={PORTAL_POST_CONTENT_MAX}
              className="min-h-48"
              onChange={(event) => setForm({ ...form, content: event.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Statut">
              <Select
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value as FormState['status'] })}
              >
                <option value="DRAFT">Brouillon</option>
                <option value="PUBLISHED">Publiée</option>
              </Select>
            </Field>
            <div className="flex items-center rounded-lg border border-line bg-base/30 px-3 py-2">
              <Switch
                checked={form.pinned}
                onChange={(pinned) => setForm({ ...form, pinned })}
                label="Épinglée"
                description="Placée en tête du portail."
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
