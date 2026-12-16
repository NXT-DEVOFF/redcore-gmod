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
      { key: 'players.screen', label: "Voir l'ecran en jeu d'un joueur" },
      { key: 'monitor.view', label: 'Player Monitor' },
      { key: 'map.view', label: 'Carte live' },
      { key: 'heatmap.view', label: 'Heatmap' },
    ],
  },
  {
    key: 'steam',
    label: 'Comptes joueurs Steam',
    description: 'Registre des comptes joueurs Steam et de leur statut administratif.',
    permissions: [
      { key: 'steam-accounts.view', label: 'Consulter les comptes joueurs Steam' },
      { key: 'steam-accounts.manage', label: 'Créer / modifier / supprimer les comptes joueurs Steam' },
    ],
  },
  {
    key: 'moderation',
    label: 'Moderation',
    description: 'Sanctions, tickets, enquetes et anticheat.',
    permissions: [
      { key: 'sanctions.view', label: 'Consulter les sanctions' },
      { key: 'sanctions.manage', label: 'Creer / lever des sanctions' },
      { key: 'appeals.view', label: 'Consulter les appels de sanctions' },
      { key: 'appeals.manage', label: 'Traiter les appels de sanctions' },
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
      { key: 'reports.view', label: 'Consulter les rapports personnalisés' },
      { key: 'reports.manage', label: 'Créer / modifier / supprimer des rapports' },
      { key: 'widgets.view', label: 'Consulter ses widgets de tableau de bord' },
      { key: 'widgets.manage', label: 'Personnaliser ses widgets de tableau de bord' },
      { key: 'automations.view', label: 'Consulter les automatisations' },
      { key: 'automations.manage', label: 'Configurer les automatisations' },
      { key: 'discord.manage', label: 'Configurer Discord' },
      { key: 'backups.view', label: 'Consulter les sauvegardes' },
      { key: 'backups.manage', label: 'Creer / restaurer des sauvegardes' },
    ],
  },
  {
    key: 'portal',
    label: 'Portail joueur',
    description: 'Actualites publiees et contenu du portail joueur.',
    permissions: [
      { key: 'portal.view', label: 'Consulter le portail et ses actualites' },
      { key: 'portal.manage', label: 'Publier / modifier les actualites' },
    ],
  },
  {
    key: 'rewards',
    label: 'Recompenses',
    description: 'Primes accordees aux joueurs en jeu et catalogue associe.',
    permissions: [
      { key: 'rewards.view', label: 'Consulter les recompenses et attributions' },
      { key: 'rewards.manage', label: 'Gerer le catalogue et attribuer des recompenses' },
    ],
  },
  {
    key: 'handover',
    label: 'Journal de bord',
    description: "Notes de passation, incidents et decisions de l'equipe.",
    permissions: [
      { key: 'handover.view', label: 'Consulter le journal de bord' },
      { key: 'handover.manage', label: 'Rediger / modifier / supprimer des notes' },
    ],
  },
  {
    key: 'polls',
    label: 'Sondages',
    description: 'Sondages internes du staff : questions, votes et resultats.',
    permissions: [
      { key: 'polls.view', label: 'Consulter les sondages' },
      { key: 'polls.vote', label: 'Voter aux sondages' },
      { key: 'polls.manage', label: 'Creer / modifier / supprimer des sondages' },
    ],
  },
  {
    key: 'events',
    label: 'Événements RP',
    description: 'Agenda des événements RP du réseau.',
    permissions: [
      { key: 'events.view', label: 'Consulter les événements RP' },
      { key: 'events.manage', label: 'Créer / modifier / supprimer des événements RP' },
    ],
  },
  {
    key: 'knowledge',
    label: 'Base de connaissances',
    description: 'Procédures, règlement, tutoriels et FAQ internes de l’équipe.',
    permissions: [
      { key: 'knowledge.view', label: 'Consulter la base de connaissances' },
      { key: 'knowledge.manage', label: 'Rédiger / modifier / supprimer des articles' },
    ],
  },
  {
    key: 'recruitment',
    label: 'Recrutements',
    description: 'Candidatures staff : postes visés, contact, motivation et suivi des étapes.',
    permissions: [
      { key: 'recruitment.view', label: 'Consulter les candidatures' },
      { key: 'recruitment.manage', label: 'Ajouter / modifier / supprimer des candidatures' },
    ],
  },
  {
    key: 'planning',
    label: 'Planning staff',
    description: 'Créneaux de garde de l’équipe : membre assigné, horaires et suivi.',
    permissions: [
      { key: 'planning.view', label: 'Consulter le planning staff' },
      { key: 'planning.manage', label: 'Créer / modifier / supprimer des créneaux de garde' },
    ],
  },
  {
    key: 'goals',
    label: 'Objectifs d’équipe',
    description: 'Objectifs internes du staff : responsable, échéance, progression et statut.',
    permissions: [
      { key: 'goals.view', label: 'Consulter les objectifs d’équipe' },
      { key: 'goals.manage', label: 'Créer / modifier / supprimer des objectifs d’équipe' },
    ],
  },
  {
    key: 'marketplace',
    label: 'Marketplace',
    description: 'Catalogue local des modules REDCORE et etat d activation.',
    permissions: [
      { key: 'marketplace.view', label: 'Consulter le marketplace des modules' },
      { key: 'marketplace.manage', label: 'Activer / desactiver les modules' },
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
      { key: 'themes.view', label: 'Consulter le thème personnalisé' },
      { key: 'themes.manage', label: 'Modifier le thème personnalisé' },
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
      'players.screen',
      'monitor.view',
      'map.view',
      'heatmap.view',
      'steam-accounts.view',
      'steam-accounts.manage',
      'sanctions.view',
      'sanctions.manage',
      'appeals.view',
      'appeals.manage',
      'handover.view',
      'handover.manage',
      'polls.view',
      'polls.vote',
      'polls.manage',
      'events.view',
      'events.manage',
      'knowledge.view',
      'knowledge.manage',
      'recruitment.view',
      'recruitment.manage',
      'planning.view',
      'planning.manage',
      'goals.view',
      'goals.manage',
      'tickets.view',
      'tickets.manage',
      'investigations.view',
      'investigations.manage',
      'anticheat.view',
      'anticheat.manage',
      'darkrp.view',
      'darkrp.manage',
      'economy.view',
      'rewards.view',
      'rewards.manage',
      'addons.view',
      'staff.view',
      'staff.manage',
      'analytics.view',
      'reports.view',
      'reports.manage',
      'widgets.view',
      'widgets.manage',
      'marketplace.view',
      'marketplace.manage',
      'automations.view',
      'automations.manage',
      'discord.manage',
      'portal.view',
      'portal.manage',
      'backups.view',
      'deployments.view',
      'settings.view',
      'themes.view',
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
      'players.screen',
      'monitor.view',
      'map.view',
      'steam-accounts.view',
      'steam-accounts.manage',
      'sanctions.view',
      'sanctions.manage',
      'appeals.view',
      'appeals.manage',
      'handover.view',
      'handover.manage',
      'polls.view',
      'polls.vote',
      'polls.manage',
      'events.view',
      'events.manage',
      'knowledge.view',
      'knowledge.manage',
      'recruitment.view',
      'recruitment.manage',
      'planning.view',
      'planning.manage',
      'goals.view',
      'goals.manage',
      'tickets.view',
      'tickets.manage',
      'investigations.view',
      'investigations.manage',
      'portal.view',
      'reports.view',
      'rewards.view',
      'widgets.view',
      'widgets.manage',
      'marketplace.view',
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
      'widgets.view',
      'widgets.manage',
      'marketplace.view',
      'polls.view',
      'polls.vote',
      'events.view',
      'knowledge.view',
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
      'steam-accounts.view',
      'tickets.view',
      'tickets.manage',
      'appeals.view',
      'handover.view',
      'polls.view',
      'polls.vote',
      'events.view',
      'knowledge.view',
      'recruitment.view',
      'planning.view',
      'goals.view',
      'portal.view',
      'widgets.view',
      'widgets.manage',
      'marketplace.view',
      'staff.view',
    ],
  },
];
