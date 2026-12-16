'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { Gamepad2, Loader2, Plus, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import {
  STEAM_ACCOUNT_NAME_MAX,
  STEAM_ACCOUNT_NAME_MIN,
  STEAM_ACCOUNT_NOTES_MAX,
  STEAM_ACCOUNT_QUERY_MAX,
  STEAM_ACCOUNT_STATUSES,
  parseSteamAccountId,
  type SteamAccountScope,
  type SteamAccountsView,
  type SteamAccountView,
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
import { SteamAccountCard } from './steam-account-card';
import {
  EMPTY_STEAM_ACCOUNT_FORM,
  SteamAccountFormModal,
  steamAccountToForm,
  type SteamAccountFormState,
} from './steam-account-form-modal';

const PAGE_STEP = 30;
const SCOPE_TABS: Array<{ value: SteamAccountScope; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'active', label: 'Actifs' },
  { value: 'suspended', label: 'Suspendus' },
  { value: 'disabled', label: 'Désactivés' },
];

function SteamAccountsContent(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const canView = can('steam-accounts.view');
  const canManage = can('steam-accounts.manage');
  const searchParams = useSearchParams();
  const urlQuery = (searchParams.get('q') ?? '').trim().slice(0, STEAM_ACCOUNT_QUERY_MAX);

  const [query, setQuery] = React.useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = React.useState(urlQuery);
  const [scope, setScope] = React.useState<SteamAccountScope>('all');
  const [visibleCount, setVisibleCount] = React.useState(PAGE_STEP);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBaseline, setEditingBaseline] = React.useState<SteamAccountView | null>(null);
  const [form, setForm] = React.useState<SteamAccountFormState>(EMPTY_STEAM_ACCOUNT_FORM);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  // L'URL ?q= est la source de verite de la recherche appliquee : liens entrants
  // depuis le dossier joueur, precedent/suivant et lien du menu sans filtre.
  React.useEffect(() => {
    setQuery((current) => (current === urlQuery ? current : urlQuery));
    setDebouncedQuery((current) => (current === urlQuery ? current : urlQuery));
  }, [urlQuery]);

  React.useEffect(() => {
    const trimmed = debouncedQuery.trim();
    if (trimmed === urlQuery) return;
    const next = new URLSearchParams(window.location.search);
    if (trimmed) next.set('q', trimmed);
    else next.delete('q');
    const search = next.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`,
    );
  }, [debouncedQuery, urlQuery]);

  const params = new URLSearchParams();
  if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
  if (scope !== 'all') params.set('scope', scope);
  const queryString = params.toString();

  const data = useAsync<SteamAccountsView | null>(
    () =>
      canView
        ? api<SteamAccountsView>(`/steam-accounts${queryString ? `?${queryString}` : ''}`)
        : Promise.resolve(null),
    [canView, queryString],
  );

  React.useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [queryString]);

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
            description="Votre rôle ne dispose pas de la permission steam-accounts.view requise pour consulter les comptes joueurs Steam."
          />
        </Card>
      </div>
    );
  }

  const loading = data.loading && !data.data;
  const refreshing = data.loading && Boolean(data.data);
  const accounts = data.data?.accounts ?? [];
  const stats = data.data?.stats;
  const totalAccounts = stats?.total ?? accounts.length;
  const visibleAccounts = accounts.slice(0, visibleCount);
  const filtersActive = Boolean(debouncedQuery.trim()) || scope !== 'all';

  const startCreate = () => {
    setEditingId(null);
    setEditingBaseline(null);
    setForm(EMPTY_STEAM_ACCOUNT_FORM);
    setModalOpen(true);
  };

  const startEdit = (account: SteamAccountView) => {
    setEditingId(account.id);
    setEditingBaseline(account);
    setForm(steamAccountToForm(account));
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setEditingBaseline(null);
  };

  // Fermeture utilisateur bloquée pendant l'enregistrement ; la fermeture après
  // succès ou « aucune modification » passe directement par closeModal().
  const requestCloseModal = () => {
    if (saving) return;
    closeModal();
  };

  const trimmedSteamId = form.steamId.trim();
  const parsedSteamId = parseSteamAccountId(trimmedSteamId);
  const trimmedDisplayName = form.displayName.trim();
  const trimmedNotes = form.notes.trim();
  const statusValid = STEAM_ACCOUNT_STATUSES.includes(form.status);
  const steamIdValid = editingId !== null ? true : parsedSteamId !== null;

  const canSubmit =
    canManage &&
    steamIdValid &&
    trimmedDisplayName.length >= STEAM_ACCOUNT_NAME_MIN &&
    trimmedDisplayName.length <= STEAM_ACCOUNT_NAME_MAX &&
    trimmedNotes.length <= STEAM_ACCOUNT_NOTES_MAX &&
    statusValid;

  const submitAccount = async () => {
    if (!canManage || !canSubmit || saving) return;
    setSaving(true);
    let saved = false;
    try {
      let payload: Record<string, unknown>;
      if (editingId && editingBaseline) {
        payload = {};
        if (trimmedDisplayName !== editingBaseline.displayName) payload.displayName = trimmedDisplayName;
        const nextNotes = trimmedNotes || null;
        if (nextNotes !== editingBaseline.notes) payload.notes = nextNotes;
        if (form.status !== editingBaseline.status) payload.status = form.status;
        if (Object.keys(payload).length === 0) {
          toast.info('Aucune modification');
          closeModal();
          return;
        }
      } else {
        if (!parsedSteamId) return;
        payload = {
          steamId: parsedSteamId.steamId,
          displayName: trimmedDisplayName,
          notes: trimmedNotes || null,
        };
      }
      await api(editingId ? `/steam-accounts/${editingId}` : '/steam-accounts', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Compte Steam mis à jour' : 'Compte Steam créé');
      saved = true;
      closeModal();
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
    if (saved) await data.reload(true);
  };

  const removeAccount = async (account: SteamAccountView) => {
    if (!canManage || busyId !== null) return;
    if (
      !window.confirm(
        `Supprimer le compte Steam « ${account.displayName} » ? Le dossier joueur et les sanctions ne sont pas supprimés.`,
      )
    ) {
      return;
    }
    setBusyId(account.id);
    try {
      await api(`/steam-accounts/${account.id}`, { method: 'DELETE' });
      toast.success('Compte Steam supprimé');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const scopeCount = (value: SteamAccountScope): number => {
    if (!stats) return 0;
    if (value === 'active') return stats.active;
    if (value === 'suspended') return stats.suspended;
    if (value === 'disabled') return stats.disabled;
    return stats.total;
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Commandement</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Gamepad2 className="h-5 w-5 text-accent-bright" /> Comptes joueurs Steam
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Registre staff des comptes Steam : identifiants validés, statut administratif, notes, dernière connexion au portail et lien vers le dossier joueur suivi par les agents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" loading={data.loading} onClick={() => void data.reload(false)}>
            {!data.loading ? <RefreshCw className="h-3.5 w-3.5" /> : null} Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouveau compte
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Registre relié à l’espace joueur Steam OpenID">
        Le SteamID32 et l’URL de profil sont dérivés du SteamID64. La connexion à l’espace joueur utilise
        Steam OpenID (vérification côté serveur) : un compte Actif peut se connecter, un compte Suspendu ou
        Désactivé est bloqué et ses sessions joueur actives sont révoquées. Le statut ne bloque pas la
        connexion au serveur de jeu ; une sanction en jeu reste nécessaire pour une action sur un joueur.
        Chaque création, modification ou suppression est auditée.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission steam-accounts.manage est requise pour créer, modifier ou supprimer
          un compte Steam.
        </InlineNotice>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : !data.data ? (
        <Card>
          <EmptyState
            icon={<Gamepad2 className="h-5 w-5" />}
            title="Comptes Steam indisponibles"
            description="Impossible de charger les comptes joueurs Steam pour le moment."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Comptes Steam"
              value={String(stats?.total ?? 0)}
              hint={`${stats?.linked ?? 0} lié(s) à un dossier joueur`}
              tone="neutral"
            />
            <StatCard
              label="Actifs"
              value={String(stats?.active ?? 0)}
              hint="Comptes suivis actifs"
              tone="success"
            />
            <StatCard
              label="Suspendus"
              value={String(stats?.suspended ?? 0)}
              hint="Suivi administratif suspendu"
              tone="warning"
            />
            <StatCard
              label="Désactivés"
              value={String(stats?.disabled ?? 0)}
              hint="Comptes archivés"
              tone="neutral"
            />
          </div>

          <Card aria-busy={refreshing || undefined}>
            <CardHeader
              title="Comptes joueurs Steam"
              subtitle="Recherche et filtre appliqués côté serveur ; statistiques globales et actualisation silencieuse toutes les 30 s. Les comptes actifs sont classés en tête, puis par mise à jour."
              action={
                <div className="flex items-center gap-2">
                  {refreshing ? (
                    <span role="status" className="inline-flex items-center gap-1 text-[11px] text-faint">
                      <Loader2 className="h-3 w-3 animate-spin text-accent" /> Mise à jour…
                    </span>
                  ) : null}
                  <Badge tone="muted">
                    {filtersActive
                      ? `${accounts.length} résultat(s) sur ${totalAccounts}`
                      : `${accounts.length}/${totalAccounts} affiché(s)`}
                  </Badge>
                </div>
              }
            />
            <CardBody className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Rechercher un pseudo, un SteamID64, un SteamID32, un dossier ou une note…"
                  aria-label="Rechercher un compte joueur Steam"
                  maxLength={STEAM_ACCOUNT_QUERY_MAX}
                  className="pl-8"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filtrer par statut">
                {SCOPE_TABS.map((entry) => (
                  <Button
                    key={entry.value}
                    size="sm"
                    variant={scope === entry.value ? 'primary' : 'ghost'}
                    aria-pressed={scope === entry.value}
                    onClick={() => setScope(entry.value)}
                  >
                    {entry.label} ({scopeCount(entry.value)})
                  </Button>
                ))}
              </div>

              {accounts.length === 0 ? (
                <EmptyState
                  icon={<Gamepad2 className="h-5 w-5" />}
                  title={filtersActive ? 'Aucun compte Steam correspondant' : 'Aucun compte joueur Steam'}
                  description={
                    filtersActive
                      ? 'Aucun compte Steam ne correspond à ces filtres.'
                      : canManage
                        ? 'Ajoutez le premier compte joueur Steam pour tenir le registre.'
                        : 'Aucun compte joueur Steam n’a encore été enregistré.'
                  }
                />
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    {visibleAccounts.map((account) => (
                      <SteamAccountCard
                        key={account.id}
                        account={account}
                        canManage={canManage}
                        busy={busyId !== null}
                        onEdit={() => startEdit(account)}
                        onDelete={() => void removeAccount(account)}
                      />
                    ))}
                  </div>
                  {accounts.length > visibleCount ? (
                    <div className="flex justify-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setVisibleCount((count) => count + PAGE_STEP)}
                      >
                        Afficher plus ({accounts.length - visibleCount} restant(s))
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <SteamAccountFormModal
        open={modalOpen}
        editing={editingId !== null}
        form={form}
        saving={saving}
        canSubmit={canSubmit}
        onChange={setForm}
        onClose={requestCloseModal}
        onSubmit={() => void submitAccount()}
      />
    </div>
  );
}

export default function SteamAccountsPage(): React.ReactElement {
  return (
    <React.Suspense fallback={<LoadingBlock label="Chargement des comptes Steam…" />}>
      <SteamAccountsContent />
    </React.Suspense>
  );
}
