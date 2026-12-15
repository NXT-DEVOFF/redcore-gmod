'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  CheckCircle2,
  ImagePlus,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { ALL_PERMISSIONS, BRANDING_LOGO_MAX_BYTES, PERMISSION_GROUPS } from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useBranding } from '@/lib/branding';
import { useSession } from '@/lib/session';
import { useAsync } from '@/lib/use-async';
import { useToast } from '@/components/toast';
import PatchNotesPanel from './patch-notes-panel';
import DiscordPanel from './discord-panel';
import { BillingPanel } from './billing-panel';
import { formatDateTime, formatRelative } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CodeBlock,
  CopyButton,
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
  Th,
} from '@/components/ui';

const TABS = [
  { key: 'branding', label: 'Marque', permission: 'settings.view' },
  { key: 'patchnotes', label: 'Patch notes', permission: 'discord.manage' },
  { key: 'integrations', label: 'Integrations', permission: 'settings.view' },
  { key: 'billing', label: 'Facturation', permission: 'settings.view' },
  { key: 'staff', label: 'Equipe & roles', permission: 'staff.view' },
  { key: 'audit', label: "Journal d'audit", permission: 'audit.view' },
  { key: 'security', label: 'Securite', permission: null },
  { key: 'api', label: 'Cles API', permission: 'api.view' },
] as const;

