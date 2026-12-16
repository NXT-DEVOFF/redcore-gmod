'use client';

import * as React from 'react';
import {
  CalendarDays,
  Clock,
  ExternalLink,
  Gamepad2,
  LogIn,
  LogOut,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  playerSteamErrorMessage,
  type PlayerAppealView,
  type PlayerSanctionView,
  type PlayerSpaceView,
  type SteamAccountStatus,
} from '@redcore/shared';
import { PublicFooter, PublicHeader } from '@/components/public-chrome';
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
import { api, ApiError, apiUrl, errorMessage } from '@/lib/api';
import { formatDateTime, formatDuration } from '@/lib/format';

const LOGIN_HREF = apiUrl('/player-auth/steam/login?returnTo=%2Fcompte');

const STATUS_TONES: Record<SteamAccountStatus, 'success' | 'warning' | 'muted'> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  DISABLED: 'muted',
};

const APPEAL_TONES: Record<PlayerAppealView['status'], 'warning' | 'success' | 'danger'> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  REJECTED: 'danger',
};

interface PlayerViewState {
  loading: boolean;
  space: PlayerSpaceView | null;
  error: string | null;
  blockedMessage: string | null;
}

function sanctionBadge(sanction: PlayerSanctionView): {
  tone: 'danger' | 'muted' | 'neutral';
  label: string;
} {
  if (sanction.revokedAt) return { tone: 'muted', label: 'Levée' };
  if (sanction.active) return { tone: 'danger', label: 'Active' };
  return { tone: 'neutral', label: 'Expirée' };
}

