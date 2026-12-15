'use client';

import * as React from 'react';
import { Gift, Pencil, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import {
  REWARD_AMOUNT_MAX,
  REWARD_AMOUNT_MIN,
  REWARD_DESCRIPTION_MAX,
  REWARD_NAME_MAX,
  REWARD_REASON_MAX,
} from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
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

interface RewardItem {
  id: string;
  name: string;
  description: string | null;
  amount: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

interface RewardGrantItem {
  id: string;
  rewardId: string | null;
  rewardName: string;
  amount: number;
  steamId: string;
  playerName: string;
  serverId: string | null;
  serverName: string | null;
  reason: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
  error: string | null;
  grantedByLabel: string;
  createdAt: string;
  completedAt: string | null;
}

interface OnlinePlayer {
  steamId: string;
  name: string;
  serverId: string;
  serverName: string;
}

interface RewardsData {
  rewards: RewardItem[];
  grants: RewardGrantItem[];
  onlinePlayers: OnlinePlayer[];
  stats: {
    rewards: number;
    enabledRewards: number;
    grants: number;
    pending: number;
    completed: number;
    failed: number;
    completedAmount: number;
  };
}

const EMPTY_CATALOG_FORM = { name: '', description: '', amount: '', enabled: true };

const playerKeyOf = (player: OnlinePlayer): string => `${player.serverId}:${player.steamId}`;

const STATUS_META: Record<RewardGrantItem['status'], { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  PENDING: { label: 'En attente', tone: 'warning' },
  COMPLETED: { label: 'Versée', tone: 'success' },
  FAILED: { label: 'Échec', tone: 'danger' },
};

export default function RewardsPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('rewards.manage');
  const data = useAsync<RewardsData>(() => api('/rewards'), []);
  const rewards = data.data?.rewards ?? [];
  const grants = data.data?.grants ?? [];
  const onlinePlayers = data.data?.onlinePlayers ?? [];
  const enabledRewards = rewards.filter((reward) => reward.enabled);

  const [catalogOpen, setCatalogOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [catalogForm, setCatalogForm] = React.useState(EMPTY_CATALOG_FORM);
  const [catalogSaving, setCatalogSaving] = React.useState(false);

  const [grantOpen, setGrantOpen] = React.useState(false);
  const [grantForm, setGrantForm] = React.useState({ rewardId: '', playerKey: '', reason: '' });
  const [grantSaving, setGrantSaving] = React.useState(false);

  const startCreateReward = () => {
    setEditingId(null);
    setCatalogForm(EMPTY_CATALOG_FORM);
    setCatalogOpen(true);
  };

  const startEditReward = (reward: RewardItem) => {
    setEditingId(reward.id);
    setCatalogForm({
      name: reward.name,
      description: reward.description ?? '',
      amount: String(reward.amount),
      enabled: reward.enabled,
    });
    setCatalogOpen(true);
  };

  const rawAmount = catalogForm.amount.trim();
  const parsedAmount = /^\d+$/.test(rawAmount) ? Number(rawAmount) : Number.NaN;
  const amountValid =
    Number.isInteger(parsedAmount) && parsedAmount >= REWARD_AMOUNT_MIN && parsedAmount <= REWARD_AMOUNT_MAX;
  const canSubmitCatalog = catalogForm.name.trim().length >= 2 && amountValid;

  const submitCatalog = async () => {
    if (!canSubmitCatalog) return;
    setCatalogSaving(true);
    try {
      const payload = {
        name: catalogForm.name.trim(),
        description: catalogForm.description.trim(),
        amount: parsedAmount,
        enabled: catalogForm.enabled,
      };
      await api(editingId ? `/rewards/catalog/${editingId}` : '/rewards/catalog', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Prime mise à jour' : 'Prime ajoutée au catalogue');
      setCatalogOpen(false);
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setCatalogSaving(false);
    }
  };

  const toggleEnabled = async (reward: RewardItem) => {
    try {
      await api(`/rewards/catalog/${reward.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !reward.enabled }),
      });
      toast.success(reward.enabled ? 'Prime désactivée' : 'Prime activée');
      await data.reload(true);
    } catch (caught) {
      toast.error('Changement impossible', errorMessage(caught));
    }
  };

  const removeReward = async (reward: RewardItem) => {
    if (!window.confirm(`Supprimer la prime « ${reward.name} » du catalogue ? L’historique des attributions est conservé.`)) {
      return;
    }
    try {
      await api(`/rewards/catalog/${reward.id}`, { method: 'DELETE' });
      toast.success('Prime supprimée');
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    }
  };

  const startGrant = () => {
    void data.reload(true);
    setGrantForm({
      rewardId: enabledRewards[0]?.id ?? '',
      playerKey: onlinePlayers[0] ? playerKeyOf(onlinePlayers[0]) : '',
      reason: '',
    });
    setGrantOpen(true);
  };

  const selectedPlayer = onlinePlayers.find((player) => playerKeyOf(player) === grantForm.playerKey) ?? null;
  const canSubmitGrant =
    Boolean(grantForm.rewardId) &&
    Boolean(selectedPlayer) &&
    grantForm.reason.trim().length >= 3;

  const submitGrant = async () => {
    if (!selectedPlayer || !canSubmitGrant) return;
    setGrantSaving(true);
    try {
      await api('/rewards/grants', {
        method: 'POST',
        body: JSON.stringify({
          rewardId: grantForm.rewardId,
          steamId: selectedPlayer.steamId,
          serverId: selectedPlayer.serverId,
          reason: grantForm.reason.trim(),
        }),
      });
      toast.success('Récompense transmise à l’agent', 'Le statut passera à « Versée » ou « Échec » après l’accusé du serveur.');
      setGrantOpen(false);
      await data.reload(true);
    } catch (caught) {
      toast.error('Attribution impossible', errorMessage(caught));
    } finally {
      setGrantSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">DarkRP</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Gift className="h-5 w-5 text-accent-bright" /> Récompenses
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Primes en argent en jeu attribuées à un joueur connecté via l’agent du serveur.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <>
              <Button size="sm" variant="ghost" onClick={startCreateReward}>
                <Plus className="h-3.5 w-3.5" /> Nouvelle prime
              </Button>
              <Button size="sm" variant="primary" onClick={startGrant}>
                <Send className="h-3.5 w-3.5" /> Attribuer
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      {data.loading && !data.data ? (
        <LoadingBlock />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Primes versées"
              value={String(data.data?.stats.completed ?? '—')}
              hint={`${data.data?.stats.pending ?? 0} en attente`}
              tone="success"
            />
            <StatCard
              label="Montant distribué"
              value={`${formatNumber(data.data?.stats.completedAmount ?? 0)} $`}
              hint="Attributions terminées"
              tone="accent"
            />
            <StatCard
              label="Échecs"
              value={String(data.data?.stats.failed ?? '—')}
              hint="Accusés agent en erreur"
              tone="danger"
            />
            <StatCard
              label="Catalogue"
              value={`${data.data?.stats.enabledRewards ?? 0} / ${data.data?.stats.rewards ?? 0}`}
              hint={`${data.data?.stats.grants ?? 0} attribution(s) au total`}
            />
          </div>

          <Card>
            <CardHeader
              title="Catalogue de primes"
              subtitle="Chaque prime fixe un montant en monnaie en jeu (DarkRP addMoney). Une prime désactivée ne peut plus être attribuée."
            />
            {rewards.length === 0 ? (
              <EmptyState
                icon={<Gift className="h-5 w-5" />}
                title="Aucune prime"
                description={
                  canManage
                    ? 'Créez une prime pour récompenser un joueur (événement, rattrapage, geste commercial).'
                    : 'Aucune prime n’a encore été créée par l’équipe.'
                }
              />
            ) : (
              <div className="space-y-2 p-3">
                {rewards.map((reward) => (
                  <article key={reward.id} className="rounded-lg border border-line bg-base/30 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[12.5px] font-medium text-ink">{reward.name}</p>
                          <Badge tone="accent">{formatNumber(reward.amount)} $</Badge>
                          {!reward.enabled ? <Badge tone="muted">Désactivée</Badge> : null}
                        </div>
                        {reward.description ? (
                          <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{reward.description}</p>
                        ) : null}
                      </div>
                      {canManage ? (
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => startEditReward(reward)}>
                            <Pencil className="h-3 w-3" /> Modifier
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => void toggleEnabled(reward)}>
                            {reward.enabled ? 'Désactiver' : 'Activer'}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => void removeReward(reward)}>
                            <Trash2 className="h-3 w-3" /> Supprimer
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Attributions récentes"
              subtitle="Le statut reflète l’accusé de l’agent (commande GIVE_MONEY). Seuls les joueurs connectés peuvent recevoir une prime."
            />
            {grants.length === 0 ? (
              <EmptyState
                icon={<Send className="h-5 w-5" />}
                title="Aucune attribution"
                description="Les primes accordées apparaîtront ici avec leur statut et leur auteur."
              />
            ) : (
              <div className="space-y-2 p-3">
                {grants.map((grant) => {
                  const meta = STATUS_META[grant.status];
                  return (
                    <article key={grant.id} className="rounded-lg border border-line bg-base/30 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[12.5px] font-medium text-ink">{grant.playerName}</p>
                            <span className="text-[10.5px] text-faint">{grant.steamId}</span>
                            <Badge tone={meta.tone} dot>
                              {meta.label}
                            </Badge>
                          </div>
                          <p className="mt-1 text-[11.5px] text-muted">
                            {grant.rewardName} · <span className="font-medium text-accent-bright">{formatNumber(grant.amount)} $</span>
                            {grant.serverName ? ` · ${grant.serverName}` : ''}
                          </p>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{grant.reason}</p>
                          {grant.status === 'FAILED' && grant.error ? (
                            <p className="mt-1 text-[11px] text-danger">{grant.error}</p>
                          ) : null}
                        </div>
                        <div className="text-right text-[10.5px] text-faint">
                          <p>{formatDateTime(grant.createdAt)}</p>
                          <p>par {grant.grantedByLabel}</p>
                          {grant.completedAt ? <p>traitée {formatDateTime(grant.completedAt)}</p> : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}

      <Modal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title={editingId ? 'Modifier la prime' : 'Nouvelle prime'}
        description="Le montant est exprimé en monnaie en jeu et distribué par l’agent."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setCatalogOpen(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={catalogSaving} disabled={!canSubmitCatalog} onClick={() => void submitCatalog()}>
              {editingId ? 'Enregistrer' : 'Créer'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Nom" required>
            <Input
              value={catalogForm.name}
              maxLength={REWARD_NAME_MAX}
              onChange={(event) => setCatalogForm({ ...catalogForm, name: event.target.value })}
              placeholder="Prime événement"
            />
          </Field>
          <Field label="Description" hint={`Facultatif (${REWARD_DESCRIPTION_MAX} caractères max).`}>
            <Textarea
              value={catalogForm.description}
              maxLength={REWARD_DESCRIPTION_MAX}
              className="min-h-20"
              onChange={(event) => setCatalogForm({ ...catalogForm, description: event.target.value })}
            />
          </Field>
          <Field label="Montant en jeu ($)" required hint={`Entier entre ${formatNumber(REWARD_AMOUNT_MIN)} et ${formatNumber(REWARD_AMOUNT_MAX)}.`}>
            <Input
              type="number"
              min={REWARD_AMOUNT_MIN}
              max={REWARD_AMOUNT_MAX}
              step={1}
              value={catalogForm.amount}
              onChange={(event) => setCatalogForm({ ...catalogForm, amount: event.target.value })}
              placeholder="5000"
            />
          </Field>
          <div className="flex items-center rounded-lg border border-line bg-base/30 px-3 py-2">
            <Switch
              checked={catalogForm.enabled}
              onChange={(enabled) => setCatalogForm({ ...catalogForm, enabled })}
              label="Prime active"
              description="Disponible pour une nouvelle attribution."
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        title="Attribuer une récompense"
        description="Le joueur doit être connecté sur un serveur dont l’agent est en ligne."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setGrantOpen(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={grantSaving} disabled={!canSubmitGrant} onClick={() => void submitGrant()}>
              <Send className="h-3.5 w-3.5" /> Attribuer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {enabledRewards.length === 0 ? (
            <InlineNotice tone="warning">Aucune prime active : créez ou activez une prime dans le catalogue.</InlineNotice>
          ) : null}
          <Field label="Prime" required>
            <Select
              value={grantForm.rewardId}
              onChange={(event) => setGrantForm({ ...grantForm, rewardId: event.target.value })}
            >
              {enabledRewards.length === 0 ? <option value="">Aucune prime active</option> : null}
              {enabledRewards.map((reward) => (
                <option key={reward.id} value={reward.id}>
                  {reward.name} — {formatNumber(reward.amount)} $
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Joueur connecté" required>
            <Select
              value={grantForm.playerKey}
              onChange={(event) => setGrantForm({ ...grantForm, playerKey: event.target.value })}
            >
              {onlinePlayers.length === 0 ? (
                <option value="">Aucun joueur connecté</option>
              ) : !selectedPlayer ? (
                <option value="">Sélectionner un joueur…</option>
              ) : null}
              {onlinePlayers.map((player) => (
                <option key={playerKeyOf(player)} value={playerKeyOf(player)}>
                  {player.name} — {player.serverName} ({player.steamId})
                </option>
              ))}
            </Select>
          </Field>
          {onlinePlayers.length === 0 ? (
            <InlineNotice tone="warning">
              Aucun joueur connecté pour le moment. Actualisez après la connexion du joueur sur le serveur.
            </InlineNotice>
          ) : null}
          <Field label="Motif" required hint={`Visible dans l’historique et l’audit (${REWARD_REASON_MAX} caractères max).`}>
            <Textarea
              value={grantForm.reason}
              maxLength={REWARD_REASON_MAX}
              className="min-h-20"
              onChange={(event) => setGrantForm({ ...grantForm, reason: event.target.value })}
              placeholder="Participation à l’événement du soir"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
