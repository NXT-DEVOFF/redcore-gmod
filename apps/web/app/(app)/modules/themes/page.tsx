'use client';

import * as React from 'react';
import { Check, Palette, RefreshCw, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import {
  CUSTOM_THEME_PRESET,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_THEME_PRESET,
  MIN_ACCENT_CONTRAST,
  THEME_HEX_PATTERN,
  accentContrastWithWhite,
  resolveTheme,
  type ThemePalette,
  type ThemeView,
} from '@redcore/shared';
import { api, errorMessage } from '@/lib/api';
import { useAsync } from '@/lib/use-async';
import { useSession } from '@/lib/session';
import { themeCssVariables, useBranding } from '@/lib/branding';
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
} from '@/components/ui';

function previewStyle(palette: ThemePalette): React.CSSProperties {
  return themeCssVariables(palette) as unknown as React.CSSProperties;
}

function PresetCard({
  active,
  current,
  label,
  description,
  footer,
  colors,
  onSelect,
}: {
  active: boolean;
  current: boolean;
  label: string;
  description: string;
  footer: string;
  colors: string[];
  onSelect: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={`rounded-xl border p-3 text-left transition-colors ${
        active ? 'border-accent/60 bg-accent-soft/30' : 'border-line bg-base/30 hover:border-line-strong'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <Swatches colors={colors} />
        {active ? (
          <Badge tone="accent">
            <Check className="h-3 w-3" /> Sélectionné
          </Badge>
        ) : null}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-ink">
        {label}
        {current ? <Badge tone="success">Actuel</Badge> : null}
      </p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p>
      <p className="mt-1 font-mono text-[10px] text-faint">{footer}</p>
    </button>
  );
}

function Swatches({ colors }: { colors: string[] }): React.ReactElement {
  return (
    <span className="flex gap-1">
      {colors.map((color) => (
        <span
          key={color}
          className="h-5 w-5 rounded-full border border-white/10"
          style={{ backgroundColor: color }}
        />
      ))}
    </span>
  );
}

export default function ThemesPage(): React.ReactElement {
  const toast = useToast();
  const { can, user } = useSession();
  const { refresh: refreshBranding } = useBranding();
  const canView = can('themes.view');
  const canManage = can('themes.manage');
  const data = useAsync<ThemeView>(() => api<ThemeView>('/themes'), []);

  const [presetId, setPresetId] = React.useState<string>(DEFAULT_THEME_PRESET);
  const [customAccent, setCustomAccent] = React.useState<string>(DEFAULT_ACCENT_COLOR);
  const [applied, setApplied] = React.useState<{ presetId: string; accentColor: string }>({
    presetId: DEFAULT_THEME_PRESET,
    accentColor: DEFAULT_ACCENT_COLOR,
  });
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!data.data) return;
    setPresetId(data.data.presetId);
    setCustomAccent(data.data.accentColor);
    setApplied({ presetId: data.data.presetId, accentColor: data.data.accentColor });
  }, [data.data]);

  if (user && !canView) {
    return (
      <div className="mx-auto max-w-[1500px]">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Acces refuse"
            description="Votre role ne dispose pas de la permission themes.view requise pour consulter les themes."
          />
        </Card>
      </div>
    );
  }

  const normalizedCustom = customAccent.trim().toLowerCase();
  const customValidFormat = THEME_HEX_PATTERN.test(normalizedCustom);
  const contrast = customValidFormat ? accentContrastWithWhite(normalizedCustom) : null;
  const customReadable = contrast !== null && contrast >= MIN_ACCENT_CONTRAST;
  const preview = resolveTheme(presetId, presetId === CUSTOM_THEME_PRESET ? normalizedCustom : undefined);

  const dirty =
    presetId === CUSTOM_THEME_PRESET
      ? applied.presetId !== CUSTOM_THEME_PRESET || normalizedCustom !== applied.accentColor.toLowerCase()
      : applied.presetId !== presetId;
  const canSave =
    canManage &&
    dirty &&
    (presetId !== CUSTOM_THEME_PRESET || (customValidFormat && customReadable));

  const presets = data.data?.presets ?? [];
  const presetsLoading = data.loading && !data.data;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const payload: { presetId: string; accentColor?: string } = { presetId };
      if (presetId === CUSTOM_THEME_PRESET) payload.accentColor = normalizedCustom;
      const result = await api<ThemeView>('/themes', { method: 'PUT', body: JSON.stringify(payload) });
      toast.success('Thème enregistré', `${result.resolved.label} — appliqué à tout le site.`);
      await data.reload(true);
      await refreshBranding();
    } catch (caught) {
      toast.error('Enregistrement impossible', errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const resetSelection = () => {
    setPresetId(DEFAULT_THEME_PRESET);
    setCustomAccent(DEFAULT_ACCENT_COLOR);
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Système</p>
          <h1 className="mt-1 flex items-center gap-2 text-[22px] font-semibold tracking-tight text-ink">
            <Palette className="h-5 w-5 text-accent-bright" /> Thèmes personnalisés
          </h1>
          <p className="mt-0.5 text-[12px] text-faint">
            Palette d’accent du site : presets prêts à l’emploi ou couleur personnelle, appliquée au login, au portail
            et au panneau.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void data.reload(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Actualiser
          </Button>
        </div>
      </div>

      {data.error ? <InlineNotice tone="danger">{data.error}</InlineNotice> : null}

      {presetsLoading ? (
        <LoadingBlock />
      ) : presets.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Palette className="h-5 w-5" />}
            title="Thème indisponible"
            description="Impossible de charger le thème actif pour le moment."
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-4">
            <Card>
              <CardHeader
                title="Palettes disponibles"
                subtitle="Choisissez un preset ou composez une couleur personnalisée. L’aperçu se met à jour avant l’enregistrement."
                action={
                  data.data ? (
                    <Badge tone="muted">Actuel : {data.data.resolved.label}</Badge>
                  ) : null
                }
              />
              <CardBody className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {presets.map((preset) => (
                    <PresetCard
                      key={preset.id}
                      active={presetId === preset.id}
                      current={data.data?.presetId === preset.id}
                      label={preset.label}
                      description={preset.description}
                      footer={`${preset.accent} · ${preset.accentBright}`}
                      colors={[preset.accent, preset.accentBright, preset.accentDeep, preset.accentSoft]}
                      onSelect={() => setPresetId(preset.id)}
                    />
                  ))}

                  <PresetCard
                    active={presetId === CUSTOM_THEME_PRESET}
                    current={data.data?.presetId === CUSTOM_THEME_PRESET}
                    label="Couleur personnalisée"
                    description="Composez une teinte unique ; les variantes claire, foncée et voile sont dérivées automatiquement."
                    footer="#RRGGBB · contraste vérifié"
                    colors={[preview.accent, preview.accentBright, preview.accentDeep, preview.accentSoft]}
                    onSelect={() => setPresetId(CUSTOM_THEME_PRESET)}
                  />
                </div>

                {presetId === CUSTOM_THEME_PRESET ? (
                  <div className="rounded-xl border border-line bg-base/30 p-3">
                    <p className="text-[12px] font-medium text-ink">Couleur personnalisée</p>
                    <p className="mt-0.5 text-[11px] text-faint">
                      La couleur doit rester lisible avec le texte blanc des boutons (contraste minimum{' '}
                      {MIN_ACCENT_CONTRAST}:1).
                    </p>
                    <div className="mt-3 flex flex-wrap items-start gap-3">
                      <Field label="Couleur">
                        <input
                          type="color"
                          aria-label="Sélecteur de couleur"
                          value={customValidFormat ? normalizedCustom : DEFAULT_ACCENT_COLOR}
                          onChange={(event) => setCustomAccent(event.target.value.toUpperCase())}
                          className="h-9.5 w-16 cursor-pointer rounded-lg border border-line bg-base p-1"
                        />
                      </Field>
                      <Field
                        label="Code hexadécimal"
                        error={
                          customAccent.length > 0 && !customValidFormat
                            ? 'Format attendu : #RRGGBB'
                            : null
                        }
                      >
                        <Input
                          value={customAccent}
                          maxLength={7}
                          spellCheck={false}
                          placeholder="#336699"
                          className="w-32 font-mono"
                          onChange={(event) => setCustomAccent(event.target.value)}
                        />
                      </Field>
                      <div className="pt-6">
                        <Button size="sm" variant="ghost" type="button" onClick={() => setCustomAccent(DEFAULT_ACCENT_COLOR)}>
                          Rouge REDCORE
                        </Button>
                      </div>
                    </div>
                    {customAccent.length > 0 && !customValidFormat ? (
                      <p className="mt-2 text-[11px] text-warning">
                        Saisissez une couleur au format #RRGGBB (exemple #336699).
                      </p>
                    ) : contrast !== null && !customReadable ? (
                      <InlineNotice tone="warning">
                        Couleur trop claire : contraste {contrast.toFixed(2)}:1 avec le texte blanc, minimum{' '}
                        {MIN_ACCENT_CONTRAST}:1 requis. Choisissez une teinte plus foncée.
                      </InlineNotice>
                    ) : contrast !== null ? (
                      <p className="mt-2 text-[11px] text-faint">
                        Contraste avec le texte blanc : {contrast.toFixed(2)}:1 (minimum {MIN_ACCENT_CONTRAST}:1).
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <InlineNotice tone="info" title="Application immédiate">
                  Le thème est stocké avec la marque publique et appliqué en variables CSS à tout le site (login,
                  portail, panneau, graphiques). Le logo et le favicon ne sont pas modifiés.
                </InlineNotice>
              </CardBody>
            </Card>
          </div>

          <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <Card>
              <CardHeader
                title="Aperçu en direct"
                subtitle={`${preview.label} · ${preview.accent}`}
                action={dirty ? <Badge tone="warning">Non enregistré</Badge> : <Badge tone="muted">À jour</Badge>}
              />
              <CardBody className="space-y-3">
                <div style={previewStyle(preview)} className="space-y-4 rounded-xl border border-line bg-base/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-bright">Aperçu</p>
                    <span className="rounded-md border border-accent/30 bg-accent-soft px-2 py-1 text-[10.5px] font-semibold text-accent-bright">
                      Badge accent
                    </span>
                  </div>
                  <div>
                    <p className="text-[20px] font-semibold tracking-tight text-ink">Titre de démonstration</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted">
                      Boutons, liens, badges, jauges et graphiques reprennent la palette sélectionnée.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex h-8 items-center rounded-lg bg-accent px-3 text-[12.5px] font-medium text-white shadow-[0_8px_24px_-12px_var(--color-accent)]">
                      Action principale
                    </span>
                    <span className="inline-flex h-8 items-center rounded-lg border border-line px-3 text-[12.5px] text-muted">
                      Annuler
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ['Accent', preview.accent],
                      ['Clair', preview.accentBright],
                      ['Foncé', preview.accentDeep],
                      ['Voile', preview.accentSoft],
                    ].map(([label, color]) => (
                      <div key={label} className="rounded-lg border border-line bg-surface/60 p-2">
                        <span className="block h-6 w-full rounded" style={{ backgroundColor: color }} />
                        <p className="mt-1 text-[10px] text-faint">{label}</p>
                        <p className="font-mono text-[9.5px] text-muted">{color}</p>
                      </div>
                    ))}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                    <div className="h-full w-2/3 rounded-full bg-accent" />
                  </div>
                </div>
              </CardBody>

              {canManage ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
                  <p className="text-[10.5px] text-faint">
                    {data.data ? `Thème actif : ${data.data.resolved.label}` : 'Thème par défaut'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      type="button"
                      disabled={saving || (presetId === DEFAULT_THEME_PRESET && customAccent === DEFAULT_ACCENT_COLOR)}
                      title="Sélectionne le thème par défaut (à enregistrer)"
                      onClick={resetSelection}
                    >
                      <RotateCcw className="h-3 w-3" /> Réinitialiser
                    </Button>
                    <Button size="sm" variant="primary" loading={saving} disabled={!canSave} onClick={() => void save()}>
                      <Save className="h-3.5 w-3.5" /> Enregistrer
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="border-t border-line p-3">
                  <InlineNotice tone="info">
                    Consultation uniquement : la permission themes.manage est requise pour enregistrer un thème.
                  </InlineNotice>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
