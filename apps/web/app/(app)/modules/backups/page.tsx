'use client';

import * as React from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, formatRelative } from '@/lib/format';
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
  Table,
  Td,
  Th,
} from '@/components/ui';

interface BackupRow {
  id: string;
  label: string;
  scope: string;
  status: string;
  sizeMb: number | null;
  checksum: string | null;
  trigger: string;
  createdAt: string;
  verifiedAt: string | null;
  error: string | null;
}

interface BackupData {
  backups: BackupRow[];
  stats: { total: number; verified: number; failed: number; lastAt: string | null };
  schedule: { enabled: boolean; intervalHours: number; keep: number };
}

const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'muted'> = {
  VERIFIED: 'success',
  SUCCEEDED: 'success',
  RUNNING: 'warning',
  FAILED: 'danger',
  DELETED: 'muted',
};

export default function BackupsPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('backups.manage');
  const data = useAsync<BackupData>(() => api('/backups'), []);
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ label: '', scope: 'CONFIG' });
  const [saving, setSaving] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [schedule, setSchedule] = React.useState({ enabled: false, intervalHours: '24', keep: '14' });

  React.useEffect(() => {
    if (!data.data) return;
    setSchedule({
      enabled: data.data.schedule.enabled,
      intervalHours: String(data.data.schedule.intervalHours),
      keep: String(data.data.schedule.keep),
    });
  }, [data.data]);

  const create = async () => {
    setSaving(true);
    try {
      const response = await api<{ summary: Record<string, number> }>('/backups', {
        method: 'POST',
        body: JSON.stringify({ label: form.label.trim(), scope: form.scope }),
      });
      toast.success(
        'Sauvegarde creee',
        `${response.summary.darkrpJobs ?? 0} metier(s), ${response.summary.modules ?? 0} module(s), ${response.summary.snippets ?? 0} extrait(s).`,
      );
      setOpen(false);
      setForm({ label: '', scope: 'CONFIG' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Sauvegarde impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const verify = async (backup: BackupRow) => {
    setBusy(backup.id);
    try {
      const result = await api<{ valid: boolean }>(`/backups/${backup.id}/verify`, { method: 'POST', body: '{}' });
      toast.push({
        title: result.valid ? 'Integrite verifiee' : 'Archive corrompue',
        description: result.valid ? 'L empreinte SHA-256 correspond.' : 'La sauvegarde ne peut pas etre restauree.',
        tone: result.valid ? 'success' : 'error',
      });
      await data.reload(true);
    } catch (caught) {
      toast.error('Verification impossible', errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const restore = async (backup: BackupRow) => {
    const confirmation = window.prompt(
      `Restauration selective de la configuration.\nSaisissez exactement le libelle pour confirmer :\n${backup.label}`,
      '',
    );
    if (confirmation === null) return;
    setBusy(backup.id);
    try {
      const result = await api<{ restored: Record<string, number>; note: string }>(
        `/backups/${backup.id}/restore`,
        { method: 'POST', body: JSON.stringify({ confirm: confirmation }) },
      );
      toast.success(
        'Restauration appliquee',
        `${result.restored.darkrpJobs} metier(s), ${result.restored.modules} module(s), ${result.restored.anticheatRules} regle(s).`,
      );
      await data.reload(true);
    } catch (caught) {
      toast.error('Restauration refusee', errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (backup: BackupRow) => {
    if (!window.confirm(`Supprimer la sauvegarde « ${backup.label} » ?`)) return;
    setBusy(backup.id);
    try {
      await api(`/backups/${backup.id}`, { method: 'DELETE' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const saveSchedule = async () => {
    try {
      await api('/backups/schedule', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: schedule.enabled,
          intervalHours: Number(schedule.intervalHours) || 24,
          keep: Number(schedule.keep) || 14,
        }),
      });
      toast.success('Planification enregistree');
      await data.reload(true);
    } catch (caught) {
      toast.error('Planification impossible', errorMessage(caught));
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Pilotage</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <DatabaseBackup className="h-5 w-5 text-accent-bright" /> Sauvegardes
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Configuration compilee, compressee et verifiee par SHA-256. Restauration selective uniquement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Nouvelle sauvegarde
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sauvegardes" value={String(data.data?.stats.total ?? '—')} />
        <StatCard label="Verifiees" value={String(data.data?.stats.verified ?? '—')} tone="success" icon={<ShieldCheck className="h-3.5 w-3.5" />} />
        <StatCard label="Echecs" value={String(data.data?.stats.failed ?? '—')} tone={data.data?.stats.failed ? 'danger' : 'neutral'} />
        <StatCard label="Derniere" value={data.data?.stats.lastAt ? formatRelative(data.data.stats.lastAt) : '—'} hint="Toutes sources" />
      </div>

      <Card>
        <CardHeader
          title="Archives de configuration"
          subtitle="Metiers DarkRP, modules, regles anticheat, extraits et automatisations."
          action={<Badge tone="muted">{data.data?.backups.length ?? 0}</Badge>}
        />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (data.data?.backups ?? []).length === 0 ? (
          <EmptyState
            icon={<DatabaseBackup className="h-5 w-5" />}
            title="Aucune sauvegarde"
            description="Creez une archive avant toute modification importante."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Libelle</Th>
                <Th>Portee</Th>
                <Th>Statut</Th>
                <Th>Taille</Th>
                <Th>Source</Th>
                <Th>Date</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {(data.data?.backups ?? []).map((backup) => (
                <tr key={backup.id}>
                  <Td>
                    <span className="block max-w-[280px] truncate text-[12px] text-ink">{backup.label}</span>
                    <span className="block font-mono text-[9.5px] text-faint">{backup.checksum ?? 'sans empreinte'}</span>
                  </Td>
                  <Td><Badge tone="muted">{backup.scope}</Badge></Td>
                  <Td>
                    <Badge tone={STATUS_TONE[backup.status] ?? 'muted'}>{backup.status}</Badge>
                    {backup.verifiedAt ? (
                      <span className="mt-0.5 block text-[9.5px] text-faint">verifiee {formatRelative(backup.verifiedAt)}</span>
                    ) : null}
                  </Td>
                  <Td className="text-[11px]">{backup.sizeMb === null ? '—' : `${backup.sizeMb} Mo`}</Td>
                  <Td className="text-[11px]">{backup.trigger}</Td>
                  <Td className="whitespace-nowrap text-[10.5px] text-faint">{formatDateTime(backup.createdAt)}</Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" loading={busy === backup.id} onClick={() => void verify(backup)}>
                        <CheckCircle2 className="h-3 w-3" /> Verifier
                      </Button>
                      {canManage ? (
                        <>
                          <Button size="sm" variant="ghost" disabled={busy === backup.id} onClick={() => void restore(backup)}>
                            <RotateCcw className="h-3 w-3" /> Restaurer
                          </Button>
                          <Button size="sm" variant="ghost" disabled={busy === backup.id} onClick={() => void remove(backup)}>
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Planification" subtitle="Une archive automatique est creee a intervalle regulier et les plus anciennes sont purgees." />
        <CardBody className="flex flex-wrap items-end gap-3">
          <Field label="Active">
            <Select
              value={schedule.enabled ? '1' : '0'}
              onChange={(event) => setSchedule({ ...schedule, enabled: event.target.value === '1' })}
              className="w-28"
              disabled={!canManage}
            >
              <option value="1">Oui</option>
              <option value="0">Non</option>
            </Select>
          </Field>
          <Field label="Intervalle (heures)">
            <Input
              type="number"
              min={1}
              max={168}
              value={schedule.intervalHours}
              onChange={(event) => setSchedule({ ...schedule, intervalHours: event.target.value })}
              className="w-28"
              disabled={!canManage}
            />
          </Field>
          <Field label="Conserver">
            <Input
              type="number"
              min={1}
              max={90}
              value={schedule.keep}
              onChange={(event) => setSchedule({ ...schedule, keep: event.target.value })}
              className="w-28"
              disabled={!canManage}
            />
          </Field>
          {canManage ? (
            <Button size="sm" variant="primary" onClick={() => void saveSchedule()}>
              Enregistrer
            </Button>
          ) : null}
        </CardBody>
      </Card>

      <InlineNotice tone="info" title="Ce qui est sauvegarde">
        Les archives contiennent la configuration (metiers, modules, anticheat, extraits, automatisations, inventaire
        serveurs et metadonnees des cles). Aucun mot de passe, hash de jeton ou secret d integration n est inclus.
      </InlineNotice>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nouvelle sauvegarde"
        description="L archive est compressee et verifiee immediatement."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
            <Button size="sm" variant="primary" loading={saving} disabled={!form.label.trim()} onClick={() => void create()}>
              Creer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Libelle" required hint="Ce libelle devra etre ressaisi pour restaurer.">
            <Input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="Avant mise a jour DarkRP" />
          </Field>
          <Field label="Portee">
            <Select value={form.scope} onChange={(event) => setForm({ ...form, scope: event.target.value })}>
              <option value="CONFIG">Configuration</option>
              <option value="FULL">Configuration complete (meme contenu)</option>
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  );
}
