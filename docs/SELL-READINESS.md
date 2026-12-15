# REDCORE — état de préparation commerciale

> Audit de recette global et checklist P0/P1 : [ACCEPTANCE-AUDIT.md](ACCEPTANCE-AUDIT.md).
> Plan priorisé de 65 % à 100 % : [LAUNCH-PLAN-100.md](LAUNCH-PLAN-100.md).

Cette fiche sépare ce qui est **livré et vérifié** de ce qui dépend d’une décision,
d’un accès ou d’un tiers. Elle ne remplace pas un audit juridique ou un test terrain.

## Vérifié le 13 novembre 2026

- Production `https://redcore.bl-host.site` : HTTP 200, `/api/health` 200, base `up`.
- Catalogue : **27/27 modules `live`**, aucun `partial`, aucun `planned`.
- Authentification : login, JWT, refresh, RBAC, 2FA et sessions révocables.
- Pterodactyl : serveur `MarseilleRP | DarkRP` lié et ressources réelles ; le doublon
  Pterodactyl du serveur `teste` a été retiré.
- Discord : application réelle, OAuth lié, `/redcore` publiée et `/redcore serveur`
  exécutée ; endpoint d’interactions refuse les requêtes non signées ; les quatre
  sous-commandes et le refus sans permission ont aussi été validés localement le
  14 novembre 2026 (client Discord réel avec second compte encore à faire).
- Marque : logo RC, favicon ICO multi-tailles, bannière OG 1200×630 et métadonnées
  versionnées servies avec les bons types MIME.
- Smoke test : `npm run smoke:prod` vérifie la santé, le login, l’OG, le favicon, l’OpenAPI, le refus Discord sans signature, la facturation et l’export CSV authentifié en `text/csv`.
- CI : `.github/workflows/ci.yml` (tests shared, typecheck, export statique).
- Sauvegarde/restauration : runbook `docs/BACKUP-RESTORE.md`.

## Blocages avant de vendre

### 1. Validation GMod réelle — partiellement validée

L’addon 0.2.0 est installé sur `MarseilleRP | Garry's Mod` (`013bc0af`) et la
production reçoit un heartbeat continu (`online: true`, version `0.2.0`). Une
commande console a été exécutée par l’agent avec le statut `DONE`. Le blocage
restant est la validation **avec un joueur** : sanctions à la connexion, jail, warn,
menu Derma et détecteurs anticheat. Sans ce test, le cœur “serveur de jeu” n’est
pas certifié pour la vente.

Le kit de recette est prêt : [`docs/GMOD-ACCEPTANCE.md`](GMOD-ACCEPTANCE.md)
(serveur `TEST`, compte Steam dédié, scénarios R07/R08/R09/R19/R20). Un serveur
`REDCORE — Recette GMod` en environnement `TEST` et son jeton agent ont été
préparés localement ; **le compte Steam et l’instance GMod réelle restent à
fournir et la recette n’est pas exécutée**.

### 2. Accès et secrets tiers — bloquant pour les fonctions concernées

- Discord : sous-commandes et refus sans permission validés localement par interactions signées (14 novembre 2026) ; test dans le client Discord avec un second compte non staff restant.
- Webhook Discord : aucun webhook fourni pour la publication réelle des patch notes.
- Assistant IA : aucune clé fournisseur configurée ; aucun appel réel validé.
- Email : aucun fournisseur SMTP/API, aucune adresse d’envoi ; reset mot de passe non
  testable de bout en bout.

### 3. Décisions commerciales et légales — socle préparé, validation externe restante

- Entité juridique, mentions légales, CGU/CGV, politique de confidentialité et DPA :
  pages et brouillons ajoutés, mais **non validés juridiquement**.
- Prix et fonctionnalités : grille de lancement 39/99/249 € HT définie dans le code
  et affichée sur `/pricing` ; à valider commercialement et à faire correspondre aux
  prix Stripe.
- Export CSV : `GET /api/analytics/export.csv` est accessible avec la permission
  `analytics.view`.
- Paiement : adaptateur Stripe Checkout et webhook signé ajoutés. Aucune clé, aucun
  prix Stripe et aucun paiement de test ne sont configurés.
- Périmètre de vente : mono-instance, marque blanche ou multi-tenant. Le multi-tenant
  n’est pas livré.

### 4. Exploitation — à compléter avant trafic réel

- Exécuter réellement une sauvegarde DB et une restauration test.
- Brancher une supervision externe sur `/api/health` et sur le heartbeat agent.
- Ajouter une suite E2E navigateur ; la CI actuelle ne couvre pas les parcours UI.
- Valider la montée en charge et la rétention des métriques.

## Go / no-go

| Question | Réponse |
| --- | --- |
| Le site et l’API sont-ils déployés et sains ? | Oui |
| Les 27 modules sont-ils déclarés `live` ? | Oui |
| L’addon GMod est-il validé en jeu ? | **Partiellement** (heartbeat/console oui, actions joueur non) |
| Les fonctions IA/email/webhook sont-elles validées avec de vrais comptes ? | **Non** |
| Le paiement est-il branché et testé ? | **Non** (Stripe non configuré, aucun paiement testé) |
| Les CGU, la confidentialité et l’entité de vente existent-elles ? | **Brouillons seulement** (entité et validation juridique manquantes) |
| Peut-on affirmer « prêt à vendre à 100 % » ? | **Non, pas honnêtement** |

Les trois premières lignes du tableau sont des preuves techniques ; les quatre
suivantes sont des dépendances externes ou des décisions qui ne peuvent pas être
inventées par le code.
