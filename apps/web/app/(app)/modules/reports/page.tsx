'use client';

import * as React from 'react';
import { Download, FileSpreadsheet, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  REPORT_KINDS,
  REPORT_NAME_MAX,
  REPORT_NAME_MIN,
  REPORT_PERIOD_DAYS_DEFAULT,
  REPORT_PERIOD_DAYS_MAX,
  REPORT_PERIOD_DAYS_MIN,
  REPORT_ROW_LIMIT_DEFAULT,
  REPORT_ROW_LIMIT_MAX,
  REPORT_ROW_LIMIT_MIN,
  reportKind,
  type ReportKind,
} from '@redcore/shared';
import { api, apiUrl, errorMessage } from '@/lib/api';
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
} from '@/components/ui';

interface SavedReport {
  id: string;
  name: string;
  kind: ReportKind;
  kindLabel: string;
  groupBy: string;
  groupByLabel: string;
  periodDays: number;
  rowLimit: number;
  createdById: string | null;
  createdByLabel: string;
  createdAt: string;
  updatedAt: string;
}

interface ReportsData {
  reports: SavedReport[];
}

interface ReportColumn {
  key: string;
  label: string;
}

interface ReportRunResult {
  report: SavedReport;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number>>;
  total: number;
  rowCount: number;
  truncated: boolean;
  since: string;
  until: string;
  generatedAt: string;
}

interface ReportFormState {
  name: string;
  kind: ReportKind;
  groupBy: string;
  periodDays: string;
  rowLimit: string;
}

function defaultForm(kind: ReportKind): ReportFormState {
  const def = reportKind(kind);
  return {
    name: '',
    kind,
    groupBy: def?.defaultGroupBy ?? '',
    periodDays: String(REPORT_PERIOD_DAYS_DEFAULT),
    rowLimit: String(REPORT_ROW_LIMIT_DEFAULT),
  };
}

