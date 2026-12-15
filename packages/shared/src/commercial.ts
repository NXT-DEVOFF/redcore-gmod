/**
 * REDCORE — couche commerciale partagee.
 *
 * Les montants affiches sont des tarifs de lancement HT, a valider avant
 * publication. Les identifiants de prix Stripe restent cote serveur : le
 * navigateur ne connait jamais de cle secrete.
 */

export type CommercialPlanKey = 'essentiel' | 'pro' | 'reseau';

export interface CommercialPlanLimits {
  servers: number;
  staffSeats: number;
  retentionDays: number;
}

export interface CommercialPlan {
  key: CommercialPlanKey;
  name: string;
  tagline: string;
  priceMonthlyCents: number;
  currency: 'EUR';
  recommended: boolean;
  limits: CommercialPlanLimits;
  /** Libelles affiches dans la grille tarifaire. */
  features: string[];
  /** Nom de la variable d'environnement contenant le prix Stripe recurrent. */
  stripePriceEnv: 'STRIPE_PRICE_ESSENTIEL' | 'STRIPE_PRICE_PRO' | 'STRIPE_PRICE_RESEAU';
}

/** Version affichee et enregistree lors de l'acceptation des CGU. */
export const COMMERCIAL_TERMS_VERSION = '2026-11-14';

export const COMMERCIAL_CURRENCY = 'EUR' as const;

export const COMMERCIAL_PLANS: readonly CommercialPlan[] = [
  {
    key: 'essentiel',
    name: 'Essentiel',
    tagline: 'Pour lancer un serveur DarkRP proprement.',
    priceMonthlyCents: 3900,
    currency: COMMERCIAL_CURRENCY,
    recommended: false,
    limits: { servers: 1, staffSeats: 5, retentionDays: 30 },
    features: [
      'Dashboard, joueurs et sessions',
      'Sanctions, tickets et console',
      'Agent REDCORE et integration Pterodactyl',
      'Journal d’audit et permissions staff',
    ],
    stripePriceEnv: 'STRIPE_PRICE_ESSENTIEL',
  },
  {
    key: 'pro',
    name: 'Pro',
    tagline: 'Pour un reseau qui veut mesurer et automatiser.',
    priceMonthlyCents: 9900,
    currency: COMMERCIAL_CURRENCY,
    recommended: true,
    limits: { servers: 3, staffSeats: 15, retentionDays: 90 },
    features: [
      'Tout Essentiel',
      'Analytics et export CSV',
      'Sauvegardes et automatisations',
      'Anticheat et investigations',
      'Support prioritaire par email',
    ],
    stripePriceEnv: 'STRIPE_PRICE_PRO',
  },
  {
    key: 'reseau',
    name: 'Réseau',
    tagline: 'Pour plusieurs serveurs et une equipe elargie.',
    priceMonthlyCents: 24900,
    currency: COMMERCIAL_CURRENCY,
    recommended: false,
    limits: { servers: 10, staffSeats: 50, retentionDays: 365 },
    features: [
      'Tout Pro',
      'Jusqu’a 10 serveurs et 50 comptes staff',
      'Studio Lua et deploiements controles',
      'API, exports et retention etendue',
      'Accompagnement a la mise en service',
    ],
    stripePriceEnv: 'STRIPE_PRICE_RESEAU',
  },
];

export const COMMERCIAL_PLAN_KEYS: readonly CommercialPlanKey[] = COMMERCIAL_PLANS.map((plan) => plan.key);

export function getCommercialPlan(key: string): CommercialPlan | undefined {
  return COMMERCIAL_PLANS.find((plan) => plan.key === key);
}

export function formatCommercialPrice(cents: number, currency: string = COMMERCIAL_CURRENCY): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}
