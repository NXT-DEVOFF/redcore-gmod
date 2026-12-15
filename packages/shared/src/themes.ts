/**
 * REDCORE — thèmes personnalisés : palettes d'accent appliquées via les
 * variables CSS du design system. Partagé API / interface.
 *
 * Les presets sont fixés pour garantir un contraste lisible avec le texte
 * blanc des boutons. Une couleur personnalisée doit aussi respecter le
 * contraste minimum de 3:1 avec le blanc ; la variante claire dérivée reste
 * lisible sur les surfaces sombres (badges, libellés accentués).
 */

export interface ThemePalette {
  accent: string;
  accentBright: string;
  accentDeep: string;
  accentSoft: string;
  /** Canaux RGB séparés par des espaces, pour `rgb(var(--color-accent-rgb) / alpha)`. */
  accentRgb: string;
}

export interface ThemePreset extends ThemePalette {
  id: string;
  label: string;
  description: string;
}

export interface ResolvedTheme extends ThemePalette {
  presetId: string;
  label: string;
  custom: boolean;
}

export const DEFAULT_THEME_PRESET = 'redcore';
export const CUSTOM_THEME_PRESET = 'custom';
export const DEFAULT_ACCENT_COLOR = '#e11d2e';
export const THEME_HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const MIN_ACCENT_CONTRAST = 3;
export const DARK_SURFACE_COLOR = '#0f1117';
export const MIN_BRIGHT_DARK_CONTRAST = 4.5;

export interface ThemeView {
  presetId: string;
  accentColor: string;
  resolved: ResolvedTheme;
  presets: ThemePreset[];
  defaults: { presetId: string; accentColor: string };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'redcore',
    label: 'Rouge REDCORE',
    description: 'La palette de référence : rouge vif sur anthracite.',
    accent: '#e11d2e',
    accentBright: '#ff3347',
    accentDeep: '#8f0f1c',
    accentSoft: '#26090e',
    accentRgb: '225 29 46',
  },
  {
    id: 'ocean',
    label: 'Bleu océan',
    description: 'Bleu profond et reflets azur pour un rendu plus sobre.',
    accent: '#1d4ed8',
    accentBright: '#3b82f6',
    accentDeep: '#1e3a8a',
    accentSoft: '#0b1b3a',
    accentRgb: '29 78 216',
  },
  {
    id: 'emerald',
    label: 'Émeraude',
    description: 'Vert profond et accents menthe.',
    accent: '#047857',
    accentBright: '#059669',
    accentDeep: '#064e3b',
    accentSoft: '#052e23',
    accentRgb: '4 120 87',
  },
  {
    id: 'amber',
    label: 'Ambre',
    description: 'Ocre chaleureux et reflets dorés.',
    accent: '#b45309',
    accentBright: '#d97706',
    accentDeep: '#78350f',
    accentSoft: '#2a1a06',
    accentRgb: '180 83 9',
  },
  {
    id: 'violet',
    label: 'Violet',
    description: 'Violet profond et accents lavande.',
    accent: '#6d28d9',
    accentBright: '#9366ff',
    accentDeep: '#4c1d95',
    accentSoft: '#1d1238',
    accentRgb: '109 40 217',
  },
  {
    id: 'cyan',
    label: 'Cyan',
    description: 'Bleu-vert profond et reflets turquoise.',
    accent: '#0e7490',
    accentBright: '#0891b2',
    accentDeep: '#155e75',
    accentSoft: '#082a33',
    accentRgb: '14 116 144',
  },
];

export const THEME_PRESET_KEYS: string[] = [...THEME_PRESETS.map((preset) => preset.id), CUSTOM_THEME_PRESET];

export function themePreset(id: string): ThemePreset | null {
  return THEME_PRESETS.find((preset) => preset.id === id) ?? null;
}

export function themePresetLabel(id: string): string {
  if (id === CUSTOM_THEME_PRESET) return 'Personnalisé';
  return themePreset(id)?.label ?? 'Rouge REDCORE';
}

export function normalizeHexColor(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return THEME_HEX_PATTERN.test(normalized) ? normalized : null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_ACCENT_COLOR;
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

function channelHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
}

export function rgbToHex(rgb: { r: number; g: number; b: number }): string {
  return `#${channelHex(rgb.r)}${channelHex(rgb.g)}${channelHex(rgb.b)}`;
}

