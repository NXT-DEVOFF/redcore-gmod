/**
 * REDCORE — catalogue de permissions.
 *
 * Une permission est une chaine `domaine.action`. Elle est toujours verifiee
 * cote backend (PermissionGuard). L'interface ne fait que masquer les actions
 * non autorisees : elle n'est jamais la protection.
 */

export const PERMISSION_GROUPS = [
  {
    key: 'core',
    label: 'Commandement',
    description: "Vue d'ensemble du reseau et de l'equipe.",
    permissions: [
      { key: 'dashboard.view', label: 'Consulter le dashboard' },
      { key: 'audit.view', label: "Consulter le journal d'audit" },
      { key: 'notifications.manage', label: 'Gerer le centre de notifications' },
    ],
  },
  {
    key: 'servers',
    label: 'Serveurs',
    description: 'Cycle de vie, ressources et acces aux serveurs de jeu.',
    permissions: [
      { key: 'servers.view', label: 'Consulter les serveurs' },
      { key: 'servers.manage', label: 'Creer / modifier / supprimer un serveur' },
      { key: 'servers.power', label: 'Demarrer / arreter / redemarrer (Pterodactyl)' },
      { key: 'servers.console', label: 'Consulter la console et les journaux' },
      { key: 'servers.console.execute', label: 'Executer des commandes serveur' },
      { key: 'servers.agent', label: "Gerer l'agent REDCORE et ses jetons" },
    ],
  },
  {
    key: 'players',
    label: 'Joueurs',
    description: 'Dossiers joueurs, surveillance et actions administratives en jeu.',
    permissions: [
      { key: 'players.view', label: 'Consulter les joueurs' },
      { key: 'players.action', label: 'Executer des actions sur un joueur' },
      { key: 'monitor.view', label: 'Player Monitor' },
      { key: 'map.view', label: 'Carte live' },
      { key: 'heatmap.view', label: 'Heatmap' },
    ],
  },
  {
    key: 'moderation',
    label: 'Moderation',
    description: 'Sanctions, tickets, enquetes et anticheat.',
    permissions: [
      { key: 'sanctions.view', label: 'Consulter les sanctions' },
      { key: 'sanctions.manage', label: 'Creer / lever des sanctions' },
      { key: 'tickets.view', label: 'Consulter les tickets' },
      { key: 'tickets.manage', label: 'Traiter les tickets' },
      { key: 'investigations.view', label: "Consulter les dossiers d'investigation" },
      { key: 'investigations.manage', label: 'Gerer les dossiers' },
      { key: 'anticheat.view', label: "Consulter l'anticheat" },
      { key: 'anticheat.manage', label: "Configurer l'anticheat" },
    ],
  },
  {
    key: 'darkrp',
    label: 'DarkRP',
    description: 'Metiers, economie, proprietes et addons.',
    permissions: [
      { key: 'darkrp.view', label: 'Consulter les configurations DarkRP' },
      { key: 'darkrp.manage', label: 'Modifier les configurations DarkRP' },
      { key: 'economy.view', label: "Consulter l'economie" },
      { key: 'economy.manage', label: "Actions economiques controlees" },
      { key: 'addons.view', label: 'Consulter les addons' },
      { key: 'addons.manage', label: 'Gerer les addons et fichiers' },
    ],
  },
  {
    key: 'development',
    label: 'Developpement',
    description: 'Studio Lua, assistant IA, deploiements.',
    permissions: [
      { key: 'studio.view', label: 'Ouvrir le studio Lua' },
      { key: 'studio.edit', label: 'Modifier des fichiers via le studio' },
      { key: 'ai.use', label: "Utiliser l'assistant IA" },
      { key: 'deployments.view', label: 'Consulter les deploiements' },
      { key: 'deployments.manage', label: 'Lancer des deploiements' },
      { key: 'deployments.approve', label: 'Approuver un deploiement' },
    ],
  },
  {
    key: 'operations',
    label: 'Pilotage',
    description: 'Analytics, automatisations, Discord, sauvegardes.',
    permissions: [
      { key: 'analytics.view', label: 'Consulter les statistiques' },
      { key: 'automations.view', label: 'Consulter les automatisations' },
      { key: 'automations.manage', label: 'Configurer les automatisations' },
      { key: 'discord.manage', label: 'Configurer Discord' },
      { key: 'backups.view', label: 'Consulter les sauvegardes' },
      { key: 'backups.manage', label: 'Creer / restaurer des sauvegardes' },
    ],
  },
  {
    key: 'system',
    label: 'Systeme',
    description: 'Equipe, roles, API et parametres globaux.',
    permissions: [
      { key: 'staff.view', label: "Consulter l'equipe" },
      { key: 'staff.manage', label: "Gerer l'equipe et les roles" },
      { key: 'api.view', label: "Consulter les cles d'API" },
      { key: 'api.manage', label: "Creer / revoquer des cles d'API" },
      { key: 'settings.view', label: 'Consulter les parametres' },
      { key: 'settings.manage', label: 'Modifier les parametres et integrations' },
    ],
  },
] as const;

