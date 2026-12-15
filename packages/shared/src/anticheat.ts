/**
 * REDCORE — catalogue anticheat partage.
 *
 * Le catalogue decrit les seules regles que l'agent Lua sait detecter. Il est
 * utilise par :
 * - le backend pour valider les detections entrantes et semer les regles ;
 * - l'interface pour afficher des libelles coherents et la configuration ;
 * - la documentation, pour eviter toute promesse de detection non implementee.
 *
 * Une detection n'entraine JAMAIS de sanction automatique par defaut : les
 * actions automatiques sont desactivees (`NONE`) et doivent etre activees
 * explicitement par un administrateur.
 */

export type AnticheatSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AnticheatAction = 'NONE' | 'KICK' | 'FREEZE' | 'SLAY';
export type AnticheatDetectionStatus = 'OPEN' | 'CONFIRMED' | 'DISMISSED';
export type AnticheatCategory = 'movement' | 'combat' | 'economy' | 'exploit' | 'chat';

export interface AnticheatRuleDefinition {
  key: string;
  label: string;
  category: AnticheatCategory;
  description: string;
  /** Points de risque appliques au joueur a chaque detection. */
  defaultWeight: number;
  /** Nombre de detections recentes avant declenchement de l'action. */
  defaultThreshold: number;
  defaultSeverity: AnticheatSeverity;
  defaultAction: AnticheatAction;
}

