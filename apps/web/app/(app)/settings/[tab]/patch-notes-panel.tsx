'use client';

import * as React from 'react';
import {
  Bot,
  Eye,
  History,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Webhook,
} from 'lucide-react';
import {
  DEFAULT_PATCH_NOTE_AI_PROVIDER,
  DEFAULT_PATCH_NOTE_TONE,
  PATCH_NOTE_AI_PROVIDERS,
  PATCH_NOTE_CONTENT_MAX,
  PATCH_NOTE_SOURCE_MAX,
  PATCH_NOTE_TONES,
  patchNoteAiProvider,
  type PatchNoteAiProvider,
  type PatchNoteTone,
} from '@redcore/shared';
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
  CopyButton,
  EmptyState,
  Field,
  InlineNotice,
  Input,
  LoadingBlock,
  Modal,
  Select,
  Switch,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';

interface PatchNotesConfig {
  configured: boolean;
  enabled: boolean;
  aiProvider: PatchNoteAiProvider;
  aiModel: string;
  discordWebhookMasked: string | null;
  aiApiKeyMasked: string | null;
  updatedAt: string | null;
}

type PatchNoteStatus = 'DRAFT' | 'SENT' | 'FAILED';

interface PatchNoteRecord {
  id: string;
  version: string;
  title: string;
  source: string;
  content: string;
  status: PatchNoteStatus;
  provider: PatchNoteAiProvider;
  model: string;
  discordMessageId: string | null;
  error: string | null;
  createdByLabel: string;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface GeneratedPatchNote {
  content: string;
  title: string;
  version: string;
  provider: PatchNoteAiProvider;
  model: string;
}

interface Draft {
  version: string;
  title: string;
  source: string;
  content: string;
  provider: PatchNoteAiProvider;
  model: string;
  generatedAt: string;
}

export default function PatchNotesPanel(): React.ReactElement {
  const toast = useToast();
  const { can } = useSession();
  const canManage = can('discord.manage');
  const config = useAsync<PatchNotesConfig>(() => api<PatchNotesConfig>('/patch-notes/config'));
  const history = useAsync<{ notes: PatchNoteRecord[] }>(() => api<{ notes: PatchNoteRecord[] }>('/patch-notes'));

  const [configForm, setConfigForm] = React.useState({
    aiProvider: DEFAULT_PATCH_NOTE_AI_PROVIDER as PatchNoteAiProvider,
    aiModel: 'glm-4-flash',
    enabled: true,
    discordWebhook: '',
    aiApiKey: '',
  });
  const [savingConfig, setSavingConfig] = React.useState(false);

  const [version, setVersion] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [source, setSource] = React.useState('');
  const [tone, setTone] = React.useState<PatchNoteTone>(DEFAULT_PATCH_NOTE_TONE);
  const [generating, setGenerating] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [savingDraft, setSavingDraft] = React.useState(false);
  const [selected, setSelected] = React.useState<PatchNoteRecord | null>(null);
  const [sendingId, setSendingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const data = config.data;
    if (!data) return;
    setConfigForm((current) => ({
      ...current,
      aiProvider: data.aiProvider,
      aiModel: data.aiModel,
      enabled: data.enabled,
    }));
  }, [config.data]);