function mixRgb(
  from: { r: number; g: number; b: number },
  to: { r: number; g: number; b: number },
  ratio: number,
): { r: number; g: number; b: number } {
  return {
    r: from.r + (to.r - from.r) * ratio,
    g: from.g + (to.g - from.g) * ratio,
    b: from.b + (to.b - from.b) * ratio,
  };
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linear = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** Contraste WCAG entre deux couleurs hexadécimales. */
export function contrastRatio(hexA: string, hexB: string): number {
  const first = relativeLuminance(hexA);
  const second = relativeLuminance(hexB);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Contraste WCAG entre la couleur d'accent et le texte blanc des boutons. */
export function accentContrastWithWhite(hex: string): number {
  return contrastRatio(hex, '#ffffff');
}

/** Contraste de la variante claire (textes accentués) sur les surfaces sombres. */
export function accentContrastWithDark(hex: string): number {
  return contrastRatio(hex, DARK_SURFACE_COLOR);
}

export function isReadableAccent(hex: string): boolean {
  const normalized = normalizeHexColor(hex);
  return Boolean(normalized && accentContrastWithWhite(normalized) >= MIN_ACCENT_CONTRAST);
}

/** Éclaircit une couleur jusqu'à une luminance cible, en gardant la teinte. */
function lightenToLuminance(rgb: { r: number; g: number; b: number }, target: number): { r: number; g: number; b: number } {
  const white = { r: 255, g: 255, b: 255 };
  let low = 0;
  let high = 1;
  for (let index = 0; index < 28; index += 1) {
    const middle = (low + high) / 2;
    const luminance = relativeLuminance(rgbToHex(mixRgb(rgb, white, middle)));
    if (luminance < target) low = middle;
    else high = middle;
  }
  return mixRgb(rgb, white, high);
}

/** Dérive les variantes claire/foncée/voile d'une couleur personnalisée. */
export function deriveThemePalette(accentHex: string): ThemePalette {
  const accent = normalizeHexColor(accentHex) ?? DEFAULT_ACCENT_COLOR;
  const rgb = hexToRgb(accent);
  const accentLuminance = relativeLuminance(accent);
  const darkLuminance = relativeLuminance(DARK_SURFACE_COLOR);
  const minBrightLuminance = MIN_BRIGHT_DARK_CONTRAST * (darkLuminance + 0.05) - 0.05 + 0.01;
  const maxBrightLuminance = 1.05 / MIN_ACCENT_CONTRAST - 0.05 - 0.01;
  let brightHex = accent;
  if (accentLuminance < maxBrightLuminance) {
    const target = Math.min(
      maxBrightLuminance,
      Math.max(minBrightLuminance, accentLuminance + 0.12),
    );
    const candidate = lightenToLuminance(rgb, target);
    brightHex = rgbToHex(candidate);
    if (
      accentContrastWithWhite(brightHex) < MIN_ACCENT_CONTRAST ||
      accentContrastWithDark(brightHex) < MIN_BRIGHT_DARK_CONTRAST
    ) {
      brightHex = accent;
    }
  }
  const deep = mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.35);
  const soft = mixRgb(rgb, { r: 10, g: 11, b: 16 }, 0.14);
  return {
    accent,
    accentBright: brightHex,
    accentDeep: rgbToHex(deep),
    accentSoft: rgbToHex(soft),
    accentRgb: `${rgb.r} ${rgb.g} ${rgb.b}`,
  };
}

/**
 * Résout le thème effectif. Un preset inconnu retombe sur la palette par
 * défaut ; une couleur personnalisée invalide retombe aussi sur le défaut.
 */
export function resolveTheme(presetId: string, accentColor?: string): ResolvedTheme {
  const normalizedId = presetId.trim().toLowerCase();
  if (normalizedId === CUSTOM_THEME_PRESET) {
    const accent = normalizeHexColor(accentColor ?? '') ?? DEFAULT_ACCENT_COLOR;
    return {
      presetId: CUSTOM_THEME_PRESET,
      label: 'Personnalisé',
      custom: true,
      ...deriveThemePalette(accent),
    };
  }
  const preset = themePreset(normalizedId) ?? themePreset(DEFAULT_THEME_PRESET)!;
  return {
    presetId: preset.id,
    label: preset.label,
    custom: false,
    accent: preset.accent,
    accentBright: preset.accentBright,
    accentDeep: preset.accentDeep,
    accentSoft: preset.accentSoft,
    accentRgb: preset.accentRgb,
  };
}
