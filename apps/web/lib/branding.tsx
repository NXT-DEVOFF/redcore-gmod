'use client';

import * as React from 'react';
import { DEFAULT_BRANDING, resolveTheme, type SiteBranding, type ThemePalette } from '@redcore/shared';
import { api } from './api';

interface BrandingContextValue {
  branding: SiteBranding;
  refresh: () => Promise<void>;
}

const BrandingContext = React.createContext<BrandingContextValue | null>(null);

export function themeCssVariables(palette: ThemePalette): Record<string, string> {
  return {
    '--color-accent': palette.accent,
    '--color-accent-bright': palette.accentBright,
    '--color-accent-deep': palette.accentDeep,
    '--color-accent-soft': palette.accentSoft,
    '--color-accent-rgb': palette.accentRgb,
  };
}

function applyDocumentTheme(branding: SiteBranding): void {
  if (typeof document === 'undefined') return;
  const palette = resolveTheme(branding.themePreset, branding.accentColor);
  const style = document.documentElement.style;
  for (const [name, value] of Object.entries(themeCssVariables(palette))) {
    style.setProperty(name, value);
  }
}

function applyDocumentBranding(branding: SiteBranding): void {
  if (typeof document === 'undefined') return;

  applyDocumentTheme(branding);

  if (window.location.pathname === '/login') {
    document.title = `${branding.name} — ${branding.tagline || 'Centre de commandement'}`;
  }

  let icon = document.querySelector<HTMLLinkElement>('link#rc-brand-favicon');
  if (!icon) {
    icon = document.createElement('link');
    icon.id = 'rc-brand-favicon';
    icon.rel = 'icon';
    document.head.appendChild(icon);
  }

  if (branding.logoDataUrl) {
    icon.href = branding.logoDataUrl;
    const format = /^data:image\/(png|jpeg|webp);/.exec(branding.logoDataUrl)?.[1];
    icon.type = format ? `image/${format}` : 'image/png';
  } else {
    icon.remove();
  }
}

export function BrandingProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [branding, setBranding] = React.useState<SiteBranding>(DEFAULT_BRANDING);

  const refresh = React.useCallback(async () => {
    try {
      const response = await api<SiteBranding>('/settings/branding');
      setBranding({ ...DEFAULT_BRANDING, ...response });
    } catch {
      // La marque par defaut reste utilisable si l'API est indisponible.
    }
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  React.useEffect(() => {
    applyDocumentBranding(branding);
  }, [branding]);

  const value = React.useMemo<BrandingContextValue>(() => ({ branding, refresh }), [branding, refresh]);

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding(): BrandingContextValue {
  const context = React.useContext(BrandingContext);
  if (!context) throw new Error('useBranding doit etre utilise dans un BrandingProvider.');
  return context;
}
