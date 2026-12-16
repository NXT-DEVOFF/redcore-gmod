'use client';

import * as React from 'react';
import { Gift, Pencil, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import {
  REWARD_AMOUNT_MAX,
  REWARD_AMOUNT_MIN,
  REWARD_DESCRIPTION_MAX,
  REWARD_ITEM_CLASS_MAX,
  REWARD_ITEM_CLASS_REGEX,
  REWARD_ITEM_QUANTITY_MAX,
  REWARD_ITEM_QUANTITY_MIN,
  REWARD_KINDS,
  REWARD_KIND_LABELS,
  REWARD_NAME_MAX,
  REWARD_REASON_MAX,
  type RewardKind,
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
  kind: RewardKind;
  amount: number;
  itemClass: string | null;
  quantity: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

interface RewardGrantItem {
  id: string;
  rewardId: string | null;
  rewardName: string;
  kind: RewardKind;
  amount: number;
  itemClass: string | null;
  quantity: number;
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
    completedItems: number;
    completedVehicles: number;
  };
}

const EMPTY_CATALOG_FORM = {
  kind: 'MONEY' as RewardKind,
  name: '',
  description: '',
  amount: '',
  itemClass: '',
  quantity: '1',
  enabled: true,
};

const playerKeyOf = (player: OnlinePlayer): string => `${player.serverId}:${player.steamId}`;

function rewardValueLabel(
  reward: Pick<RewardItem, 'kind' | 'amount' | 'itemClass' | 'quantity'>,
): string {
  if (reward.kind === 'MONEY') return `${formatNumber(reward.amount)} $`;
  return `${reward.itemClass ?? '—'} × ${reward.quantity}`;
}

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
      kind: reward.kind,
      name: reward.name,
      description: reward.description ?? '',
      amount: String(reward.amount),
      itemClass: reward.itemClass ?? '',
      quantity: String(reward.quantity),
      enabled: reward.enabled,
    });
    setCatalogOpen(true);
  };

  const kind = catalogForm.kind;
  const rawAmount = catalogForm.amount.trim();
  const parsedAmount = /^\d+$/.test(rawAmount) ? Number(rawAmount) : Number.NaN;
  const amountValid =
    kind !== 'MONEY' ||
    (Number.isInteger(parsedAmount) && parsedAmount >= REWARD_AMOUNT_MIN && parsedAmount <= REWARD_AMOUNT_MAX);
  const itemClass = catalogForm.itemClass.trim();
  const itemClassValid =
    kind === 'MONEY' ||
    (itemClass.length > 0 &&
      itemClass.length <= REWARD_ITEM_CLASS_MAX &&
      REWARD_ITEM_CLASS_REGEX.test(itemClass));
  const rawQuantity = catalogForm.quantity.trim();
  const parsedQuantity = /^\d+$/.test(rawQuantity) ? Number(rawQuantity) : Number.NaN;
  const quantityValid =
    kind === 'MONEY' ||
    (kind === 'VEHICLE'
      ? parsedQuantity === 1
      : Number.isInteger(parsedQuantity) &&
        parsedQuantity >= REWARD_ITEM_QUANTITY_MIN &&
        parsedQuantity <= REWARD_ITEM_QUANTITY_MAX);
  const canSubmitCatalog =
    catalogForm.name.trim().length >= 2 && amountValid && itemClassValid && quantityValid;

  const submitCatalog = async () => {
    if (!canSubmitCatalog) return;
    setCatalogSaving(true);
    try {
      const base = {
        kind,
        name: catalogForm.name.trim(),
        description: catalogForm.description.trim(),
        enabled: catalogForm.enabled,
      };
      const payload =
        kind === 'MONEY'
          ? { ...base, amount: parsedAmount }
          : { ...base, itemClass, quantity: kind === 'VEHICLE' ? 1 : parsedQuantity };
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
            Primes en argent, objets et véhicules attribuées à un joueur connecté via l’agent du serveur.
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
              hint={`${data.data?.stats.grants ?? 0} attribution(s) · ${data.data?.stats.completedItems ?? 0} objet(s) · ${data.data?.stats.completedVehicles ?? 0} véhicule(s)`}
            />
          </div>

          <Card>
            <CardHeader
              title="Catalogue de primes"
              subtitle="Chaque prime fixe un type (argent, objet ou véhicule) et ses paramètres. Une prime désactivée ne peut plus être attribuée."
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
                          <Badge tone="accent">{REWARD_KIND_LABELS[reward.kind]}</Badge>
                          <Badge tone="accent">{rewardValueLabel(reward)}</Badge>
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
              subtitle="Le statut reflète l’accusé de l’agent (GIVE_MONEY, GIVE_ITEM ou GIVE_VEHICLE). Seuls les joueurs connectés peuvent recevoir une prime."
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
                            {grant.rewardName} · <Badge tone="muted">{REWARD_KIND_LABELS[grant.kind]}</Badge>{' '}
                            <span className="font-medium text-accent-bright">{rewardValueLabel(grant)}</span>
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
        description="Choisissez le type de prime et ses paramètres. L’agent du serveur applique la récompense."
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
          <Field label="Type de récompense" required>
            <Select
              value={catalogForm.kind}
              onChange={(event) => {
                const nextKind = event.target.value as RewardKind;
                setCatalogForm({
                  ...catalogForm,
                  kind: nextKind,
                  quantity: nextKind === 'VEHICLE' ? '1' : catalogForm.quantity,
                });
              }}
            >
              {REWARD_KINDS.map((value) => (
                <option key={value} value={value}>
                  {REWARD_KIND_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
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
          {kind === 'MONEY' ? (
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
          ) : (
            <>
              <Field
                label={kind === 'ITEM' ? 'Classe GMod de l’objet' : 'Classe GMod du véhicule'}
                required
                hint={`${REWARD_ITEM_CLASS_MAX} caractères max : lettres, chiffres, tirets et underscores.`}
              >
                <Input
                  value={catalogForm.itemClass}
                  maxLength={REWARD_ITEM_CLASS_MAX}
                  onChange={(event) => setCatalogForm({ ...catalogForm, itemClass: event.target.value })}
                  placeholder={kind === 'ITEM' ? 'weapon_pistol' : 'prop_vehicle_jeep'}
                />
              </Field>
              {kind === 'ITEM' ? (
                <Field
                  label="Quantité"
                  required
                  hint={`Entier entre ${REWARD_ITEM_QUANTITY_MIN} et ${REWARD_ITEM_QUANTITY_MAX}.`}
                >
                  <Input
                    type="number"
                    min={REWARD_ITEM_QUANTITY_MIN}
                    max={REWARD_ITEM_QUANTITY_MAX}
                    step={1}
                    value={catalogForm.quantity}
                    onChange={(event) => setCatalogForm({ ...catalogForm, quantity: event.target.value })}
                    placeholder="1"
                  />
                </Field>
              ) : (
                <InlineNotice tone="info">
                  Un véhicule est toujours remis à l’unité. Le joueur y monte automatiquement après le spawn.
                </InlineNotice>
              )}
            </>
          )}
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
                  {reward.name} — {REWARD_KIND_LABELS[reward.kind]} {rewardValueLabel(reward)}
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
