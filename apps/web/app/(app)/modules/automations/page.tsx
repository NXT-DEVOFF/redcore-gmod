'use client';

import * as React from 'react';
import {
  CheckCircle2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Workflow,
  XCircle,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/format';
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
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Modal,
  Select,
  StatCard,
  Switch,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';

interface Automation {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  trigger: Record<string, unknown>;
  conditions: Record<string, unknown> | null;
  actions: Array<Record<string, unknown>>;
  lastRunAt: string | null;
  updatedAt: string;
}

interface AutomationRun {
  id: string;
  automationName: string;
  status: string;
  trigger: string;
  detail: string | null;
  actionsRun: number;
  startedAt: string;
}

interface AutomationData {
  automations: Automation[];
  runs: AutomationRun[];
  stats: { total: number; enabled: number; failed: number };
}

const EMPTY_FORM = {
  name: '',
  description: '',
  enabled: true,
  triggerType: 'INTERVAL',
  everyMinutes: '15',
  eventType: '',
  severity: '',
  metric: 'players',
  operator: '>',
  value: '10',
  actionType: 'NOTIFY',
  notifyTitle: '',
  notifyBody: '',
  level: 'INFO',
  command: '',
  webhookMessage: '',
  serverId: '',
  minPlayers: '',
};

type FormState = typeof EMPTY_FORM;

function triggerLabel(trigger: Record<string, unknown>): string {
  const type = String(trigger.type ?? '');
  if (type === 'INTERVAL') return `Toutes les ${trigger.everyMinutes ?? 15} min`;
  if (type === 'EVENT') return `Evenement ${trigger.eventType ?? 'quelconque'}${trigger.severity ? ` · ${trigger.severity}` : ''}`;
  if (type === 'METRIC') return `${trigger.metric ?? 'players'} ${trigger.operator ?? '>'} ${trigger.value ?? 0}`;
  return type || '—';
}

function actionLabel(action: Record<string, unknown>): string {
  const type = String(action.type ?? '');
  if (type === 'NOTIFY') return `Notification : ${action.title ?? 'sans titre'}`;
  if (type === 'CONSOLE') return `Console : ${action.command ?? '—'}`;
  if (type === 'WEBHOOK') return 'Message Discord';
  return type || '—';
}

export default function AutomationsPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('automations.manage');
  const data = useAsync<AutomationData>(() => api('/automations'), []);
  const servers = useAsync<{ servers: Array<{ id: string; name: string }> }>(() => api('/servers'), []);
  const [open, setOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = React.useState(false);

  const startCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setOpen(true);
  };

  const startEdit = (automation: Automation) => {
    const trigger = automation.trigger;
    const action = (automation.actions[0] ?? {}) as Record<string, unknown>;
    const conditions = (automation.conditions ?? {}) as Record<string, unknown>;
    setEditingId(automation.id);
    setForm({
      ...EMPTY_FORM,
      name: automation.name,
      description: automation.description ?? '',
      enabled: automation.enabled,
      triggerType: String(trigger.type ?? 'INTERVAL'),
      everyMinutes: String(trigger.everyMinutes ?? 15),
      eventType: String(trigger.eventType ?? ''),
      severity: String(trigger.severity ?? ''),
      metric: String(trigger.metric ?? 'players'),
      operator: String(trigger.operator ?? '>'),
      value: String(trigger.value ?? 0),
      actionType: String(action.type ?? 'NOTIFY'),
      notifyTitle: String(action.title ?? ''),
      notifyBody: String(action.body ?? ''),
      level: String(action.level ?? 'INFO'),
      command: String(action.command ?? ''),
      webhookMessage: String(action.message ?? ''),
      serverId: String(action.serverId ?? conditions.serverId ?? ''),
      minPlayers: conditions.minPlayers === undefined ? '' : String(conditions.minPlayers),
    });
    setOpen(true);
  };

  const submit = async () => {
    setSaving(true);
    try {
      const trigger =
        form.triggerType === 'INTERVAL'
          ? { type: 'INTERVAL', everyMinutes: Number(form.everyMinutes) || 15 }
          : form.triggerType === 'EVENT'
            ? { type: 'EVENT', eventType: form.eventType || undefined, severity: form.severity || undefined }
            : {
                type: 'METRIC',
                metric: form.metric,
                operator: form.operator,
                value: Number(form.value) || 0,
              };
      const action =
        form.actionType === 'NOTIFY'
          ? {
              type: 'NOTIFY',
              title: form.notifyTitle.trim(),
              body: form.notifyBody.trim(),
              level: form.level,
            }
          : form.actionType === 'CONSOLE'
            ? {
                type: 'CONSOLE',
                command: form.command.trim(),
                ...(form.serverId ? { serverId: form.serverId } : {}),
              }
            : { type: 'WEBHOOK', message: form.webhookMessage.trim() };
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        enabled: form.enabled,
        trigger,
        conditions: {
          ...(form.serverId && form.actionType !== 'CONSOLE' ? { serverId: form.serverId } : {}),
          ...(form.minPlayers ? { minPlayers: Number(form.minPlayers) } : {}),
        },
        actions: [action],
      };
      await api(editingId ? `/automations/${editingId}` : '/automations', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Regle mise a jour' : 'Regle creee');
      setOpen(false);
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (automation: Automation, enabled: boolean) => {
    try {
      await api(`/automations/${automation.id}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      await data.reload(true);
    } catch (caught) {
      toast.error('Changement impossible', errorMessage(caught));
    }
  };

  const run = async (automation: Automation) => {
    try {
      const result = await api<{ run: { status: string; detail: string | null } }>(
        `/automations/${automation.id}/run`,
        { method: 'POST', body: JSON.stringify({}) },
      );
      toast.push({
        title: result.run.status === 'SUCCEEDED' ? 'Regle executee' : 'Execution partielle',
        description: result.run.detail ?? actionLabel(automation.actions[0] ?? {}),
        tone: result.run.status === 'SUCCEEDED' ? 'success' : 'warning',
      });
      await data.reload(true);
    } catch (caught) {
      toast.error('Execution impossible', errorMessage(caught));
    }
  };

  const remove = async (automation: Automation) => {
    if (!window.confirm(`Supprimer la regle « ${automation.name} » ?`)) return;
    try {
      await api(`/automations/${automation.id}`, { method: 'DELETE' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Pilotage</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Workflow className="h-5 w-5 text-accent-bright" /> Automatisations
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Regles planifiees ou evenementielles : notifications, commandes console et messages Discord.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={startCreate}>
              <Plus className="h-3.5 w-3.5" /> Nouvelle regle
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Regles" value={String(data.data?.stats.total ?? '—')} />
        <StatCard label="Actives" value={String(data.data?.stats.enabled ?? '—')} tone="success" />
        <StatCard label="Echecs recents" value={String(data.data?.stats.failed ?? '—')} tone={data.data?.stats.failed ? 'danger' : 'neutral'} />
      </div>

      <Card>
        <CardHeader title="Regles" subtitle="Chaque execution est journalisee avec son resultat reel." />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (data.data?.automations ?? []).length === 0 ? (
          <EmptyState
            icon={<Workflow className="h-5 w-5" />}
            title="Aucune automatisation"
            description="Creez une regle pour alerter le staff ou agir des qu'une condition est remplie."
          />
        ) : (
          <div className="grid gap-2 p-3 md:grid-cols-2">
            {(data.data?.automations ?? []).map((automation) => (
              <div key={automation.id} className="rounded-lg border border-line bg-base/30 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[12.5px] font-medium text-ink">{automation.name}</p>
                      <Badge tone={automation.enabled ? 'success' : 'muted'}>
                        {automation.enabled ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    {automation.description ? (
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-faint">{automation.description}</p>
                    ) : null}
                  </div>
                  <Switch
                    checked={automation.enabled}
                    onChange={(enabled) => void toggle(automation, enabled)}
                    label={automation.name}
                    disabled={!canManage}
                  />
                </div>
                <div className="mt-2 space-y-1 text-[11px] text-muted">
                  <p><span className="text-faint">Declencheur :</span> {triggerLabel(automation.trigger)}</p>
                  <p><span className="text-faint">Action :</span> {actionLabel(automation.actions[0] ?? {})}</p>
                  <p className="text-[10.5px] text-faint">
                    Derniere execution : {automation.lastRunAt ? formatRelative(automation.lastRunAt) : 'jamais'}
                  </p>
                </div>
                {canManage ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => void run(automation)}>
                      <Play className="h-3 w-3" /> Executer
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => startEdit(automation)}>
                      Modifier
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void remove(automation)}>
                      <Trash2 className="h-3 w-3" /> Supprimer
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Journal d'execution" subtitle="40 dernieres executions, tous etats confondus." />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (data.data?.runs ?? []).length === 0 ? (
          <EmptyState title="Aucune execution" description="Les declenchements manuels, planifies et evenementiels apparaitront ici." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Regle</Th>
                <Th>Declencheur</Th>
                <Th>Statut</Th>
                <Th>Actions</Th>
                <Th>Detail</Th>
              </tr>
            </thead>
            <tbody>
              {(data.data?.runs ?? []).map((run) => (
                <tr key={run.id}>
                  <Td className="whitespace-nowrap text-[11px] text-faint">{formatRelative(run.startedAt)}</Td>
                  <Td className="text-[11.5px]">{run.automationName}</Td>
                  <Td className="text-[11px]">{run.trigger}</Td>
                  <Td>
                    <span className="flex items-center gap-1.5">
                      {run.status === 'SUCCEEDED' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-danger" />
                      )}
                      <span className="text-[11px]">{run.status}</span>
                    </span>
                  </Td>
                  <Td className="text-[11px]">{run.actionsRun}</Td>
                  <Td className="max-w-[420px]">
                    <span className="block truncate text-[10.5px] text-faint" title={run.detail ?? ''}>
                      {run.detail ?? '—'}
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editingId ? 'Modifier la regle' : 'Nouvelle automatisation'}
        description="Une condition, une action. Les actions reelles sont journalisees."
        wide
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
            <Button
              size="sm"
              variant="primary"
              loading={saving}
              disabled={!form.name.trim()}
              onClick={() => void submit()}
            >
              {editingId ? 'Enregistrer' : 'Creer'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom" required>
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Alerte crash" />
            </Field>
            <Field label="Active">
              <Select value={form.enabled ? '1' : '0'} onChange={(event) => setForm({ ...form, enabled: event.target.value === '1' })}>
                <option value="1">Oui</option>
                <option value="0">Non</option>
              </Select>
            </Field>
          </div>
          <Field label="Description">
            <Input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Declencheur">
              <Select value={form.triggerType} onChange={(event) => setForm({ ...form, triggerType: event.target.value })}>
                <option value="INTERVAL">Intervalle</option>
                <option value="EVENT">Evenement serveur</option>
                <option value="METRIC">Metrique</option>
              </Select>
            </Field>
            {form.triggerType === 'INTERVAL' ? (
              <Field label="Toutes les (minutes)">
                <Input type="number" min={1} max={1440} value={form.everyMinutes} onChange={(event) => setForm({ ...form, everyMinutes: event.target.value })} />
              </Field>
            ) : form.triggerType === 'EVENT' ? (
              <>
                <Field label="Type d evenement">
                  <Select value={form.eventType} onChange={(event) => setForm({ ...form, eventType: event.target.value })}>
                    <option value="">Tous</option>
                    {['ONLINE', 'OFFLINE', 'CRASH', 'AGENT_ERROR', 'LUA_ERROR', 'MAINTENANCE', 'CONFIG', 'DEPLOYMENT'].map((entry) => (
                      <option key={entry} value={entry}>{entry}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Severite">
                  <Select value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}>
                    <option value="">Toutes</option>
                    {['INFO', 'WARNING', 'CRITICAL'].map((entry) => (
                      <option key={entry} value={entry}>{entry}</option>
                    ))}
                  </Select>
                </Field>
              </>
            ) : (
              <>
                <Field label="Metrique">
                  <Select value={form.metric} onChange={(event) => setForm({ ...form, metric: event.target.value })}>
                    <option value="players">Joueurs connectes</option>
                    <option value="luaErrors">Erreurs Lua</option>
                    <option value="cpuPercent">CPU %</option>
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Comparateur">
                    <Select value={form.operator} onChange={(event) => setForm({ ...form, operator: event.target.value })}>
                      {['>', '>=', '<', '<='].map((entry) => (
                        <option key={entry} value={entry}>{entry}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Seuil">
                    <Input type="number" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} />
                  </Field>
                </div>
              </>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Serveur concerne" hint="Vide = tous les serveurs.">
              <Select value={form.serverId} onChange={(event) => setForm({ ...form, serverId: event.target.value })}>
                <option value="">Tous</option>
                {(servers.data?.servers ?? []).map((server) => (
                  <option key={server.id} value={server.id}>{server.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Joueurs minimum" hint="Condition appliquee avant execution.">
              <Input type="number" min={0} value={form.minPlayers} onChange={(event) => setForm({ ...form, minPlayers: event.target.value })} />
            </Field>
          </div>

          <Field label="Action">
            <Select value={form.actionType} onChange={(event) => setForm({ ...form, actionType: event.target.value })}>
              <option value="NOTIFY">Notification staff</option>
              <option value="CONSOLE">Commande console</option>
              <option value="WEBHOOK">Message Discord</option>
            </Select>
          </Field>

          {form.actionType === 'NOTIFY' ? (
            <div className="space-y-3 rounded-lg border border-line bg-base/30 p-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <Field label="Titre" required>
                  <Input value={form.notifyTitle} onChange={(event) => setForm({ ...form, notifyTitle: event.target.value })} placeholder="Serveur en difficulte" />
                </Field>
                <Field label="Niveau">
                  <Select value={form.level} onChange={(event) => setForm({ ...form, level: event.target.value })}>
                    {['INFO', 'SUCCESS', 'WARNING', 'CRITICAL'].map((entry) => (
                      <option key={entry} value={entry}>{entry}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label="Message">
                <Textarea value={form.notifyBody} onChange={(event) => setForm({ ...form, notifyBody: event.target.value })} className="min-h-16" />
              </Field>
            </div>
          ) : form.actionType === 'CONSOLE' ? (
            <Field label="Commande console" required hint="Executionnee par l agent du serveur cible.">
              <Input value={form.command} onChange={(event) => setForm({ ...form, command: event.target.value })} placeholder="say Maintenance dans 5 minutes" />
            </Field>
          ) : (
            <Field label="Message Discord" required hint="Publie via le webhook configure dans Parametres > Patch notes.">
              <Textarea value={form.webhookMessage} onChange={(event) => setForm({ ...form, webhookMessage: event.target.value })} className="min-h-16" />
            </Field>
          )}
        </div>
      </Modal>
    </div>
  );
}
