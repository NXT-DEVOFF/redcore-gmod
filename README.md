# REDCORE

Centre de commandement web pour un réseau **Garry's Mod / DarkRP** : serveurs, joueurs,
agent Lua, console, permissions, audit et intégration Pterodactyl.

> **Honnêteté du produit** : chaque module affiche son état réel (`live`, `partial`,
> `planned`). Aucune donnée de joueur, aucun graphique et aucune connexion Pterodactyl ne
> sont simulés. Un bouton sans backend disponible est désactivé et l'erreur est explicite.

---

## 1. Statut local (16 décembre 2026)

### Livré et vérifié

| Domaine | État | Détail |
| --- | --- | --- |
| Architecture monorepo | ✅ | `apps/api`, `apps/web`, `packages/shared`, `addon/redcore`, `docs`, `scripts` |
| Base de données | ✅ | 58 tables métier Prisma (59 avec `_prisma_migrations`) et 27 migrations sur MariaDB, index et relations |
| Authentification | ✅ | JWT access 15 min + refresh rotatif 7 j, cookies httpOnly, bcrypt 12, 2FA TOTP + codes de secours, sessions révocables |
| RBAC | ✅ | Catalogue `domaine.action`, joker `*`, 5 rôles système, vérification backend à chaque requête |
| API NestJS | ✅ | Auth, users, roles, serveurs, Pterodactyl, joueurs, agent, dashboard, audit, clés API, paramètres, notifications, temps réel, anticheat, sanctions, journaux, maintenance, analytics, automatisations, sauvegardes, Discord, opérations phase 3-7, portail joueur, récompenses, appels de sanctions, rapports personnalisés, thèmes personnalisés, widgets de tableau de bord, marketplace de modules, journal de bord, sondages internes, événements RP, base de connaissances, recrutements, planning staff, objectifs d’équipe, comptes joueurs Steam, espace joueur Steam OpenID, santé |
| Dashboard | ✅ | Agrégats réels calculés en base, séries CPU/RAM, activité récente, widgets configurables par compte |
| Multi-serveurs | ✅ | CRUD, environnements, jeton agent à usage unique, maintenance, ressources, console, métriques |
| Intégration Pterodactyl | ✅ | Client Application + Client API, clés chiffrées AES-256-GCM, test, inventaire, alimentation, ressources |
| Design system | ✅ | Thème sombre noir/anthracite, accent rouge, composants primitifs, charts SVG sans dépendance |
| Console | ✅ (partiel) | Exécution réelle : agent prioritaire, sinon Pterodactyl, sinon `409 NO_EXECUTION_PATH` |
| Anticheat | ✅ | 15 règles partagées Lua/API/UI, ingestion agent, risque plafonné à 100, triage humain, actions manuelles ; automatique désactivé par défaut |
| Sanctions | ✅ | Bans, tempbans, mutes, gags, kicks, blacklists, jail et warn synchronisés aux agents ; validation GMod de jail/warn à faire |
| Marque personnalisable | ✅ | Nom, nom court, accroche, description et logo (PNG/JPEG/WebP, 256 Ko) ; application au login, à la navigation et au favicon |
| Patch notes IA / Discord | ✅ (webhook) | Notes internes transformées par IA, relecture, historique et publication sur un webhook Discord ; clés chiffrées côté API |
| Player Monitor / heatmap / tickets | ✅ | Joueurs et positions live, échantillons persistés, heatmap 6 h–7 j, tickets et reports `/report` |
| Carte / enquêtes | ✅ | Positions et traces réelles, filtres métier/recherche, dossiers avec accès nominatifs et export PDF |
| Portail joueur | ✅ (local) | Page publique `/portal` : serveurs de production (état réel, joueurs connectés par l'agent) et actualités publiées ; gestion staff (brouillons, épinglage, publication, suppression) — non déployé en production |
| Comptes joueurs Steam | ✅ (local) | Registre staff des comptes Steam : SteamID64 validé (17 chiffres, compte individuel), SteamID32 et URL de profil dérivés sans appel à Steam, statut Actif / Suspendu / Désactivé (une récompense est refusée si le compte n’est pas actif, un compte non actif ne peut pas se connecter à l’espace joueur), notes internes, dernier accès `lastLoginAt`, rattachement au dossier joueur alimenté par les agents et encart réciproque sur le dossier joueur (statut du compte et lien vers le registre filtré), recherche, filtres et audit complet — permissions `steam-accounts.view`/`steam-accounts.manage` — non déployé en production |
| Espace joueur Steam OpenID | ✅ (local) | Connexion Steam OpenID 2.0 avec état signé et vérification serveur `check_authentication`, session joueur séparée des sessions staff (cookie `rc_ps` httpOnly/SameSite=Lax, jeton opaque haché SHA-256), page `/compte` en lecture seule exposant au joueur connecté son compte, ses sanctions et ses appels, provisionnement au registre `SteamAccount` (sans plafond de connexion), blocage à la connexion et révocation des sessions si Suspendu ou Désactivé, déconnexion et audit — non déployé en production |
| Économie / DarkRP / addons | ✅ | Transactions agent, classes de richesse, anomalies, corrections contrôlées, génération et déploiement Lua des métiers, conflits et exploration distante d'addons |
| Récompenses | ✅ (local) | Catalogue de primes en argent, objets (armes/SWEP remises via `Player:Give`) et véhicules (entité créée, spawnée puis conduite par le joueur), attribution à un joueur connecté via commande agent `GIVE_MONEY`, `GIVE_ITEM` ou `GIVE_VEHICLE`, historique et audit — non déployé en production ; `give_money`, `give_item` et `give_vehicle` non testés dans GMod réel |
| Appels de sanctions | ✅ (local) | Formulaire public sur `/portal` (SteamID64 + message, réponse générique, 5 dépôts/min), module staff `/modules/appeals`, décision auditée et levée optionnelle de la sanction liée — non déployé en production |
| Rapports personnalisés | ✅ (local) | Rapports enregistrés (sanctions, tickets, anticheat, activité staff, sessions), période et lignes max, aperçu calculé sur données réelles et export CSV ; permissions par indicateur — non déployé en production |
| Thèmes personnalisés | ✅ (local) | Palette d’accent du site (6 presets ou couleur personnelle avec contrôle de contraste), aperçu en direct, application CSS au login/portail/panneau, audit avant/après — non déployé en production |
| Widgets du tableau de bord | ✅ (local) | Composition personnelle du dashboard (12 widgets : indicateurs, graphique, alertes, serveurs, activité, déploiements, accès rapides), ordre, masquage, aperçu et audit — non déployé en production |
| Marketplace de modules | ✅ (local) | Catalogue local des 42 modules REDCORE : état réel, permissions requises, recherche/filtres, activation/désactivation persistée dans `ModuleState` et auditée — non déployé en production |
| Journal de bord | ✅ (local) | Notes de passation, incidents, informations et décisions de l’équipe, épinglées, recherche/filtres catégorie et serveur, rattachement optionnel à un serveur et CRUD audité avec permissions `handover.view`/`handover.manage` — non déployé en production |
| Sondages internes | ✅ (local) | Sondages à choix unique (2 à 8 options), vote unique par compte, clôture manuelle ou datée, résultats calculés en direct et audit complet avec permissions `polls.view`/`polls.vote`/`polls.manage` — non déployé en production |
| Événements RP | ✅ (local) | Agenda staff : période avec fuseau, catégorie, statut (Planifié, En cours, Terminé, Annulé), lieu, capacité, serveur optionnel avec instantané, filtres Actifs/Archivés/serveur et audit complet — permissions `events.view`/`events.manage` — non déployé en production |
| Base de connaissances | ✅ (local) | Articles internes (procédures, règlement, tutoriels, FAQ) avec brouillons réservés à `knowledge.manage`, publication, archivage, épinglage, recherche, filtres, statistiques et audit complet — permissions `knowledge.view`/`knowledge.manage` — non déployé en production |
| Recrutements | ✅ (local) | Suivi interne des candidatures staff : poste visé, contact, motivation, note interne, étapes Nouvelle / En revue / Entretien / Accepté / Refusé (statut initial Nouvelle obligatoire à la création), recherche, filtres, statistiques et audit complet — permissions `recruitment.view`/`recruitment.manage` — non déployé en production |
| Planning staff | ✅ (local) | Créneaux de garde de l’équipe staff : membre assigné, début/fin, notes, statut dérivé des horaires (À venir, En cours, Passé), recherche insensible à la casse et aux accents, filtres, statistiques et audit complet — permissions `planning.view`/`planning.manage` — non déployé en production |
| Objectifs d’équipe | ✅ (local) | Objectifs internes du staff : responsable, échéance facultative, progression 0–100 et statut (En cours, Atteint, Abandonné) avec règles de cohérence, recherche insensible à la casse et aux accents, filtres, statistiques et audit complet — permissions `goals.view`/`goals.manage` — non déployé en production |
| Analytics | ✅ | Agrégations SQL sessions/joueurs/heures, comparaison serveurs, métiers, sanctions et export CSV |
| Automatisations | ✅ | Règles INTERVAL/EVENT/METRIC, conditions, actions NOTIFY/CONSOLE/WEBHOOK, exécution manuelle, cron chaque minute et journal |
| Sauvegardes | ✅ | Snapshot JSON gzip + empreinte SHA-256, vérification, restauration sélective confirmée et planification horaire |
| Discord | ✅ | Application réelle `REDCORE`, OAuth `pilon.666` lié, commande `/redcore` publiée et `/redcore serveur` exécutée ; interactions Ed25519 actives. Sous-commandes et refus de permission à compléter |
| Studio Lua / assistant IA / déploiements | ✅ | Extraits et analyse lexicale, assistant avec extrait autorisé, approbation, exécution agent et rollback (ConVar `redcore_allow_lua 1`) |
| Journaux / audit | ✅ | Console agrégée, erreurs Lua, événements critiques et traçabilité des actions staff |
| Agent Lua + menu Derma | ✅ (partiel) | Addon 0.2.0 installé sur le serveur GMod de production : heartbeat continu, `redcore_status` et commande console `DONE` vérifiés ; actions nécessitant un joueur (jail/warn/sanctions à la connexion) encore à tester |
| Déploiement production | ✅ | Production `redcore.bl-host.site` mise à jour le 13 novembre 2026 (build 27 modules `live`, Discord et Pterodactyl actifs) ; API redémarrée, `/api/health` 200, catalogue 27/27 `live` et ressources Pterodactyl réelles vérifiées |
| Documentation | ✅ | Ce README, `docs/ARCHITECTURE.md`, `docs/ADDON.md`, `docs/ANTICHEAT.md`, `docs/DISCORD.md`, `docs/PATCH_NOTES.md`, `docs/PHASES.md`, `docs/AUDIT-MODULES.md`, `docs/ACCEPTANCE-AUDIT.md`, `docs/BACKUP-RESTORE.md`, `docs/SELL-READINESS.md`, `docs/COMMERCIAL.md`, `docs/DEMO-60S.md`, `docs/GMOD-ACCEPTANCE.md`, `docs/LAUNCH-PLAN-100.md` |

### Etat du catalogue (16 décembre 2026)

- **42 modules `live`** : Dashboard, Serveurs, Joueurs, Portail joueur, Comptes joueurs Steam, Monitor, Heatmap,
  Carte Live, Staff, Journal de bord, Sondages internes, Événements RP, Base de connaissances, Recrutements, Planning staff, Objectifs d’équipe, Sanctions, Appels de sanctions, Tickets, Anticheat,
  Investigations, Économie, Récompenses, DarkRP, Addons, Studio, Assistant IA, Console,
  Déploiements, Journaux, Audit, Paramètres, Thèmes personnalisés, Notifications, API,
  Analytics, Rapports personnalisés, Widgets du tableau de bord, Marketplace de modules,
  Automatisations, Sauvegardes, Discord.
- **0 module `partial`**.
- **0 module `planned`**.

Le build local avec les modules Portail joueur, Récompenses, Appels de sanctions,
Rapports personnalisés, Thèmes personnalisés, Widgets du tableau de bord, Marketplace
de modules, Journal de bord, Sondages internes, Événements RP, Base de connaissances, Recrutements, Planning staff, Objectifs d’équipe et Comptes joueurs Steam (42 modules) n'est pas encore déployé en production ; le
dernier déploiement de production date du 13 novembre 2026 (27 modules `live`).

### Modules du cahier des charges encore indisponibles

Tous les modules du cahier des charges du catalogue sont livrés localement.
Le portail joueur public, les appels de sanctions, les récompenses en argent, objets et
véhicules, les rapports personnalisés, les thèmes personnalisés, les widgets du tableau
de bord, le marketplace de modules, le journal de bord, les sondages internes, les
événements RP, la base de connaissances, les recrutements, le planning staff, les
objectifs d’équipe, le registre staff des comptes joueurs Steam et l’espace joueur
authentifié Steam OpenID sont livrés. Le registre reste réservé au staff ; chaque joueur
accède uniquement à ses propres données via `/compte`.
Discord est configuré et validé en production : application `REDCORE`, `PING` accepté,
OAuth `pilon.666` lié et commande `/redcore serveur` exécutée. Les sous-commandes
restantes et le contrôle de permissions sont détaillés dans `docs/DISCORD.md`.

Les limites des modules livrés restent détaillées dans `modules.ts`, `docs/PHASES.md` et
`docs/AUDIT-MODULES.md`.

---

## 2. Démarrage

### Prérequis

- Node.js 20+ et npm 10+
- MariaDB 10.6+ ou MySQL 8+ (port `3307` dans la configuration locale actuelle)
- Redis 7 (optionnel en développement : l'état temps réel fonctionne en mémoire, Redis est
  requis pour un déploiement multi-instances)

### Installation

```bash
npm install
npm run setup:env           # crée .env et génère secrets, mot de passe propriétaire et mot de passe base
npm run db:migrate -w @redcore/api -- --name init
npm run db:seed -w @redcore/api
npm run dev
```

Avec `docker-compose.yml`, définissez `MARIADB_ROOT_PASSWORD` et `MARIADB_PASSWORD`
(identique au mot de passe de `DATABASE_URL`) dans l'environnement avant
`docker compose up -d` : aucun mot de passe par défaut n'est fourni.

| Service | URL |
| --- | --- |
| Interface | http://localhost:3000 |
| API | http://localhost:4000/api |
| Documentation OpenAPI | http://localhost:4000/api/docs |
| Santé | http://localhost:4000/api/health |

Le navigateur n'appelle **que** l'origine Next.js : `/api/*` est réécrit vers NestJS
(`apps/web/next.config.ts`). Les cookies restent donc de première partie.

### Base de données locale portable

Le dépôt a été développé sans Docker ni service MySQL système. Une instance MariaDB
portable est présente dans `.tools/` (ignorée par Git) :

```bash
.tools/mariadb-11.4.5-winx64/bin/mysqld.exe \
  --datadir=.tools/mariadb-11.4.5-winx64/data \
  --port=3307 --bind-address=127.0.0.1
```

`DATABASE_URL` pointe alors sur `127.0.0.1:3307/redcore`.

### Variables d'environnement

Voir `.env.example`. Les noms attendus (aucune valeur secrète n'est documentée) :

`NODE_ENV`, `APP_ORIGIN`, `API_PORT`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`,
`APP_ENCRYPTION_KEY`, `OWNER_EMAIL`, `OWNER_PASSWORD`, `OWNER_DISPLAY_NAME`,
`AGENT_MAX_BATCH`, `METRICS_RETENTION_DAYS`, `LOG_LEVEL`, `PUBLIC_SOCKET_URL`,
`TRUST_PROXY`, `PLAYER_SESSION_TTL`, `STEAM_OPENID_ENDPOINT` (vide = endpoint Steam officiel ; surcharge locale interdite en production).

Les clés Pterodactyl ne vivent **pas** dans `.env` : elles sont saisies dans
Paramètres → Intégrations, chiffrées côté serveur et jamais renvoyées en clair.

### Compte initial

Le seed crée un compte propriétaire à partir de `OWNER_EMAIL` / `OWNER_PASSWORD`
(mot de passe à changer après la première connexion). Il crée aussi les 5 rôles système,
les 34 entrées de catalogue de modules et les 15 règles anticheat.

---

## 3. Scripts

| Commande | Effet |
| --- | --- |
| `npm run dev` | API + interface en développement |
| `npm run build` | Build partagé, API et interface |
| `npm run typecheck` | Vérification TypeScript de tous les workspaces |
| `npm test` | Build shared + tests unitaires du catalogue, du portail, des récompenses, des appels de sanctions, des thèmes, des widgets, du marketplace, du journal de bord, des comptes Steam, de l’espace joueur Steam OpenID, de la marque et de la politique de mot de passe |
| `npm run audit:steam` | Vérifie le registre des comptes Steam sur l’API locale |
| `npm run audit:player-auth` | Vérifie la connexion Steam OpenID et l’espace joueur avec un faux fournisseur OpenID local et une API de test dédiée (build API requis) |
| `npm run e2e` | Parcours Chrome/Playwright : login, dashboard, serveurs, joueurs, console, sanctions, paramètres, analytics et Discord |
| `npm run db:backup` | Dump SQL gzip horodaté de la base configurée, avec empreinte SHA-256 |
| `npm run db:restore:test` | Restauration du dernier dump dans `redcore_restore_test` et comparaison des tables/migrations |
| `npm run gmod:prepare` | Crée le serveur GMod `TEST`, le jeton agent et la config de recette dans `.tmp/gmod-acceptance/` |
| `npm run gmod:seed -- --type BAN` | Crée une sanction de recette sur le SteamID de test (jamais en production) |
| `npm run gmod:verify` | Vérifie l’agent, les sanctions, les commandes et les détections du serveur TEST |
| `npm run gmod:cleanup` | Lève les sanctions `[RECETTE-GMOD]` et nettoie la recette |
| `npm run smoke:prod` | Vérifie la production : santé, login, OG, favicon, OpenAPI, refus Discord non signé, facturation et export CSV `text/csv` authentifié |
| `npm run deploy:package` | Construit et archive (ZIP POSIX) sans toucher à la production |
| `npm run deploy:prod` | Build, refus si des migrations Prisma sont en attente, upload SFTP, bascule atomique, redémarrage de l’API, contrôle de `/api/health`, puis purge des sauvegardes au-delà de deux générations ; rollback automatique si la santé échoue |
| `npm run deploy:rollback [-- --stamp=<horodatage>]` | Restaure la sauvegarde précédente, redémarre l’API et revérifie la santé |
| `npm run deploy:backups` | Liste les points de retour disponibles côté production |
| `npm run db:migrate -w @redcore/api -- --name <nom>` | Nouvelle migration Prisma |
| `npm run db:seed -w @redcore/api` | Rôles, propriétaire, modules |
| `npm run db:seed -w @redcore/api -- --demo` | Ajoute des serveurs `[DEMO]` explicitement identifiés |

La procédure de déploiement et de rollback est détaillée dans
`docs/DEPLOYMENT.md` (§6 et §7) ; les variables `DEPLOY_*` sont listées dans
`.env.example` et ne doivent jamais être versionnées.

Le CLI Prisma ne lit pas le `.env` racine : `apps/api/scripts/with-env.mjs` le charge
explicitement. Les contrôles authentifiés de `smoke:prod` utilisent `OWNER_EMAIL` /
`OWNER_PASSWORD` du `.env`, ou `REDCORE_OWNER_EMAIL` / `REDCORE_OWNER_PASSWORD` pour
pointer vers un autre compte de production.

---

## 4. Structure

```
apps/api            NestJS : REST, guards, Socket.IO, Prisma, cron
apps/web            Next.js App Router : dashboard, serveurs, joueurs, console, réglages
packages/shared     Permissions, catalogue de modules, types partagés
addon/redcore       Addon Lua : agent HTTP, sanctions, menu Derma
docs                Architecture, addon, phases
scripts             Setup d'environnement
```

---

## 5. Sécurité en résumé

- Autorisations vérifiées **côté backend** (`PermissionGuard`), jamais uniquement en UI.
- Cookies `httpOnly`, `SameSite=Lax`, `Secure` en production ; jetons jamais exposés au JS.
- Refresh rotatif, sessions révocables, cookies httpOnly.
- 2FA TOTP + 10 codes de secours hachés.
- Mots de passe bcrypt (12 tours), politique 12 caractères minimum.
- Jetons d'agent `rcag_` hachés SHA-256, révocables, préfixe seul conservé.
- Clés Pterodactyl et secrets Discord chiffrés AES-256-GCM, masqués en lecture.
- CSRF : écritures avec `Origin` inconnu refusées (`403 INVALID_ORIGIN`).
- Rate limiting global + limites renforcées sur login et refresh.
- Anti-bruteforce : 5 échecs par e-mail ou 25 par IP sur 15 min → verrouillage 15 min.
- Espace joueur : Steam OpenID 2.0 vérifié côté serveur (`check_authentication`), état anti-CSRF signé lié à un cookie, session joueur dédiée en cookie `httpOnly` (jeton haché SHA-256 en base), statut du registre Steam contrôlé à la connexion et à chaque requête (Suspendu/Désactivé bloqué, sessions révoquées).
- Politique de mot de passe 12 caractères (majuscule, minuscule, chiffre, spécial).
- En-têtes HSTS, CSP, X-Frame-Options, Referrer-Policy et Permissions-Policy au proxy.
- `request.ip` n'accepte un `X-Forwarded-For` que via `TRUST_PROXY` (loopback par défaut) :
  un client direct ne peut pas forger son IP pour contourner un verrouillage.
- Clés API : permissions recalculées à chaque requête depuis le rôle actuel du créateur,
  quota horaire appliqué par mise à jour conditionnelle atomique, routes de session/2FA
  interdites aux clés.
- WebSocket : session et permissions relues en base à la connexion, rooms séparées pour
  joueurs et console, reconnexion forcée avec un nouveau ticket après 15 minutes.
- Réponses API `Cache-Control: no-store`, identifiant de requête validé, écritures refusées
  sur `Origin` inconnu ou `Sec-Fetch-Site: cross-site`.
- Interactions Discord : signature Ed25519 vérifiée sur le corps brut, horodatage borné à
  5 minutes, endpoint public exempté de CSRF uniquement parce que la signature authentifie
  la requête ; secrets OAuth/bot chiffrés et jeton OAuth non persisté.
- Appels HTTP sortants bornés (délai, taille de réponse) et redirections non suivies.
- Validation stricte (`whitelist`, `forbidNonWhitelisted`, transformation typée).
- Audit horodaté de toutes les actions sensibles.

Détails et limites : `docs/ARCHITECTURE.md`.

---

## 6. Limites connues

- Les tests automatisés couvrent le catalogue partagé et la politique de mot de passe ;
  `npm run smoke:prod` vérifie la santé API, le login, l’OG, le favicon, l’OpenAPI, le
  refus d’interaction Discord, la facturation et le type MIME `text/csv` de l’export
  authentifié.
  L'audit local `scripts/audit-modules.mjs` exécute 480
  contrôles API/export authentifiés (dont 11 pour le portail joueur, 29 pour les
  récompenses, 11 pour les appels de sanctions, 12 pour les rapports personnalisés,
  12 pour les thèmes personnalisés, 18 pour les widgets du tableau de bord, 14 pour le
  marketplace de modules, 18 pour le journal de bord, 29 pour les sondages internes,
  27 pour les événements RP, 26 pour la base de connaissances, 25 pour les recrutements,
  26 pour le planning staff, 30 pour les objectifs d’équipe et 34 pour les comptes
  joueurs Steam / l’espace joueur) ; l'audit dédié `scripts/audit-player-auth.mjs`
  exécute 36 contrôles avec un faux fournisseur OpenID local et une API de test isolée
  (stable sur 5 exécutions consécutives après correction de l’interblocage des
  connexions simultanées). Il n'y a pas de suite E2E navigateur versionnée ; les
  vérifications Chrome réelles (connexion `/compte`, dossier joueur et registre) sont
  listées dans `docs/AUDIT-MODULES.md`.
- Le marketplace de modules est un catalogue local des modules REDCORE (auto-hébergé) :
  aucun téléchargement ni paiement externe ; désactiver un module le masque de la
  navigation et des accès rapides (les routes API restent protégées par les permissions).
  L’état est enregistré dans `ModuleState` via un service partagé avec les Paramètres, et
  chaque changement est audité.
- Analytics et les sauvegardes sont vérifiés sur les données locales ; leur intérêt réel
  dépend du volume de production. Une restauration ne réinjecte pas les lignes de joueurs :
  elle restaure la configuration (métiers, modules, règles anticheat).
- La génération IA et l'envoi Discord nécessitent une clé fournisseur et un webhook réels.
  Le parcours est vérifié côté API avec les erreurs de configuration, mais un appel réel
  n'est validé qu'après avoir renseigné ces secrets dans Paramètres → Patch notes.
- La liaison Discord et `/redcore serveur` sont validées en production. Les sous-commandes
  `/redcore sanctions`, `/redcore joueur` et `/redcore liaison`, ainsi que le refus d’un
  membre sans permission, restent à tester. Voir `docs/DISCORD.md`.
- Le streaming de la console Pterodactyl (WebSocket du panel) n'est pas branché : la
  console affiche les lignes remontées par l'agent.
- L'addon Lua 0.2.0 installé en production doit être validé sur un serveur Garry's Mod réel
  (aucun serveur de jeu n'est disponible dans cet environnement). Les commandes
  `give_money`, `give_item` et `give_vehicle` de l'addon local 0.2.2 (récompenses) n'ont
  pas été exécutées dans GMod/DarkRP réel. Le site affiche
  désormais un diagnostic actionnable quand aucun heartbeat n'arrive, et les alertes
  OFFLINE ne sont plus répétées à chaque minute quand Pterodactyl remet le statut à jour.
- La sortie stdout complète du serveur GMod n'est pas capturable en Lua ; l'agent remonte
  ses propres lignes, les commandes exécutées et les erreurs Lua.
- Le portail joueur public expose l’état des serveurs de production, les actualités
  publiées et un formulaire d’appel de sanction sans compte (réponse générique, aucune
  donnée de sanction exposée) ; il n’expose aucun compte joueur Steam ni historique d’appels.
  Le registre des comptes Steam est réservé au staff (`/modules/steam-accounts`) ;
  l’espace joueur authentifié `/compte` n’affiche au joueur connecté via Steam OpenID que
  son propre compte, ses sanctions et ses appels. Les récompenses (argent, objets,
  véhicules) sont gérées côté staff.
- L'agent applique désormais aussi jail (arrest/unarrest) et warn (message chat),
  mais ces deux fonctions n'ont pas encore été validées sur un serveur GMod réel.
- `GET /api/analytics/export.csv` est accessible avec la permission `analytics.view`.
- La couche commerciale est préparée : offres et prix partagés, page `/pricing`,
  panneau de facturation, Checkout Stripe et webhook signé, pages CGU/
  confidentialité/mentions légales en brouillon. Stripe n'est pas configuré et
  l'activation automatique de l'offre après paiement n'est pas raccordée ; voir
  `docs/COMMERCIAL.md`.
- Les détecteurs anticheat n'ont pas été validés sur un serveur GMod réel ; les actions
  automatiques restent désactivées par défaut.