export default function SettingsTabPage(): React.ReactElement {
  const params = useParams<{ tab?: string }>();
  const { can } = useSession();
  const tab = typeof params?.tab === 'string' ? params.tab : 'integrations';
  const definition = TABS.find((entry) => entry.key === tab);

  if (!definition) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState
          title="Section inconnue"
          description="Cette page de parametres n'existe pas."
          action={
            <Link href="/settings/integrations">
              <Button size="sm" variant="primary">
                Retour aux integrations
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const denied = definition.permission ? !can(definition.permission) : false;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Configuration</p>
        <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">Parametres</h1>
        <p className="mt-0.5 text-[12px] text-faint">
          Integrations, equipe, tracabilite et securite du compte.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-line pb-px">
        {TABS.map((entry) => (
          <Link
            key={entry.key}
            href={`/settings/${entry.key}`}
            className={
              entry.key === tab
                ? 'relative px-3 py-2.5 text-[12.5px] font-medium text-ink'
                : 'px-3 py-2.5 text-[12.5px] text-faint hover:text-muted'
            }
          >
            {entry.label}
            {entry.key === tab ? (
              <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />
            ) : null}
          </Link>
        ))}
      </div>

      {denied ? (
        <InlineNotice tone="danger" title="Acces refuse">
          Votre role ne dispose pas de la permission <code>{definition.permission}</code>.
        </InlineNotice>
      ) : tab === 'branding' ? (
        <BrandingPanel />
      ) : tab === 'patchnotes' ? (
        <PatchNotesPanel />
      ) : tab === 'integrations' ? (
        <IntegrationsPanel />
      ) : tab === 'billing' ? (
        <BillingPanel />
      ) : tab === 'staff' ? (
        <StaffPanel />
      ) : tab === 'audit' ? (
        <AuditPanel />
      ) : tab === 'security' ? (
        <SecurityPanel />
      ) : (
        <ApiKeysPanel />
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Integrations */

interface PterodactylConfig {
  configured: boolean;
  enabled: boolean;
  baseUrl: string | null;
  applicationKeyMasked: string | null;
  clientKeyMasked: string | null;
  updatedAt: string | null;
}

interface ModuleRow {
  key: string;
  label: string;
  summary: string;
  phase: number;
  status: string;
  enabled: boolean;
}

function IntegrationsPanel(): React.ReactElement {
  const toast = useToast();
  const { can, reload: reloadSession } = useSession();
  const config = useAsync<PterodactylConfig>(() => api<PterodactylConfig>('/settings/pterodactyl'));
  const modules = useAsync<{ modules: ModuleRow[] }>(() => api<{ modules: ModuleRow[] }>('/settings/modules'));

  const [form, setForm] = React.useState({
    baseUrl: '',
    applicationKey: '',
    clientKey: '',
    enabled: true,
  });
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{
    ok: boolean;
    latencyMs: number;
    application: { reachable: boolean; message: string };
    client: { reachable: boolean; message: string };
  } | null>(null);
  const [remoteServers, setRemoteServers] = React.useState<
    { id: number; identifier: string; name: string; node: string | null; status: string | null; suspended: boolean }[]
  >([]);
  const canManage = can('settings.manage');

  React.useEffect(() => {
    if (!config.data) return;
    setForm({
      baseUrl: config.data.baseUrl ?? '',
      applicationKey: '',
      clientKey: '',
      enabled: config.data.enabled,
    });
  }, [config.data]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      await api('/settings/pterodactyl', {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: form.baseUrl.trim(),
          enabled: form.enabled,
          ...(form.applicationKey.trim() ? { applicationKey: form.applicationKey.trim() } : {}),
          ...(form.clientKey.trim() ? { clientKey: form.clientKey.trim() } : {}),
        }),
      });
      setForm((current) => ({ ...current, applicationKey: '', clientKey: '' }));
      toast.success('Configuration Pterodactyl enregistree');
      await config.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await api<typeof testResult>('/settings/pterodactyl/test', { method: 'POST' });
      setTestResult(result);
      if (result?.ok) toast.success('Les deux cles sont valides');
      else toast.error('Test partiel', 'Une ou plusieurs cles ont ete refusees.');
    } catch (caught) {
      toast.error('Test impossible', errorMessage(caught));
    } finally {
      setTesting(false);
    }
  };

  const loadRemote = async () => {
    try {
      const result = await api<{ servers: typeof remoteServers }>('/settings/pterodactyl/servers');
      setRemoteServers(result.servers);
      if (result.servers.length === 0) toast.info('Aucun serveur retourne par le panel');
    } catch (caught) {
      toast.error('Lecture du panel impossible', errorMessage(caught));
    }
  };

  const toggleModule = async (key: string, enabled: boolean) => {
    if (!modules.data) return;
    const next = modules.data.modules.map((module) => (module.key === key ? { ...module, enabled } : module));
    modules.setData({ modules: next });
    try {
      await api(`/settings/modules/${key}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
      await reloadSession();
    } catch (caught) {
      toast.error('Module non modifie', errorMessage(caught));
      await modules.reload(true);
    }
  };

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="Pterodactyl"
          subtitle="Les cles sont chiffrees en AES-256-GCM et ne quittent jamais le backend"
          action={
            <Badge tone={config.data?.configured ? 'success' : 'muted'}>
              {config.data?.configured ? 'Configure' : 'Non configure'}
            </Badge>
          }
        />
        <CardBody className="space-y-4">
          {config.loading && !config.data ? (
            <LoadingBlock />
          ) : (
            <form onSubmit={save} className="space-y-3.5">
              <Field label="URL du panel" hint="Ex. https://panel.reseau.fr" required>
                <Input
                  value={form.baseUrl}
                  disabled={!canManage}
                  onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
                  placeholder="https://panel.reseau.fr"
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Cle application"
                  hint={
                    config.data?.applicationKeyMasked
                      ? `Actuelle : ${config.data.applicationKeyMasked} — laisser vide pour conserver`
                      : 'Permission lecture de l’inventaire'
                  }
                >
                  <Input
                    type="password"
                    value={form.applicationKey}
                    disabled={!canManage}
                    onChange={(event) => setForm({ ...form, applicationKey: event.target.value })}
                    placeholder="ptla_…"
                  />
                </Field>
                <Field
                  label="Cle client"
                  hint={
                    config.data?.clientKeyMasked
                      ? `Actuelle : ${config.data.clientKeyMasked} — laisser vide pour conserver`
                      : 'Ressources, alimentation, commandes'
                  }
                >
                  <Input
                    type="password"
                    value={form.clientKey}
                    disabled={!canManage}
                    onChange={(event) => setForm({ ...form, clientKey: event.target.value })}
                    placeholder="ptlc_…"
                  />
                </Field>
              </div>

              <Switch
                checked={form.enabled}
                onChange={(enabled) => setForm({ ...form, enabled })}
                disabled={!canManage}
                label="Integration active"
                description="Desactivez pour couper tout appel au panel sans supprimer les cles."
              />

              {testResult ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-line bg-base/40 p-2.5">
                    <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink">
                      {testResult.application.reachable ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-danger" />
                      )}
                      Cle application
                    </p>
                    <p className="mt-0.5 text-[11px] text-faint">{testResult.application.message}</p>
                  </div>
                  <div className="rounded-lg border border-line bg-base/40 p-2.5">
                    <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink">
                      {testResult.client.reachable ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-danger" />
                      )}
                      Cle client
                    </p>
                    <p className="mt-0.5 text-[11px] text-faint">{testResult.client.message}</p>
                  </div>
                  <p className="text-[10.5px] text-faint sm:col-span-2">
                    Latence du panel : {testResult.latencyMs} ms
                  </p>
                </div>
              ) : null}

              {canManage ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => void test()} loading={testing}>
                    <ShieldCheck className="h-3.5 w-3.5" /> Tester les cles
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => void loadRemote()} disabled={!config.data?.configured}>
                    <Link2 className="h-3.5 w-3.5" /> Lister les serveurs du panel
                  </Button>
                  <Button type="submit" size="sm" variant="primary" loading={saving}>
                    Enregistrer
                  </Button>
                </div>
              ) : null}
            </form>
          )}

          {remoteServers.length > 0 ? (
            <div className="rounded-lg border border-line">
              <p className="border-b border-line px-3 py-2 text-[11.5px] font-medium text-ink">
                Serveurs disponibles sur le panel
              </p>
              <Table>
                <thead>
                  <tr>
                    <Th>Nom</Th>
                    <Th>Identifiant</Th>
                    <Th>Noeud</Th>
                    <Th>Statut</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {remoteServers.map((server) => (
                    <tr key={server.id}>
                      <Td>{server.name}</Td>
                      <Td className="font-mono text-[10.5px]">{server.identifier}</Td>
                      <Td>{server.node ?? '—'}</Td>
                      <Td>
                        <Badge tone={server.suspended ? 'danger' : 'muted'}>
                          {server.suspended ? 'Suspendu' : server.status ?? 'inconnu'}
                        </Badge>
                      </Td>
                      <Td className="text-right">
                        <CopyButton value={server.identifier} label="Copier" />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          ) : null}

          <InlineNotice tone="info" title="Aucun secret dans le navigateur">
            Les cles sont enregistrees chiffrees cote serveur. L’API ne renvoie qu’un prefixe masque, et aucune
            requete Pterodactyl n’est emise depuis le navigateur.
          </InlineNotice>
        </CardBody>
      </Card>

      <DiscordPanel />

      <Card>
        <CardHeader
          title="Catalogue de modules"
          subtitle="Activez ou desactivez les domaines fonctionnels du reseau"
          action={<Badge tone="muted">{modules.data?.modules.length ?? 0} modules</Badge>}
        />
        <CardBody>
          {modules.loading && !modules.data ? (
            <LoadingBlock />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {(modules.data?.modules ?? []).map((module) => (
                <div
                  key={module.key}
                  className="flex items-start justify-between gap-3 rounded-lg border border-line bg-base/30 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[12px] font-medium text-ink">{module.label}</p>
                      <Badge tone={module.status === 'live' ? 'success' : module.status === 'partial' ? 'warning' : 'muted'}>
                        {module.status === 'live' ? 'Actif' : module.status === 'partial' ? 'Partiel' : `Phase ${module.phase}`}
                      </Badge>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[10.5px] text-faint">{module.summary}</p>
                  </div>
                  <Switch
                    checked={module.enabled}
                    onChange={(enabled) => void toggleModule(module.key, enabled)}
                    label={module.label}
                    disabled={!canManage}
                  />
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- Branding */

interface BrandingRow {
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  logoDataUrl: string | null;
  updatedAt: string | null;
}

function BrandingPanel(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const { refresh: refreshBranding } = useBranding();
  const canManage = can('settings.manage');
  const data = useAsync<BrandingRow>(() => api<BrandingRow>('/settings/branding'));
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    name: '',
    shortName: '',
    tagline: '',
    description: '',
    logoDataUrl: null as string | null,
  });

  React.useEffect(() => {
    if (!data.data) return;
    setForm({
      name: data.data.name,
      shortName: data.data.shortName,
      tagline: data.data.tagline,
      description: data.data.description,
      logoDataUrl: data.data.logoDataUrl,
    });
  }, [data.data]);

  const chooseLogo = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Format refuse', 'Utilisez un fichier PNG, JPEG ou WebP.');
      return;
    }
    if (file.size > BRANDING_LOGO_MAX_BYTES) {
      toast.error('Logo trop volumineux', `La limite est de ${Math.round(BRANDING_LOGO_MAX_BYTES / 1024)} Ko.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((current) => ({ ...current, logoDataUrl: reader.result as string }));
      }
    };
    reader.onerror = () => toast.error('Lecture impossible', 'Le fichier image n’a pas pu etre lu.');
    reader.readAsDataURL(file);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage) return;
    setSaving(true);
    try {
      await api<BrandingRow>('/settings/branding', {
        method: 'PUT',
        body: JSON.stringify({
          name: form.name.trim(),
          shortName: form.shortName.trim().toUpperCase(),
          tagline: form.tagline.trim(),
          description: form.description.trim(),
          logoDataUrl: form.logoDataUrl,
        }),
      });
      await data.reload(true);
      await refreshBranding();
      toast.success('Marque mise a jour', 'Le login, la navigation et le favicon utilisent les nouvelles valeurs.');
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="Identite du site"
          subtitle="Nom, logo et textes affiches sur le login et dans la navigation"
          action={
            <Badge tone={data.data?.updatedAt ? 'success' : 'muted'}>
              {data.data?.updatedAt ? 'Personnalisee' : 'Valeurs par defaut'}
            </Badge>
          }
        />
        <CardBody className="space-y-4">
          {data.loading && !data.data ? (
            <LoadingBlock />
          ) : (
            <form onSubmit={save} className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-base/30 p-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-accent/40 bg-accent-soft text-[18px] font-bold text-accent-bright">
                  {form.logoDataUrl ? (
                    <img src={form.logoDataUrl} alt="Apercu du logo" className="h-full w-full object-contain" />
                  ) : (
                    form.shortName || 'RC'
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-medium text-ink">Logo du site</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-faint">
                    PNG, JPEG ou WebP, {Math.round(BRANDING_LOGO_MAX_BYTES / 1024)} Ko maximum. Le SVG est refuse
                    pour eviter l’injection de scripts. Le fichier est stocke cote API et n’est jamais expose comme
                    chemin arbitraire.
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="branding-logo"
                      className={
                        canManage
                          ? 'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-muted transition-colors hover:bg-raised hover:text-ink'
                          : 'inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-faint opacity-60'
                      }
                    >
                      <ImagePlus className="h-3.5 w-3.5" /> Choisir un fichier
                    </label>
                    <input
                      id="branding-logo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={!canManage}
                      onChange={chooseLogo}
                    />
                    {form.logoDataUrl ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!canManage}
                        onClick={() => setForm((current) => ({ ...current, logoDataUrl: null }))}
                      >
                        <Trash2 className="h-3 w-3" /> Retirer
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
                <Field label="Nom du site" hint="Affiche dans la sidebar, le login et le titre du navigateur." required>
                  <Input
                    value={form.name}
                    maxLength={80}
                    disabled={!canManage}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="REDCORE"
                    required
                  />
                </Field>
                <Field label="Nom court" hint="1 a 4 caracteres, sans espace." required>
                  <Input
                    value={form.shortName}
                    maxLength={4}
                    disabled={!canManage}
                    onChange={(event) => setForm({ ...form, shortName: event.target.value.toUpperCase() })}
                    placeholder="RC"
                    required
                    pattern="[A-Za-z0-9]{1,4}"
                  />
                </Field>
              </div>

              <Field label="Accroche" hint="Sous-titre court affiche sous le nom du site.">
                <Input
                  value={form.tagline}
                  maxLength={190}
                  disabled={!canManage}
                  onChange={(event) => setForm({ ...form, tagline: event.target.value })}
                  placeholder="Centre de commandement"
                />
              </Field>

              <Field label="Description" hint="Texte affiche dans le panneau de presentation du login.">
                <textarea
                  value={form.description}
                  maxLength={700}
                  rows={4}
                  disabled={!canManage}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  className="w-full rounded-lg border border-line bg-base/60 px-3 py-2 text-[12.5px] text-ink outline-none transition-colors placeholder:text-faint focus:border-accent/60 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="Presentez votre reseau en quelques lignes…"
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <p className="text-[10.5px] text-faint">
                  {data.data?.updatedAt
                    ? `Derniere mise a jour : ${formatDateTime(data.data.updatedAt)}`
                    : 'Aucune personnalisation enregistree.'}
                </p>
                {canManage ? (
                  <Button type="submit" size="sm" variant="primary" loading={saving} disabled={!form.name.trim() || !form.shortName.trim()}>
                    Enregistrer la marque
                  </Button>
                ) : null}
              </div>
            </form>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <InlineNotice tone="info" title="Application immediate">
            Le nom, le logo, l’accroche et le favicon sont charges depuis l’API publique de l’installation. Les
            modifications apparaissent sur le login et dans la navigation sans redemarrage de l’API.
          </InlineNotice>
        </CardBody>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- Staff */

interface StaffUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  status: string;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  lastLoginAt: string | null;
  role: { id: string; key: string; name: string; priority: number };
}

interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string;
  priority: number;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

function StaffPanel(): React.ReactElement {
  const toast = useToast();
  const { can, user: currentUser } = useSession();
  const data = useAsync<{ users: StaffUser[]; total: number }>(() =>
    api<{ users: StaffUser[]; total: number }>('/users'),
  );
  const roles = useAsync<{ roles: RoleRow[] }>(() => api<{ roles: RoleRow[] }>('/roles'));
  const canManage = can('staff.manage');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState({ email: '', displayName: '', roleId: '', password: '' });
  const [tempPassword, setTempPassword] = React.useState<string | null>(null);
  const [editingRole, setEditingRole] = React.useState<RoleRow | null>(null);
  const [selectedPermissions, setSelectedPermissions] = React.useState<string[]>([]);
  const [savingRole, setSavingRole] = React.useState(false);
  const [creatingRole, setCreatingRole] = React.useState(false);
  const [newRoleName, setNewRoleName] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const openRole = (role: RoleRow) => {
    setEditingRole(role);
    setSelectedPermissions(role.permissions);
    setNewRoleName('');
  };

  const openNewRole = () => {
    setEditingRole({
      id: '',
      key: '',
      name: '',
      description: '',
      priority: 10,
      isSystem: false,
      userCount: 0,
      permissions: [],
    });
    setSelectedPermissions([]);
    setNewRoleName('');
  };

  const togglePermission = (permission: string) => {
    setSelectedPermissions((current) =>
      current.includes(permission) ? current.filter((item) => item !== permission) : [...current, permission],
    );
  };

  const saveRole = async () => {
    if (!editingRole) return;
    setSavingRole(true);
    try {
      if (editingRole.id) {
        await api(`/roles/${editingRole.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...(newRoleName.trim() ? { name: newRoleName.trim() } : {}),
            permissions: selectedPermissions,
          }),
        });
      } else {
        await api('/roles', {
          method: 'POST',
          body: JSON.stringify({
            name: newRoleName.trim(),
            description: 'Role personnalise cree depuis l’interface.',
            permissions: selectedPermissions,
          }),
        });
      }
      toast.success('Role enregistre');
      setEditingRole(null);
      await roles.reload(true);
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSavingRole(false);
    }
  };

  const submitUser = async (event?: React.SyntheticEvent) => {
    event?.preventDefault();
    setSubmitting(true);
    try {
      const response = await api<{ temporaryPassword?: string }>('/users', {
        method: 'POST',
        body: JSON.stringify({
          email: form.email.trim(),
          displayName: form.displayName.trim(),
          roleId: form.roleId,
          ...(form.password.trim() ? { password: form.password } : {}),
        }),
      });
      setCreateOpen(false);
      setForm({ email: '', displayName: '', roleId: '', password: '' });
      setTempPassword(response.temporaryPassword ?? null);
      toast.success('Compte cree');
      await data.reload(true);
    } catch (caught) {
      toast.error('Creation impossible', errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  const updateUser = async (id: string, patch: { roleId?: string; status?: string }) => {
    try {
      await api(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      toast.success('Compte mis a jour');
      await data.reload(true);
    } catch (caught) {
      toast.error('Modification impossible', errorMessage(caught));
    }
  };

  const resetPassword = async (id: string) => {
    try {
      const response = await api<{ password?: string }>(`/users/${id}/reset-password`, { method: 'POST' });
      setTempPassword(response.password ?? null);
      toast.success('Mot de passe reinitialise');
    } catch (caught) {
      toast.error('Reinitialisation impossible', errorMessage(caught));
    }
  };

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="Comptes staff"
          subtitle={data.data ? `${data.data.total} compte(s)` : 'Chargement…'}
          action={
            canManage ? (
              <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)}>
                <UserPlus className="h-3.5 w-3.5" /> Ajouter
              </Button>
            ) : null
          }
        />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Membre</Th>
                <Th>Role</Th>
                <Th>Statut</Th>
                <Th>2FA</Th>
                <Th>Derniere connexion</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {(data.data?.users ?? []).map((member) => (
                <tr key={member.id}>
                  <Td>
                    <span className="block text-[12.5px] text-ink">{member.displayName}</span>
                    <span className="block text-[10.5px] text-faint">{member.email}</span>
                  </Td>
                  <Td>
                    {canManage && member.id !== currentUser?.id ? (
                      <Select
                        value={member.role.id}
                        onChange={(event) => void updateUser(member.id, { roleId: event.target.value })}
                        className="h-8 w-40 text-[11.5px]"
                      >
                        {(roles.data?.roles ?? []).map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Badge tone={member.role.key === 'OWNER' ? 'accent' : 'muted'}>{member.role.name}</Badge>
                    )}
                  </Td>
                  <Td>
                    <Badge tone={member.status === 'ACTIVE' ? 'success' : 'danger'}>
                      {member.status === 'ACTIVE' ? 'Actif' : member.status}
                    </Badge>
                  </Td>
                  <Td>{member.totpEnabled ? <Badge tone="success">Active</Badge> : <span className="text-faint">—</span>}</Td>
                  <Td>{member.lastLoginAt ? formatRelative(member.lastLoginAt) : 'jamais'}</Td>
                  <Td className="text-right">
                    {canManage && member.id !== currentUser?.id ? (
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => void resetPassword(member.id)}>
                          <KeyRound className="h-3.5 w-3.5" /> Mot de passe
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={member.status === 'DISABLED'}
                          onClick={() => {
                            if (!window.confirm(`Desactiver le compte ${member.email} ?`)) return;
                            void api(`/users/${member.id}`, { method: 'DELETE' }).then(() => data.reload(true));
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[10.5px] text-faint">—</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Roles & permissions"
          subtitle="Matrice appliquee cote backend a chaque requete"
          action={
            canManage ? (
              <Button size="sm" variant="secondary" onClick={openNewRole}>
                <Plus className="h-3.5 w-3.5" /> Creer un role
              </Button>
            ) : null
          }
        />
        <CardBody className="grid gap-2 sm:grid-cols-2">
          {(roles.data?.roles ?? []).map((role) => (
            <div key={role.id} className="rounded-lg border border-line bg-base/30 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
                    {role.name}
                    {role.isSystem ? <Badge tone="muted">Systeme</Badge> : null}
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-faint">
                    {role.userCount} membre(s) · priorite {role.priority} · {role.permissions.length} permission(s)
                  </p>
                </div>
                {canManage ? (
                  <Button size="sm" variant="ghost" onClick={() => openRole(role)}>
                    Modifier
                  </Button>
                ) : null}
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-faint">{role.description}</p>
            </div>
          ))}
        </CardBody>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Ajouter un membre du staff"
        description="Un mot de passe temporaire sera genere si vous n’en fournissez pas."
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setCreateOpen(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={submitting} onClick={(event) => void submitUser(event)}>
              Creer le compte
            </Button>
          </>
        }
      >
        <form onSubmit={submitUser} className="space-y-3.5">
          <Field label="Adresse e-mail" required>
            <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Nom affiche" required>
            <Input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
          </Field>
          <Field label="Role" required>
            <Select required value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
              <option value="">Selectionner…</option>
              {(roles.data?.roles ?? []).map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Mot de passe temporaire" hint="Optionnel — 12 caracteres minimum, lettre et chiffre.">
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Laisser vide pour generer"
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={Boolean(tempPassword)}
        onClose={() => setTempPassword(null)}
        title="Mot de passe temporaire"
        description="Communiquez-le par un canal sur. Il devra etre change a la prochaine connexion."
        footer={
          <Button size="sm" variant="primary" onClick={() => setTempPassword(null)}>
            J’ai transmis le mot de passe
          </Button>
        }
      >
        {tempPassword ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-void/70 p-3">
            <code className="break-all font-mono text-[12px] text-accent-bright">{tempPassword}</code>
            <CopyButton value={tempPassword} label="" />
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(editingRole)}
        onClose={() => setEditingRole(null)}
        title={editingRole?.id ? `Permissions — ${editingRole.name}` : 'Nouveau role'}
        description="Les permissions sont verifiees cote serveur, pas seulement dans l’interface."
        wide
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setEditingRole(null)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={savingRole} onClick={() => void saveRole()}>
              Enregistrer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Nom du role" hint={editingRole?.isSystem ? 'Les roles systeme gardent leur cle.' : undefined}>
            <Input
              value={newRoleName || editingRole?.name || ''}
              onChange={(event) => setNewRoleName(event.target.value)}
              placeholder={editingRole?.name}
            />
          </Field>

          {editingRole?.key === 'OWNER' ? (
            <InlineNotice tone="warning">
              Le role Proprietaire doit conserver la permission universelle « * » pour eviter tout verrouillage.
            </InlineNotice>
          ) : null}

          <div className="max-h-[46vh] space-y-3 overflow-y-auto pr-1 rc-scroll-thin">
            {PERMISSION_GROUPS.map((group) => (
              <div key={group.key}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">{group.label}</p>
                <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
                  {group.permissions.map((permission) => {
                    const checked = selectedPermissions.includes(permission.key);
                    return (
                      <label
                        key={permission.key}
                        className="flex cursor-pointer items-start gap-2 rounded-md border border-line/60 px-2 py-1.5 hover:border-line-strong"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(permission.key)}
                          className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-accent)]"
                        />
                        <span>
                          <span className="block text-[11.5px] text-muted">{permission.label}</span>
                          <span className="block font-mono text-[9.5px] text-faint">{permission.key}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <p className="text-[10.5px] text-faint">
            {selectedPermissions.length} permission(s) selectionnee(s) sur {ALL_PERMISSIONS.length}.
          </p>
        </div>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------- Audit */

interface AuditEntry {
  id: string;
  actorLabel: string;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  ip: string | null;
  at: string;
}

function AuditPanel(): React.ReactElement {
  const [filter, setFilter] = React.useState('');
  const [debounced, setDebounced] = React.useState('');

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(filter.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [filter]);

  const data = useAsync<{ entries: AuditEntry[] }>(
    () =>
      api<{ entries: AuditEntry[] }>(
        `/audit?limit=100${debounced ? `&action=${encodeURIComponent(debounced)}` : ''}`,
      ),
    [debounced],
  );

  return (
    <Card>
      <CardHeader
        title="Journal d’audit"
        subtitle="Toutes les actions sensibles sont horodatees et attribuees"
        action={
          <div className="flex items-center gap-2">
            <Input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filtrer par action…"
              className="h-8 w-52 text-[11.5px]"
            />
            <Button size="sm" variant="ghost" onClick={() => void data.reload(false)}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />
      {data.loading && !data.data ? (
        <LoadingBlock />
      ) : (data.data?.entries ?? []).length === 0 ? (
        <EmptyState title="Aucune entree" description="Les actions staff, changements de permissions et integrations apparaitront ici." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Acteur</Th>
              <Th>Action</Th>
              <Th>Cible</Th>
              <Th>IP</Th>
            </tr>
          </thead>
          <tbody>
            {(data.data?.entries ?? []).map((entry) => (
              <tr key={entry.id}>
                <Td className="whitespace-nowrap">{formatDateTime(entry.at)}</Td>
                <Td>
                  <span className="block text-[12px] text-ink">{entry.actorName ?? entry.actorLabel}</span>
                  <span className="block text-[10px] text-faint">{entry.actorLabel}</span>
                </Td>
                <Td className="font-mono text-[10.5px]">{entry.action}</Td>
                <Td className="font-mono text-[10px] text-faint">
                  {entry.targetType ? `${entry.targetType}:${entry.targetId ?? '—'}` : '—'}
                </Td>
                <Td className="font-mono text-[10px]">{entry.ip ?? '—'}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

/* ----------------------------------------------------------------- Security */

interface SessionRow {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

function SecurityPanel(): React.ReactElement {
  const toast = useToast();
  const { user, reload: reloadSession } = useSession();
  const sessions = useAsync<{ sessions: SessionRow[] }>(() =>
    api<{ sessions: SessionRow[] }>('/auth/sessions'),
  );

  const [passwordForm, setPasswordForm] = React.useState({ current: '', next: '', confirm: '' });
  const [changing, setChanging] = React.useState(false);

  const [setupPassword, setSetupPassword] = React.useState('');
  const [setupOpen, setSetupOpen] = React.useState(false);
  const [setup, setSetup] = React.useState<{ secret: string; otpauth: string; qrDataUrl: string } | null>(null);
  const [code, setCode] = React.useState('');
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [disabling, setDisabling] = React.useState(false);
  const [disablePassword, setDisablePassword] = React.useState('');
  const [disableCode, setDisableCode] = React.useState('');

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (passwordForm.next !== passwordForm.confirm) {
      toast.error('Mots de passe differents');
      return;
    }
    setChanging(true);
    try {
      await api('/auth/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: passwordForm.current,
          newPassword: passwordForm.next,
        }),
      });
      setPasswordForm({ current: '', next: '', confirm: '' });
      toast.success('Mot de passe modifie', 'Les autres sessions ont ete revoquees.');
      await sessions.reload(true);
    } catch (caught) {
      toast.error('Modification impossible', errorMessage(caught));
    } finally {
      setChanging(false);
    }
  };

  const startSetup = async () => {
    try {
      const response = await api<typeof setup>('/auth/2fa/setup', {
        method: 'POST',
        body: JSON.stringify({ password: setupPassword }),
      });
      setSetup(response);
      setSetupPassword('');
    } catch (caught) {
      toast.error('Configuration impossible', errorMessage(caught));
    }
  };

  const enableTotp = async () => {
    try {
      const response = await api<{ recoveryCodes: string[] }>('/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim() }),
      });
      setRecoveryCodes(response.recoveryCodes);
      setSetup(null);
      setSetupOpen(false);
      setCode('');
      await reloadSession();
      toast.success('Double authentification activee');
    } catch (caught) {
      toast.error('Activation impossible', errorMessage(caught));
    }
  };

  const disableTotp = async () => {
    setDisabling(true);
    try {
      await api('/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disablePassword, code: disableCode.trim() }),
      });
      setDisablePassword('');
      setDisableCode('');
      await reloadSession();
      toast.success('Double authentification desactivee');
    } catch (caught) {
      toast.error('Desactivation impossible', errorMessage(caught));
    } finally {
      setDisabling(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="2FA" value={user?.totpEnabled ? 'Active' : 'Inactive'} tone={user?.totpEnabled ? 'success' : 'warning'} hint="TOTP + codes de secours" />
        <StatCard label="Sessions actives" value={sessions.data?.sessions.length ?? '—'} hint="Revocables individuellement" />
        <StatCard label="Role" value={user?.role.name ?? '—'} hint={`Priorite ${user?.role.priority ?? '—'}`} />
      </div>

      <Card>
        <CardHeader title="Mot de passe" subtitle="Minimum 12 caracteres, une lettre et un chiffre" />
        <CardBody>
          <form onSubmit={changePassword} className="grid gap-3 sm:grid-cols-3">
            <Field label="Mot de passe actuel" required>
              <Input
                type="password"
                autoComplete="current-password"
                required
                value={passwordForm.current}
                onChange={(event) => setPasswordForm({ ...passwordForm, current: event.target.value })}
              />
            </Field>
            <Field label="Nouveau mot de passe" required>
              <Input
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={passwordForm.next}
                onChange={(event) => setPasswordForm({ ...passwordForm, next: event.target.value })}
              />
            </Field>
            <Field label="Confirmation" required>
              <Input
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={passwordForm.confirm}
                onChange={(event) => setPasswordForm({ ...passwordForm, confirm: event.target.value })}
              />
            </Field>
            <div className="sm:col-span-3 flex justify-end">
              <Button type="submit" size="sm" variant="primary" loading={changing}>
                Changer le mot de passe
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Double authentification"
          subtitle="TOTP compatible Google Authenticator, Aegis, 1Password…"
          action={<Badge tone={user?.totpEnabled ? 'success' : 'warning'}>{user?.totpEnabled ? 'Active' : 'Inactive'}</Badge>}
        />
        <CardBody>
          {user?.totpEnabled ? (
            <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
              <Field label="Mot de passe" required>
                <Input type="password" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} />
              </Field>
              <Field label="Code actuel ou code de secours" required>
                <Input value={disableCode} onChange={(e) => setDisableCode(e.target.value)} />
              </Field>
              <Button size="sm" variant="danger" loading={disabling} onClick={() => void disableTotp()}>
                Desactiver la 2FA
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Confirmez votre mot de passe" className="min-w-56">
                <Input
                  type="password"
                  value={setupPassword}
                  onChange={(event) => setSetupPassword(event.target.value)}
                  placeholder="Mot de passe actuel"
                />
              </Field>
              <Button
                size="sm"
                variant="primary"
                disabled={!setupPassword}
                onClick={() => {
                  setSetupOpen(true);
                  void startSetup();
                }}
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Configurer la 2FA
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Sessions" subtitle="Appareils connectes a votre compte" />
        {sessions.loading && !sessions.data ? (
          <LoadingBlock />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Appareil</Th>
                <Th>IP</Th>
                <Th>Derniere activite</Th>
                <Th>Expiration</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {(sessions.data?.sessions ?? []).map((session) => (
                <tr key={session.id}>
                  <Td className="max-w-[360px] truncate">
                    {session.userAgent ?? 'Client inconnu'}
                    {session.current ? <Badge tone="success" className="ml-2">Courante</Badge> : null}
                  </Td>
                  <Td className="font-mono text-[10.5px]">{session.ip ?? '—'}</Td>
                  <Td>{formatRelative(session.lastUsedAt)}</Td>
                  <Td>{formatDateTime(session.expiresAt)}</Td>
                  <Td className="text-right">
                    {!session.current ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void api(`/auth/sessions/${session.id}`, { method: 'DELETE' }).then(() => sessions.reload(true))
                        }
                      >
                        Revoquer
                      </Button>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal
        open={setupOpen}
        onClose={() => {
          setSetupOpen(false);
          setSetup(null);
          setCode('');
        }}
        title="Activer la double authentification"
        description="Scannez le QR code puis validez avec un code a 6 chiffres."
        footer={
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSetupOpen(false);
                setSetup(null);
              }}
            >
              Annuler
            </Button>
            <Button size="sm" variant="primary" disabled={code.trim().length !== 6} onClick={() => void enableTotp()}>
              Activer
            </Button>
          </>
        }
      >
        {setup ? (
          <div className="space-y-3">
            <div className="flex justify-center rounded-lg border border-line bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qrDataUrl} alt="QR code TOTP REDCORE" className="h-52 w-52" />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-base/40 p-2.5">
              <code className="break-all font-mono text-[11px] text-muted">{setup.secret}</code>
              <CopyButton value={setup.secret} label="" />
            </div>
            <Field label="Code a 6 chiffres" required>
              <Input
                inputMode="numeric"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="000000"
                className="tracking-[0.3em]"
              />
            </Field>
          </div>
        ) : (
          <LoadingBlock label="Generation du secret…" />
        )}
      </Modal>

      <Modal
        open={Boolean(recoveryCodes)}
        onClose={() => setRecoveryCodes(null)}
        title="Codes de secours"
        description="Conservez-les hors ligne. Chaque code ne peut etre utilise qu’une seule fois."
        footer={
          <Button size="sm" variant="primary" onClick={() => setRecoveryCodes(null)}>
            J’ai conserve les codes
          </Button>
        }
      >
        <div className="space-y-2">
          <InlineNotice tone="warning" title="Derniere occasion de les voir">
            Sans ces codes, la perte de votre application d’authentification necessitera une intervention du
            proprietaire.
          </InlineNotice>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-line bg-void/70 p-3">
            {(recoveryCodes ?? []).map((recovery) => (
              <code key={recovery} className="font-mono text-[12px] text-muted">
                {recovery}
              </code>
            ))}
          </div>
          <CopyButton value={(recoveryCodes ?? []).join('\n')} label="Copier les codes" />
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------- API keys */

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  permissions: string[];
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revoked: boolean;
  environment: 'LIVE' | 'TEST';
  quotaPerHour: number;
  requestCount: number;
  usagePercent: number;
}

function ApiKeysPanel(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const data = useAsync<{ keys: ApiKeyRow[] }>(() => api<{ keys: ApiKeyRow[] }>('/api-keys'));
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState({ name: '', expiresAt: '', environment: 'LIVE', quota: '600' });
  const [permissions, setPermissions] = React.useState<string[]>(['servers.view']);
  const [token, setToken] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const canManage = can('api.manage');

  const updateKey = async (id: string, patch: Record<string, unknown>) => {
    try {
      await api(`/api-keys/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      await data.reload(true);
    } catch (caught) {
      toast.error('Mise a jour impossible', errorMessage(caught));
    }
  };

  const create = async () => {
    setSubmitting(true);
    try {
      const response = await api<{ token: string }>('/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          permissions,
          ...(form.expiresAt ? { expiresAt: new Date(form.expiresAt).toISOString() } : {}),
          environment: form.environment,
          quotaPerHour: Number(form.quota) || 600,
        }),
      });
      setToken(response.token);
      setOpen(false);
      setForm({ name: '', expiresAt: '', environment: 'LIVE', quota: '600' });
      await data.reload(true);
    } catch (caught) {
      toast.error('Creation impossible', errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="Cles API"
          subtitle="Chaque cle porte ses propres permissions, verifiees cote backend"
          action={
            canManage ? (
              <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Nouvelle cle
              </Button>
            ) : null
          }
        />
        {data.loading && !data.data ? (
          <LoadingBlock />
        ) : (data.data?.keys ?? []).length === 0 ? (
          <EmptyState
            icon={<KeyRound className="h-5 w-5" />}
            title="Aucune cle API"
            description="Creez une cle a privileges limites pour une integration externe (monitoring, bot, CI)."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Nom</Th>
                <Th>Prefixe</Th>
                <Th>Permissions</Th>
                <Th>Environnement</Th>
                <Th>Quota / heure</Th>
                <Th>Dernier appel</Th>
                <Th>Expiration</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {(data.data?.keys ?? []).map((key) => (
                <tr key={key.id}>
                  <Td>
                    <span className="text-[12.5px] text-ink">{key.name}</span>
                    <span className="mt-0.5 block text-[10px] text-faint">par {key.createdBy}</span>
                  </Td>
                  <Td className="font-mono text-[10.5px]">{key.prefix}…</Td>
                  <Td>
                    <span className="text-[11px] text-muted">{key.permissions.length} permission(s)</span>
                    <span className="mt-0.5 block truncate font-mono text-[9.5px] text-faint">
                      {key.permissions.slice(0, 3).join(', ')}
                      {key.permissions.length > 3 ? '…' : ''}
                    </span>
                  </Td>
                  <Td>
                    {canManage && !key.revoked ? (
                      <Select
                        value={key.environment}
                        onChange={(event) => void updateKey(key.id, { environment: event.target.value })}
                        className="h-7 w-24 text-[10.5px]"
                      >
                        <option value="LIVE">LIVE</option>
                        <option value="TEST">TEST</option>
                      </Select>
                    ) : (
                      <Badge tone={key.environment === 'TEST' ? 'warning' : 'muted'}>{key.environment}</Badge>
                    )}
                    {key.environment === 'TEST' ? (
                      <span className="mt-0.5 block text-[9.5px] text-faint">lecture seule</span>
                    ) : null}
                  </Td>
                  <Td>
                    <span className="block text-[11px] text-muted">
                      {key.requestCount} / {key.quotaPerHour}
                    </span>
                    <div className="mt-1 h-1 w-20 overflow-hidden rounded-full bg-line">
                      <div
                        className={key.usagePercent >= 90 ? 'h-full bg-danger' : 'h-full bg-accent'}
                        style={{ width: `${Math.min(100, key.usagePercent)}%` }}
                      />
                    </div>
                    {canManage && !key.revoked ? (
                      <input
                        type="number"
                        min={10}
                        max={100000}
                        defaultValue={key.quotaPerHour}
                        onBlur={(event) => {
                          const quotaPerHour = Number(event.target.value);
                          if (quotaPerHour >= 10 && quotaPerHour !== key.quotaPerHour) {
                            void updateKey(key.id, { quotaPerHour });
                          }
                        }}
                        className="mt-1 h-6 w-20 rounded border border-line bg-base px-1 text-[10px] text-muted"
                        aria-label={`Quota horaire de ${key.name}`}
                      />
                    ) : null}
                  </Td>
                  <Td>{key.lastUsedAt ? formatRelative(key.lastUsedAt) : 'jamais'}</Td>
                  <Td>{key.expiresAt ? formatDateTime(key.expiresAt) : 'permanent'}</Td>
                  <Td className="text-right">
                    {key.revoked ? (
                      <Badge tone="danger">Revoquee</Badge>
                    ) : canManage ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void api(`/api-keys/${key.id}`, { method: 'DELETE' }).then(() => data.reload(true))
                        }
                      >
                        Revoquer
                      </Button>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardBody>
          <InlineNotice tone="info" title="Utilisation">
            Envoyez l’en-tete <code>Authorization: Bearer rc_live_…</code>. Les cles expirent, se revoquent et
            sont tracees dans le journal d’audit. Une cle ne peut jamais depasser les permissions de son
            createur. Une cle <code>TEST</code> est strictement en lecture seule et chaque cle possede un quota
            horaire applique cote backend (HTTP 429 au-dela).
            <a
              href="/api/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block text-accent-bright hover:underline"
            >
              Documentation OpenAPI publique (/api/openapi.json)
            </a>
          </InlineNotice>
        </CardBody>
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nouvelle cle API"
        description="Le jeton sera affiche une seule fois."
        wide
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" loading={submitting} disabled={!form.name.trim() || permissions.length === 0} onClick={() => void create()}>
              Creer la cle
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom" required>
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Monitoring Grafana" />
            </Field>
            <Field label="Expiration" hint="Vide = pas d’expiration.">
              <Input type="date" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} />
            </Field>
            <Field label="Environnement" hint="TEST = lecture seule, sans ecriture possible.">
              <Select value={form.environment} onChange={(event) => setForm({ ...form, environment: event.target.value })}>
                <option value="LIVE">LIVE</option>
                <option value="TEST">TEST (bac a sable)</option>
              </Select>
            </Field>
            <Field label="Quota horaire" hint="Requetes autorisees par fenetre d une heure.">
              <Input type="number" min={10} max={100000} value={form.quota} onChange={(event) => setForm({ ...form, quota: event.target.value })} />
            </Field>
          </div>

          <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1 rc-scroll-thin">
            {PERMISSION_GROUPS.map((group) => (
              <div key={group.key}>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">{group.label}</p>
                <div className="mt-1 grid gap-1 sm:grid-cols-2">
                  {group.permissions.map((permission) => (
                    <label key={permission.key} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-raised/60">
                      <input
                        type="checkbox"
                        checked={permissions.includes(permission.key)}
                        onChange={() =>
                          setPermissions((current) =>
                            current.includes(permission.key)
                              ? current.filter((item) => item !== permission.key)
                              : [...current, permission.key],
                          )
                        }
                        className="h-3.5 w-3.5 accent-[var(--color-accent)]"
                      />
                      <span className="text-[11.5px] text-muted">{permission.key}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {permissions.includes('*') ? (
            <InlineNotice tone="warning">
              Une permission universelle donne un acces total. Preferez une liste explicite.
            </InlineNotice>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(token)}
        onClose={() => setToken(null)}
        title="Cle API creee"
        description="Copiez ce jeton maintenant : il ne sera plus jamais affiche."
        footer={
          <Button size="sm" variant="primary" onClick={() => setToken(null)}>
            J’ai conserve le jeton
          </Button>
        }
      >
        {token ? (
          <div className="space-y-3">
            <InlineNotice tone="warning" title="Stockage securise">
              Conservez ce jeton dans un gestionnaire de secrets. Ne le placez jamais dans un depot Git ni dans
              une application frontend.
            </InlineNotice>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-void/70 p-3">
              <code className="break-all font-mono text-[11.5px] text-accent-bright">{token}</code>
              <CopyButton value={token} label="" />
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