export default function PlayerAccountView(): React.ReactElement {
  const [state, setState] = React.useState<PlayerViewState>({
    loading: true,
    space: null,
    error: null,
    blockedMessage: null,
  });
  const [queryError, setQueryError] = React.useState<string | null>(null);
  const [loggingOut, setLoggingOut] = React.useState(false);

  const load = React.useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: null }));
    try {
      const space = await api<PlayerSpaceView>('/player-auth/me');
      setState({ loading: false, space, error: null, blockedMessage: null });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        const blocked =
          caught.code === 'STEAM_ACCOUNT_SUSPENDED'
            ? 'account_suspended'
            : caught.code === 'STEAM_ACCOUNT_DISABLED'
              ? 'account_disabled'
              : null;
        setState({
          loading: false,
          space: null,
          error: null,
          blockedMessage: blocked ? playerSteamErrorMessage(blocked) : null,
        });
        return;
      }
      setState({
        loading: false,
        space: null,
        error: errorMessage(caught),
        blockedMessage: null,
      });
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('steam_error');
    setQueryError(playerSteamErrorMessage(code));
  }, []);

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api('/player-auth/logout', { method: 'POST' });
    } catch {
      // La redirection locale suffit : la session sera de toute façon rejetée si révoquée.
    } finally {
      setLoggingOut(false);
      window.location.assign('/compte');
    }
  };

  const space = state.space;

  return (
    <div className="min-h-screen bg-void">
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 pb-4 pt-10 sm:px-6 sm:pt-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-accent-bright">
              Espace joueur
            </p>
            <h1 className="mt-2 text-[30px] font-semibold leading-tight tracking-tight text-ink sm:text-[38px]">
              Votre compte,
              <span className="block text-accent-bright">vos sanctions, vos appels.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted">
              Connexion vérifiée par Steam OpenID. Vous consultez ici uniquement les données liées à
              votre compte Steam : aucun autre joueur, aucune note interne et aucune preuve de
              modération ne sont exposés.
            </p>
          </div>
          {space ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => void load()} loading={state.loading}>
                <RefreshCw className="h-3.5 w-3.5" /> Actualiser
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void logout()} loading={loggingOut}>
                <LogOut className="h-3.5 w-3.5" /> Se déconnecter
              </Button>
            </div>
          ) : null}
        </div>

        {state.loading && !space ? (
          <div className="mt-8">
            <LoadingBlock label="Vérification de votre session Steam…" />
          </div>
        ) : space ? (
          <div className="mt-8 space-y-6">
            <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
              <Card>
                <CardHeader
                  title="Compte Steam"
                  subtitle="Registre du réseau, relié à votre identité Steam vérifiée."
                  action={
                    <Badge tone={STATUS_TONES[space.account.status]} dot>
                      {space.account.statusLabel}
                    </Badge>
                  }
                />
                <CardBody className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="flex min-w-0 items-center gap-2 break-words text-[18px] font-semibold tracking-tight text-ink">
                      <Gamepad2 className="h-4 w-4 shrink-0 text-accent-bright" />
                      {space.account.displayName}
                    </h2>
                    <a
                      href={space.account.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-ink"
                    >
                      Profil Steam <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <dl className="grid gap-2 rounded-lg border border-line/70 bg-base/40 px-3 py-2.5 text-[11px] sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="text-faint">SteamID64</dt>
                      <dd className="truncate font-mono text-[12px] text-muted" title={space.account.steamId}>
                        {space.account.steamId}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-faint">SteamID32</dt>
                      <dd className="truncate font-mono text-[12px] text-muted">
                        {space.account.steamId32}
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11.5px] text-faint">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" /> Dernière connexion :{' '}
                      {formatDateTime(space.account.lastLoginAt)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" /> Compte enregistré le{' '}
                      {formatDateTime(space.account.createdAt)}
                    </span>
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Dossier de jeu"
                  subtitle="Données suivies par les agents du réseau."
                />
                <CardBody>
                  {space.gameProfile ? (
                    <div className="space-y-3">
                      <p className="flex items-center gap-2 text-[15px] font-medium text-ink">
                        <UserRound className="h-4 w-4 text-accent-bright" />
                        {space.gameProfile.name}
                      </p>
                      <dl className="grid grid-cols-2 gap-3 text-[11.5px]">
                        <div>
                          <dt className="text-faint">Temps de jeu suivi</dt>
                          <dd className="mt-0.5 font-medium text-ink">
                            {formatDuration(space.gameProfile.totalPlaytimeSec)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-faint">Dernière présence</dt>
                          <dd className="mt-0.5 font-medium text-ink">
                            {formatDateTime(space.gameProfile.lastSeenAt)}
                          </dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-faint">Première présence</dt>
                          <dd className="mt-0.5 font-medium text-ink">
                            {formatDateTime(space.gameProfile.firstSeenAt)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ) : (
                    <p className="text-[12px] leading-relaxed text-faint">
                      Aucun dossier de jeu n’est encore associé à ce compte Steam. Il apparaîtra ici
                      après votre première connexion suivie par un agent du réseau.
                    </p>
                  )}
                </CardBody>
              </Card>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Sanctions actives"
                value={String(space.stats.activeSanctions)}
                hint={`${space.stats.totalSanctions} sanction(s) au total`}
                tone={space.stats.activeSanctions > 0 ? 'warning' : 'success'}
                icon={<ShieldAlert className="h-3.5 w-3.5" />}
              />
              <StatCard
                label="Sanctions au total"
                value={String(space.stats.totalSanctions)}
                hint="Historique complet lié à ce compte"
                icon={<ShieldCheck className="h-3.5 w-3.5" />}
              />
              <StatCard
                label="Appels en attente"
                value={String(space.stats.pendingAppeals)}
                hint={`${space.stats.totalAppeals} appel(s) déposé(s)`}
                tone={space.stats.pendingAppeals > 0 ? 'info' : 'neutral'}
                icon={<Scale className="h-3.5 w-3.5" />}
              />
              <StatCard
                label="Appels déposés"
                value={String(space.stats.totalAppeals)}
                hint="Suivi de vos contestations"
                icon={<CalendarDays className="h-3.5 w-3.5" />}
              />
            </div>

            <Card id="sanctions">
              <CardHeader
                title="Mes sanctions"
                subtitle="Sanctions liées à votre SteamID64, actives ou passées. Les preuves et notes internes restent masquées."
                action={<Badge tone="muted">{space.sanctions.length} affichée(s)</Badge>}
              />
              <CardBody>
                {space.sanctions.length === 0 ? (
                  <EmptyState
                    icon={<ShieldCheck className="h-5 w-5" />}
                    title="Aucune sanction"
                    description="Aucune sanction n’est enregistrée pour votre compte Steam."
                  />
                ) : (
                  <div className="space-y-3">
                    {space.sanctions.map((sanction) => {
                      const badge = sanctionBadge(sanction);
                      return (
                        <article
                          key={sanction.id}
                          className="rounded-xl border border-line bg-base/30 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-[13.5px] font-semibold text-ink">
                                {sanction.typeLabel}
                              </h3>
                              <Badge tone="neutral">{sanction.scopeLabel}</Badge>
                              {sanction.serverName ? (
                                <span className="text-[11px] text-faint">{sanction.serverName}</span>
                              ) : null}
                            </div>
                            <Badge tone={badge.tone} dot>
                              {badge.label}
                            </Badge>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-muted">
                            {sanction.reason}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-faint">
                            <span>Émise le {formatDateTime(sanction.createdAt)}</span>
                            {sanction.revokedAt ? (
                              <span className="text-muted">
                                Levée le {formatDateTime(sanction.revokedAt)}
                                {sanction.revokedReason ? ` — ${sanction.revokedReason}` : ''}
                              </span>
                            ) : sanction.expiresAt ? (
                              <span>
                                {sanction.active ? 'Expire le' : 'Expirée le'}{' '}
                                {formatDateTime(sanction.expiresAt)}
                              </span>
                            ) : (
                              <span>Sans date d’expiration</span>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </CardBody>
            </Card>

            <Card id="appels">
              <CardHeader
                title="Mes appels"
                subtitle="Contestations déposées avec votre SteamID64 et réponses de l’équipe de modération."
                action={
                  <a
                    href="/portal#appels"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-muted transition-colors hover:border-line-strong hover:text-ink"
                  >
                    Déposer un appel
                  </a>
                }
              />
              <CardBody>
                {space.appeals.length === 0 ? (
                  <EmptyState
                    icon={<Scale className="h-5 w-5" />}
                    title="Aucun appel déposé"
                    description="Vous n’avez pas encore contesté de sanction. Le formulaire public du portail reste accessible à tout moment."
                  />
                ) : (
                  <div className="space-y-3">
                    {space.appeals.map((appeal) => (
                      <article
                        key={appeal.id}
                        className="rounded-xl border border-line bg-base/30 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <span className="text-[11px] text-faint">
                            Appel déposé le {formatDateTime(appeal.createdAt)}
                          </span>
                          <Badge tone={APPEAL_TONES[appeal.status]} dot>
                            {appeal.statusLabel}
                          </Badge>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-muted">
                          {appeal.message}
                        </p>
                        {appeal.sanction ? (
                          <p className="mt-2 text-[11px] text-faint">
                            Sanction liée :{' '}
                            <span className="font-medium text-muted">{appeal.sanction.typeLabel}</span>{' '}
                            — {appeal.sanction.reason}
                            {appeal.sanction.active ? ' (active)' : ''}
                          </p>
                        ) : (
                          <p className="mt-2 text-[11px] text-faint">Aucune sanction liée à cet appel.</p>
                        )}
                        {appeal.reviewNote ? (
                          <div className="mt-3 rounded-lg border border-line/70 bg-surface/60 px-3 py-2.5 text-[11.5px]">
                            <p className="font-medium text-ink">Réponse de l’équipe</p>
                            <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-muted">
                              {appeal.reviewNote}
                            </p>
                            {appeal.reviewedAt ? (
                              <p className="mt-1.5 text-[10.5px] text-faint">
                                Traitée le {formatDateTime(appeal.reviewedAt)}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </article>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          </div>
        ) : (
          <div className="mt-8 max-w-xl">
            <Card className="p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/40 bg-accent-soft text-accent-bright">
                  <Gamepad2 className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-[16px] font-semibold tracking-tight text-ink">
                    Se connecter avec Steam
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                    REDCORE vérifie votre identité via Steam OpenID puis ouvre une session dédiée à
                    l’espace joueur. Aucun mot de passe Steam ne transite par le réseau.
                  </p>
                </div>
              </div>

              {queryError || state.blockedMessage ? (
                <div className="mt-4">
                  <InlineNotice tone="danger">{queryError ?? state.blockedMessage}</InlineNotice>
                </div>
              ) : null}
              {state.error ? (
                <div className="mt-4 space-y-2">
                  <InlineNotice tone="danger">
                    Impossible de vérifier votre session : {state.error}
                  </InlineNotice>
                  <Button size="sm" variant="ghost" onClick={() => void load()}>
                    <RefreshCw className="h-3.5 w-3.5" /> Réessayer
                  </Button>
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <a
                  href={LOGIN_HREF}
                  className="inline-flex h-9.5 shrink-0 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[13.5px] font-medium text-white shadow-[0_8px_24px_-12px_var(--color-accent)] transition-colors hover:bg-accent-bright"
                >
                  <LogIn className="h-4 w-4" /> Se connecter avec Steam
                </a>
                <p className="text-[11px] leading-relaxed text-faint">
                  Vous serez redirigé vers Steam, puis ramené sur votre espace joueur.
                </p>
              </div>

              <p className="mt-5 border-t border-line/70 pt-4 text-[11px] leading-relaxed text-faint">
                Un compte Steam suspendu ou désactivé par l’équipe est bloqué à la connexion à cet
                espace joueur ; ce statut ne bloque pas la connexion au serveur de jeu. Vos sanctions
                et vos appels ne sont visibles que par vous et par le staff autorisé.
              </p>
            </Card>
          </div>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
