'use client';

import * as React from 'react';
import { CheckCircle2, KeyRound, Link2, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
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
  CopyButton,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Switch,
} from '@/components/ui';

interface DiscordAccountView {
  discordId: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
  linkedAt: string;
}

interface DiscordIntegrationView {
  configured: boolean;
  enabled: boolean;
  clientId: string | null;
  publicKey: string | null;
  guildId: string | null;
  clientSecretMasked: string | null;
  botTokenMasked: string | null;
  botTokenSet: boolean;
  commandsRegisteredAt: string | null;
  updatedAt: string | null;
  account: DiscordAccountView | null;
}

export default function DiscordPanel(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('discord.manage');
  const data = useAsync<DiscordIntegrationView>(() => api<DiscordIntegrationView>('/discord/integration'));
  const [form, setForm] = React.useState({
    clientId: '',
    clientSecret: '',
    botToken: '',
    publicKey: '',
    guildId: '',
    enabled: true,
  });
  const [saving, setSaving] = React.useState(false);
  const [registering, setRegistering] = React.useState(false);
  const [linking, setLinking] = React.useState(false);
  const [unlinking, setUnlinking] = React.useState(false);
  const [redirectUri, setRedirectUri] = React.useState('');

  React.useEffect(() => {
    setRedirectUri(`${window.location.origin}/api/discord/oauth/callback`);
    const params = new URLSearchParams(window.location.search);
    const result = params.get('discord');
    if (result === 'linked') {
      toast.success('Compte Discord lie', 'Vous pouvez maintenant utiliser les commandes slash.');
    } else if (result === 'error') {
      toast.error('Liaison Discord impossible', 'La liaison a echoue ou a ete annulee.');
    }
    if (result) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [toast]);

  React.useEffect(() => {
    if (!data.data) return;
    setForm({
      clientId: data.data.clientId ?? '',
      clientSecret: '',
      botToken: '',
      publicKey: data.data.publicKey ?? '',
      guildId: data.data.guildId ?? '',
      enabled: data.data.enabled,
    });
  }, [data.data]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api<DiscordIntegrationView>('/discord/integration', {
        method: 'PUT',
        body: JSON.stringify({
          clientId: form.clientId.trim(),
          publicKey: form.publicKey.trim(),
          guildId: form.guildId.trim() || undefined,
          enabled: form.enabled,
          ...(form.clientSecret.trim() ? { clientSecret: form.clientSecret.trim() } : {}),
          ...(form.botToken.trim() ? { botToken: form.botToken.trim() } : {}),
        }),
      });
      setForm((current) => ({ ...current, clientSecret: '', botToken: '' }));
      toast.success('Application Discord enregistree');
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const register = async () => {
    setRegistering(true);
    try {
      const result = await api<{ scope: string; count: number; clearedGlobal?: boolean }>(
        '/discord/commands/register',
        { method: 'POST' },
      );
      toast.success(
        'Commandes slash enregistrees',
        `${result.count} commande(s) ${result.scope === 'guild' ? 'sur le serveur' : 'globalement'}${result.clearedGlobal ? ' · doublons globaux nettoyes' : ''}.`,
      );
      await data.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setRegistering(false);
    }
  };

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

  const unlink = async () => {
    if (!window.confirm('Delier votre compte Discord de REDCORE ?')) return;
    setUnlinking(true);
    try {
      await api('/discord/link', { method: 'DELETE' });
      toast.success('Compte Discord delie');
      await data.reload(true);
    } catch (caught) {
      toast.error('Deliaison impossible', errorMessage(caught));
    } finally {
      setUnlinking(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Application Discord"
        subtitle="OAuth, commandes slash et endpoint d interactions signe Ed25519"
        action={
          <Badge tone={data.data?.configured ? (data.data.enabled ? 'success' : 'warning') : 'muted'}>
            {data.data?.configured ? (data.data.enabled ? 'Active' : 'Desactivee') : 'Non configuree'}
          </Badge>
        }
      />
      <CardBody className="space-y-4">
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (
          <form onSubmit={save} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Client ID" hint="Developer Portal > General Information > Application ID" required>
                <Input
                  value={form.clientId}
                  disabled={!canManage}
                  onChange={(event) => setForm({ ...form, clientId: event.target.value })}
                  placeholder="123456789012345678"
                  inputMode="numeric"
                  pattern="[0-9]{17,20}"
                />
              </Field>
              <Field label="Guild ID (optionnel)" hint="Si renseigne, les commandes sont enregistrees sur ce serveur uniquement.">
                <Input
                  value={form.guildId}
                  disabled={!canManage}
                  onChange={(event) => setForm({ ...form, guildId: event.target.value })}
                  placeholder="123456789012345678"
                  inputMode="numeric"
                  pattern="[0-9]{17,20}"
                />
              </Field>
            </div>

            <Field
              label="Public Key"
              hint="Developer Portal > General Information > Public Key. Utilisee pour verifier la signature des interactions."
              required
            >
              <Input
                value={form.publicKey}
                disabled={!canManage}
                onChange={(event) => setForm({ ...form, publicKey: event.target.value })}
                placeholder="Hexadecimale de 64 caracteres"
                className="font-mono text-[11px]"
                pattern="[a-fA-F0-9]{64}"
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Client Secret"
                hint={
                  data.data?.clientSecretMasked
                    ? `Actuel : ${data.data.clientSecretMasked} — laisser vide pour conserver`
                    : 'Developer Portal > OAuth2'
                }
              >
                <Input
                  type="password"
                  value={form.clientSecret}
                  disabled={!canManage}
                  onChange={(event) => setForm({ ...form, clientSecret: event.target.value })}
                  placeholder="Secret OAuth2"
                  autoComplete="new-password"
                />
              </Field>
              <Field
                label="Bot Token"
                hint={
                  data.data?.botTokenMasked
                    ? `Actuel : ${data.data.botTokenMasked} — laisser vide pour conserver`
                    : 'Developer Portal > Bot > Reset Token'
                }
              >
                <Input
                  type="password"
                  value={form.botToken}
                  disabled={!canManage}
                  onChange={(event) => setForm({ ...form, botToken: event.target.value })}
                  placeholder="Token du bot"
                  autoComplete="new-password"
                />
              </Field>
            </div>

            <Switch
              checked={form.enabled}
              onChange={(enabled) => setForm({ ...form, enabled })}
              disabled={!canManage}
              label="Application active"
              description="Desactivez pour refuser toute nouvelle interaction et toute liaison OAuth."
            />

            <div className="rounded-lg border border-line bg-base/40 p-3">
              <p className="text-[11.5px] font-medium text-ink">Redirect URI a declarer dans Discord</p>
              <p className="mt-1 text-[11px] text-faint">
                Developer Portal &gt; OAuth2 &gt; Redirects. Doit correspondre exactement.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-base px-2 py-1.5 font-mono text-[10.5px] text-muted">
                  {redirectUri || 'Chargement…'}
                </code>
                <CopyButton value={redirectUri} label="Copier" />
              </div>
            </div>

            {canManage ? (
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="submit" size="sm" variant="primary" loading={saving}>
                  <ShieldCheck className="h-3.5 w-3.5" /> Enregistrer
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={registering}
                  disabled={!data.data?.configured || !data.data.botTokenSet}
                  onClick={() => void register()}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Enregistrer les commandes
                </Button>
              </div>
            ) : null}
          </form>
        )}

        <div className="rounded-lg border border-line bg-base/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                <Link2 className="h-3.5 w-3.5 text-accent-bright" /> Mon compte Discord
              </p>
              {data.data?.account ? (
                <p className="mt-1 text-[11.5px] text-muted">
                  {data.data.account.globalName || data.data.account.username} (@{data.data.account.username})
                  <span className="text-faint"> · {data.data.account.discordId}</span>
                </p>
              ) : (
                <p className="mt-1 text-[11.5px] text-faint">
                  Aucun compte lie. La liaison permet d associer votre compte Discord a votre compte REDCORE.
                </p>
              )}
            </div>
            {data.data?.account ? (
              <Button
                type="button"
                size="sm"
                variant="danger"
                loading={unlinking}
                onClick={() => void unlink()}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delier
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={linking}
                disabled={!data.data?.configured || !data.data.enabled || !data.data.clientSecretMasked}
                onClick={() => void link()}
              >
                <Link2 className="h-3.5 w-3.5" /> Lier mon compte
              </Button>
            )}
          </div>
          {data.data?.commandsRegisteredAt ? (
            <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-success">
              <CheckCircle2 className="h-3 w-3" /> Commandes enregistrees le{' '}
              {new Date(data.data.commandsRegisteredAt).toLocaleString('fr-FR')}
            </p>
          ) : (
            <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-warning">
              <KeyRound className="h-3 w-3" /> Commandes slash non enregistrees.
            </p>
          )}
        </div>

        {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

        <InlineNotice tone="info" title="Secrets proteges">
          Le secret OAuth2 et le token du bot sont chiffres en AES-256-GCM cote serveur et ne sont jamais
          renvoyes au navigateur. Le endpoint <code>/api/discord/interactions</code> verifie la signature
          Ed25519 sur le corps brut avant toute lecture.
        </InlineNotice>
      </CardBody>
    </Card>
  );
}
