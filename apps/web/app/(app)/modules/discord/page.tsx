'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Link2, MessageSquare, RefreshCw, Send, Settings, XCircle } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { useToast } from '@/components/toast';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  InlineNotice,
  LoadingBlock,
  StatCard,
  Textarea,
} from '@/components/ui';

interface DiscordStatus {
  configured: boolean;
  enabled: boolean;
  webhookMasked: string | null;
  webhookValid: boolean;
  updatedAt: string | null;
  application?: {
    configured: boolean;
    enabled: boolean;
    clientId: string | null;
    publicKeySet: boolean;
    clientSecretSet: boolean;
    botTokenSet: boolean;
    guildId: string | null;
    commandsRegisteredAt: string | null;
  };
  account?: { discordId: string; username: string; globalName: string | null } | null;
  capabilities: Array<{ key: string; label: string; available: boolean; requires?: string }>;
}

export default function DiscordPage(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('discord.manage');
  const data = useAsync<DiscordStatus>(() => api('/discord/status'), []);
  const [message, setMessage] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [linking, setLinking] = React.useState(false);

  const link = async () => {
    setLinking(true);
    try {
      const result = await api<{ url: string }>('/discord/oauth/start');
      window.location.href = result.url;
    } catch (caught) {
      toast.error('Liaison impossible', errorMessage(caught));
      setLinking(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      const result = await api<{ messageId: string | null }>('/discord/test', { method: 'POST', body: '{}' });
      toast.success('Message de test envoye', result.messageId ? `Message ${result.messageId}` : 'Webhook accepte.');
    } catch (caught) {
      toast.error('Test impossible', errorMessage(caught));
    } finally {
      setTesting(false);
    }
  };

  const send = async () => {
    if (!message.trim()) return;
    setSending(true);
    try {
      await api('/discord/messages', {
        method: 'POST',
        body: JSON.stringify({ content: message.trim() }),
      });
      setMessage('');
      toast.success('Message publie sur Discord');
    } catch (caught) {
      toast.error('Publication impossible', errorMessage(caught));
    } finally {
      setSending(false);
    }
  };

  const status = data.data;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Pilotage</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <MessageSquare className="h-5 w-5 text-accent-bright" /> Discord
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Webhooks de patch notes, messages administratifs et alertes d automatisation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
          {status?.application?.configured && !status.account ? (
            <Button size="sm" variant="secondary" loading={linking} onClick={() => void link()}>
              <Link2 className="h-3.5 w-3.5" /> Lier mon compte
            </Button>
          ) : null}
          <Link href="/settings/integrations">
            <Button size="sm" variant="secondary">
              <Settings className="h-3.5 w-3.5" /> Configurer
            </Button>
          </Link>
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}
      {data.loading && !data.data ? <LoadingBlock /> : null}

      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Webhook" value={status?.configured ? 'Configure' : 'Absent'} tone={status?.configured ? 'success' : 'warning'} />
        <StatCard label="Webhook actif" value={status?.enabled ? 'Actif' : 'Desactive'} tone={status?.enabled ? 'success' : 'warning'} />
        <StatCard
          label="Application Discord"
          value={status?.application?.configured ? (status.application.enabled ? 'Active' : 'Desactivee') : 'Absente'}
          tone={status?.application?.configured && status.application.enabled ? 'success' : 'warning'}
        />
        <StatCard label="Derniere configuration" value={status?.updatedAt ? formatDateTime(status.updatedAt) : '—'} />
      </div>

      <Card>
        <CardHeader
          title="Connexion Discord"
          subtitle={status?.webhookMasked ?? 'Aucun webhook enregistre.'}
          action={
            <Badge tone={status?.webhookValid ? 'success' : 'warning'}>
              {status?.webhookValid ? 'URL valide' : 'A verifier'}
            </Badge>
          }
        />
        <CardBody className="space-y-3">
          {!status?.configured ? (
            <InlineNotice tone="warning" title="Webhook non configure">
              Ajoutez un webhook Discord dans <Link className="text-accent-bright" href="/settings/patchnotes">Parametres &gt; Patch notes</Link>.
              Le webhook reste chiffre cote serveur et n est jamais renvoye au navigateur.
            </InlineNotice>
          ) : !status.enabled ? (
            <InlineNotice tone="warning" title="Integration desactivee">
              Le webhook existe mais l integration est desactivee dans les parametres.
            </InlineNotice>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" loading={testing} disabled={!canManage} onClick={() => void test()}>
                <Send className="h-3.5 w-3.5" /> Envoyer un test reel
              </Button>
              <span className="text-[11px] text-faint">Un message de verification est publie dans le salon du webhook.</span>
            </div>
          )}

          <Field label="Message administratif" hint="1900 caracteres maximum, mentions desactivees.">
            <Textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              className="min-h-20"
              placeholder="Maintenance planifiee a 21 h : le serveur redemarrera."
              disabled={!canManage || !status?.enabled}
            />
          </Field>
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="primary"
              loading={sending}
              disabled={!canManage || !status?.enabled || !message.trim()}
              onClick={() => void send()}
            >
              Publier sur Discord
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Capacites" subtitle="Etat reel des fonctions Discord, sans simulation." />
        <CardBody className="space-y-1.5">
          {(status?.capabilities ?? []).map((capability) => (
            <div key={capability.key} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-base/30 px-3 py-2">
              <div className="flex items-start gap-2">
                {capability.available ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                ) : (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
                )}
                <div>
                  <p className="text-[12px] text-ink">{capability.label}</p>
                  {!capability.available && capability.requires ? (
                    <p className="text-[10.5px] text-faint">Requis : {capability.requires}</p>
                  ) : null}
                </div>
              </div>
              <Badge tone={capability.available ? 'success' : 'muted'}>
                {capability.available ? 'Disponible' : 'Non disponible'}
              </Badge>
            </div>
          ))}
        </CardBody>
      </Card>

      {status?.application?.configured ? (
        <InlineNotice tone={status.application.enabled ? 'success' : 'warning'} title="Application Discord">
          {status.application.enabled
            ? `Application active${status.application.guildId ? ` sur le serveur ${status.application.guildId}` : ' globalement'}. `
            : 'Application enregistree mais desactivee. '}
          {status.account
            ? `Compte Discord lie : ${status.account.globalName || status.account.username}.`
            : 'Aucun compte Discord lie a votre compte REDCORE.'}
          {status.application.commandsRegisteredAt ? ' Commandes slash enregistrees.' : ' Commandes slash non enregistrees.'}
        </InlineNotice>
      ) : (
        <InlineNotice tone="info" title="Liaison de comptes et commandes slash">
          Renseignez l application Discord dans <Link className="text-accent-bright" href="/settings/integrations">Parametres &gt; Integrations</Link> :
          client ID, client secret, public key et bot token. Les fonctions seront activees apres enregistrement des
          commandes et verification reelle de la signature Discord.
        </InlineNotice>
      )}
    </div>
  );
}