export default function ReportsPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('reports.manage');
  const availableKinds = REPORT_KINDS.filter((definition) => can(definition.permission));

  const data = useAsync<ReportsData>(() => api<ReportsData>('/reports'), []);
  const reports = data.data?.reports ?? [];
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [runNonce, setRunNonce] = React.useState(0);

  React.useEffect(() => {
    const list = data.data?.reports ?? [];
    setSelectedId((current) =>
      current && list.some((report) => report.id === current) ? current : (list[0]?.id ?? null),
    );
  }, [data.data]);

  const selectedReport = reports.find((report) => report.id === selectedId) ?? null;
  const run = useAsync<ReportRunResult | null>(
    () => (selectedId ? api<ReportRunResult>(`/reports/${selectedId}/run`) : Promise.resolve(null)),
    [selectedId, runNonce],
  );
  const runMatches =
    run.data && selectedReport && run.data.report.id === selectedReport.id && run.data.report.updatedAt === selectedReport.updatedAt
      ? run.data
      : null;

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<ReportFormState>(() => defaultForm('SANCTIONS'));
  const [saving, setSaving] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);

  const currentKind = reportKind(form.kind) ?? availableKinds[0] ?? null;
  const groupOptions = currentKind?.groupBy ?? [];
  const nameTrimmed = form.name.trim();
  const nameValid = nameTrimmed.length >= REPORT_NAME_MIN && nameTrimmed.length <= REPORT_NAME_MAX;
  const rawPeriod = form.periodDays.trim();
  const parsedPeriod = /^\d+$/.test(rawPeriod) ? Number(rawPeriod) : Number.NaN;
  const periodValid =
    Number.isInteger(parsedPeriod) && parsedPeriod >= REPORT_PERIOD_DAYS_MIN && parsedPeriod <= REPORT_PERIOD_DAYS_MAX;
  const rawLimit = form.rowLimit.trim();
  const parsedLimit = /^\d+$/.test(rawLimit) ? Number(rawLimit) : Number.NaN;
  const limitValid =
    Number.isInteger(parsedLimit) && parsedLimit >= REPORT_ROW_LIMIT_MIN && parsedLimit <= REPORT_ROW_LIMIT_MAX;
  const groupValid = Boolean(currentKind?.groupBy.some((option) => option.key === form.groupBy));
  const canSubmit = nameValid && periodValid && limitValid && groupValid && Boolean(currentKind);

  const openCreate = () => {
    const firstKind = availableKinds[0];
    if (!firstKind) {
      toast.error('Aucun indicateur accessible', 'Aucune permission de données ne permet de créer un rapport.');
      return;
    }
    setEditingId(null);
    setForm(defaultForm(firstKind.key));
    setFormOpen(true);
  };

  const openEdit = (report: SavedReport) => {
    setEditingId(report.id);
    setForm({
      name: report.name,
      kind: report.kind,
      groupBy: report.groupBy,
      periodDays: String(report.periodDays),
      rowLimit: String(report.rowLimit),
    });
    setFormOpen(true);
  };

  const changeKind = (kind: ReportKind) => {
    const def = reportKind(kind);
    setForm((current) => ({ ...current, kind, groupBy: def?.defaultGroupBy ?? '' }));
  };

  const submit = async () => {
    if (!canSubmit || !currentKind) return;
    setSaving(true);
    try {
      const payload = {
        name: nameTrimmed,
        kind: currentKind.key,
        groupBy: form.groupBy,
        periodDays: parsedPeriod,
        rowLimit: parsedLimit,
      };
      const result = await api<{ report: SavedReport }>(editingId ? `/reports/${editingId}` : '/reports', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      toast.success(editingId ? 'Rapport mis à jour' : 'Rapport créé');
      setFormOpen(false);
      if (!editingId && result.report?.id) setSelectedId(result.report.id);
      await data.reload(true);
      setRunNonce((value) => value + 1);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const removeReport = async (report: SavedReport) => {
    if (!window.confirm(`Supprimer le rapport « ${report.name} » ? Les données sources ne sont pas modifiées.`)) {
      return;
    }
    try {
      await api(`/reports/${report.id}`, { method: 'DELETE' });
      toast.success('Rapport supprimé');
      if (selectedId === report.id) setSelectedId(null);
      await data.reload(true);
      setRunNonce((value) => value + 1);
    } catch (caught) {
      toast.error('Suppression impossible', errorMessage(caught));
    }
  };

  const downloadCsv = async (report: SavedReport) => {
    setDownloading(true);
    try {
      const url = apiUrl(`/reports/${report.id}/export.csv`);
      const load = () => fetch(url, { credentials: 'include', cache: 'no-store' });
      let response = await load();
      if (response.status === 401) {
        await fetch(apiUrl('/auth/refresh'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        }).catch(() => null);
        response = await load();
      }
      if (!response.ok) {
        let message = `Export impossible (HTTP ${response.status}).`;
        try {
          const payload = (await response.json()) as { message?: string };
          if (payload?.message) message = payload.message;
        } catch {
          // Reponse non JSON : message generique conserve.
        }
        throw new Error(message);
      }
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') ?? '';
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? `redcore-rapport-${report.kind.toLowerCase()}.csv`;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (caught) {
      toast.error('Export impossible', errorMessage(caught));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Pilotage</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <FileSpreadsheet className="h-5 w-5 text-accent-bright" /> Rapports personnalisés
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Rapports enregistrés sur les données réelles de la plateforme, avec aperçu et export CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {canManage ? (
            <Button
              size="sm"
              variant="primary"
              onClick={openCreate}
              disabled={availableKinds.length === 0}
              title={availableKinds.length === 0 ? 'Aucune permission de données disponible' : undefined}
            >
              <Plus className="h-3.5 w-3.5" /> Nouveau rapport
            </Button>
          ) : null}
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      {data.loading && !data.data ? (
        <LoadingBlock />
      ) : reports.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileSpreadsheet className="h-5 w-5" />}
            title="Aucun rapport enregistré"
            description={
              canManage
                ? 'Créez un rapport pour suivre les sanctions, tickets, détections anticheat, actions staff ou sessions sur une période.'
                : 'Aucun rapport accessible avec vos permissions actuelles.'
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
          <Card>
            <CardHeader
              title="Rapports enregistrés"
              subtitle="Configuration réutilisable, exécutée à la demande."
              action={<Badge tone="muted">{reports.length}</Badge>}
            />
            <div className="space-y-2 p-3">
              {reports.map((report) => {
                const selected = report.id === selectedId;
                return (
                  <article
                    key={report.id}
                    className={`rounded-lg border p-2.5 transition-colors ${
                      selected ? 'border-accent/50 bg-accent-soft/30' : 'border-line bg-base/30'
                    }`}
                  >
                    <button type="button" onClick={() => setSelectedId(report.id)} className="block w-full text-left">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[12.5px] font-medium text-ink">{report.name}</p>
                        {selected ? <Badge tone="accent">Sélectionné</Badge> : null}
                      </div>
                      <p className="mt-1 text-[11px] text-muted">
                        {report.kindLabel} · {report.groupByLabel}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-faint">
                        {report.periodDays} jour(s) · {report.rowLimit} ligne(s) max
                      </p>
                      <p className="mt-0.5 text-[10px] text-faint">Modifié {formatDateTime(report.updatedAt)}</p>
                    </button>
                    {canManage ? (
                      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line/70 pt-2">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(report)}>
                          <Pencil className="h-3 w-3" /> Modifier
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void removeReport(report)}>
                          <Trash2 className="h-3 w-3" /> Supprimer
                        </Button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </Card>

          <div className="space-y-4">
            {selectedReport ? (
              <Card>
                <CardHeader
                  title={selectedReport.name}
                  subtitle={`${selectedReport.kindLabel} · ${selectedReport.groupByLabel} · ${selectedReport.periodDays} jour(s) · ${selectedReport.rowLimit} ligne(s) max`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={run.loading}
                        onClick={() => setRunNonce((value) => value + 1)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Actualiser
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        loading={downloading}
                        onClick={() => void downloadCsv(selectedReport)}
                      >
                        <Download className="h-3.5 w-3.5" /> Exporter CSV
                      </Button>
                    </div>
                  }
                />
                {run.error ? (
                  <div className="p-3">
                    <InlineNotice tone="danger">{run.error}</InlineNotice>
                  </div>
                ) : null}
                {run.loading && !runMatches ? (
                  <LoadingBlock />
                ) : runMatches ? (
                  <div className="space-y-3 p-3">
                    {runMatches.truncated ? (
                      <InlineNotice tone="warning">
                        Le rapport est tronqué à {runMatches.report.rowLimit} lignes. Augmentez la limite ou réduisez la
                        période pour voir la suite.
                      </InlineNotice>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-faint">
                      <span>
                        Période : {formatDateTime(runMatches.since)} → {formatDateTime(runMatches.until)}
                      </span>
                      <span>
                        Lignes affichées : {runMatches.rowCount}
                        {runMatches.truncated ? ` / limite ${runMatches.report.rowLimit}` : ''}
                      </span>
                      <span>
                        Total affiché :{' '}
                        <span className="font-medium text-ink">{formatNumber(runMatches.total)}</span>
                      </span>
                    </div>
                    {runMatches.rows.length === 0 ? (
                      <EmptyState
                        icon={<FileSpreadsheet className="h-5 w-5" />}
                        title="Aucune donnée"
                        description="Aucune donnée réelle sur cette période pour cet indicateur."
                      />
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-line">
                        <table className="w-full min-w-[420px] border-collapse text-left text-[12px]">
                          <thead>
                            <tr className="border-b border-line bg-surface/50 text-[10.5px] uppercase tracking-[0.1em] text-faint">
                              {runMatches.columns.map((column, index) => (
                                <th
                                  key={column.key}
                                  className={`px-3 py-2 font-medium ${index > 0 ? 'text-right' : ''}`}
                                >
                                  {column.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line/70">
                            {runMatches.rows.map((row, rowIndex) => (
                              <tr
                                key={`${String(row[runMatches.columns[0]?.key ?? ''] ?? rowIndex)}-${rowIndex}`}
                                className="transition-colors hover:bg-raised/40"
                              >
                                {runMatches.columns.map((column, index) => {
                                  const value = row[column.key];
                                  return (
                                    <td
                                      key={column.key}
                                      className={`px-3 py-2 ${
                                        index > 0 ? 'text-right font-medium text-ink' : 'text-muted'
                                      }`}
                                    >
                                      {typeof value === 'number' ? formatNumber(value) : String(value ?? '—')}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <p className="text-[10.5px] text-faint">
                      Calculé le {formatDateTime(runMatches.generatedAt)} · aucun instantané n’est stocké.
                    </p>
                  </div>
                ) : !run.error ? (
                  <div className="p-3">
                    <p className="text-[12px] text-faint">Sélectionnez un rapport pour afficher l’aperçu.</p>
                  </div>
                ) : null}
              </Card>
            ) : (
              <Card>
                <EmptyState
                  icon={<FileSpreadsheet className="h-5 w-5" />}
                  title="Aucun rapport sélectionné"
                  description="Choisissez un rapport enregistré ou créez-en un nouveau."
                />
              </Card>
            )}
            <InlineNotice tone="info" title="Données et permissions">
              Chaque rapport est calculé à la demande depuis la base réelle. Un indicateur n’est visible qu’avec sa
              permission de données : sanctions.view, tickets.view, anticheat.view, audit.view ou analytics.view.
            </InlineNotice>
          </div>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false);
        }}
        title={editingId ? 'Modifier le rapport' : 'Nouveau rapport'}
        description="Choisissez l’indicateur, le regroupement et la période. Le rapport est recalculé à chaque ouverture."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setFormOpen(false)} disabled={saving}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={saving} disabled={!canSubmit} onClick={() => void submit()}>
              {editingId ? 'Enregistrer' : 'Créer le rapport'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Nom" required hint={`${nameTrimmed.length}/${REPORT_NAME_MAX} caractères.`}>
            <Input
              value={form.name}
              maxLength={REPORT_NAME_MAX}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Activité modération 30 jours"
            />
          </Field>
          <Field label="Indicateur" required hint={currentKind?.description}>
            <Select value={form.kind} onChange={(event) => changeKind(event.target.value as ReportKind)}>
              {availableKinds.map((definition) => (
                <option key={definition.key} value={definition.key}>
                  {definition.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Regroupement" required hint="Chaque ligne regroupe les données par cette dimension.">
            <Select
              value={form.groupBy}
              onChange={(event) => setForm({ ...form, groupBy: event.target.value })}
            >
              {groupOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Période (jours)"
              required
              hint={`Entre ${REPORT_PERIOD_DAYS_MIN} et ${REPORT_PERIOD_DAYS_MAX} jours.`}
            >
              <Input
                type="number"
                min={REPORT_PERIOD_DAYS_MIN}
                max={REPORT_PERIOD_DAYS_MAX}
                step={1}
                value={form.periodDays}
                onChange={(event) => setForm({ ...form, periodDays: event.target.value })}
              />
            </Field>
            <Field
              label="Lignes maximum"
              required
              hint={`Entre ${REPORT_ROW_LIMIT_MIN} et ${REPORT_ROW_LIMIT_MAX} lignes.`}
            >
              <Input
                type="number"
                min={REPORT_ROW_LIMIT_MIN}
                max={REPORT_ROW_LIMIT_MAX}
                step={1}
                value={form.rowLimit}
                onChange={(event) => setForm({ ...form, rowLimit: event.target.value })}
              />
            </Field>
          </div>
          {availableKinds.length < REPORT_KINDS.length ? (
            <InlineNotice tone="info">
              Seuls les indicateurs autorisés par vos permissions de données sont proposés.
            </InlineNotice>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