export const ALL_PERMISSIONS: string[] = PERMISSION_GROUPS.flatMap((group) =>
  group.permissions.map((permission) => permission.key),
);

export const PERMISSION_LABELS: Record<string, string> = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((group) =>
    group.permissions.map((permission) => [permission.key, permission.label]),
  ),
);

/** Permission speciale : accorde toutes les permissions. */
export const WILDCARD_PERMISSION = '*';

export type Permission = string;

/** Verifie une permission, en tenant compte du joker et de l'heritage de domaine (`servers.*`). */
export function hasPermission(granted: readonly string[], required: string): boolean {
  if (granted.includes(WILDCARD_PERMISSION)) return true;
  if (granted.includes(required)) return true;
  const domain = required.split('.')[0];
  return domain ? granted.includes(`${domain}.*`) : false;
}

export interface RoleDefinition {
  key: string;
  name: string;
  description: string;
  priority: number;
  permissions: string[];
}

/**
 * Roles systeme crees par le seed. Le proprietaire possede le joker.
 * Ces roles ne peuvent pas etre supprimes, seulement edites (sauf OWNER).
 */
export const SYSTEM_ROLES: RoleDefinition[] = [
  {
    key: 'OWNER',
    name: 'Proprietaire',
    description: "Acces total au reseau, aux integrations et a l'equipe.",
    priority: 100,
    permissions: [WILDCARD_PERMISSION],
  },
  {
    key: 'ADMIN',
    name: 'Administrateur',
    description: 'Administration complete sauf gestion des roles systeme et des cles de chiffrement.',
    priority: 90,
    permissions: [
      'dashboard.view',
      'audit.view',
      'notifications.manage',
      'servers.view',
      'servers.manage',
      'servers.power',
      'servers.console',
      'servers.console.execute',
      'servers.agent',
      'players.view',
      'players.action',
      'monitor.view',
      'map.view',
      'heatmap.view',
      'sanctions.view',
      'sanctions.manage',
      'tickets.view',
      'tickets.manage',
      'investigations.view',
      'investigations.manage',
      'anticheat.view',
      'anticheat.manage',
      'darkrp.view',
      'darkrp.manage',
      'economy.view',
      'addons.view',
      'staff.view',
      'staff.manage',
      'analytics.view',
      'automations.view',
      'automations.manage',
      'discord.manage',
      'backups.view',
      'deployments.view',
      'settings.view',
    ],
  },
  {
    key: 'MODERATOR',
    name: 'Moderateur',
    description: 'Moderation en jeu et traitement des tickets.',
    priority: 60,
    permissions: [
      'dashboard.view',
      'servers.view',
      'servers.console',
      'players.view',
      'players.action',
      'monitor.view',
      'map.view',
      'sanctions.view',
      'sanctions.manage',
      'tickets.view',
      'tickets.manage',
      'investigations.view',
      'investigations.manage',
      'staff.view',
    ],
  },
  {
    key: 'DEVELOPER',
    name: 'Developpeur',
    description: 'Developpement Lua, deploiements en preproduction et diagnostic.',
    priority: 50,
    permissions: [
      'dashboard.view',
      'servers.view',
      'servers.manage',
      'servers.console',
      'servers.console.execute',
      'servers.agent',
      'players.view',
      'addons.view',
      'addons.manage',
      'studio.view',
      'studio.edit',
      'ai.use',
      'deployments.view',
      'deployments.manage',
      'analytics.view',
      'settings.view',
    ],
  },
  {
    key: 'SUPPORT',
    name: 'Support',
    description: 'Accueil des joueurs et premiere ligne de tickets.',
    priority: 30,
    permissions: [
      'dashboard.view',
      'servers.view',
      'players.view',
      'tickets.view',
      'tickets.manage',
      'staff.view',
    ],
  },
];
