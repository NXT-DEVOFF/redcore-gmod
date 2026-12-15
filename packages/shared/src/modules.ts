/**
 * REDCORE — registre des modules et navigation.
 *
 * Chaque entree decrit l'etat REEL du module. `live` signifie que la page et son
 * backend existent et fonctionnent. `planned` affiche une page d'attente honnete
 * (phase cible + dependances) : aucune donnee simulee, aucun bouton factice.
 */

export type ModuleStatus = 'live' | 'partial' | 'planned';

export type ModuleGroup =
  | 'commandement'
  | 'moderation'
  | 'darkrp'
  | 'developpement'
  | 'pilotage'
  | 'systeme';

export interface RedcoreModule {
  key: string;
  label: string;
  href: string;
  icon: string;
  group: ModuleGroup;
  status: ModuleStatus;
  phase: number;
  summary: string;
  /** Ce qu'il reste a construire lorsque le module n'est pas complet. */
  remaining?: string[];
  /** Permissions necessaires pour voir le module. */
  permission?: string;
}

export const MODULE_GROUPS: { key: ModuleGroup; label: string }[] = [
  { key: 'commandement', label: 'Commandement' },
  { key: 'moderation', label: 'Moderation' },
  { key: 'darkrp', label: 'DarkRP' },
  { key: 'developpement', label: 'Developpement' },
  { key: 'pilotage', label: 'Pilotage' },
  { key: 'systeme', label: 'Systeme' },
];

