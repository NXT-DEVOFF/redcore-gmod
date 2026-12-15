'use client';

import * as React from 'react';
import { FileClock, RefreshCw, Search } from 'lucide-react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { formatDateTime, formatRelative } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CodeBlock,
  EmptyState,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Modal,
  Table,
  Td,
  Th,
} from '@/components/ui';

interface AuditEntry {
  id: string;
  actorId: string | null;
  actorLabel: string;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown;
  ip: string | null;
  at: string;
}

const PAGE_SIZE = 60;

function actionTone(action: string): 'danger' | 'warning' | 'success' | 'info' | 'muted' {
  if (/failed|locked|revoked|deleted|dismissed/i.test(action)) return 'danger';
  if (/created|confirmed|enabled|rotated/i.test(action)) return 'success';
  if (/updated|toggled|sync|action/i.test(action)) return 'warning';
  if (/login|logout|session/i.test(action)) return 'info';
  return 'muted';
}

export default function AuditPage(): React.ReactElement {
  const [action, setAction] = React.useState('');
  const [actor, setActor] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState<AuditEntry | null>(null);

  const list = useAsync<{
    total: number;
    page: number;
    pageSize: number;
    entries: AuditEntry[];
  }>(
    () =>
      api(
        `/audit?page=${page}&limit=${PAGE_SIZE}${action ? `&action=${encodeURIComponent(action)}` : ''}${
          actor ? `&actor=${encodeURIComponent(actor)}` : ''
        }`,
      ),
    [page, action, actor],
  );

  const entries = list.data?.entries ?? [];
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Systeme</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <FileClock className="h-5 w-5 text-accent-bright" /> Journal d’audit
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Tracabilite horodatee des connexions, actions staff, sanctions, cles API et changements sensibles.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void list.reload(true)}>
          <RefreshCw className="h-3.5 w-3.5" /> Actualiser
        </Button>
      </div>

      {list.error ? <InlineNotice tone="danger">{list.error}</InlineNotice> : null}

      <Card>
        <CardBody className="grid gap-2 sm:grid-cols-3">
          <Field label="Action">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
              <Input
                value={action}
                onChange={(event) => {
                  setAction(event.target.value.trim());
                  setPage(1);
                }}
                placeholder="auth.login, sanction…"
                className="pl-8"
              />
            </div>
          </Field>
          <Field label="Auteur">
            <Input
              value={actor}
              onChange={(event) => {
                setActor(event.target.value.trim());
                setPage(1);
              }}
              placeholder="E-mail ou nom"
            />
          </Field>
          <Field label="Volume">
            <div className="flex h-8.5 items-center rounded-lg border border-line bg-base px-2.5 text-[12px] text-muted">
              {list.data ? `${list.data.total} entree(s)` : 'Chargement…'}
            </div>
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Dernieres operations"
          subtitle="Aucune donnee sensible (mot de passe, jeton) n’est ecrite dans ce journal."
          action={<Badge tone="muted">{list.data?.total ?? 0}</Badge>}
        />
        {list.loading && !list.data ? (
          <LoadingBlock />
        ) : entries.length === 0 ? (
          <EmptyState
            icon={<FileClock className="h-5 w-5" />}
            title="Aucune entree"
            description="Les connexions, modifications de serveurs, sanctions et regles anticheat apparaitront ici."
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Action</Th>
                  <Th>Auteur</Th>
                  <Th>Cible</Th>
                  <Th>Adresse</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="transition-colors hover:bg-raised/40">
                    <Td className="whitespace-nowrap text-[11px]">
                      <span title={formatDateTime(entry.at)}>{formatRelative(entry.at)}</span>
                    </Td>
                    <Td>
                      <Badge tone={actionTone(entry.action)}>{entry.action}</Badge>
                    </Td>
                    <Td>
                      <span className="text-[12px] text-ink">{entry.actorName ?? entry.actorLabel}</span>
                      <span className="mt-0.5 block text-[10px] text-faint">{entry.actorLabel}</span>
                    </Td>
                    <Td className="max-w-[240px]">
                      <span className="block truncate text-[11.5px] text-muted">
                        {entry.targetType ?? '—'}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-faint">
                        {entry.targetId ?? ''}
                      </span>
                    </Td>
                    <Td className="font-mono text-[10.5px]">{entry.ip ?? '—'}</Td>
                    <Td>
                      <Button size="sm" variant="ghost" onClick={() => setSelected(entry)}>
                        Details
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between px-3 py-2.5">
              <p className="text-[11px] text-faint">
                Page {list.data?.page ?? 1} sur {totalPages}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Precedent
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Suivant
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Detail de l’entree"
        description={selected ? selected.action : undefined}
        wide
      >
        {selected ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <Info label="Auteur" value={`${selected.actorName ?? selected.actorLabel} (${selected.actorLabel})`} />
              <Info label="Date" value={formatDateTime(selected.at)} />
              <Info label="Cible" value={`${selected.targetType ?? '—'} ${selected.targetId ?? ''}`} />
              <Info label="Adresse IP" value={selected.ip ?? '—'} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Metadonnees</p>
              <div className="mt-1">
                <CodeBlock>{JSON.stringify(selected.metadata ?? {}, null, 2)}</CodeBlock>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="rounded-lg border border-line bg-base/50 px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-[0.08em] text-faint">{label}</p>
      <p className="mt-0.5 break-words text-[12px] text-ink">{value}</p>
    </div>
  );
}
