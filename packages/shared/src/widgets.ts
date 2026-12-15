/**
 * REDCORE — widgets de tableau de bord.
 *
 * Catalogue partagé entre l'API, la page de configuration et le dashboard.
 * Une composition personnelle est une liste ordonnée de clés de widgets
 * actifs ; une liste vide est valide (tableau de bord vide).
 */

export type DashboardWidgetSection = 'kpi' | 'panel';
export type DashboardWidgetSize = 'kpi' | 'wide' | 'narrow';

export interface DashboardWidgetDefinition {
  key: string;
  label: string;
  description: string;
  section: DashboardWidgetSection;
  size: DashboardWidgetSize;
}

export interface DashboardWidgetsView {
  widgets: string[];
  available: DashboardWidgetDefinition[];
  defaults: string[];
  updatedAt: string | null;
}

export const DASHBOARD_WIDGETS: DashboardWidgetDefinition[] = [
  {
    key: 'kpi_servers',
    label: 'Serveurs en ligne',
    description: 'Serveurs en ligne sur le total, hors ligne et en maintenance.',
    section: 'kpi',
    size: 'kpi',
  },
  {
    key: 'kpi_players',
    label: 'Joueurs connectés',
    description: 'Joueurs connectés en direct et nombre de joueurs connus.',
    section: 'kpi',
    size: 'kpi',
  },
  {
    key: 'kpi_agents',
    label: 'Agents connectés',
    description: 'Agents REDCORE actifs par rapport au nombre de serveurs.',
    section: 'kpi',
    size: 'kpi',
  },
  {
    key: 'kpi_cpu',
    label: 'CPU moyen',
    description: 'Charge CPU moyenne et RAM cumulée du réseau.',
    section: 'kpi',
    size: 'kpi',
  },
  {
    key: 'kpi_alerts',
    label: 'Alertes 24 h',
    description: 'Alertes récentes, sanctions et tickets ouverts.',
    section: 'kpi',
    size: 'kpi',
  },
  {
    key: 'kpi_availability',
    label: 'Disponibilité',
    description: 'Pourcentage de serveurs opérationnels.',
    section: 'kpi',
    size: 'kpi',
  },
  {
    key: 'traffic',
    label: 'Charge CPU du réseau',
    description: 'Graphique de la charge CPU moyenne des agents sur les dernières heures.',
    section: 'panel',
    size: 'wide',
  },
  {
    key: 'alerts',
    label: 'Alertes récentes',
    description: 'Derniers événements serveurs et sécurité.',
    section: 'panel',
    size: 'narrow',
  },
  {
    key: 'servers',
    label: 'Flotte de serveurs',
    description: 'État agent, joueurs et charge de chaque serveur.',
    section: 'panel',
    size: 'wide',
  },
  {
    key: 'staff_activity',
    label: 'Activité staff',
    description: "Dernières actions journalisées dans l'audit.",
    section: 'panel',
    size: 'narrow',
  },
  {
    key: 'deployments',
    label: 'Déploiements récents',
    description: 'Derniers déploiements du pipeline DEV vers PRODUCTION.',
    section: 'panel',
    size: 'narrow',
  },
  {
    key: 'quick_actions',
    label: 'Accès rapides',
    description: 'Raccourcis vers les modules autorisés par vos permissions.',
    section: 'panel',
    size: 'wide',
  },
];

export const DASHBOARD_WIDGET_KEYS: string[] = DASHBOARD_WIDGETS.map((widget) => widget.key);
export const DEFAULT_DASHBOARD_WIDGETS: string[] = [...DASHBOARD_WIDGET_KEYS];

export const DASHBOARD_WIDGET_SECTION_LABELS: Record<DashboardWidgetSection, string> = {
  kpi: 'Indicateur',
  panel: 'Panneau',
};

export function dashboardWidget(key: string): DashboardWidgetDefinition | null {
  return DASHBOARD_WIDGETS.find((widget) => widget.key === key) ?? null;
}

export function dashboardWidgetLabel(key: string): string {
  return dashboardWidget(key)?.label ?? 'Widget inconnu';
}

/**
 * Validation stricte (API) : liste de clés connues, sans doublon. Retourne
 * `null` si la valeur est invalide ; un tableau vide reste valide.
 */
export function normalizeDashboardWidgets(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const widgets: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const key = item.trim();
    if (!DASHBOARD_WIDGET_KEYS.includes(key) || seen.has(key)) return null;
    seen.add(key);
    widgets.push(key);
  }
  return widgets;
}

/**
 * Résolution tolérante d'une composition stockée : ignore les clés inconnues
 * ou en double ; une valeur non tableau retombe sur la composition par défaut.
 */
export function resolveDashboardWidgets(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_DASHBOARD_WIDGETS];
  const seen = new Set<string>();
  const widgets: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const key = item.trim();
    if (DASHBOARD_WIDGET_KEYS.includes(key) && !seen.has(key)) {
      seen.add(key);
      widgets.push(key);
    }
  }
  return widgets;
}