export const REDCORE_MODULES: RedcoreModule[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    href: '/',
    icon: 'LayoutDashboard',
    group: 'commandement',
    status: 'live',
    phase: 1,
    summary: "Vue d'ensemble du reseau : sante des serveurs, joueurs connectes et activite recente.",
    permission: 'dashboard.view',
  },
  {
    key: 'servers',
    label: 'Serveurs',
    href: '/servers',
    icon: 'Server',
    group: 'commandement',
    status: 'live',
    phase: 1,
    summary: 'Gestion multi-serveurs, ressources Pterodactyl, console et agent REDCORE.',
    permission: 'servers.view',
  },
  {
    key: 'players',
    label: 'Joueurs',
    href: '/players',
    icon: 'Users',
    group: 'commandement',
    status: 'live',
    phase: 2,
    summary: 'Dossiers joueurs alimentes par les agents : identite Steam, sessions, temps de jeu.',
    remaining: ['Historique des metiers et transactions', 'Actions administratives groupees'],
    permission: 'players.view',
  },
  {
    key: 'monitor',
    label: 'Player Monitor',
    href: '/modules/monitor',
    icon: 'Radar',
    group: 'commandement',
    status: 'live',
    phase: 3,
    summary: 'Surveillance en direct : chronologie, deplacements, degats, entites et achats.',
    remaining: ['Flux detailles par joueur', 'Comparaison multi-joueurs', 'Alertes personnalisees'],
    permission: 'monitor.view',
  },
  {
    key: 'map',
    label: 'Carte Live',
    href: '/modules/map',
    icon: 'Map',
    group: 'commandement',
    status: 'live',
    phase: 3,
    summary: 'Positions en direct, plan technique derive des deplacements, filtres par metier et serveur.',
    permission: 'map.view',
  },
  {
    key: 'heatmap',
    label: 'Heatmap',
    href: '/modules/heatmap',
    icon: 'Flame',
    group: 'commandement',
    status: 'live',
    phase: 3,
    summary: 'Densite de frequentation par zone, par heure et par jour.',
    remaining: ['Agregation des positions', 'Zones personnalisees', 'Comparaison de periodes'],
    permission: 'heatmap.view',
  },
  {
    key: 'staff',
    label: 'Staff',
    href: '/settings/staff',
    icon: 'ShieldCheck',
    group: 'commandement',
    status: 'live',
    phase: 1,
    summary: "Comptes staff, roles et permissions granulaires avec journal d'audit.",
    permission: 'staff.view',
  },
  {
    key: 'sanctions',
    label: 'Sanctions',
    href: '/modules/sanctions',
    icon: 'Gavel',
    group: 'moderation',
    status: 'live',
    phase: 3,
    summary: 'Bans, mutes, kicks et avertissements synchronises entre tous les serveurs par l’agent.',
    permission: 'sanctions.view',
  },
  {
    key: 'tickets',
    label: 'Tickets',
    href: '/modules/tickets',
    icon: 'Ticket',
    group: 'moderation',
    status: 'live',
    phase: 3,
    summary: 'Support complet : /report en jeu, tickets web, attribution et statistiques.',
    remaining: ['Boite de reception', 'Reponses et notes internes', 'Statistiques de resolution'],
    permission: 'tickets.view',
  },
  {
    key: 'investigations',
    label: "Centre d'investigation",
    href: '/modules/investigations',
    icon: 'Search',
    group: 'moderation',
    status: 'live',
    phase: 3,
    summary: 'Dossiers d\'enquete avec preuves, chronologie, acces nominatifs et export PDF.',
    permission: 'investigations.view',
  },
  {
    key: 'anticheat',
    label: 'Anticheat',
    href: '/modules/anticheat',
    icon: 'ShieldAlert',
    group: 'moderation',
    status: 'live',
    phase: 6,
    summary: 'Detections modulaires, score de risque explicable et validation humaine avant sanction.',
    permission: 'anticheat.view',
  },
  {
    key: 'economy',
    label: 'Economie',
    href: '/modules/economy',
    icon: 'Coins',
    group: 'darkrp',
    status: 'live',
    phase: 4,
    summary: "Masse monetaire, transactions, classes de richesse, anomalies et corrections controlees.",
    permission: 'economy.view',
  },
  {
    key: 'darkrp',
    label: 'DarkRP',
    href: '/modules/darkrp',
    icon: 'Briefcase',
    group: 'darkrp',
    status: 'live',
    phase: 4,
    summary: 'Editeur de metiers, validation et deploiement de la configuration vers le serveur par l’agent.',
    permission: 'darkrp.view',
  },
  {
    key: 'addons',
    label: 'Addons',
    href: '/modules/addons',
    icon: 'Package',
    group: 'darkrp',
    status: 'live',
    phase: 4,
    summary: 'Inventaire agent, exploration des fichiers addons et detection des conflits de versions.',
    permission: 'addons.view',
  },
  {
    key: 'studio',
    label: 'Studio Lua',
    href: '/modules/studio',
    icon: 'Code2',
    group: 'developpement',
    status: 'live',
    phase: 5,
    summary: 'Editeur Lua, extraits versionnes, analyse lexicale, detection des motifs sensibles et contexte IA.',
    permission: 'studio.view',
  },
  {
    key: 'ai',
    label: 'Assistant IA',
    href: '/modules/ai',
    icon: 'Sparkles',
    group: 'developpement',
    status: 'live',
    phase: 5,
    summary: 'Assistant Garry\'s Mod, Lua et DarkRP avec contexte limite a un extrait autorise du Studio.',
    permission: 'ai.use',
  },
  {
    key: 'console',
    label: 'Console',
    href: '/console',
    icon: 'Terminal',
    group: 'developpement',
    status: 'live',
    phase: 2,
    summary: 'Console d\'execution multi-serveurs avec permissions et historique des commandes.',
    permission: 'servers.console',
  },
  {
    key: 'deployments',
    label: 'Deploiements',
    href: '/modules/deployments',
    icon: 'Rocket',
    group: 'developpement',
    status: 'live',
    phase: 5,
    summary: 'Pipeline DEV / TEST / PRÉPROD / PRODUCTION avec approbation, execution agent et rollback.',
    permission: 'deployments.view',
  },
  {
    key: 'analytics',
    label: 'Analytics',
    href: '/modules/analytics',
    icon: 'LineChart',
    group: 'pilotage',
    status: 'live',
    phase: 7,
    summary: 'Frequentation, retention, duree de session et performance par serveur, avec export CSV.',
    permission: 'analytics.view',
  },
  {
    key: 'automations',
    label: 'Automatisations',
    href: '/modules/automations',
    icon: 'Workflow',
    group: 'pilotage',
    status: 'live',
    phase: 7,
    summary: 'Regles conditionnelles planifiees ou evenementielles, notifications, commandes et journal d’execution.',
    permission: 'automations.view',
  },
  {
    key: 'discord',
    label: 'Discord',
    href: '/modules/discord',
    icon: 'MessageSquare',
    group: 'pilotage',
    phase: 7,
    summary: 'Webhooks, application Discord, liaison OAuth, commandes slash et interactions signées.',
    status: 'live',
    permission: 'discord.manage',
  },
  {
    key: 'backups',
    label: 'Sauvegardes',
    href: '/modules/backups',
    icon: 'DatabaseBackup',
    group: 'pilotage',
    status: 'live',
    phase: 8,
    summary: 'Sauvegardes planifiees de la configuration, empreinte SHA-256 et restauration selective.',
    permission: 'backups.view',
  },
  {
    key: 'logs',
    label: 'Journaux serveur',
    href: '/modules/logs',
    icon: 'ScrollText',
    group: 'systeme',
    status: 'live',
    phase: 3,
    summary: 'Console agregee, erreurs Lua et evenements critiques de tous les serveurs, en direct.',
    permission: 'servers.console',
  },
  {
    key: 'audit',
    label: "Journal d'audit",
    href: '/modules/audit',
    icon: 'FileClock',
    group: 'systeme',
    status: 'live',
    phase: 3,
    summary: 'Tracabilite horodatee des connexions, actions staff, sanctions et changements sensibles.',
    permission: 'audit.view',
  },
  {
    key: 'api',
    label: 'API',
    href: '/settings/api',
    icon: 'Braces',
    group: 'systeme',
    status: 'live',
    phase: 1,
    summary: 'Cles LIVE/TEST, quotas horaires, revocation, documentation OpenAPI publique et bac a sable lecture seule.',
    permission: 'api.view',
  },
  {
    key: 'settings',
    label: 'Parametres',
    href: '/settings/integrations',
    icon: 'Settings',
    group: 'systeme',
    status: 'live',
    phase: 1,
    summary: 'Integrations, securite du compte, sessions et preferences du reseau.',
    permission: 'settings.view',
  },
  {
    key: 'notifications',
    label: 'Centre de notifications',
    href: '/notifications',
    icon: 'Bell',
    group: 'systeme',
    status: 'live',
    phase: 1,
    summary: 'Alertes de securite, erreurs serveur et activite staff, en temps reel.',
    remaining: ['Regles de notification par utilisateur', 'Canaux Discord'],
    permission: 'dashboard.view',
  },
];

export const MODULE_BY_KEY: Record<string, RedcoreModule> = Object.fromEntries(
  REDCORE_MODULES.map((module) => [module.key, module]),
);

/** Modules accessibles pour un jeu de permissions donne. */
export function visibleModules(granted: readonly string[]): RedcoreModule[] {
  return REDCORE_MODULES.filter((module) => {
    if (!module.permission) return true;
    if (granted.includes('*')) return true;
    if (granted.includes(module.permission)) return true;
    const domain = module.permission.split('.')[0];
    return granted.includes(`${domain}.*`);
  });
}
