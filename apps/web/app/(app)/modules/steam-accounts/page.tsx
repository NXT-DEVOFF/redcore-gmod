'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { Gamepad2, Loader2, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import {
  STEAM_ACCOUNT_NOTES_MAX,
  STEAM_ACCOUNT_QUERY_MAX,
  STEAM_ACCOUNT_STATUSES,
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
  const [editingAccount, setEditingAccount] = React.useState<SteamAccountView | null>(null);
  const [form, setForm] = React.useState<SteamAccountFormState>({ notes: '', status: 'ACTIVE' });
  const [saving, setSaving] = React.useState(false);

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

  const startEdit = (account: SteamAccountView) => {
    setEditingAccount(account);
    setForm(steamAccountToForm(account));
  };

  const closeModal = () => {
    setEditingAccount(null);
  };

  // Fermeture utilisateur bloquée pendant l'enregistrement ; la fermeture après
  // succès ou « aucune modification » passe directement par closeModal().
  const requestCloseModal = () => {
    if (saving) return;
    closeModal();
  };

  const trimmedNotes = form.notes.trim();
  const statusValid = STEAM_ACCOUNT_STATUSES.includes(form.status);
  const canSubmit =
    canManage &&
    editingAccount !== null &&
    trimmedNotes.length <= STEAM_ACCOUNT_NOTES_MAX &&
    statusValid;

  const submitAccount = async () => {
    if (!canManage || !canSubmit || !editingAccount || saving) return;
    setSaving(true);
    let saved = false;
    try {
      const payload: Record<string, unknown> = {};
      if (form.status !== editingAccount.status) payload.status = form.status;
      const nextNotes = trimmedNotes || null;
      if (nextNotes !== editingAccount.notes) payload.notes = nextNotes;
      if (Object.keys(payload).length === 0) {
        toast.info('Aucune modification');
        closeModal();
        return;
      }
      await api(`/steam-accounts/${editingAccount.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      toast.success('Compte Steam mis à jour');
      saved = true;
      closeModal();
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
    if (saved) await data.reload(true);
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
            Comptes Steam alimentés par les dossiers joueurs et la connexion Steam OpenID : statut administratif (espace joueur et récompenses uniquement, pas la connexion au serveur de jeu), notes internes, dernière connexion au portail et lien vers le dossier joueur suivi par les agents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" loading={data.loading} onClick={() => void data.reload(false)}>
            {!data.loading ? <RefreshCw className="h-3.5 w-3.5" /> : null} Actualiser
          </Button>
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <InlineNotice tone="info" title="Statut Suspendu ou Désactivé : espace joueur et récompenses bloqués, pas le serveur de jeu">
        Un compte apparaît automatiquement dès qu’un joueur est suivi par un agent ou se connecte pour la
        première fois à l’espace joueur (vérification Steam OpenID côté serveur). Le staff gère uniquement le
        statut et les notes internes : un compte Actif autorise l’espace joueur et l’envoi d’une récompense ;
        un compte Suspendu ou Désactivé bloque uniquement l’espace joueur et l’envoi d’une récompense. Le
        refus de récompense s’applique à tout compte non actif, même si le joueur n’a jamais ouvert son
        espace. Pour les joueurs qui ont déjà ouvert leur espace, les sessions actives sont révoquées
        immédiatement (toute nouvelle connexion est aussi refusée). Ce statut ne bloque pas la connexion au
        serveur de jeu : une sanction en jeu reste nécessaire pour agir sur un joueur. Chaque modification
        est auditée.
      </InlineNotice>

      {!canManage ? (
        <InlineNotice tone="info">
          Consultation uniquement : la permission steam-accounts.manage est requise pour modifier le statut ou les
          notes d’un compte Steam.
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
              hint="Espace joueur et récompenses autorisés"
              tone="success"
            />
            <StatCard
              label="Suspendus"
              value={String(stats?.suspended ?? 0)}
              hint="Espace joueur et récompenses bloqués, pas le serveur de jeu"
              tone="warning"
            />
            <StatCard
              label="Désactivés"
              value={String(stats?.disabled ?? 0)}
              hint="Espace joueur et récompenses bloqués, pas le serveur de jeu"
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
                      : 'Aucun compte joueur Steam n’a encore été enregistré : les comptes apparaissent automatiquement dès qu’un joueur est suivi par un agent ou se connecte à l’espace joueur avec Steam OpenID.'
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
                        onEdit={() => startEdit(account)}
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
        open={editingAccount !== null}
        account={editingAccount}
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