  const saveConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage) return;
    setSavingConfig(true);
    try {
      await api<PatchNotesConfig>('/patch-notes/config', {
        method: 'PUT',
        body: JSON.stringify({
          aiProvider: configForm.aiProvider,
          aiModel: configForm.aiModel.trim(),
          enabled: configForm.enabled,
          ...(configForm.discordWebhook.trim() ? { discordWebhook: configForm.discordWebhook.trim() } : {}),
          ...(configForm.aiApiKey.trim() ? { aiApiKey: configForm.aiApiKey.trim() } : {}),
        }),
      });
      setConfigForm((current) => ({ ...current, discordWebhook: '', aiApiKey: '' }));
      await config.reload(true);
      toast.success('Configuration Patch notes enregistree', 'Le webhook Discord et la cle IA sont chiffres cote serveur.');
    } catch (caught) {
      toast.error('Configuration impossible', errorMessage(caught));
    } finally {
      setSavingConfig(false);
    }
  };

  const generate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage || !config.data?.configured || !config.data.enabled) return;
    setGenerating(true);
    try {
      const generated = await api<GeneratedPatchNote>('/patch-notes/generate', {
        method: 'POST',
        body: JSON.stringify({
          version: version.trim(),
          title: title.trim(),
          source: source.trim(),
          tone,
        }),
      });
      setDraft({
        ...generated,
        title: generated.title || title.trim() || `Patch ${version.trim()}`,
        source: source.trim(),
        generatedAt: new Date().toISOString(),
      });
      setTitle(generated.title);
      toast.success('Patch note generee', 'Relisez et modifiez le texte avant publication.');
    } catch (caught) {
      toast.error('Generation impossible', errorMessage(caught));
    } finally {
      setGenerating(false);
    }
  };

  const saveDraft = async (sendToDiscord: boolean) => {
    if (!draft || !canManage) return;
    if (draft.content.trim().length === 0) {
      toast.error('Contenu vide', 'La patch note doit contenir du texte.');
      return;
    }
    if (draft.content.length > PATCH_NOTE_CONTENT_MAX) {
      toast.error('Patch note trop longue', `La limite Discord est de ${PATCH_NOTE_CONTENT_MAX} caracteres.`);
      return;
    }

    setSavingDraft(true);
    try {
      await api<PatchNoteRecord>('/patch-notes', {
        method: 'POST',
        body: JSON.stringify({
          version: draft.version,
          title: draft.title,
          source: draft.source,
          content: draft.content,
          sendToDiscord,
        }),
      });
      setDraft(null);
      setSource('');
      setTitle('');
      await history.reload(true);
      toast.success(
        sendToDiscord ? 'Patch note publiee' : 'Patch note enregistree',
        sendToDiscord ? 'Le message a ete envoye au webhook Discord.' : 'Retrouvez-la dans l’historique ci-dessous.',
      );
    } catch (caught) {
      await history.reload(true);
      toast.error(sendToDiscord ? 'Publication Discord impossible' : 'Enregistrement impossible', errorMessage(caught));
    } finally {
      setSavingDraft(false);
    }
  };

  const resend = async (note: PatchNoteRecord) => {
    if (!window.confirm(`Publier la patch note « ${note.title} » sur Discord ?`)) return;
    setSendingId(note.id);
    try {
      await api<PatchNoteRecord>(`/patch-notes/${note.id}/send`, { method: 'POST' });
      await history.reload(true);
      toast.success('Patch note publiee sur Discord');
    } catch (caught) {
      await history.reload(true);
      toast.error('Publication Discord impossible', errorMessage(caught));
    } finally {
      setSendingId(null);
    }
  };

  const selectedProvider = patchNoteAiProvider(configForm.aiProvider) ?? PATCH_NOTE_AI_PROVIDERS[0];
  const ready = Boolean(config.data?.configured && config.data.enabled);
  const configured = Boolean(config.data?.configured);
  const contentTooLong = Boolean(draft && draft.content.length > PATCH_NOTE_CONTENT_MAX);

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="Connexion Discord et fournisseur IA"
          subtitle="Le webhook et la cle API sont chiffres en AES-256-GCM et ne quittent jamais le backend"
          action={
            <Badge tone={ready ? 'success' : configured ? 'warning' : 'muted'} dot>
              {ready ? 'Pret' : configured ? 'Desactive' : 'Non configure'}
            </Badge>
          }
        />
        <CardBody className="space-y-4">
          {config.loading && !config.data ? (
            <LoadingBlock />
          ) : (
            <form onSubmit={saveConfig} className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Webhook Discord"
                  hint={
                    config.data?.discordWebhookMasked
                      ? `Actuel : ${config.data.discordWebhookMasked} — laisser vide pour conserver`
                      : 'Créer un webhook dans les paramètres du salon Discord.'
                  }
                  required={!configured}
                >
                  <Input
                    type="password"
                    value={configForm.discordWebhook}
                    disabled={!canManage}
                    onChange={(event) => setConfigForm({ ...configForm, discordWebhook: event.target.value })}
                    placeholder="https://discord.com/api/webhooks/…"
                    autoComplete="off"
                  />
                </Field>
                <Field
                  label="Clé API du fournisseur IA"
                  hint={
                    config.data?.aiApiKeyMasked
                      ? `Actuelle : ${config.data.aiApiKeyMasked} — laisser vide pour conserver`
                      : 'La clé reste côté API, jamais dans le navigateur.'
                  }
                  required={!configured}
                >
                  <Input
                    type="password"
                    value={configForm.aiApiKey}
                    disabled={!canManage}
                    onChange={(event) => setConfigForm({ ...configForm, aiApiKey: event.target.value })}
                    placeholder="Clé API"
                    autoComplete="off"
                  />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Fournisseur" required>
                  <Select
                    value={configForm.aiProvider}
                    disabled={!canManage}
                    onChange={(event) => {
                      const provider = patchNoteAiProvider(event.target.value);
                      if (!provider) return;
                      setConfigForm((current) => ({
                        ...current,
                        aiProvider: provider.key,
                        aiModel: provider.defaultModel,
                      }));
                    }}
                  >
                    {PATCH_NOTE_AI_PROVIDERS.map((provider) => (
                      <option key={provider.key} value={provider.key}>
                        {provider.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Modèle" hint={selectedProvider.hint} required>
                  <Input
                    value={configForm.aiModel}
                    disabled={!canManage}
                    onChange={(event) => setConfigForm({ ...configForm, aiModel: event.target.value })}
                    placeholder={selectedProvider.defaultModel}
                    required
                  />
                </Field>
              </div>

              <Switch
                checked={configForm.enabled}
                onChange={(enabled) => setConfigForm({ ...configForm, enabled })}
                disabled={!canManage}
                label="Génération et publication actives"
                description="Désactivez pour couper les appels IA et Discord sans supprimer les secrets."
              />

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <p className="text-[10.5px] text-faint">
                  {config.data?.updatedAt
                    ? `Dernière configuration : ${formatDateTime(config.data.updatedAt)}`
                    : 'Aucune configuration enregistrée.'}
                </p>
                {canManage ? (
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={savingConfig}
                    disabled={!configForm.aiModel.trim()}
                  >
                    <Save className="h-3.5 w-3.5" /> Enregistrer la configuration
                  </Button>
                ) : null}
              </div>
            </form>
          )}

          <InlineNotice tone="info" title="Aucun secret dans le navigateur">
            Le backend ne renvoie que des valeurs masquées. Les appels IA et Discord sont effectués uniquement depuis le
            serveur, avec les secrets déchiffrés en mémoire.
          </InlineNotice>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Générer une patch note"
          subtitle="À partir de vos notes internes, sans inventer de changements"
          action={
            <Badge tone={ready ? 'accent' : 'muted'}>
              <Sparkles className="h-3 w-3" /> IA
            </Badge>
          }
        />
        <CardBody className="space-y-3">
          {!ready ? (
            <InlineNotice tone="warning" title="Configuration requise">
              Renseignez le webhook Discord et la clé IA ci-dessus, puis activez l’intégration pour générer une patch
              note.
            </InlineNotice>
          ) : null}

          <form onSubmit={generate} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
              <Field label="Version" hint="Ex. 1.4.0" required>
                <Input
                  value={version}
                  maxLength={64}
                  disabled={!canManage || !ready}
                  onChange={(event) => setVersion(event.target.value)}
                  placeholder="1.4.0"
                  required
                />
              </Field>
              <Field label="Ton" hint="Style de communication">
                <Select
                  value={tone}
                  disabled={!canManage || !ready}
                  onChange={(event) => setTone(event.target.value as PatchNoteTone)}
                >
                  {PATCH_NOTE_TONES.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Titre" hint="Optionnel — utilisé comme titre de la patch note.">
              <Input
                value={title}
                maxLength={190}
                disabled={!canManage || !ready}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={`Patch ${version || '1.4.0'}`}
              />
            </Field>

            <Field
              label="Notes internes"
              hint="Décrivez les changements réels. L’IA ne doit rien inventer."
              required
            >
              <Textarea
                value={source}
                rows={6}
                maxLength={PATCH_NOTE_SOURCE_MAX}
                disabled={!canManage || !ready}
                onChange={(event) => setSource(event.target.value)}
                placeholder="- Ajout du menu de patch notes…&#10;- Correction du calcul des salaires…&#10;- Réduction du temps de chargement…"
                className="min-h-32"
                required
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10.5px] text-faint">
                {source.length} / {PATCH_NOTE_SOURCE_MAX} caractères de notes
              </p>
              {canManage ? (
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  loading={generating}
                  disabled={!ready || !version.trim() || source.trim().length < 10}
                >
                  <Sparkles className="h-3.5 w-3.5" /> Générer avec l’IA
                </Button>
              ) : null}
            </div>
          </form>
        </CardBody>
      </Card>

      {draft ? (
        <Card>
          <CardHeader
            title="Aperçu avant publication"
            subtitle={`${draft.version} · ${draft.provider === 'zai' ? 'Z.ai' : 'OpenAI'} · ${draft.model}`}
            action={
              <Badge tone={contentTooLong ? 'danger' : 'info'}>
                {draft.content.length} / {PATCH_NOTE_CONTENT_MAX}
              </Badge>
            }
          />
          <CardBody className="space-y-3">
            <Field label="Titre">
              <Input
                value={draft.title}
                maxLength={190}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              />
            </Field>
            <Field
              label="Contenu Discord"
              hint="Relisez et corrigez le texte. Le contenu sera envoyé tel quel au salon Discord."
              error={contentTooLong ? `Le contenu dépasse la limite Discord de ${PATCH_NOTE_CONTENT_MAX} caractères.` : null}
            >
              <Textarea
                value={draft.content}
                rows={12}
                onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                className="min-h-64 font-mono text-[12px] leading-relaxed"
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <p className="text-[10.5px] text-faint">
                Dernière génération : {formatDateTime(draft.generatedAt)} · vérifiez les faits avant envoi.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                  Fermer
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={savingDraft}
                  disabled={contentTooLong || !draft.content.trim()}
                  onClick={() => void saveDraft(false)}
                >
                  <Save className="h-3.5 w-3.5" /> Enregistrer le brouillon
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={savingDraft}
                  disabled={contentTooLong || !draft.content.trim() || !ready}
                  onClick={() => void saveDraft(true)}
                >
                  <Send className="h-3.5 w-3.5" /> Publier sur Discord
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Historique des patch notes"
          subtitle="Les brouillons et les échecs restent traçables"
          action={
            <div className="flex items-center gap-2">
              <Badge tone="muted">{history.data?.notes.length ?? 0}</Badge>
              <Button size="sm" variant="ghost" onClick={() => void history.reload(false)} aria-label="Rafraîchir l’historique">
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          }
        />
        {history.loading && !history.data ? (
          <LoadingBlock />
      ) : history.error ? (
        <CardBody>
          <InlineNotice tone="danger" title="Historique indisponible">
            {history.error}
          </InlineNotice>
        </CardBody>
      ) : (history.data?.notes ?? []).length === 0 ? (
        <EmptyState
          title="Aucune patch note"
          description="Générez votre première note ci-dessus. Elle apparaîtra ici avant et après publication."
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Version</Th>
              <Th>Titre</Th>
              <Th>Statut</Th>
              <Th>Publication</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {(history.data?.notes ?? []).map((note) => (
              <tr key={note.id}>
                <Td className="whitespace-nowrap">{formatDateTime(note.createdAt)}</Td>
                <Td className="font-mono text-[11px]">{note.version}</Td>
                <Td>
                  <span className="block text-[12px] text-ink">{note.title}</span>
                  <span className="block text-[10px] text-faint">{note.createdByLabel}</span>
                </Td>
                <Td>
                  <StatusBadge status={note.status} />
                </Td>
                <Td className="whitespace-nowrap text-[11px]">
                  {note.sentAt ? formatDateTime(note.sentAt) : note.discordMessageId ? 'Discord' : '—'}
                </Td>
                <Td>
                  <div className="flex justify-end gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => setSelected(note)}>
                      <Eye className="h-3.5 w-3.5" /> Voir
                    </Button>
                    <CopyButton value={note.content} label="" />
                    {note.status !== 'SENT' ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={sendingId === note.id}
                        disabled={!ready || !canManage}
                        onClick={() => void resend(note)}
                        title={note.error ?? 'Publier sur Discord'}
                      >
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? selected.title : 'Patch note'}
        description={selected ? `${selected.version} · ${selected.status}` : undefined}
        wide
        footer={
          <Button size="sm" variant="secondary" onClick={() => setSelected(null)}>
            Fermer
          </Button>
        }
      >
        {selected ? (
          <div className="space-y-3">
            {selected.error ? (
              <InlineNotice tone="danger" title="Dernière erreur Discord">
                {selected.error}
              </InlineNotice>
            ) : null}
            <pre className="max-h-[52vh] overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-void/60 p-3 font-mono text-[12px] leading-relaxed text-ink rc-scroll-thin">
              {selected.content}
            </pre>
            <p className="text-[10.5px] text-faint">
              Générée par {selected.createdByLabel} · modèle {selected.model} · {formatDateTime(selected.createdAt)}
            </p>
          </div>
        ) : null}
      </Modal>

      <InlineNotice tone="info" title="Fonctionnement">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1"><Bot className="h-3.5 w-3.5" /> Génération côté API</span>
          <span className="inline-flex items-center gap-1"><Webhook className="h-3.5 w-3.5" /> Webhook Discord</span>
          <span className="inline-flex items-center gap-1"><History className="h-3.5 w-3.5" /> Historique persistant</span>
        </div>
      </InlineNotice>
    </div>
  );
}

function StatusBadge({ status }: { status: PatchNoteStatus }): React.ReactElement {
  if (status === 'SENT') return <Badge tone="success">Envoyée</Badge>;
  if (status === 'FAILED') return <Badge tone="danger">Échec</Badge>;
  return <Badge tone="muted">Brouillon</Badge>;
}
