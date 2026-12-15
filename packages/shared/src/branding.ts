import { DEFAULT_ACCENT_COLOR, DEFAULT_THEME_PRESET } from './themes';

/**
 * Marque publique de l'installation.
 * Ces valeurs sont affichees sur le login, la navigation, le favicon et
 * appliquees au document (variables CSS du theme personnalise).
 */
export interface SiteBranding {
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  logoDataUrl: string | null;
  themePreset: string;
  accentColor: string;
  updatedAt: string | null;
}

export const DEFAULT_BRANDING: SiteBranding = {
  name: 'REDCORE',
  shortName: 'RC',
  tagline: 'Centre de commandement',
  description:
    "Serveurs, joueurs, staff, sanctions, console et deploiements : une seule plateforme reliee directement a vos serveurs Garry's Mod et a Pterodactyl.",
  logoDataUrl: null,
  themePreset: DEFAULT_THEME_PRESET,
  accentColor: DEFAULT_ACCENT_COLOR,
  updatedAt: null,
};

/** Le logo est stocke en data URL dans une colonne LONGTEXT. */
export const BRANDING_LOGO_MAX_BYTES = 256 * 1024;
export const BRANDING_LOGO_MAX_DATA_URL_LENGTH = 420_000;
