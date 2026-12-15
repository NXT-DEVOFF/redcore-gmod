'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Plus, RefreshCw, Server as ServerIcon } from 'lucide-react';
import type { ServerView } from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { formatNumber, formatPercent, formatRelative, ENVIRONMENT_LABELS } from '@/lib/format';
import { useToast } from '@/components/toast';
import { Button, Card, Input, Select, Textarea } from '@/components/ui';
import {
  Badge,
  CodeBlock,
  CopyButton,
  EmptyState,
  Field,
  InlineNotice,
  LoadingBlock,
  Modal,
  Table,
  Td,
  Th,
} from '@/components/overlay';
import { StatusPill } from '@/components/status-pill';

interface CreateForm {
  name: string;
  environment: string;
  maxPlayers: string;
  ip: string;
  port: string;
  region: string;
  description: string;
  pterodactylIdentifier: string;
}

const EMPTY_FORM: CreateForm = {
  name: '',
  environment: 'PRODUCTION',
  maxPlayers: '32',
  ip: '',
  port: '',
  region: '',
  description: '',
  pterodactylIdentifier: '',
};

export default function ServersPage(): React.ReactElement {
  const router = useRouter();
  const toast = useToast();
  const { can } = useSession();
  const { data, loading, error, reload } = useAsync<{ servers: ServerView[] }>(() =>
    api<{ servers: ServerView[] }>('/servers'),
  );

  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState<CreateForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [createdToken, setCreatedToken] = React.useState<{ name: string; token: string; id: string } | null>(
    null,
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('new') === '1') setCreateOpen(true);
  }, []);

  const servers = data?.servers ?? [];

  const update = (key: keyof CreateForm, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const response = await api<{ server: ServerView; agentToken: string }>('/servers', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          environment: form.environment,
          maxPlayers: Number.parseInt(form.maxPlayers, 10) || 32,
          ...(form.ip.trim() ? { ip: form.ip.trim() } : {}),
          ...(form.port.trim() ? { port: Number.parseInt(form.port, 10) } : {}),
          ...(form.region.trim() ? { region: form.region.trim() } : {}),
          ...(form.description.trim() ? { description: form.description.trim() } : {}),
          ...(form.pterodactylIdentifier.trim()
            ? { pterodactylIdentifier: form.pterodactylIdentifier.trim() }
            : {}),
        }),
      });
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      setCreatedToken({ name: response.server.name, token: response.agentToken, id: response.server.id });
      await reload(true);
      toast.success('Serveur cree', "Conservez le jeton agent : il ne sera plus affiche.");
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Flotte</p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">Serveurs</h1>
          <p className="mt-0.5 text-[12px] text-faint">
            {servers.length} serveur(s) · agents et Pterodactyl supervisees depuis une seule interface
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void reload(false)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {can('servers.manage') ? (
            <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Ajouter un serveur
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <InlineNotice tone="danger" title="Chargement impossible">
          {error}
        </InlineNotice>
      ) : null}

      <Card>
        {loading && !data ? (
          <LoadingBlock />
        ) : servers.length === 0 ? (
          <EmptyState
            icon={<ServerIcon className="h-5 w-5" />}
            title="Aucun serveur enregistre"
            description="Creez votre premier serveur pour generer un jeton d'agent et commencer la supervision reelle."
            action={
              can('servers.manage') ? (
                <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Creer un serveur
                </Button>
              ) : null
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Serveur</Th>
                <Th>Etat</Th>
                <Th>Agent</Th>
                <Th>Joueurs</Th>
                <Th>CPU / RAM</Th>
                <Th>Pterodactyl</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {servers.map((server) => (
                <tr key={server.id} className="transition-colors hover:bg-raised/40">
                  <Td>
                    <Link href={`/servers/${server.id}`} className="group block">
                      <span className="flex items-center gap-2">
                        <span className="text-[13px] font-medium text-ink group-hover:text-white">
                          {server.name}
                        </span>
                        <Badge tone={server.environment === 'PRODUCTION' ? 'accent' : 'muted'}>
                          {ENVIRONMENT_LABELS[server.environment] ?? server.environment}
                        </Badge>
                      </span>
                      <span className="mt-0.5 block font-mono text-[10.5px] text-faint">
                        {server.slug}
                        {server.region ? ` · ${server.region}` : ''}
                      </span>
                    </Link>
                  </Td>
                  <Td>
                    <StatusPill status={server.maintenance ? 'MAINTENANCE' : server.status} />
                  </Td>
                  <Td>
                    <span className={server.agent.online ? 'text-success' : 'text-faint'}>
                      {server.agent.online ? 'Connecte' : 'Hors ligne'}
                    </span>
                    <span className="mt-0.5 block text-[10.5px] text-faint">
                      {server.agent.configured
                        ? server.agent.lastSeenAt
                          ? formatRelative(server.agent.lastSeenAt)
                          : 'jamais vu'
                        : 'jeton absent'}
                    </span>
                  </Td>
                  <Td>
                    <span className="text-ink">
                      {server.live.players}/{server.live.maxPlayers}
                    </span>
                  </Td>
                  <Td>
                    <span className="text-ink">{formatPercent(server.live.cpuPercent)}</span>
                    <span className="mt-0.5 block text-[10.5px] text-faint">
                      {server.live.ramMb ? `${formatNumber(server.live.ramMb)} Mo` : '—'}
                    </span>
                  </Td>
                  <Td>
                    {server.pterodactyl.linked ? (
                      <Badge tone="info">Associe</Badge>
                    ) : (
                      <span className="text-[11.5px] text-faint">Non associe</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    <Link href={`/servers/${server.id}`}>
                      <Button size="sm" variant="secondary">
                        Ouvrir
                      </Button>
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {/* Creation */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Ajouter un serveur"
        description="Un jeton d'agent unique sera genere. Il s'affiche une seule fois."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setCreateOpen(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={submitting} onClick={(event) => void submit(event)}>
              Creer le serveur
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-3.5">
          <Field label="Nom du serveur" required>
            <Input
              required
              minLength={2}
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="DarkRP — Serveur principal"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Environnement" required>
              <Select value={form.environment} onChange={(event) => update('environment', event.target.value)}>
                <option value="PRODUCTION">Production</option>
                <option value="STAGING">Preproduction</option>
                <option value="TEST">Test</option>
                <option value="DEV">Developpement</option>
              </Select>
            </Field>
            <Field label="Slots" required>
              <Input
                type="number"
                min={1}
                max={512}
                value={form.maxPlayers}
                onChange={(event) => update('maxPlayers', event.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="IP / hote" className="sm:col-span-2">
              <Input
                value={form.ip}
                onChange={(event) => update('ip', event.target.value)}
                placeholder="play.reseau.fr"
              />
            </Field>
            <Field label="Port">
              <Input
                type="number"
                min={1}
                max={65535}
                value={form.port}
                onChange={(event) => update('port', event.target.value)}
                placeholder="27015"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Region">
              <Input
                value={form.region}
                onChange={(event) => update('region', event.target.value)}
                placeholder="Europe de l'Ouest"
              />
            </Field>
            <Field
              label="Identifiant Pterodactyl"
              hint="Visible dans le panel, ex. 1a2b3c4d (optionnel)."
            >
              <Input
                value={form.pterodactylIdentifier}
                onChange={(event) => update('pterodactylIdentifier', event.target.value)}
                placeholder="1a2b3c4d"
              />
            </Field>
          </div>

          <Field label="Description">
            <Textarea
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              placeholder="Role du serveur dans le reseau…"
              className="min-h-16"
            />
          </Field>

          {formError ? <InlineNotice tone="danger">{formError}</InlineNotice> : null}
        </form>
      </Modal>

      {/* Jeton agent */}
      <Modal
        open={Boolean(createdToken)}
        onClose={() => setCreatedToken(null)}
        title="Jeton agent REDCORE"
        description="Conservez ce jeton maintenant : il ne peut plus etre affiche ensuite."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setCreatedToken(null)}>
              Fermer
            </Button>
            {createdToken ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  const id = createdToken.id;
                  setCreatedToken(null);
                  router.push(`/servers/${id}?tab=agent`);
                }}
              >
                Voir les instructions
              </Button>
            ) : null}
          </>
        }
      >
        {createdToken ? (
          <div className="space-y-3">
            <InlineNotice tone="warning" title="Conservation obligatoire">
              Ce jeton authentifie l’addon Lua de <strong>{createdToken.name}</strong>. Stockez-le dans un
              gestionnaire de secrets. En cas de fuite, revoquez-le immediatement depuis l’onglet Agent.
            </InlineNotice>

            <div className="rounded-lg border border-line bg-void/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <code className="break-all font-mono text-[11.5px] text-accent-bright">
                  {createdToken.token}
                </code>
                <CopyButton value={createdToken.token} label="" />
              </div>
            </div>

            <CodeBlock>{`// server.cfg (ConVars REDCORE)
redcore_api_url   "http://VOTRE_API:4000"
redcore_server_id "${createdToken.id}"
redcore_token     "${createdToken.token}"`}</CodeBlock>
            <p className="text-[11.5px] leading-relaxed text-faint">
              Le jeton ne doit jamais etre envoye aux clients : il reste dans la configuration serveur
              et n’est transmis qu’au backend par l’addon.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
