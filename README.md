# REDCORE

![REDCORE — centre de commandement web pour Garry's Mod / DarkRP](assets/redcore-banner-1200x630.png)

**Centre de commandement web pour serveur Garry's Mod / DarkRP.**

REDCORE réunit dans un seul panneau l’administration du serveur, la modération des joueurs, l’anticheat, l’économie et les récompenses, Discord, le portail public et l’espace joueur Steam OpenID. L’interface est en français et chaque écran travaille sur des données réelles.

> **Honnêteté du produit** : chaque module affiche son état réel (`live`, `partial`, `planned`). Aucune donnée de joueur, aucun graphique et aucune connexion Pterodactyl ne sont simulés. Un bouton sans backend disponible est désactivé et l’erreur est explicite.

**Stack :** TypeScript · NestJS · Next.js (App Router) · Prisma · MariaDB / MySQL · Redis (optionnel) · Lua (addon Garry's Mod) · Socket.IO

---

## Sommaire

- [Aperçu](#aperçu)
- [Modules](#modules)
- [Comptes joueurs Steam et espace joueur](#comptes-joueurs-steam-et-espace-joueur)
- [État du projet](#état-du-projet)
- [Démarrage rapide](#démarrage-rapide)
- [Scripts utiles](#scripts-utiles)
- [Structure](#structure)
- [Sécurité](#sécurité)
- [Limites connues](#limites-connues)
- [Documentation](#documentation)

---

## Aperçu

- **Pilotage des serveurs** : multi-serveurs, ressources et état réels, console, maintenance, déploiements, sauvegardes, métriques et alertes.
- **Intégration Pterodactyl** : API Application et Client, clés chiffrées AES-256-GCM, inventaire, alimentation et ressources.
- **Agent Lua Garry's Mod** : heartbeat, commandes console, sanctions, jail, warn, menu Derma, remontée des erreurs et des événements.
- **Joueurs et modération** : dossiers joueurs avec journal de modération unifié (actions envoyées et leur résultat, sanctions, observations d’écran avec auteur et heure), mise à jour temps réel du statut, du ping et des sanctions, alerte claire quand l’agent GMod est hors ligne ou antérieur à 0.2.5, écran en jeu (capture éphémère signalée au joueur et auditée) et actions directes (message, kick, freeze, slay, téléportation, sanctions), Player Monitor, carte live, heatmap, sanctions, appels, tickets, enquêtes et journal d’audit.
- **Anticheat** : 15 règles explicables, score de risque plafonné, triage humain et actions manuelles ; les actions automatiques sont désactivées par défaut.
- **Communauté et RP** : portail public `/portal`, événements RP, sondages, base de connaissances, recrutements, planning staff, objectifs d’équipe et journal de bord.
- **Économie et récompenses** : suivi des richesses et des transactions, primes en argent, objets et véhicules remis aux joueurs connectés.
- **Espace joueur Steam** : registre des comptes Steam alimenté automatiquement par le dossier joueur ou la connexion Steam OpenID, et espace personnel `/compte` authentifié par Steam OpenID 2.0.
- **Sécurité** : JWT courts et refresh rotatif, cookies `httpOnly`, 2FA TOTP, RBAC vérifié côté backend, audit horodaté de toutes les actions sensibles.
- **Commercial** : offres et prix partagés, page `/pricing`, panneau de facturation, Checkout Stripe et webhook signé prêts à configurer.

---

## Modules

Le catalogue compte **42 modules `live`**, 0 `partial` et 0 `planned` (état local du 16 décembre 2026).

| Domaine | Modules |
| --- | --- |
| Pilotage | Dashboard, Serveurs, Console, Déploiements, Sauvegardes, Automatisations, Paramètres, API, Centre de notifications, Marketplace de modules, Analytics, Rapports personnalisés, Widgets du tableau de bord, Thèmes personnalisés |
| Joueurs et modération | Joueurs, Player Monitor, Carte Live, Heatmap, Staff, Sanctions, Appels de sanctions, Tickets, Centre d’investigation, Anticheat, Journaux serveur, Journal d’audit |
| Communauté et RP | Portail joueur, Comptes joueurs Steam, Sondages, Événements RP, Base de connaissances, Recrutements, Planning staff, Objectifs d’équipe, Journal de bord, Économie, Récompenses, DarkRP |
| Intégrations et serveur | Discord, Assistant IA, Studio Lua, Addons |

Le portail public `/portal` expose l’état réel des serveurs de production, les actualités publiées et un formulaire d’appel de sanction sans compte (réponse générique, aucune donnée de sanction exposée).

---

## Comptes joueurs Steam et espace joueur

### Registre des comptes Steam (`/modules/steam-accounts`)

- Alimentation automatique, sans création ni suppression manuelle par le staff : un compte est créé à partir du dossier joueur ingéré par l’agent (`Dossier joueur`) ou à la première connexion Steam OpenID (`Connexion Steam OpenID`). Le pseudo suit le dossier joueur.
- SteamID64 validé (17 chiffres, compte individuel), SteamID32 et URL de profil dérivés sans appel à Steam.
- Statut **Actif**, **Suspendu** ou **Désactivé**, notes internes, source du compte et dernier accès `lastLoginAt`.
- Recherche et filtres ; consultation avec `steam-accounts.view`, modification du statut et des notes (seuls champs modifiables) avec `steam-accounts.manage`, audit complet.
- Encart réciproque sur le dossier joueur (statut du compte et lien vers le registre filtré).
- Un compte **Actif** autorise l’espace joueur et l’envoi d’une récompense. Un compte **Suspendu** ou **Désactivé** bloque uniquement l’espace joueur (connexion refusée, sessions actives révoquées) et l’envoi d’une récompense ; il ne bloque pas la connexion au serveur de jeu, où une sanction en jeu reste nécessaire. Le blocage de l’espace joueur ne concerne que les joueurs qui l’ont déjà ouvert ou qui tentent de s’y connecter ; le refus d’une récompense s’applique à tout compte non actif, même si le joueur n’a jamais ouvert son espace.
- Permissions : `steam-accounts.view` et `steam-accounts.manage`.

### Espace joueur (`/compte`)

- Connexion **Steam OpenID 2.0** : état anti-CSRF signé lié à un cookie, vérification serveur `check_authentication`.
- Session joueur séparée des sessions staff : cookie `rc_ps` `httpOnly`, `SameSite=Lax`, chemin `/api/player-auth`, jeton opaque haché SHA-256 en base.
- Page en lecture seule : le joueur voit uniquement son compte, son dossier de jeu, ses sanctions et ses appels.
- Premier accès : si le compte n’existe pas, il est provisionné automatiquement dans `SteamAccount` (statut Actif, source « Connexion Steam OpenID », sans plafond de connexion). Un compte déjà issu du dossier joueur est réutilisé : son pseudo est synchronisé avec le dossier et ses notes internes sont conservées.
- **Suspendu** ou **Désactivé** : connexion à l’espace joueur bloquée (`account_suspended`, `account_disabled`) et sessions actives révoquées ; le statut est contrôlé à chaque requête. Ce statut ne bloque pas la connexion au serveur de jeu.
- Déconnexion avec révocation de la session, purge des sessions expirées depuis plus de 30 jours par la rétention.

---

## État du projet

Vérifié localement le 16 décembre 2026 :

| Élément | État |
| --- | --- |
| Catalogue | **42 modules `live`**, 0 `partial`, 0 `planned` |
| Base de données | 58 modèles Prisma (59 tables avec `_prisma_migrations`), 27 migrations sur MariaDB |
| Tests | `npm test` : **26** tests partagés, **23** tests API (observation d’écran, journal de modération et temps réel de la fiche joueur) et tests Lua serveur/client de l’addon |
| Typecheck | `npm run typecheck` : **0 erreur** |
| Audit modules | `scripts/audit-modules.mjs` : **472/472** contrôles API/export authentifiés |
| Audit comptes Steam | `scripts/audit-steam-accounts.mjs` : **48/48** contrôles |
| Audit espace joueur | `scripts/audit-player-auth.mjs` : **36/36** contrôles, stable sur 5 exécutions consécutives |
| Export statique web | **68 pages** générées, dont `/portal`, `/compte` et `/modules/steam-accounts` |
| Navigateur réel (Chrome) | **11/11** vérifications de `/compte` et **7/7** pour le lien dossier joueur ↔ registre |
| Production | Dernier déploiement documenté : 13 novembre 2026, 27 modules `live` (Pterodactyl et Discord actifs) ; les 42 modules locaux ne sont pas encore déployés |
| Addon Garry's Mod | **0.2.5** dans le dépôt ; **0.2.3** en cours d’exécution (agent en ligne, heartbeats HTTP 200 vérifiés le 16 décembre 2026 ; 0.2.5 chargée au prochain redémarrage du serveur GMod) |

---

## Démarrage rapide

### Prérequis

- Node.js 20+ et npm 10+
- MariaDB 10.6+ ou MySQL 8+ (port `3307` dans la configuration locale actuelle)
- Redis 7 (optionnel en développement : l’état temps réel fonctionne en mémoire ; requis pour un déploiement multi-instances)

### Installation

```bash
npm install
npm run setup:env           # crée .env et génère secrets, mot de passe propriétaire et mot de passe base
npm run db:migrate -w @redcore/api -- --name init
npm run db:seed -w @redcore/api
npm run dev
```

Avec `docker-compose.yml`, définissez `MARIADB_ROOT_PASSWORD` et `MARIADB_PASSWORD` (identique au mot de passe de `DATABASE_URL`) dans l’environnement avant `docker compose up -d` : aucun mot de passe par défaut n’est fourni.

| Service | URL |
| --- | --- |
| Interface | http://localhost:3000 |
| API | http://localhost:4000/api |
| Documentation OpenAPI | http://localhost:4000/api/docs |
| Santé | http://localhost:4000/api/health |

Le navigateur n’appelle **que** l’origine Next.js : `/api/*` est réécrit vers NestJS (`apps/web/next.config.ts`). Les cookies restent donc de première partie.

### Base de données locale portable

Le dépôt a été développé sans Docker ni service MySQL système. En local uniquement (dossier `.tools/` ignoré par Git, non fourni dans le dépôt), une instance MariaDB portable peut être lancée ainsi :

```bash
.tools/mariadb-11.4.5-winx64/bin/mysqld.exe \
  --datadir=.tools/mariadb-11.4.5-winx64/data \
  --port=3307 --bind-address=127.0.0.1
```

`DATABASE_URL` pointe alors sur `127.0.0.1:3307/redcore`.

### Variables d’environnement

Voir `.env.example`. Les noms attendus (aucune valeur secrète n’est documentée) :

`NODE_ENV`, `APP_ORIGIN`, `API_PORT`, `API_HOST`, `PUBLIC_SOCKET_URL`, `TRUST_PROXY`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `APP_ENCRYPTION_KEY`, `OWNER_EMAIL`, `OWNER_NAME`, `OWNER_PASSWORD`, `PLAYER_SESSION_TTL`, `STEAM_OPENID_ENDPOINT` (vide = endpoint Steam officiel ; surcharge locale interdite en production), `CONSOLE_RETENTION_DAYS`, `METRICS_RETENTION_DAYS`, `AGENT_OFFLINE_AFTER_SEC`, `AGENT_MAX_BATCH`. Les variables `STRIPE_*`, `DEPLOY_*` et `GMOD_*` sont documentées dans `.env.example`.

Les clés Pterodactyl ne vivent **pas** dans `.env` : elles sont saisies dans Paramètres → Intégrations, chiffrées côté serveur et jamais renvoyées en clair.

### Compte initial

Le seed crée un compte propriétaire à partir de `OWNER_EMAIL` / `OWNER_PASSWORD` (mot de passe à changer après la première connexion). Il crée aussi les 5 rôles système, les 42 modules du catalogue et les 15 règles anticheat.

---

## Scripts utiles

| Commande | Effet |
| --- | --- |
| `npm run dev` | API + interface en développement |
| `npm run build` | Build partagé, API et interface |
| `npm run typecheck` | Vérification TypeScript de tous les workspaces |
| `npm test` | Build shared + API, tests unitaires et de non-régression (catalogue, permissions, observation d’écran côté API, protocole de capture côté addon) |
| `npm run test:addon` | Tests Lua de l’addon avec fengari (protocole serveur et client de l’observation d’écran) |
| `npm run audit:steam` | Vérifie le registre des comptes Steam sur l’API locale |
| `npm run audit:player-auth` | Vérifie la connexion Steam OpenID et l’espace joueur avec un faux fournisseur OpenID local et une API de test dédiée (build API requis) |
| `npm run e2e` | Parcours Chrome/Playwright local : login, dashboard, serveurs, joueurs, console, sanctions, paramètres, analytics et Discord |
| `npm run smoke:prod` | Vérifie la production : santé, login, OG, favicon, OpenAPI, refus Discord non signé, facturation et export CSV `text/csv` authentifié |
| `npm run db:migrate -w @redcore/api -- --name <nom>` | Nouvelle migration Prisma |
| `npm run db:seed -w @redcore/api` | Rôles, propriétaire, modules, règles anticheat |
| `npm run db:seed -w @redcore/api -- --demo` | Ajoute des serveurs `[DEMO]` explicitement identifiés |
| `npm run db:backup` | Dump SQL gzip horodaté de la base configurée, avec empreinte SHA-256 |
| `npm run db:restore:test` | Restauration du dernier dump dans `redcore_restore_test` et comparaison des tables/migrations |
| `npm run gmod:prepare` | Crée le serveur GMod `TEST`, le jeton agent et la config de recette dans `.tmp/gmod-acceptance/` |
| `npm run gmod:seed -- --type BAN` | Crée une sanction de recette sur le SteamID de test (jamais en production) |
| `npm run gmod:verify` | Vérifie l’agent, les sanctions, les commandes et les détections du serveur TEST |
| `npm run gmod:cleanup` | Lève les sanctions `[RECETTE-GMOD]` et nettoie la recette |
| `npm run deploy:package` | Construit et archive (ZIP POSIX) sans toucher à la production |
| `npm run deploy:prod` | Build, refus si des migrations sont en attente, upload SFTP, bascule atomique, redémarrage de l’API, contrôle de `/api/health`, purge des sauvegardes au-delà de deux générations ; rollback automatique si la santé échoue |
| `npm run deploy:rollback [-- --stamp=<horodatage>]` | Restaure la sauvegarde précédente, redémarre l’API et revérifie la santé |
| `npm run deploy:backups` | Liste les points de retour disponibles côté production |
| `npm run setup:env` | Crée `.env` avec les secrets générés |

La procédure de déploiement et de rollback est détaillée dans [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (§6 et §7) ; les variables `DEPLOY_*` sont listées dans `.env.example` et ne doivent jamais être versionnées. Le kit de recette GMod est décrit dans [docs/GMOD-ACCEPTANCE.md](docs/GMOD-ACCEPTANCE.md).

Le CLI Prisma ne lit pas le `.env` racine : `apps/api/scripts/with-env.mjs` le charge explicitement. Les contrôles authentifiés de `smoke:prod` utilisent `OWNER_EMAIL` / `OWNER_PASSWORD` du `.env`, ou `REDCORE_OWNER_EMAIL` / `REDCORE_OWNER_PASSWORD` pour pointer vers un autre compte de production.

---

## Structure

```
apps/api            NestJS : REST, guards, Socket.IO, Prisma, cron
apps/web            Next.js App Router : dashboard, portail /portal, espace joueur /compte
packages/shared     Permissions, catalogue de modules, types et règles partagées
addon/redcore       Addon Lua 0.2.5 : agent HTTP, sanctions, commandes, observation d’écran, menu Derma
docs                Architecture, addon, phases, audits, déploiement
scripts             Setup, audits, sauvegardes, déploiement, recette GMod
```

---

## Sécurité

- Autorisations vérifiées **côté backend** (`PermissionGuard`), jamais uniquement en UI.
- Cookies `httpOnly`, `SameSite=Lax`, `Secure` en production ; jetons jamais exposés au JS.
- Refresh rotatif, sessions révocables, 2FA TOTP + 10 codes de secours hachés.
- Mots de passe bcrypt (12 tours), politique 12 caractères (majuscule, minuscule, chiffre, spécial).
- Jetons d’agent `rcag_` hachés SHA-256, révocables, préfixe seul conservé.
- Clés Pterodactyl et secrets Discord chiffrés AES-256-GCM, masqués en lecture.
- CSRF : écritures avec `Origin` inconnu refusées (`403 INVALID_ORIGIN`) ; réponses API `Cache-Control: no-store`.
- Rate limiting global + limites renforcées sur login et refresh ; anti-bruteforce (5 échecs par e-mail ou 25 par IP sur 15 min → verrouillage 15 min).
- `request.ip` n’accepte un `X-Forwarded-For` que via `TRUST_PROXY` (loopback par défaut) : un client direct ne peut pas forger son IP pour contourner un verrouillage.
- Espace joueur : Steam OpenID 2.0 vérifié côté serveur (`check_authentication`), état anti-CSRF signé lié à un cookie, session joueur dédiée en cookie `httpOnly` (jeton haché SHA-256 en base), statut du registre Steam contrôlé à la connexion et à chaque requête (Suspendu/Désactivé bloqué, sessions révoquées).
- Clés API : permissions recalculées à chaque requête depuis le rôle actuel du créateur, quota horaire appliqué par mise à jour conditionnelle atomique, routes de session/2FA interdites aux clés.
- WebSocket : session et permissions relues en base à la connexion, rooms séparées pour joueurs et console, reconnexion forcée avec un nouveau ticket après 15 minutes.
- Interactions Discord : signature Ed25519 vérifiée sur le corps brut, horodatage borné à 5 minutes, endpoint public exempté de CSRF uniquement parce que la signature authentifie la requête ; secrets OAuth/bot chiffrés et jeton OAuth non persisté.
- Appels HTTP sortants bornés (délai, taille de réponse) et redirections non suivies.
- Validation stricte (`whitelist`, `forbidNonWhitelisted`, transformation typée) et audit horodaté de toutes les actions sensibles.
- En-têtes HSTS, CSP, X-Frame-Options, Referrer-Policy et Permissions-Policy au proxy.

Détails et limites : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Limites connues

- **Déploiement** : le build local (42 modules `live`) n’est pas encore déployé en production ; le dernier déploiement documenté date du 13 novembre 2026 (27 modules `live`). Le portail `/portal`, l’espace joueur `/compte`, le registre Steam, les récompenses et les autres modules locaux restent à déployer.
- **Validation Garry's Mod réelle** : les actions avec un joueur (sanctions à la connexion, jail/warn, menu Derma, `give_money`, `give_item` et `give_vehicle`) et les détecteurs anticheat n’ont pas été validés en jeu. Les actions automatiques anticheat restent désactivées par défaut.
- **Discord** : la liaison Discord et `/redcore serveur` sont validées en production. Les sous-commandes `/redcore sanctions`, `/redcore joueur` et `/redcore liaison`, ainsi que le refus d’un membre sans permission, sont validés localement et restent à tester dans le client réel avec un second compte. Voir [docs/DISCORD.md](docs/DISCORD.md).
- **Console Pterodactyl** : le streaming WebSocket du panel n’est pas branché ; la console affiche les lignes remontées par l’agent.
- **Sortie du serveur GMod** : la sortie stdout complète n’est pas capturable en Lua ; l’agent remonte ses propres lignes, les commandes exécutées et les erreurs Lua.
- **IA et webhook Discord** : la génération IA et l’envoi Discord nécessitent une clé fournisseur et un webhook réels. Le parcours et les erreurs de configuration sont vérifiés côté API ; aucun appel réel n’est validé sans ces secrets (Paramètres → Patch notes).
- **Marketplace de modules** : catalogue local des modules REDCORE (auto-hébergé), sans téléchargement ni paiement externe. Désactiver un module le masque de la navigation et des accès rapides ; les routes API restent protégées par les permissions et chaque changement est audité.
- **Analytics et sauvegardes** : vérifiés sur les données locales ; leur intérêt réel dépend du volume de production. Une restauration restaure la configuration (métiers, modules, règles anticheat) et ne réinjecte pas les lignes de joueurs.
- **Export CSV** : `GET /api/analytics/export.csv` est accessible avec la permission `analytics.view`.
- **Couche commerciale** : offres et prix partagés, page `/pricing`, panneau de facturation, Checkout Stripe et webhook signé, pages CGU/confidentialité/mentions légales en brouillon. Stripe n’est pas configuré et l’activation automatique de l’offre après paiement n’est pas raccordée ; voir [docs/COMMERCIAL.md](docs/COMMERCIAL.md).
- **Tests** : `npm test` couvre le catalogue partagé, la politique de mot de passe, les tests de non-régression de l’observation d’écran (bail actif et audit côté API, protocole de capture côté addon) le journal de modération unifié (actions avec résultat, sanctions, observations d’écran et permissions) et le temps réel de la fiche joueur (version minimale 0.2.5, agent hors ligne ou obsolète, diffusion des joueurs, sanctions et présence) ; les audits `scripts/audit-modules.mjs` (472 contrôles), `scripts/audit-steam-accounts.mjs` (48 contrôles) et `scripts/audit-player-auth.mjs` (36 contrôles) vérifient l’API locale. La CI exécute les tests (partagés, API écran et modération, addon), le typecheck et l’export statique ; elle n’exécute pas de parcours navigateur. Les vérifications Chrome réelles (espace joueur et lien dossier joueur ↔ registre) sont listées dans [docs/AUDIT-MODULES.md](docs/AUDIT-MODULES.md) ; `npm run e2e` couvre les parcours principaux en local.

---

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — architecture, modules et flux.
- [docs/PHASES.md](docs/PHASES.md) — livraison par phases et état des modules.
- [docs/AUDIT-MODULES.md](docs/AUDIT-MODULES.md) — contrôles API/export et vérifications navigateur.
- [docs/ADDON.md](docs/ADDON.md) — addon Garry's Mod, agent et commandes.
- [docs/GMOD-ACCEPTANCE.md](docs/GMOD-ACCEPTANCE.md) — kit de recette GMod (`TEST`).
- [docs/ANTICHEAT.md](docs/ANTICHEAT.md) — règles, score de risque et triage.
- [docs/DISCORD.md](docs/DISCORD.md) — application Discord, OAuth, interactions et sous-commandes.
- [docs/PATCH_NOTES.md](docs/PATCH_NOTES.md) — notes de version.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — déploiement et rollback.
- [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) — sauvegarde et restauration.
- [docs/SELL-READINESS.md](docs/SELL-READINESS.md) — état de préparation commerciale.
- [docs/COMMERCIAL.md](docs/COMMERCIAL.md) — offres, facturation et parcours de vente.
- [docs/ACCEPTANCE-AUDIT.md](docs/ACCEPTANCE-AUDIT.md) — audit de recette et plan vers 100 %.
- [docs/LAUNCH-PLAN-100.md](docs/LAUNCH-PLAN-100.md) — plan de lancement priorisé.
- [docs/DEMO-60S.md](docs/DEMO-60S.md) — script de démonstration.
