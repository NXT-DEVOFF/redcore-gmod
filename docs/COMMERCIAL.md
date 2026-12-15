# Couche commerciale REDCORE

> Cette page décrit un **socle commercial préparé**, pas une offre juridiquement
> validée ni un paiement déjà actif en production. Les champs entre crochets
> doivent être complétés par le propriétaire et relus par un juriste.

## 1. Offres et prix de lancement

Les offres sont définies dans `packages/shared/src/commercial.ts` et affichées
sur `/pricing`. Les montants sont des **tarifs de lancement HT en euros**, à
valider commercialement avant publication.

| Offre | Prix / mois HT | Serveurs | Comptes staff | Rétention |
| --- | ---: | ---: | ---: | ---: |
| Essentiel | 39 € | 1 | 5 | 30 jours |
| Pro | 99 € | 3 | 15 | 90 jours |
| Réseau | 249 € | 10 | 50 | 365 jours |

Le prix Stripe doit être un **prix récurrent mensuel en EUR**, créé dans le
tableau de bord Stripe. Les montants affichés et les prix Stripe doivent rester
identiques ; une divergence est un défaut commercial.

## 2. Paiement Stripe

Le prestataire retenu est **Stripe Checkout** : le navigateur est redirigé vers
une page hébergée par Stripe, REDCORE ne voit jamais le numéro de carte.

Routes ajoutées :

| Route | Accès | Rôle |
| --- | --- | --- |
| `GET /api/billing/status` | `settings.view` | Offres disponibles et état Stripe ; aucun secret |
| `POST /api/billing/checkout` | `settings.manage` | Crée une session Checkout après acceptation des CGU |
| `POST /api/billing/webhook` | public + signature | Vérifie le corps brut et journalise l’événement |

Variables à renseigner dans le fichier d’environnement de production (jamais
dans le dépôt ni dans le navigateur) :

```dotenv
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_ESSENTIEL=price_...
STRIPE_PRICE_PRO=price_...
STRIPE_PRICE_RESEAU=price_...
```

Utiliser d’abord `sk_test_...` et des prix de test. Sans l’ensemble de ces
variables, le checkout renvoie volontairement `503 BILLING_NOT_CONFIGURED` :
aucun achat simulé n’est possible.

### Configuration Stripe

1. Créer trois produits et trois prix récurrents mensuels en EUR.
2. Renseigner les identifiants `price_...` dans l’environnement.
3. Déclarer le webhook `https://<domaine>/api/billing/webhook`.
4. Écouter au minimum `checkout.session.completed`,
   `invoice.payment_failed` et `customer.subscription.deleted`.
5. Copier le secret de signature `whsec_...` dans l’environnement.
6. Configurer les taxes et l’adresse de facturation dans Stripe selon le pays
   de l’entité de vente.

### Périmètre de fulfillment

Le webhook **vérifie et journalise** l’événement, mais n’active pas encore
automatiquement l’offre dans la base. L’activation reste manuelle ou doit être
raccordée à l’administration dans une étape ultérieure. Le panneau de
facturation l’indique explicitement après paiement.

## 3. CGU, confidentialité et mentions légales

Pages publiques ajoutées :

- `/legal/cgu` — CGU/CGV ;
- `/legal/confidentialite` — politique de confidentialité ;
- `/legal/mentions-legales` — mentions légales.

Ces documents sont des **brouillons**. Avant toute vente, remplacer au minimum :

- raison sociale, forme juridique, capital, siège, SIRET/RCS, TVA ;
- adresse e-mail et téléphone de contact ;
- hébergeur et localisation des données ;
- droit applicable et juridiction ;
- politique de rétractation, remboursement et résiliation ;
- DPA et liste des sous-traitants ;
- durées de conservation réelles.

Un juriste doit valider l’ensemble. Les prix et fonctionnalités des CGU doivent
correspondre à la page Tarifs et aux prix Stripe.

## 4. Vérifications à exécuter avant activation

```bash
npm run build --workspace @redcore/shared
npm run typecheck --workspace @redcore/api
npm run typecheck --workspace @redcore/web
```

Avec une session propriétaire :

1. `GET /api/billing/status` → `configured: false` tant que Stripe n’est pas
   configuré ; les prix ne doivent pas être exposés comme disponibles.
2. `POST /api/billing/checkout` sans Stripe → `503 BILLING_NOT_CONFIGURED`.
3. Après configuration Stripe de test : créer une session, payer avec une carte
   de test, vérifier le webhook et l’entrée d’audit.
4. `GET /api/analytics/export.csv` avec la permission `analytics.view` → 200 CSV.
5. Vérifier qu’aucun secret, numéro de carte ou jeton n’apparaît dans les
   réponses, journaux ou entrées d’audit.

## 5. Points non validés

- Aucun paiement réel ni paiement de test Stripe n’a encore été exécuté.
- Aucun prix Stripe n’est configuré dans le dépôt.
- Aucune activation automatique de l’offre après paiement.
- Les documents légaux ne sont pas validés et ne doivent pas être publiés en
  l’état pour une vente.