export const ANTICHEAT_RULES: AnticheatRuleDefinition[] = [
  {
    key: 'movement.speed',
    label: 'Vitesse anormale',
    category: 'movement',
    description:
      'Distance horizontale parcourue superieure au maximum autorise pendant plusieurs echantillons consecutifs.',
    defaultWeight: 12,
    defaultThreshold: 3,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
  {
    key: 'movement.teleport',
    label: 'Teleportation suspecte',
    category: 'movement',
    description:
      'Deplacement instantane de plus de 1500 unites sans commande administrative ni changement de carte.',
    defaultWeight: 10,
    defaultThreshold: 2,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
  {
    key: 'movement.noclip',
    label: 'Noclip non autorise',
    category: 'movement',
    description:
      'Joueur en mode NOCLIP alors qu’il n’appartient pas au staff et ne possede pas de permission de vol.',
    defaultWeight: 15,
    defaultThreshold: 2,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
  {
    key: 'movement.fly',
    label: 'Vol / apesanteur',
    category: 'movement',
    description:
      'Altitude et vitesse verticale incompatibles avec le deplacement normal, hors vehicule et hors staff.',
    defaultWeight: 12,
    defaultThreshold: 3,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
  {
    key: 'combat.aim_snap',
    label: 'Snap de visee',
    category: 'combat',
    description:
      'Rotations de visee brutales repetees entre deux tirs rapproches, signature frequente d’une assistance de visee.',
    defaultWeight: 8,
    defaultThreshold: 5,
    defaultSeverity: 'MEDIUM',
    defaultAction: 'NONE',
  },
  {
    key: 'combat.headshot_ratio',
    label: 'Ratio de tirs a la tete',
    category: 'combat',
    description:
      'Proportion de tirs a la tete anormalement elevee sur un volume de tirs significatif.',
    defaultWeight: 8,
    defaultThreshold: 1,
    defaultSeverity: 'MEDIUM',
    defaultAction: 'NONE',
  },
  {
    key: 'combat.wallbang',
    label: 'Tirs a travers les murs',
    category: 'combat',
    description:
      'Degats par balle infliges alors qu’un obstacle plein se trouve entre l’attaquant et sa cible.',
    defaultWeight: 6,
    defaultThreshold: 5,
    defaultSeverity: 'LOW',
    defaultAction: 'NONE',
  },
  {
    key: 'combat.damage_anomaly',
    label: 'Degats anormaux',
    category: 'combat',
    description:
      'Degats unitaires superieurs au maximum attendu pour une arme standard du gamemode.',
    defaultWeight: 10,
    defaultThreshold: 2,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
  {
    key: 'exploit.godmode',
    label: 'Godmode / invulnerabilite',
    category: 'exploit',
    description:
      'Joueur encaissant plusieurs degats sans perte de sante correspondante, hors staff et hors vehicle.',
    defaultWeight: 20,
    defaultThreshold: 1,
    defaultSeverity: 'CRITICAL',
    defaultAction: 'NONE',
  },
  {
    key: 'exploit.health_anomaly',
    label: 'Sante hors limites',
    category: 'exploit',
    description:
      'Valeur de sante ou d’armure superieure aux limites normales, ou negative apres modification memoire.',
    defaultWeight: 12,
    defaultThreshold: 1,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
  {
    key: 'exploit.prop_spam',
    label: 'Spam de props',
    category: 'exploit',
    description:
      'Creation excessive de props ou d’entites sur une courte fenetre, au-dela du seuil configure.',
    defaultWeight: 8,
    defaultThreshold: 3,
    defaultSeverity: 'MEDIUM',
    defaultAction: 'NONE',
  },
  {
    key: 'exploit.invisible',
    label: 'Invisibilite non autorisee',
    category: 'exploit',
    description:
      'Joueur rendu invisible via no-draw ou alpha de couleur sans permission staff.',
    defaultWeight: 15,
    defaultThreshold: 1,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
  {
    key: 'economy.money_inject',
    label: 'Injection d’argent',
    category: 'economy',
    description:
      'Variation d’argent DarkRP incompatible avec un salaire ou une transaction connue, hors staff.',
    defaultWeight: 18,
    defaultThreshold: 1,
    defaultSeverity: 'CRITICAL',
    defaultAction: 'NONE',
  },
  {
    key: 'chat.spam',
    label: 'Spam du chat',
    category: 'chat',
    description:
      'Envoi de nombreux messages en une courte fenetre, au-dela du seuil de flood.',
    defaultWeight: 3,
    defaultThreshold: 5,
    defaultSeverity: 'LOW',
    defaultAction: 'NONE',
  },
  {
    key: 'chat.command_abuse',
    label: 'Abus de commandes',
    category: 'chat',
    description:
      'Tentatives repetees de commandes reservees au staff (god, noclip, give, lua_run) par un joueur non autorise.',
    defaultWeight: 10,
    defaultThreshold: 3,
    defaultSeverity: 'HIGH',
    defaultAction: 'NONE',
  },
];

export const ANTICHEAT_RULE_BY_KEY: Record<string, AnticheatRuleDefinition> = Object.fromEntries(
  ANTICHEAT_RULES.map((rule) => [rule.key, rule]),
);

export const ANTICHEAT_CATEGORY_LABELS: Record<AnticheatCategory, string> = {
  movement: 'Deplacement',
  combat: 'Combat',
  economy: 'Economie',
  exploit: 'Exploitation',
  chat: 'Chat',
};

export const ANTICHEAT_SEVERITY_LABELS: Record<AnticheatSeverity, string> = {
  LOW: 'Faible',
  MEDIUM: 'Moyenne',
  HIGH: 'Elevee',
  CRITICAL: 'Critique',
};

export const ANTICHEAT_SEVERITY_ORDER: Record<AnticheatSeverity, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

export const ANTICHEAT_STATUS_LABELS: Record<AnticheatDetectionStatus, string> = {
  OPEN: 'A verifier',
  CONFIRMED: 'Confirmee',
  DISMISSED: 'Ecartee',
};

/** Points de risque ajoutes au joueur pour une detection. */
export function detectionRisk(severity: AnticheatSeverity, weight: number): number {
  const base = ANTICHEAT_SEVERITY_ORDER[severity] ?? 1;
  return Math.max(1, Math.round(weight * (0.5 + base * 0.35)));
}

/** Libelle lisible d'une regle, meme si elle a ete supprimee du catalogue. */
export function anticheatRuleLabel(key: string): string {
  return ANTICHEAT_RULE_BY_KEY[key]?.label ?? key;
}
