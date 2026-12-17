# REDCORE — état des phases

Ce document est le point de vérité sur ce qui fonctionne, ce qui a été testé et ce qui
reste à faire. Il est mis à jour à chaque phase.

---

## Phase 1 — Fondations (livrée)

### Fonctionnalités terminées

- Monorepo npm workspaces, TypeScript strict, scripts `dev`/`build`/`typecheck`.
- Schéma Prisma initial (28 tables métier) + migration `20261109141507_init` ;
  31 tables métier après la phase 6 (anticheat, détections, tentatives de connexion).
- Seed : 5 rôles système, permissions, compte propriétaire, 27 modules, 15 règles anticheat.
- Authentification : login, refresh rotatif, logout, sessions, changement de mot de passe,
  2FA TOTP, codes de secours, révocation de session.
- RBAC backend (`PermissionGuard`), hiérarchie des rôles, protection du propriétaire.
- API serveurs : CRUD, jeton agent, alimentation, ressources, console, métriques,
  événements, joueurs live, commandes.
- Intégration Pterodactyl : configuration chiffrée, test des clés, inventaire, ressources,
  power, commandes.
- Dashboard réel, journal d'audit, clés API, notifications, modules, santé.
- Frontend : design system sombre/rouge, shell (sidebar 25 sections, palette ⌘K, cloche),
  login, dashboard, serveurs, centre de contrôle serveur, joueurs, dossier joueur, console,
  paramètres (intégrations, équipe/rôles, audit, sécurité, clés API).
- Swagger sur `/api/docs`, filtre d'erreurs unifié, `x-request-id`.

### Tests réellement effectués

| Test | Résultat |
| --- | --- |
| `npm run build` (shared, api, web) | ✅ 10 routes Next, 147 kB max |
| Migration + seed sur MariaDB 11.4.5 | ✅ |
| `GET /api/health` après redémarrage | ✅ `database: up`, Redis en mode mémoire |
| Routes UI `/`, `/servers`, `/players`, `/console`, `/settings/*` | ✅ HTTP 200, aucune erreur de compilation |
| Écriture avec `Origin` inconnu | ✅ `403 INVALID_ORIGIN` (bug 500 corrigé) |
| Auth sans session (`refresh`, `me`, routes protégées) | ✅ `401` explicite attendu |
| `POST /api/auth/login` (propriétaire) | ✅ lors de la session précédente, permissions `["*"]` |
| Écrans authentifiés après refonte UI | ⏳ non vérifiés visuellement (session de test expirée, mot de passe propriétaire non manipulé ici) |

### Dépendances externes

- MariaDB/MySQL en production (instance portable utilisée en développement).
- Redis pour le multi-instances (optionnel en développement).
- Panel Pterodactyl + clés Application/Client pour l'alimentation et les ressources.

### Encore indisponible

- Tests automatisés (unitaires, intégration, charge).
- Streaming WebSocket de la console Pterodactyl.
- Préférences utilisateur du dashboard, thèmes, multi-langue.

---

## Phase 2 — Intégration Garry's Mod (socle livré, validation terrain requise)

### Terminé

- Endpoints agent complets et validés par DTO stricts.
- Agent Lua : heartbeat, joueurs/positions, console, événements, addons, commandes,
  cache de sanctions, hooks d'erreur Lua.
- Menu Derma `/redcore` : SELF, PLAYERS, REPORTS, SERVER, SETTINGS, TOOLS, avec
  revalidation serveur de chaque action.
- Jetons d'agent hachés, rotation/révocation depuis l'UI.
- Console web avec chemin d'exécution explicite (agent → Pterodactyl → 409).
- Actions joueur (kick, message) via file de commandes agent.
- Temps réel staff (ticket éphémère + Socket.IO) implémenté côté backend et client.

### Tests effectués

| Test | Résultat |
| --- | --- |
| Compilation de l'addon (revue statique) | ✅ aucune dépendance manquante |
| Revue complète de l'addon (8 fichiers) + corrections | ✅ 5 défauts corrigés : `SetRowHeight` inexistant → `SetDataHeight`, bouton Actualiser bloqué sans sélection, bots non exclus des instantanés, commentaire inexact sur le jeton, commande `redcore_restart` ajoutée |
| Contrats agent vs DTO backend | ✅ champs, types et fréquences alignés |
| Exécution réelle dans GMod | ❌ impossible ici (aucun serveur de jeu) |
| Socket.IO de bout en bout | ⏳ à vérifier dans le navigateur |

### Dépendances restantes

- Un serveur Garry's Mod + DarkRP accessible pour valider l'addon.
- Un panel Pterodactyl avec un serveur associé pour tester l'alimentation réelle.
- Un second compte pour vérifier l'isolation des données.
- Hébergement cible : base MySQL dédiée confirmée (MariaDB 10.11, `utf8mb4`, vide, droits suffisants pour `migrate deploy`) ; frontend statique REDCORE construit (`apps/web/out`, base `/redcore-web`) et déposé dans un dossier isolé du nœud web, sans toucher au panel existant. Reste à trancher côté panel : exposition du dossier (nginx + redémarrage) et hébergeur Node.js pour l'API.

### Encore indisponible

- Validation en jeu des sanctions jail/warn (implémentées dans l’agent : arrest/unarrest et avertissement chat).
- Audit web des actions du menu Derma.

---

## Phase 3 — Administration (livrée, 11 novembre 2026)

### Terminé et testé

- Player Monitor : joueurs live, positions, ping, argent, vie, événements agent (`live`).
- Heatmap : échantillons de position persistés toutes les 60 s, agrégation 6 h à 7 j,
  grille 28 × 28, rétention 30 jours (`live`).
- Tickets : création, filtres, priorités, messages publics/internes, changements de statut,
  reports `/report` en jeu (`live`).
- Enquêtes : dossiers à référence unique, priorités, chronologie, notes, preuves, accès
  nominatifs créateur/responsable et export PDF réel (`live`).
- Carte Live : positions réelles, traces récentes, filtres métier/recherche (`live`, sans
  fond de carte fourni).

### Restant

- Fond de carte par map et comparaison de plusieurs joueurs.
- Validation GMod de `/report` avec un serveur réel.

## Phase 4 — DarkRP (livrée, 11 novembre 2026)

- Économie : ingestion des variations de monnaie par l'agent, résumé entrées/dépenses,
  classes de richesse, anomalies et corrections comptables contrôlées (`live`).
- Éditeur de métiers : brouillon, revue, statut, armes, commandes, génération Lua et
  déploiement via l'agent avec suivi de `Deployment` (`live`).
- Addons : inventaire déclaré par les agents, détection de conflits atelier/version et
  exploration distante via la commande `FILES` (`live`).
- Restant : application métier réelle sur un serveur DarkRP, propriétés, entités et
  édition des fichiers d'addons.

## Phase 5 — Développement (livrée, 11 novembre 2026)

- Studio Lua : extraits versionnés, analyse lexicale, détection de motifs sensibles et
  contexte sélectionnable pour l'assistant (`live`).
- Assistant IA : conversation serveur avec la clé chiffrée existante et un extrait Lua
  autorisé joint explicitement (`live` ; la clé fournisseur reste externe).
- Déploiements : demandes, approbation, exécution via l'agent et rollback vers le dernier
  déploiement réussi (`live`). Le ConVar `redcore_allow_lua 1` doit être activé sur le
  serveur ; le statut final provient du retour de l'agent.
- Limites assumées : pas de Git ni de CodeMirror, analyse lexicale et non parseur Lua complet.
  Aucun test en jeu réel sans serveur Garry's Mod connecté.

### Tests phase 3-5 (11 novembre 2026)

| Test | Résultat |
| --- | --- |
| `npm run typecheck` (shared, API, web) | ✅ 0 erreur |
| `npm test` | ✅ 8/8 |
| `npm run build` + export statique | ✅ 46 pages générées |
| Migration locale `20261110190000_phase3_5_operations` | ✅ appliquée (passe précédente) |
| Migration locale `20261111120000_deployment_execution` | ⏳ non rejouée : MariaDB locale `127.0.0.1:3307` arrêtée |
| Endpoints protégés sans session (`/monitor`) | ✅ 401 |
| Monitor, carte, heatmap, tickets, enquêtes, économie, DarkRP, addons, studio | ✅ HTTP 200 |
| CRUD ticket + message interne | ✅ 201 / 200 / 201 |
| Création d'enquête + entrée de preuve | ✅ 201 / 201 |
| Création métier + changement de statut | ✅ 201 / 200 |
| Création extrait + analyse | ✅ 201 / 200 |
| Création et approbation d'un déploiement | ✅ 201 / 200 |
| Migration production `20261111120000_deployment_execution` | ✅ appliquée sur MariaDB |
| Catalogue des modules | ✅ 17 `live`, 7 `partial`, 3 `planned` — Staff, Console et Parametres requalifies `live` apres audit |
| Audit fonctionnel local (phase 5) | ✅ 126/126 contrôles à cette date ; 156/156 après la phase 7 — détail dans `docs/AUDIT-MODULES.md` |
| API production après redémarrage | ✅ PID 1553, health 200, base `up` |
| Studio, assistant et déploiements en production | ✅ HTTP 200 |
| `POST /api/deployments/:id/execute` et `/rollback` sans session | ✅ 401 (routes présentes, pas 404) |
| Boucle d'actualisation | ✅ `router.refresh()` global retiré, événement initial `server:updated` supprimé et heartbeat limité aux changements d'état ; test dans une session authentifiée non réalisé faute d'identifiants |
| Tests authentifiés en production | ⏳ session propriétaire non utilisée pendant le déploiement |
| Appel IA réel | ❌ clé fournisseur absente (assistant signale la configuration manquante) |
| Exécution Lua et rollback en jeu | ❌ aucun serveur GMod connecté ; `redcore_allow_lua` reste à `0` par défaut |
| Validation GMod `/report` et économie | ❌ aucun serveur GMod disponible |

## Phase 6 — Sécurité (livré partiellement, 10 novembre 2026)

Anticheat modulaire livré : 15 règles partagées Lua/API/UI, ingestion par l'agent,
déduplication 5 min, score de risque plafonné à 100, triage humain, actions manuelles
(kick/freeze/slay) et configuration des règles. Aucune action automatique par défaut.
Reste : validation des détecteurs sur un serveur GMod réel, listes d'exclusion/confiance
et actions automatiques testées avant activation.

## Phase 7 — Analytics, automatisations et sauvegardes (livrée, 11 novembre 2026)

- Analytics : agrégations SQL des sessions, joueurs actifs, heures de pointe, nouveaux
  joueurs, transactions et métriques, comparaison entre serveurs, répartition des métiers,
  sanctions et export CSV (`live`).
- Automatisations : CRUD, déclencheurs INTERVAL/EVENT/METRIC, conditions ET/OU, actions
  NOTIFY/CONSOLE/WEBHOOK, exécution manuelle, cron chaque minute, journal des exécutions
  et purge à 200 entrées (`live`).
- Sauvegardes : snapshot JSON gzip + SHA-256, vérification, restauration sélective confirmée
  (métiers, états de modules, règles anticheat), planification horaire et purge (`live`).
- Discord : statut, webhook chiffré, test et message administratif réels ; application
  réelle configurée, OAuth de liaison validé, commande `/redcore` publiée et exécutée,
  interactions Ed25519 en production (`live` depuis le 13 novembre 2026).
- Accès aux dossiers d'enquête, export PDF, économie contrôlée, déploiement DarkRP et
  exploration d'addons complétés dans les opérations.

### Tests phase 7 (11 novembre 2026)

| Test | Résultat |
| --- | --- |
| `npm run typecheck` (shared, API, web) | ✅ 0 erreur |
| `npm test` | ✅ 8/8 |
| `npm run build` + export statique | ✅ 44 fichiers HTML, 27/27 pages du catalogue |
| Migration locale `20261111150000_phase7_operations` | ✅ appliquée sur MariaDB `127.0.0.1:3307` |
| Audit local `scripts/audit-modules.mjs` | ✅ 156/156 contrôles |
| Analytics, automatisations, sauvegardes, Discord | ✅ API réelle et pages dédiées |
| OpenAPI public `GET /api/openapi.json` | ✅ 200 sans session |
| Clé API `TEST` | ✅ lecture seule, écriture refusée (403) |
| Webhook Discord réel | ❌ aucun webhook fourni ; refus explicite vérifié |
| Application/bot Discord | ✅ application réelle configurée et `PING` accepté ; OAuth `pilon.666` lié ; `/redcore` publiée et `/redcore serveur` exécutée le 13 novembre 2026 |
| Serveur Garry's Mod réel | ❌ aucun serveur connecté ; Lua, DarkRP et `FILES` non exécutés en jeu |
| Déploiement production phase 7 | ✅ déployé le 11 novembre 2026 (9 migrations après Discord, 27 modules) |
| Déploiement production catalogue 27 `live` | ✅ déployé le 13 novembre 2026 à 17:44 CET ; `/api/health` 200, 27/27 modules `live`, ressources Pterodactyl `running` |
| Migration Discord `20261112090000_discord_application` | ✅ appliquée en production le 12 novembre 2026 |
| Vérification Ed25519 | ✅ signature valide acceptée ; corps, signature et horodatage invalides refusés |
| Smoke authentifié production | ✅ login, API phase 7, CSRF et WebSocket validés le 11 novembre 2026 ; mot de passe propriétaire réinitialisé (fichier 0600 à récupérer) |

## Phase 8 — Portail joueur et extensions (en cours)

### Livré — Écran en jeu et actions joueur (16 décembre 2026)

- Dossier joueur `/players/[id]` : carte « Écran en jeu » avec lecture d'images JPEG
  (jusqu'à environ 2 images/s, flux adaptatif) demandée par le staff autorisé
  (`players.screen`, ADMIN et MODERATOR par défaut ; OWNER conserve le joker). L'agent
  0.2.5 interroge `GET /api/agent/screen-requests`, demande une capture au client ciblé
  via `PostRender` + `render.Capture` (JPEG qualité adaptative 44/34, nouvelle tentative
  à qualité réduite si l'image dépasse 580 Ko), reçoit l'image par morceaux `net`
  (24 Ko, max 580 Ko), la renvoie en base64 à `POST /api/agent/screens`. Le client
  signale les captures de plus de 28 ms ; le serveur ralentit la cadence si la capture
  ou l'envoi du joueur est lent ou en échec. Le site sonde toutes les 250 ms avec la
  révision courante (`?since=`) et ne reçoit l'image que lorsqu'elle a changé, puis la
  décode avant affichage. Le bandeau du joueur reste affiché pendant toute l'observation
  et disparaît sur arrêt explicite du serveur (délai de secours de 16 s).
- Images uniquement en mémoire dans l'API (`PlayerScreenService`, bail d'observation de
  15 s renouvelé toutes les 4 s, image diffusée moins de 10 s), jamais en base ni sur
  disque. Le joueur reçoit un message chat et un bandeau HUD pendant l'observation ;
  début et fin sont audités (`player.screen.watch`, `player.screen.stop`).
- Carte « Actions sur le joueur » (`players.action`) : message, expulsion, freeze,
  libération, slay, téléportation par coordonnées via la file de commandes agent
  existante. Bouton « Sanctionner » (`sanctions.manage`) : avertissement, expulsion,
  jail, mute, gag, tempban, ban ou blacklist, portée réseau ou serveur actuel.
- Endpoints staff `POST /api/players/:id/screen/watch` et `GET /api/players/:id/screen`,
  endpoints agent `GET /api/agent/screen-requests` et `POST /api/agent/screens`.
  Permission `players.screen` ajoutée par la migration `20261216190000_player_screen`.
- Limites : les incrustations Steam/Discord ne sont pas capturées, l'image reste noire
  si le menu Échap est ouvert, le client cible doit charger l'addon 0.2.5. La capture
  n'a pas encore été validée avec un vrai client GMod.

### Livré — Portail joueur (15 décembre 2026)

- Page publique `/portal` : état réel des serveurs de production (statut dérivé de
  l'agent, joueurs connectés, maintenance) et actualités publiées (épinglées en tête).
- Gestion staff `/modules/portal` : brouillons, épinglage, publication/dépublication,
  édition et suppression, avec journal d'audit.
- API `/api/portal` (public, sans donnée personnelle) et `/api/portal/posts`
  (`portal.view` en lecture, `portal.manage` en écriture). Table `PortalPost`,
  migrations `20261215150000_portal_player` et `20261215160000_portal_role_permissions`.
- Permissions `portal.view` / `portal.manage` : ADMIN reçoit les deux, MODERATOR et
  SUPPORT la lecture. La seconde migration accorde ces permissions aux rôles système
  déjà présents, sans écraser les autres personnalisations.

### Livré — Récompenses (15 décembre 2026)

- Catalogue de primes en argent, objets et véhicules (`Reward`) : création,
  modification, activation/désactivation, suppression ; les attributions conservent un
  instantané de la prime (type, montant, classe GMod, quantité).
- Attribution (`RewardGrant`) à un joueur connecté sur un serveur dont l'agent est en
  ligne, via une commande agent `GIVE_MONEY` (`Player:addMoney` de DarkRP), `GIVE_ITEM`
  (arme/SWEP remise via `Player:Give`, quantité 1 à 10) ou `GIVE_VEHICLE` (`ents.Create`,
  `Spawn` puis `EnterVehicle`, quantité fixe 1). Refus si le type de cible ou la classe
  GMod sont invalides, ou si DarkRP est absent. Statut `PENDING`, puis `COMPLETED` ou
  `FAILED` selon l'accusé agent.
- Page `/modules/rewards` : catalogue et historique pour les trois types, attribution,
  statistiques (montant distribué, objets et véhicules versés) ; API `/api/rewards` ;
  permissions `rewards.view` / `rewards.manage` (ADMIN : les deux, MODERATOR : lecture).
- Migrations : `20261215170000_rewards` (tables `Reward`, `RewardGrant`, valeur d'enum
  `GIVE_MONEY`, permissions des rôles existants) puis `20261216040000_reward_items`
  (enum `RewardKind`, colonnes `kind`/`itemClass`/`quantity`, montant par défaut 0,
  valeurs d'enum `GIVE_ITEM` et `GIVE_VEHICLE`, index de type `Reward` et `RewardGrant`).
- Addon Lua passé en 0.2.2 avec les commandes `give_money`, `give_item` et
  `give_vehicle`.

### Livré — Appels de sanctions (15 décembre 2026)

- Formulaire public sur `/portal` (`POST /api/appeals`, sans compte, 5 dépôts par minute) :
  SteamID64 + message ; réponse générique `{ received: true }` sans aucune donnée de
  sanction ; liaison automatique à la dernière sanction active du SteamID au dépôt.
- Module staff `/modules/appeals` : file `PENDING` / `ACCEPTED` / `REJECTED` paginée
  (25 par page, filtre par état et recherche serveur), décision motivée atomique (garde
  `PENDING`) auditée (`appeal.accepted` / `appeal.rejected`), levée optionnelle de la
  sanction liée via `SanctionsService.revoke` (permission `sanctions.manage`,
  resynchronisation des agents) et notification aux porteurs de `appeals.view` à chaque
  dépôt.
- Permissions `appeals.view` (ADMIN, MODERATOR, SUPPORT) et `appeals.manage` (ADMIN,
  MODERATOR) ; les détails de la sanction liée sont masqués sans `sanctions.view` ;
  table `SanctionAppeal`, migration `20261215180000_sanction_appeals`.

### Livré — Rapports personnalisés (15 décembre 2026)

- Module `/modules/reports` : rapports enregistrés (nom, indicateur, regroupement,
  période de 1 à 365 jours, 5 à 100 lignes max), aperçu recalculé à la demande sur les
  données réelles et export CSV ; créations, modifications et suppressions auditées
  (`report.created`, `report.updated` avec nom et instantané avant/après, `report.deleted`).
- Cinq indicateurs : sanctions (type ou portée), tickets (statut, priorité ou catégorie),
  détections anticheat (règle, gravité ou état), activité staff par action d'audit et
  sessions/joueurs uniques par jour. Chaque indicateur exige sa permission de données
  (`sanctions.view`, `tickets.view`, `anticheat.view`, `audit.view` ou `analytics.view`).
- Permissions `reports.view` (ADMIN, MODERATOR) et `reports.manage` (ADMIN) ; la liste,
  l'exécution et l'export ne montrent que les rapports dont le compte détient la
  permission de données. Table `SavedReport`, migration `20261215190000_reports`.
- CSV protégé contre l'injection de formules tableur (y compris précédées d'espaces,
  contrôles ou BOM), nom de fichier dérivé du rapport, plafond de 200 rapports enregistrés.

### Livré — Thèmes personnalisés (15 décembre 2026)

- Module `/modules/themes` : six presets (Rouge REDCORE, Bleu océan, Émeraude, Ambre,
  Violet, Cyan) et couleur personnalisée `#RRGGBB`, aperçu en direct avant enregistrement,
  affichage de la palette résolue (accent, clair, foncé, voile).
- Application immédiate en variables CSS (`--color-accent`, `--color-accent-bright`,
  `--color-accent-deep`, `--color-accent-soft`, `--color-accent-rgb`) sur le login, le
  portail et le panneau ; boutons, badges, sélections, halos et graphiques suivent la palette.
- Persistance sur `SiteBranding` (`themePreset`, `accentColor`) avec migration
  `20261215200000_themes` ; la marque publique `/api/settings/branding` expose le thème
  actif et reste modifiable sans l’écraser. API publique `GET /api/themes`, écriture
  `PUT /api/themes` avec permission `themes.manage`.
- Validation : preset inconnu et format invalide refusés en 400 ; couleur personnalisée
  trop claire refusée si le contraste avec le texte blanc est inférieur à 3:1 (WCAG).
  Les variantes dérivées sont contrôlées : variante claire ≥ 3:1 avec le texte blanc
  (survol des boutons) et ≥ 4.5:1 sur les surfaces sombres (badges, libellés).
- La page `/modules/themes` exige `themes.view` (accès direct refusé sans cette permission) ;
  l’enregistrement exige `themes.manage`.
- Permission `themes.view` accordée à ADMIN (consultation) ; `themes.manage` réservée au
  propriétaire (joker `*`) ou à un rôle personnalisé autorisé. Audit `theme.updated` avec
  instantané avant/après.

### Livré — Widgets du tableau de bord (15 décembre 2026)

- Module `/modules/widgets` : catalogue de 12 widgets (6 indicateurs clés, graphique CPU,
  alertes récentes, flotte de serveurs, activité staff, déploiements récents, accès rapides)
  avec activation, masquage, réordonnancement (monter/descendre), aperçu de la composition,
  réinitialisation et enregistrement.
- Composition **personnelle par compte** : le tableau de bord `/` ne rend que les widgets
  activés, dans l’ordre enregistré (grille adaptative), avec un état vide explicite si tous
  les widgets sont masqués ; les widgets restent alimentés par les données réelles
  existantes et les accès rapides respectent les permissions du compte.
- Persistance dans la table `DashboardLayout` (`userId` unique, liste JSON ordonnée,
  cascade à la suppression du compte), migration `20261215210000_widgets`. API
  `GET /api/widgets` (`widgets.view`) et `PUT /api/widgets` (`widgets.view` +
  `widgets.manage`), validation stricte (clés connues, sans doublon, tableau obligatoire,
  tableau vide accepté), audit `widgets.updated` avec composition avant/après. Aucune
  composition d’un autre compte n’est exposée.
- Permissions `widgets.view` et `widgets.manage` accordées aux rôles système ADMIN,
  MODERATOR, DEVELOPER et SUPPORT (personnalisation de leur propre dashboard) ; OWNER
  conserve le joker `*`. La page `/modules/widgets` exige `widgets.view` et propose un
  mode lecture seule sans `widgets.manage`.

### Livré — Marketplace de modules (15 décembre 2026)

- Module `/modules/marketplace` : catalogue local des 35 modules REDCORE avec état
  d’activation réel (`ModuleState`), groupe, statut, phase, permission requise, limites
  connues, recherche, filtres par groupe et par état, statistiques et derniers
  changements audités. Un module désactivé est masqué de la navigation et des accès
  rapides pour tous les comptes (les routes API restent protégées par les permissions).
- API `GET /api/marketplace` (`marketplace.view`) : catalogue enrichi (état, permission
  lisible, accessibilité pour le compte courant), statistiques, comptes par groupe et
  8 derniers changements `module.toggled` (exposés uniquement aux comptes portant
  `audit.view`). `PATCH /api/marketplace/modules/:key` (`marketplace.view` +
  `marketplace.manage`) : activation/désactivation persistée dans `ModuleState`,
  idempotente (aucun audit si l’état ne change pas), audit `module.toggled` avec état
  avant/après et source `marketplace`. Module inconnu → 404, `enabled` non booléen,
  absent ou champ supplémentaire → 400. L’upsert et l’audit sont centralisés dans
  `ModuleStateService`, partagé avec `PATCH /api/settings/modules/:key`.
- Migration `20261215220000_marketplace` : permissions `marketplace.view` (ADMIN,
  MODERATOR, DEVELOPER, SUPPORT) et `marketplace.manage` (ADMIN ; OWNER conserve le
  joker `*`), sans nouvelle table.
- Page `/modules/marketplace` : accès refusé sans `marketplace.view`, mode lecture seule
  sans `marketplace.manage`, aucun téléchargement ni paiement externe (avertissement
  explicite), lien vers chaque module uniquement s’il est accessible ; panneau des
  derniers changements réservé à `audit.view` ; interrupteurs nommés par module
  (`aria-label`). La session web charge l’état des modules et filtre la navigation et les
  accès rapides ; un changement dans le marketplace ou les Paramètres actualise la
  navigation.

### Livré — Journal de bord (15 décembre 2026)

- Module `/modules/handover` : journal de bord staff (passations, incidents, informations,
  décisions) avec notes épinglées en tête, recherche (titre, contenu, auteur, serveur),
  filtres catégorie/serveur, statistiques et rattachement optionnel à un serveur
  (instantané du nom conservé ; lien mis à null à la suppression du serveur).
- API `/api/handover` : `GET` (`handover.view`) avec filtres `q`, `category`, `serverId` et
  vue `{ notes, servers, stats }` (statistiques globales, notes filtrées) ; `POST`,
  `PATCH /:id` et `DELETE /:id` (`handover.manage`). Validation stricte : titre 3–120,
  contenu 10–4000, catégorie whitelistée, `pinned` booléen strict, serveur existant
  requis, champ supplémentaire refusé, paramètres de requête répétés ou non textuels
  refusés en 400, plafond de 500 notes. Modification sans changement idempotente (aucun
  audit, `editedAt` inchangé) ; audit `handover.note.created`, `handover.note.updated`
  avec champs modifiés et instantanés avant/après complets (contenu inclus),
  `handover.note.deleted`. `editedAt` ne change que pour une modification de titre,
  contenu, catégorie ou serveur (pas un simple épinglage). La liste des serveurs et le
  rattachement à un serveur exigent `servers.view` (sinon liste vide et 403 à
  l’écriture).
- Permissions `handover.view` (ADMIN, MODERATOR, SUPPORT) et `handover.manage` (ADMIN,
  MODERATOR ; OWNER conserve le joker `*`) ; migration `20261215230000_handover` (table
  `HandoverNote`, permissions des rôles existants).
- Page `/modules/handover` : accès refusé sans `handover.view`, mode lecture seule sans
  `handover.manage`, création/édition en modale, épinglage rapide, suppression confirmée,
  filtres serveur (recherche différée, catégorie, serveur) consommés par l’API, liste
  progressive par blocs de 30 notes et statistiques globales ; l’auteur est affiché par
  nom (aucun e-mail exposé).

### Livré — Sondages internes (15 décembre 2026)

- Module `/modules/polls` : sondages internes du staff à choix unique (2 à 8 options),
  filtre Tous/Ouverts/Fermés, statistiques globales, résultat en pourcentage arrondi au
  dixième et badge « Votre vote ».
- API `/api/polls` : `GET` (`polls.view`) renvoie `{ polls, stats }` triés avec les
  sondages effectivement ouverts en tête ; `POST` et `PATCH /:id` et `DELETE /:id`
  (`polls.manage`) ; `POST /:id/vote` (`polls.vote`, HTTP 200) pour un vote unique et
  définitif par compte et par sondage. Un sondage `OPEN` dont la date `closesAt` est
  passée est traité comme fermé sans modifier son statut stocké. Un `PATCH` partiel sans
  date conserve l’état et la date d’origine (un sondage expiré reste modifiable) ; une
  date fournie explicitement doit être future (inchangée au millième près acceptée), et
  une réouverture explicite `status: OPEN` efface automatiquement une date de clôture
  passée (date passée envoyée explicitement avec `OPEN` → 400 `INVALID_CLOSES_AT`).
- Validation stricte : question 5–200, description facultative 2000 max, options 2–8
  différentes (1–120 caractères chacune, comparaison insensible à la casse), date ISO
  future facultative, statut `OPEN`/`CLOSED`, champ supplémentaire refusé, conversion
  implicite des nombres refusée pour les champs texte, `optionId` textuel requis, plafond
  de 200 sondages. Option inconnue ou d’un autre sondage → 400, vote déjà exprimé → 409
  `ALREADY_VOTED`, sondage fermé ou expiré → 409 `POLL_CLOSED`, sondage inexistant → 404.
- Modification idempotente sans audit si rien ne change ; audit `poll.created` (question,
  options), `poll.updated` (champs modifiés et instantanés avant/après complets),
  `poll.voted` (option et question) et `poll.deleted` (question, statut, compteurs
  d’options et de votes).
- Permissions `polls.view` et `polls.vote` (ADMIN, MODERATOR, DEVELOPER, SUPPORT) et
  `polls.manage` (ADMIN, MODERATOR ; OWNER conserve le joker `*`) ; migration
  `20261215234500_polls` (tables `Poll`, `PollOption`, `PollVote`, permissions des
  rôles existants).
- Page `/modules/polls` (`PollCard` et `PollFormModal` séparés) : accès refusé sans
  `polls.view`, lecture seule sans `polls.vote`, gestion masquée sans `polls.manage`,
  vote confirmé par dialogue puis définitif sans modification possible, clôture/réouverture
  rapide, suppression confirmée avec avertissement sur les votes, options non modifiables
  après création. En édition, seuls les champs réellement modifiés sont envoyés : la date
  de clôture inchangée n’est ni tronquée ni revalidée, et un sondage expiré reste
  modifiable.

### Livré — Événements RP (15 décembre 2026)

- Module `/modules/events` : agenda staff des événements RP (catégories Animation, Compétition,
  Histoire, Formation, Autre ; statuts Planifié, En cours, Terminé, Annulé) avec période
  début/fin, lieu facultatif, capacité facultative de 1 à 500 places et serveur facultatif
  (instantané du nom conservé). Onglets Tous / Actifs / Archivés (Actifs = Planifié et En
  cours ; Archivés = Terminé et Annulé), filtre serveur, statistiques et compteurs globaux,
  tri des actifs par début croissant et des archivés par début décroissant, affichage
  progressif par blocs de 30.
- API `/api/events` : `GET` (`events.view`) renvoie `{ events, servers, stats }` avec filtres
  `scope` (`all`, `upcoming`, `archived`, insensible à la casse) et `serverId` ; `POST`,
  `PATCH /:id` et `DELETE /:id` (`events.manage`). La liste des serveurs et le rattachement
  à un serveur exigent `servers.view` (sinon liste vide et 403).
- Validation stricte : titre 3–120, description 10–4000, catégorie whitelistée (insensible
  à la casse), statut `PLANNED`/`ONGOING`/`COMPLETED`/`CANCELLED`, lieu 160 max, capacité
  entière 1–500 (chaîne, booléen et décimal refusés), serveur existant, champ supplémentaire
  refusé, plafond de 300 événements. Dates au format ISO 8601 complet avec fuseau (`Z` ou
  `±HH:MM`, secondes facultatives, millisecondes 1–3 chiffres) : dates seules, absence de
  fuseau, décalage invalide et dates calendaires impossibles (`2027-02-30`, `2027-04-31`)
  sont refusées en 400 ; les décalages valides sont normalisés en UTC.
- Contrat de dates : début futur exigé à la création ; en modification, une date inchangée
  au millième reste acceptée (un événement commencé ou terminé reste modifiable sans
  renvoyer ses dates), toute nouvelle date de début doit être future, la fin doit rester
  après le début et une demande explicite de statut actif (Planifié/En cours) sur un
  événement dont la fin est passée est refusée en 400 `EVENT_ENDED` sauf si la date de fin
  est prolongée dans le même appel. Modification identique idempotente sans audit.
- Audit `event.created` (titre, catégorie, statut, période, lieu, capacité, serveur),
  `event.updated` (champs modifiés et instantanés avant/après complets), `event.deleted`.
- Permissions `events.view` (ADMIN, MODERATOR, DEVELOPER, SUPPORT) et `events.manage`
  (ADMIN, MODERATOR ; OWNER conserve le joker `*`) ; migration `20261215235500_events`
  (table `RpEvent`, FK serveur `ON DELETE SET NULL`, permissions des rôles existants).
- Page `/modules/events` (`EventCard` et `EventFormModal` séparés) : accès refusé sans
  `events.view`, lecture seule sans `events.manage`, création (statut initial Planifié) et
  édition par champs réellement modifiés (les dates inchangées ne sont ni tronquées ni
  revalidées), suppression confirmée, filtre serveur réinitialisé si la liste des serveurs
  devient vide, message adapté quand aucun serveur n’existe, boutons désactivés pendant une
  action.

### Livré — Base de connaissances (15 décembre 2026)

- Module `/modules/knowledge` : base documentaire interne (catégories Procédure, Règlement,
  Tutoriel, FAQ, Autre ; statuts Brouillon, Publié, Archivé), épinglage, recherche sur
  titre/contenu/auteur, filtres catégorie et statut, statistiques globales (total,
  publiés, brouillons, archivés) et affichage progressif par blocs de 30.
- Contrat de visibilité : les brouillons sont réservés aux porteurs de `knowledge.manage`
  (masqués des listes, recherches et statistiques des simples lecteurs ; filtre
  `status=DRAFT` → 403 `KNOWLEDGE_DRAFT_FORBIDDEN`) ; les articles publiés et archivés
  sont visibles par tous les porteurs de `knowledge.view`.
- API `/api/knowledge` : `GET` (`knowledge.view`) renvoie `{ articles, stats }` avec
  filtres `q` (100 caractères max), `category` et `status` (insensibles à la casse) ;
  `POST`, `PATCH /:id` et `DELETE /:id` (`knowledge.manage`). Validation stricte : titre
  3–140, contenu 20–8000, catégorie et statut whitelistés, `pinned` booléen strict,
  champ supplémentaire refusé, types non textuels et `null` refusés, paramètres de
  requête répétés ou non textuels refusés en 400, plafond de 300 articles. Tri :
  épinglés en tête puis mise à jour décroissante.
- Modification partielle idempotente sans audit si rien ne change ; audit
  `knowledge.article.created` (titre, catégorie, statut, épinglage),
  `knowledge.article.updated` (champs modifiés et instantanés avant/après complets,
  contenu inclus) et `knowledge.article.deleted`.
- Permissions `knowledge.view` (ADMIN, MODERATOR, DEVELOPER, SUPPORT) et
  `knowledge.manage` (ADMIN, MODERATOR ; OWNER conserve le joker `*`) ; migration
  `20261215235900_knowledge` (table `KnowledgeArticle`, permissions des rôles existants).
- Page `/modules/knowledge` (`KnowledgeArticleCard` et `KnowledgeFormModal` séparés) :
  accès refusé sans `knowledge.view`, lecture seule sans `knowledge.manage` (onglet et
  statistique Brouillons masqués), recherche différée, filtres catégorie et statut,
  édition par champs réellement modifiés, épinglage rapide, suppression confirmée,
  contenu long repliable, badge « résultat(s) sur total » distinct du compteur simple,
  boutons désactivés pendant une action.

### Livré — Recrutements (15 décembre 2026)

- Module `/modules/recruitment` : suivi interne des candidatures staff (statuts Nouvelle,
  En revue, Entretien, Accepté, Refusé), poste visé, contact, motivation, note interne,
  recherche sur candidat/poste/contact, filtres par statut, statistiques globales (total,
  nouvelles, en revue, entretien, acceptées, refusées), tri par mise à jour récente et
  affichage progressif par blocs de 30. Le statut initial est toujours Nouvelle.
- API `/api/recruitment` : `GET` (`recruitment.view`) renvoie `{ candidates, stats }` avec
  filtres `q` (100 caractères max) et `status` (insensible à la casse) ; `POST` crée
  toujours au statut `NEW` (tout champ `status` fourni à la création est refusé en 400),
  `PATCH /:id` (statut modifiable, insensible à la casse) et `DELETE /:id`
  (`recruitment.manage`). Validation stricte : candidat 3–80, poste 3–100, contact
  3–160, motivation 20–4000, note interne facultative 2000 max (vide ou `null` = aucune
  note), types non textuels et `null` refusés sur les champs obligatoires, champ
  supplémentaire refusé, paramètres de requête répétés ou non textuels refusés en 400,
  plafond de 300 candidatures.
- Modification partielle idempotente sans audit si rien ne change ; audit
  `recruitment.candidate.created` (candidat, poste, statut), `.updated` (champs modifiés
  et instantanés avant/après complets, contact, motivation et note inclus) et `.deleted`.
- Permissions `recruitment.view` (ADMIN, MODERATOR, SUPPORT) et `recruitment.manage`
  (ADMIN, MODERATOR ; OWNER conserve le joker `*`) ; DEVELOPER n’a aucune permission
  recrutement. Migration `20261216000000_recruitment` (table `RecruitmentCandidate`,
  permissions des rôles existants).
- Page `/modules/recruitment` (`RecruitmentCandidateCard` et `RecruitmentFormModal`
  séparés) : accès refusé sans `recruitment.view`, lecture seule sans `recruitment.manage`,
  onglets Toutes / Nouvelles / En revue / Entretien / Acceptées / Refusées avec
  compteurs, recherche différée, motivation longue repliable, note interne encadrée,
  statut verrouillé à Nouvelle à la création, édition par champs réellement modifiés
  (note effaçable), suppression confirmée, badge « résultat(s) sur total » distinct du
  compteur simple, boutons désactivés pendant une action.

### Livré — Planning staff (15 décembre 2026)

- Module `/modules/planning` : planning des créneaux de garde du staff (intitulé, membre
  assigné, début, fin, notes facultatives). Statut dérivé des horaires : À venir, En cours
  (début inclus, fin exclue), Passé (fin incluse) ; aucun statut stocké ni modifiable à la
  main. Recherche sur intitulé/membre, filtres Tous / À venir / En cours / Passés,
  statistiques globales (total, à venir, en cours, passés), tri à venir/en cours du plus
  proche au plus lointain puis passés du plus récent au plus ancien, affichage progressif
  par blocs de 30.
- API `/api/planning` : `GET` (`planning.view`) renvoie `{ shifts, stats }` avec filtres
  `q` (100 caractères max, insensible à la casse et aux accents) et `scope` (`all`, `upcoming`,
  `ongoing`, `past`, insensible à la casse) ; `POST` (`planning.manage`) exige un début
  futur et une fin après le début ; `PATCH /:id` et `DELETE /:id`. Validation stricte :
  intitulé 3–100, membre 3–80, notes facultatives 1000 max (vide ou `null` = aucune
  note), dates ISO 8601 complètes avec fuseau et dates calendaires valides, `null` et
  types non textuels refusés, champ supplémentaire refusé (`status` fourni à la création
  ou en modification refusé), paramètres de requête répétés ou non textuels refusés en
  400, plafond de 300 créneaux. En modification, une date de début inchangée (même
  passée) est conservée ; toute nouvelle date de début doit être future et la fin doit
  rester après le début.
- Modification partielle idempotente sans audit si rien ne change ; audit
  `planning.shift.created` (intitulé, membre, début, fin, notes), `.updated` (champs
  modifiés et instantanés avant/après complets) et `.deleted`.
- Permissions `planning.view` (ADMIN, MODERATOR, SUPPORT) et `planning.manage` (ADMIN,
  MODERATOR ; OWNER conserve le joker `*`) ; DEVELOPER n’a aucune permission planning.
  Migration `20261216010000_planning` (table `StaffShift`, permissions des rôles
  existants).
- Page `/modules/planning` (`StaffShiftCard` et `ShiftFormModal` séparés) : accès refusé
  sans `planning.view`, lecture seule sans `planning.manage`, onglets Tous / À venir / En
  cours / Passés avec compteurs, recherche différée, actualisation silencieuse toutes
  les 30 s pour suivre les statuts dérivés des horaires, formulaire avec dates locales
  converties en ISO, notes longues repliables, notes effaçables, édition par champs
  réellement modifiés (dates d’origine conservées à la milliseconde près), suppression
  confirmée, badge « résultat(s) sur total » distinct du compteur simple, boutons
  désactivés pendant une action.

### Livré — Objectifs d’équipe (15 décembre 2026)

- Module `/modules/goals` : objectifs internes de l’équipe staff (intitulé, description
  facultative, responsable, échéance facultative, progression 0–100, statut En cours /
  Atteint / Abandonné). Recherche sur intitulé, responsable et description (insensible à
  la casse et aux accents), filtres Tous / En cours / Atteints / Abandonnés, statistiques
  globales (total, en cours, atteints, abandonnés, progression moyenne arrondie), tri des
  objectifs En cours par échéance la plus proche (sans échéance en dernier) puis des
  autres par dernière mise à jour, affichage progressif par blocs de 30.
- API `/api/goals` : `GET` (`goals.view`) renvoie `{ goals, stats }` avec filtres `q`
  (100 caractères max) et `scope` (`all`, `active`, `done`, `cancelled`, insensible à la
  casse) ; `POST` (`goals.manage`) crée toujours un objectif En cours (tout `status`
  fourni est refusé en 400) ; `PATCH /:id` et `DELETE /:id`. Validation stricte :
  intitulé 3–120, responsable 3–80, description facultative 1000 max (vide ou `null` =
  aucune description), échéance facultative `AAAA-MM-JJ` correspondant à une date
  calendaire réelle (vide refusée en écriture), progression entière 0–100 (0 par défaut
  à la création), `null` et types non textuels refusés, champ supplémentaire refusé,
  paramètres de requête répétés ou non textuels refusés en 400, plafond de 200 objectifs
  (`GOALS_LIMIT`).
- Règles progression/statut : `progress=100` refusé à la création et sur un objectif
  `ACTIVE` (`GOAL_PROGRESS_CONFLICT`), `DONE` exige 100 (passer à `DONE` sans préciser
  de progression la fixe automatiquement à 100), `CANCELLED` accepte toute progression.
  Rouvrir un objectif `DONE` en `ACTIVE` exige une progression inférieure à 100. Une
  échéance passée est refusée à la création et pour toute nouvelle date en modification ;
  une échéance inchangée (même passée) reste acceptée. Ces règles sont centralisées dans
  `packages/shared/src/goals.ts` (`resolveGoalProgress`, `isGoalProgressConsistent`,
  `goalDueDateError`) et partagées entre l’API et l’interface, avec un test unitaire dédié.
- Modification partielle idempotente sans audit si rien ne change ; audit
  `goal.created` (intitulé, responsable, statut, progression, échéance), `.updated`
  (mêmes champs, `changedFields` et instantanés avant/après complets, description
  incluse) et `.deleted` (`targetType` `team-goal`).
- Permissions `goals.view` (ADMIN, MODERATOR, SUPPORT) et `goals.manage` (ADMIN,
  MODERATOR ; OWNER conserve le joker `*`) ; DEVELOPER n’a aucune permission goals.
  Migration `20261216020000_goals` (table `TeamGoal`, permissions des rôles existants).
- Page `/modules/goals` (`GoalCard` et `GoalFormModal` séparés) : accès refusé sans
  `goals.view`, lecture seule sans `goals.manage`, onglets Tous / En cours / Atteints /
  Abandonnés avec compteurs, recherche différée, statistiques (total, en cours,
  atteints, progression moyenne), badge « Échéance dépassée » sur les objectifs En cours
  en retard, barre de progression, description longue repliable, formulaire avec date
  `type=date`, statut verrouillé En cours à la création et sélection d’Atteint fixant la
  progression à 100, édition par champs réellement modifiés (échéance passée inchangée
  conservée), suppression confirmée, actualisation silencieuse toutes les 30 s, badge
  « résultat(s) sur total » distinct du compteur simple, boutons désactivés pendant une
  action.

### Livré — Comptes joueurs Steam (15 décembre 2026)

- Module `/modules/steam-accounts` : registre des comptes joueurs Steam alimenté
  automatiquement par le dossier joueur ingéré par l’agent (`Dossier joueur`) ou par la
  première connexion Steam OpenID (`Connexion Steam OpenID`), sans création ni suppression
  manuelle par le staff. SteamID64 validé (17 chiffres, compte individuel dans la plage
  Valve), SteamID32 et URL de profil dérivés sans appel réseau, pseudo synchronisé avec le
  dossier joueur, source du compte, statut Actif / Suspendu / Désactivé (bloque l’espace
  joueur et l’envoi d’une récompense, pas la connexion au serveur de jeu) et notes
  internes facultatives. Recherche sur pseudo, SteamID64, SteamID32, notes et nom du dossier,
  filtres Tous / Actifs / Suspendus / Désactivés, statistiques (total, actifs, suspendus,
  désactivés, liés à un dossier), tri des actifs en tête puis par mise à jour, affichage
  progressif par blocs de 30.
- API `/api/steam-accounts` : `GET` (`steam-accounts.view`) renvoie `{ accounts, stats }`
  avec `q` (100 caractères max, insensible à la casse et aux accents) et `scope` (`all`,
  `active`, `suspended`, `disabled`, insensible à la casse). `POST` et `DELETE` ne sont
  plus exposés (404) ; `PATCH /:id` (`steam-accounts.manage`) modifie uniquement `status`
  (Actif/Suspendu/Désactivé, insensible à la casse) et `notes` (1000 caractères max, vide
  ou `null` = aucune note) ; pseudo, SteamID64 et tout champ supplémentaire sont refusés
  en 400. Paramètres de requête répétés ou non textuels refusés en 400. Provisionnement
  automatique sans plafond : `findOrProvisionForPlayerLogin` à la connexion Steam OpenID
  et `syncFromPlayerDossiers` à l’ingestion des joueurs par l’agent (`createMany` avec
  `skipDuplicates`, mises à jour ciblées des pseudos changés, statut et notes jamais
  écrasés).
- Identité : `parseSteamAccountId` dans `packages/shared/src/steam-accounts.ts` valide la
  plage `76561197960265728`–`76561202255233023`, dérive le SteamID32 et l’URL publique
  `https://steamcommunity.com/profiles/<SteamID64>` sans appel réseau pour le registre.
  Depuis l’ajout de l’espace joueur Steam OpenID (ci-dessous), le registre est la
  référence de la connexion : Actif autorise l’espace joueur, Suspendu ou Désactivé
  bloque la connexion à l’espace joueur et révoque les sessions actives. Ce statut ne
  bloque pas la connexion au serveur de jeu (les sanctions restent l’action en jeu) :
  il bloque uniquement l’espace joueur (pour les joueurs qui l’ont déjà ouvert ou qui
  tentent de s’y connecter) et l’envoi d’une récompense (`STEAM_ACCOUNT_INACTIVE`),
  refusée pour tout compte non actif.
- Modification partielle idempotente sans audit si rien ne change ; audit
  `steam-account.updated` uniquement (champs modifiés et instantanés avant/après
  complets, `targetType` `steam-account`). Les métadonnées d’audit utilisent le SteamID32,
  jamais le SteamID64 complet.
- Permissions `steam-accounts.view` (ADMIN, MODERATOR, SUPPORT) et
  `steam-accounts.manage` (ADMIN, MODERATOR ; OWNER conserve le joker `*`) ; DEVELOPER
  n’a aucune permission comptes Steam. Migration `20261216030000_steam_accounts`
  (table `SteamAccount`, enum `SteamAccountStatus`, permissions des rôles existants).
- Page `/modules/steam-accounts` (`SteamAccountCard` et `SteamAccountFormModal`
  séparés) : accès refusé sans `steam-accounts.view`, lecture seule sans
  `steam-accounts.manage`, modale d’édition seule (SteamID64 et pseudo en lecture seule,
  statut et notes modifiables), source du compte affichée, aucun bouton de création ni de
  suppression, notes longues repliables, lien vers le dossier joueur et le profil Steam,
  actualisation silencieuse toutes les 30 s, badge « résultat(s) sur total » distinct du
  compteur simple, boutons désactivés pendant une action, recherche initiale lue depuis
  `?q=` pour les liens entrants.
- Dossier joueur `/players/[id]` : encart « Compte Steam » relié au registre (pseudo,
  badge Actif / Suspendu / Désactivé ou Non inscrit, et lien « Ouvrir dans le registre
  Steam » vers `/modules/steam-accounts?q=<SteamID64>` qui préremplit la recherche).
  `GET /api/players/:id` n’ajoute le résumé `steamAccount` (`id`, `steamId`,
  `displayName`, `status`, sans notes internes) que si l’acteur possède
  `steam-accounts.view` ; sans cette permission, le dossier affiche un message dédié et
  ne divulgue ni statut ni lien. `?q=` reste la source de vérité de la recherche du
  registre (navigation, précédent/suivant, saisie synchronisée dans l’URL).
- Espace joueur Steam OpenID : migration `20261216050000_player_auth` (table
  `PlayerAuthSession`, colonne `SteamAccount.lastLoginAt`). `GET
  /api/player-auth/steam/login` redirige vers Steam OpenID 2.0 (`checkid_setup`, état
  signé HMAC lié à un cookie `rc_psteam` httpOnly, `returnTo` interne normalisé) ; `GET
  /api/player-auth/steam/callback` vérifie l’état, l’`op_endpoint`, l’identité Steam
  `https://steamcommunity.com/openid/id/<SteamID64>`, les champs signés et `return_to`,
  puis confirme l’assertion par `check_authentication` serveur à serveur. Un compte
  inconnu est provisionné dans `SteamAccount` (statut Actif, source « Connexion Steam
  OpenID », pseudo du dossier joueur ou « Joueur Steam <SteamID32> », transaction
  sérialisable, sans plafond de connexion) ; un compte existant réutilise son statut et
  ses notes internes, et son pseudo suit le dossier joueur s’il existe.
  `GET /api/player-auth/me` renvoie uniquement le
  compte, le dossier de jeu (pseudo, temps de jeu, présences), les sanctions (sans
  preuve, IP, risque ni auteur) et les appels du joueur connecté (sans identité du
  relecteur ni données d’un autre joueur). `POST /api/player-auth/logout` révoque la
  session. Session dédiée en cookie `rc_ps` httpOnly/SameSite=Lax limité à
  `/api/player-auth`, jeton opaque haché SHA-256 en base ; le statut du registre est
  contrôlé à la connexion et à chaque requête. Suspendu ou Désactivé bloque l’accès à
  l’espace joueur avec un retour explicite (`steam_error=account_suspended|account_disabled`) et sans session ;
  un changement de statut non Actif révoque les sessions joueur actives. Audits
  `player.login` (avec `provisioned`), `player.login.blocked`, `player.login.failed` et
  `player.logout` sans SteamID64 complet. Page statique `/compte` : bouton « Se connecter
  avec Steam », messages d’erreur dédiés, compte, dossier de jeu, statistiques, sanctions
  et appels ; liens « Espace joueur » dans l’en-tête/pied public, le portail et la page de
  connexion staff. `STEAM_OPENID_ENDPOINT` ne peut surcharger l’endpoint que hors
  production. Le provisionnement reste porté par `SteamAccountsService` (transaction
  sérialisable partagée, sans plafond) et la purge de rétention supprime aussi les sessions
  joueur expirées ou révoquées. La transaction de connexion met à jour
  `SteamAccount.lastLoginAt` avant d’insérer `PlayerAuthSession` : l’ordre inverse
  provoquait un interblocage (P2034) quand deux connexions simultanées du même compte
  arrivaient ensemble. Vérification dédiée `scripts/audit-player-auth.mjs`
  (36 contrôles, faux fournisseur OpenID local et API de test).

### Ajustement — Comptes Steam alimentés automatiquement (16 décembre 2026)

- Création et suppression manuelles retirées : `POST /api/steam-accounts` et
  `DELETE /api/steam-accounts/:id` supprimés (contrôleur, service, DTO, UI) et refusés en
  404 ; le staff consulte les comptes et modifie seulement statut et notes via
  `PATCH /api/steam-accounts/:id`. Pseudo et SteamID64 immuables.
- Alimentation automatique : compte créé par le dossier joueur lors de l’ingestion agent
  (`AgentService.ingestPlayers` → `SteamAccountsService.syncFromPlayerDossiers`) ou par la
  première connexion Steam OpenID (`findOrProvisionForPlayerLogin`). Synchronisation des
  pseudos sans écraser statut ni notes ; aucun compte supprimé par le staff.
- Vérifications : `scripts/audit-steam-accounts.mjs` réécrit (**48/48**),
  `scripts/audit-modules.mjs` adapté (**472/472**, dont **26** contrôles Comptes joueurs
  Steam avec le parcours agent → dossier joueur → compte Steam et la resynchronisation
  d’un joueur renommé : pseudo mis à jour, statut Suspendu et notes conservés),
  `scripts/audit-player-auth.mjs` adapté (**36/36** sur 5 exécutions consécutives),
  `npm test` 26/26, typecheck 0 erreur, build API et export statique web réussis,
  nettoyage des données de test.

### Tests phase 8 — Portail joueur, Récompenses, Appels, Rapports, Thèmes, Widgets, Marketplace, Journal de bord, Sondages internes, Événements RP, Base de connaissances, Recrutements, Planning staff, Objectifs d’équipe, Comptes joueurs Steam et Espace joueur Steam OpenID (16 décembre 2026)

| Test | Résultat |
| --- | --- |
| `npm test` (catalogue 42 modules, portail, récompenses, appels, rapports, thèmes, widgets, marketplace, journal de bord, sondages, événements, base de connaissances, recrutements, planning staff, objectifs d’équipe, comptes joueurs Steam, transitions et échéances des objectifs, espace joueur Steam OpenID) | ✅ 26/26 |
| `npm run typecheck` (shared, API, web) | ✅ 0 erreur |
| `npm run build -w @redcore/api` | ✅ succès |
| Export statique `NEXT_STATIC_EXPORT=1 npm run build -w @redcore/web` | ✅ 68 pages statiques générées, 66 fichiers HTML, `/portal`, `/modules/portal`, `/modules/steam-accounts`, `/compte`, `/modules/rewards`, `/modules/appeals`, `/modules/reports`, `/modules/themes`, `/modules/widgets`, `/modules/marketplace`, `/modules/handover`, `/modules/polls`, `/modules/events`, `/modules/knowledge`, `/modules/recruitment`, `/modules/planning` et `/modules/goals` présents |
| Migrations locales `20261215150000_portal_player`, `20261215160000_portal_role_permissions`, `20261215170000_rewards`, `20261215180000_sanction_appeals`, `20261215190000_reports`, `20261215200000_themes`, `20261215210000_widgets`, `20261215220000_marketplace`, `20261215230000_handover`, `20261215234500_polls`, `20261215235500_events`, `20261215235900_knowledge`, `20261216000000_recruitment`, `20261216010000_planning`, `20261216020000_goals`, `20261216030000_steam_accounts`, `20261216040000_reward_items`, `20261216050000_player_auth` | ✅ appliquées sur MariaDB `127.0.0.1:3307` (59 tables, 27 migrations) |
| Audit local `scripts/audit-modules.mjs` | ✅ 472/472 contrôles, dont 11 pour le portail, 29 pour les récompenses, 11 pour les appels, 12 pour les rapports, 12 pour les thèmes, 18 pour les widgets, 14 pour le marketplace, 18 pour le journal de bord, 29 pour les sondages internes, 27 pour les événements RP, 26 pour la base de connaissances, 25 pour les recrutements, 26 pour le planning staff, 30 pour les objectifs d’équipe et 26 pour les comptes joueurs Steam / l’espace joueur |
| Vérification dédiée Espace joueur Steam OpenID (36 contrôles, `scripts/audit-player-auth.mjs`, faux fournisseur OpenID local et API de test) | ✅ 401 sans session, redirection OpenID (`checkid_setup`, état signé, cookie `rc_psteam`), rejet sans cookie d’état ou état différent, callback valide et session `rc_ps` httpOnly/SameSite/Lax, provisionnement du compte inconnu dans `SteamAccount`, session hachée SHA-256, `/me` limité au compte/dossier/sanctions/appels du joueur, registre staff avec `lastLoginAt`, notes internes/preuves/identités staff/autres joueurs masquées, cloisonnement cookies staff/joueur, cookie falsifié rejeté, déconnexion et révocation, `returnTo` externe ignoré, compte issu du dossier joueur (pseudo synchronisé, statut et notes conservés), Suspendu → session révoquée et connexion bloquée (`account_suspended`), Désactivé → bloqué (`account_disabled`), audits sans SteamID64 complet, assertion falsifiée/`is_valid:false` rejetées, Steam indisponible (`steam_unavailable`), annulation (`cancelled`), deux premières connexions concurrentes (un seul compte, deux sessions), session expirée refusée, suppression du compte en cascade, au-delà de 500 comptes existants la connexion d’un nouveau compte est acceptée (aucun plafond, 501e compte Actif créé et session ouverte), 5 exécutions consécutives 36/36 après correction de l’interblocage des connexions simultanées et suppression du plafond de connexion |
| Vérification directe API Comptes joueurs Steam après liaison (`scripts/audit-steam-accounts.mjs`) | ✅ 48/48 contrôles : compte Steam et statut Actif/Suspendu exposés sur le dossier joueur, masquage sans `steam-accounts.view`, compte conservé (aucune suppression staff) |
| Vérification navigateur réelle de l’espace joueur Steam OpenID (Chrome headless, 11 contrôles sur l’export statique et faux fournisseur OpenID local) | ✅ page non connectée sans donnée, clic sur « Se connecter avec Steam », retour sur `/compte` avec cookie `rc_ps` httpOnly/SameSite=Lax/chemin `/api/player-auth`, compte Actif, dossier de jeu, statistiques, sanctions et appels, notes internes/preuves/identité staff/autre joueur masqués, session conservée au rechargement, Suspendu en session → accès bloqué et cookie effacé, reconnexion Suspendu → `account_suspended` sans session, Désactivé → `account_disabled` sans session, réactivation puis déconnexion avec session révoquée, aucune erreur JavaScript |
| Vérification navigateur réelle du lien dossier joueur ↔ registre après refactorisation (Chrome headless via Next dev, 7 contrôles) | ✅ encart Compte Steam (pseudo, badge Actif puis Suspendu), lien vers `/modules/steam-accounts?q=<SteamID64>`, recherche préremplie et filtrée sur le seul compte, retour au registre sans `?q=` réinitialisant la recherche, badge Non inscrit et message dédié sans compte, note interne masquée, aucune erreur JavaScript |
| `GET /api/portal` sans session | ✅ 200 ; `GET /api/portal/posts` sans session → 401 |
| `PATCH /api/portal/posts/:id` avec `title`/`content`/`excerpt`/`status`/`pinned` à `null` | ✅ 400 |
| Serveur `PRODUCTION` + agent simulé | ✅ heartbeat `metrics.players=7` sans snapshot → portail `ONLINE`, 7 joueurs, stats cohérentes, aucun champ sensible ; serveur `TEST` masqué |
| Rôles système existants après migration | ✅ ADMIN `portal.view` + `portal.manage`, MODERATOR et SUPPORT `portal.view` |
| Vérification directe API Récompenses (35 contrôles) | ✅ 401 sans session, CRUD prime, PATCH `null` → 400, montants booléen/chaîne/décimal → 400, commandes `GIVE_MONEY`/`LUA`/`CONSOLE` refusées par `/servers/:id/commands` (400) et `KICK` acceptée (202), refus joueur hors ligne → 400, attribution `PENDING`, commande `give_money` payload conforme, `DONE` → `COMPLETED`, `FAILED` → `FAILED` avec erreur, suppression → historique conservé (`rewardId` nul) |
| Rôles système existants après migration Récompenses | ✅ ADMIN `rewards.view` + `rewards.manage`, MODERATOR `rewards.view` |
| Commandes Lua `give_money`, `give_item`, `give_vehicle` | ❌ non exécutées dans un serveur GMod/DarkRP réel (addon 0.2.2) |
| Vérification directe API Appels de sanctions (53 contrôles) | ✅ dépôt public 201 générique sans SteamID ni message, SteamID/message trop court/espaces → 400, 401 sans session (lecture et décision), appel lié à la sanction active, décisions invalides (`PENDING`, note nulle, `revokeSanction: "oui"` ou `null`) → 400, acceptation → sanction levée avec motif, rejeu → 409, refus → sanction conservée active, filtre invalide → 400, pagination (`page`/`pageSize` validés), décision concurrente → un 200 et un 409 cohérents avec la sanction, SUPPORT lit les appels sans détails de sanction et reçoit 403 sur les décisions et les sanctions |
| Rôles système existants après migration Appels | ✅ ADMIN et MODERATOR `appeals.view` + `appeals.manage`, SUPPORT `appeals.view` (sans détail de sanction ni décision) |
| Vérification directe API Rapports personnalisés (55 contrôles) | ✅ 401 sans session (liste et export), validations 400 (nom, type, regroupement incompatible, période 0/366/décimale, limite 4/101/texte, `null`), création/lecture/modification/suppression, audit `report.created` avec nom et `report.updated` avec instantané avant/après, changement de type avec regroupement par défaut, PATCH invalide sans effet, exécution sur données réelles (ticket `Ouvert`, actions d'audit ; structure du rapport sessions vérifiée, table locale vide), total et bornes cohérents, export CSV (entêtes, nom de fichier, lignes, `text/csv`), 404 sur rapport inexistant, MODERATOR limité aux rapports de son périmètre et 403 en écriture et sur `STAFF_ACTIVITY`/`SESSIONS` |
| Rôles système existants après migration Rapports | ✅ ADMIN `reports.view` + `reports.manage`, MODERATOR `reports.view` |
| Vérification directe API Thèmes personnalisés (36 contrôles) | ✅ lecture publique résolue (canaux RGB), 401 sans session, 400 sur preset absent/inconnu/`null`, couleur absente/`null`/texte/courte/non hex/nombre, couleurs trop claires (`#ffff00`, `#ffffff`, `#aaaaaa`), preset océan et priorité du preset sur une couleur fournie, couleur personnalisée `#226688` et variantes dérivées (contrastes vérifiés), marque publique synchronisée sans perdre son nom, enregistrement de la marque conservant le thème, audit avant/après, ADMIN sans `themes.manage` → 403 sur thème et marque, retour au thème par défaut |
| Rôles système existants après migration Thèmes | ✅ ADMIN `themes.view` uniquement ; `themes.manage` portée par le joker OWNER |
| Vérification directe API Widgets (42 contrôles) | ✅ catalogue complet et sans donnée sensible, 401 sans session (lecture/écriture), 400 sur 13 cas invalides (corps vide, `null`, texte, objet, clé inconnue, casse, doublons exacts/espaces, entrées non texte, plus de 12 widgets, champ supplémentaire), normalisation des espaces, ordre personnalisé relu, audit `widgets.updated` avant/après et historique, tableau vide accepté, tous les widgets acceptés, isolation entre comptes (ADMIN ≠ propriétaire), admin temporaire autorisé, rôle personnalisé `widgets.view` seul → lecture 200 et écriture 403, rôle sans permission → 403 lecture/écriture, composition initiale restaurée |
| Rôles système existants après migration Widgets | ✅ ADMIN, MODERATOR, DEVELOPER et SUPPORT : `widgets.view` + `widgets.manage` |
| Vérification directe API Marketplace (47 contrôles) | ✅ catalogue de 34 modules uniques sans donnée sensible, statistiques et groupes cohérents, module `marketplace` présent, 401 sans session (lecture/écriture), 404 module inconnu et clé en majuscules, 400 sur `enabled` chaîne/`null`/nombre/absent et champ supplémentaire, désactivation/réactivation d’`analytics` avec état persisté, statistiques mises à jour, changement récent, audit `module.toggled` (source `marketplace`, avant/après) et toggle idempotent sans double audit, rôle personnalisé `marketplace.view` seul → lecture 200 avec accessibilité filtrée et écriture 403, rôle sans permission → 403 lecture/écriture, rôle `marketplace.view` + `marketplace.manage` → activation/désactivation 200, état final 34 modules actifs |
| Rôles système existants après migration Marketplace | ✅ ADMIN `marketplace.view` + `marketplace.manage`, MODERATOR, DEVELOPER et SUPPORT `marketplace.view` |
| Vérification directe API Journal de bord (55 contrôles) | ✅ 401 sans session (lecture/écriture), 400 sur titre/contenu/catégorie/`pinned` texte/champ supplémentaire/serveur inconnu, recherche > 100 caractères, filtre serveur > 64, paramètres de requête répétés → 400 et paramètre imbriqué sans erreur serveur, création de notes avec et sans serveur (instantané du nom), tri des épinglées, recherche et filtres catégorie (insensible à la casse)/serveur, statistiques et serveurs proposés, épinglage sans mettre à jour `editedAt`, audit `handover.note.updated` avant/après avec contenu, PATCH identique sans nouvel audit, PATCH `null`/`pinned` texte/champ supplémentaire/serveur inconnu → 400, modification serveur/catégorie/contenu auditée avec instantanés avant/après, suppression et second DELETE → 404, note absente et audit `handover.note.deleted`, rôle `handover.view` seul → lecture 200, serveurs masqués et écriture 403, rôle `handover.view` + `handover.manage` → création/modification/suppression 200/201 avec auteur affiché par nom et rattachement serveur 403 sans `servers.view`, rôle sans permission → 403, état final sans note de vérification |
| Rôles système existants après migration Journal de bord | ✅ ADMIN et MODERATOR `handover.view` + `handover.manage`, SUPPORT `handover.view` |
| Vérification directe API Sondages internes (88 contrôles) | ✅ 401 sans session (lecture, création, vote, suppression), 400 sur question trop courte/longue/non textuelle, option unique/vide/trop longue/non textuelle/neuf options/options non tableau/doublons insensibles à la casse, description trop longue/non textuelle, date invalide/passée/non textuelle, champ supplémentaire et options non modifiables, création de trois sondages (options ordonnées, date de clôture, clôture proche), statistiques et tri ouverts avant fermés, modification identique idempotente sans audit, rôles personnalisés (gestion, vote, lecture seule, sans permission) avec 403 attendus, vote valide 200, double vote 409 `ALREADY_VOTED`, option inconnue ou d’un autre sondage 400, vote sur sondage inexistant 404, résultats 100 %, 50/50 puis arrondis 33.3/66.7/0 avec trois votants, expiration automatique par date sans changer le statut stocké puis 409 `POLL_CLOSED`, modification d’un sondage expiré sans renvoyer sa date → 200 et toujours fermé, réouverture avec date passée explicite → 400 `INVALID_CLOSES_AT`, réouverture explicite `status: OPEN` seule → 200 avec date passée effacée et audit `poll.updated` (`closesAt`) correspondant, clôture manuelle, vote refusé après clôture, audits `poll.created`, `poll.updated` avant/après, `poll.voted` (une entrée par vote) et `poll.deleted` (compteurs), suppression, absence, second DELETE 404, état final sans sondage de vérification |
| Rôles système existants après migration Sondages | ✅ ADMIN et MODERATOR `polls.view` + `polls.vote` + `polls.manage`, DEVELOPER et SUPPORT `polls.view` + `polls.vote` |
| Vérification directe API Événements RP (118 contrôles) | ✅ 401 sans session (lecture, création, modification, suppression), 400 sur titre/description/catégorie/dates/capacité/lieu/serveur inconnu/champ supplémentaire/options non textuelles, dates calendaires impossibles (`2027-02-30`), sans fuseau, seules ou avec décalage invalide refusées, décalage valide `+02:00` normalisé en UTC, capacité texte/zéro/501/décimale/booléenne refusée, création de quatre événements (libellés, lieu trimé, capacité, serveur et instantané, sans serveur/lieu/capacité), filtres `upcoming`/`archived`/serveur, statistiques globales et tri actifs avant archivés, filtre `scope` insensible à la casse, filtres invalides/répétés/trop longs refusés, paramètre imbriqué sans erreur serveur, rôles personnalisés (gestion avec `servers.view`, gestion sans `servers.view` → serveurs masqués et rattachement 403, lecture seule 403 en écriture, sans permission 403), modification identique idempotente, 18 validations 400 en modification, renommage serveur → instantané `serverName` actualisé et audité, modification partielle d’un événement commencé avec dates conservées, date de début inchangée déjà passée acceptée, nouvelle date de début passée refusée, prolongation de fin acceptée, événement terminé non replanifiable/remis en cours sans prolongation (400 `EVENT_ENDED`), replanification acceptée avec fin future, modification complète avec lieu effacé/capacité et serveur retirés, audits `event.created`, `event.updated` avant/après complets et `event.deleted`, 404 sur événement inexistant et seconde suppression, état final sans événement de vérification |
| Rôles système existants après migration Événements RP | ✅ ADMIN et MODERATOR `events.view` + `events.manage`, DEVELOPER et SUPPORT `events.view` |
| Vérification directe API Base de connaissances (93 contrôles) | ✅ 401 sans session (lecture, création, modification, suppression), 14 créations invalides 400 (titre/contenu bornes et types, catégorie, statut, `pinned` texte/`null`, champ supplémentaire, corps vide), 14 modifications invalides 400 (`null`, types, bornes, catégorie/statut, champ supplémentaire, auteur non modifiable), rôles personnalisés (gestion, lecture seule 403 en écriture, sans permission 403), brouillons masqués aux lecteurs (liste, recherche, filtre `status=DRAFT` → 403 `KNOWLEDGE_DRAFT_FORBIDDEN`, statistiques limitées aux articles visibles), création A/B/C (espaces retirés, catégorie/statut insensibles à la casse, brouillon par défaut, publié + épinglé, archivé), tri épinglé en tête, filtres statut/catégorie/recherche et filtres combinés, filtres invalides/répétés/trop longs refusés, paramètre imbriqué sans erreur serveur, modification complète avec audit avant/après, modification identique idempotente sans audit, modification partielle `pinned`, passage brouillon puis archivé avec visibilité lecteur associée, 404 article inexistant, suppression et audit `knowledge.article.deleted`, seconde suppression 404, état final sans article et statistiques à zéro |
| Rôles système existants après migration Base de connaissances | ✅ ADMIN et MODERATOR `knowledge.view` + `knowledge.manage`, DEVELOPER et SUPPORT `knowledge.view` |
| Vérification directe API Recrutements (95 contrôles) | ✅ 401 sans session (lecture, création, modification, suppression), 20 créations invalides 400 (nom/poste/contact/motivation bornes et types, note interne trop longue/non textuelle, statut invalide/non textuel/`ACCEPTED`/`NEW` refusé à la création, champ supplémentaire, corps vide), 19 modifications invalides 400 (`null`, types, bornes, note trop longue, statut, champ supplémentaire, auteur non modifiable), rôles personnalisés (gestion, lecture seule 403 en écriture, sans permission 403), création A/B/C (espaces retirés, statut Nouvelle par défaut, note vide normalisée à `null`, aucun e-mail de compte exposé), passage en Accepté/Refusé insensible à la casse par modification, statistiques globales, filtres statut/recherche nom, poste, contact et filtres combinés, filtres invalides/répétés/trop longs refusés, paramètre imbriqué sans erreur serveur, modification complète avec audit avant/après, modification identique idempotente sans audit, modification partielle du statut seul, effacement de note interne audité, 404 candidature inexistante, suppression et audit `recruitment.candidate.deleted`, seconde suppression 404, état final sans candidature et statistiques à zéro |
| Rôles système existants après migration Recrutements | ✅ ADMIN et MODERATOR `recruitment.view` + `recruitment.manage`, SUPPORT `recruitment.view`, DEVELOPER aucune permission recrutement |
| Vérification directe API Planning staff (126 contrôles) | ✅ 401 sans session (lecture, création, modification, suppression), 24 créations invalides 400 (corps vide, intitulé/membre bornes et types, dates absentes/invalides/sans fuseau/calendaire impossible/début passé, fin avant ou égale au début, notes trop longues/non textuelles, champ supplémentaire, `status` fourni ou nul refusé), validations de requête (scope invalide, `q` trop long, paramètres répétés refusés, paramètre imbriqué ignoré sans erreur serveur, scope insensible à la casse), rôles personnalisés (gestion création/modification/suppression 200/201, lecture seule lecture 200 et écriture 403, sans permission 403), création A/B/C (espaces retirés, notes vides normalisées à `null`, statut À venir, auteur affiché par nom, aucun e-mail de compte exposé), tri par début croissant et statistiques globales, recherche par titre et par membre insensible à la casse et aux accents, filtres À venir / En cours / Passés, audit `planning.shift.created` complet, modification complète avec audit avant/après des cinq champs, modification identique sans nouvel audit, notes blanches normalisées à `null` et effacement audité, 17 modifications invalides 400 sans effet, 404 modification/suppression inexistante, passage automatique À venir → En cours → Passé (début et fin réels attendus), modification du titre d’un créneau passé sans renvoyer ses dates, nouveau début passé refusé, suppression et audit `planning.shift.deleted`, absence, seconde suppression 404, état final sans créneau et statistiques à zéro |
| Rôles système existants après migration Planning staff | ✅ ADMIN et MODERATOR `planning.view` + `planning.manage`, SUPPORT `planning.view`, DEVELOPER aucune permission planning |
| Vérification directe API Objectifs d’équipe (154 contrôles) | ✅ 401 sans session (lecture, création, modification, suppression), 26 créations invalides 400 (corps vide, intitulé/responsable bornes et types, description trop longue/non textuelle, dates invalides/impossible/passée/vide/non textuelle, progression négative/supérieure à 100/décimale/texte/`null`/booléenne/100, champ supplémentaire, `status` fourni `DONE` ou `ACTIVE`), validations de requête (scope invalide, `q` trop long, paramètres répétés refusés, paramètre imbriqué ignoré sans erreur serveur, scope insensible à la casse), rôles personnalisés (gestion création/modification/suppression 200/201, lecture seule lecture 200 et écriture 403, sans permission 403), état initial vide et statistiques à zéro, création A/B/C (espaces retirés, description blanche normalisée à `null`, échéance facultative, statut En cours et libellé, progression 0 par défaut ou saisie, auteur par nom), tri par échéance croissante puis sans échéance, statistiques globales et moyenne arrondie, recherches titre/responsable/description insensibles à la casse et aux accents, filtres En cours / Atteints / Abandonnés, audits `goal.created` complets, échéance d’A repassée en base via Prisma : tri en retard puis modification avec la même échéance passée acceptée 200 et conservée, objectif A inchangé après refus 403, effacement de description audité, conflit progression 100 sur En cours 400, passage à Atteint fixant 100 avec audit statut + progression, progression 90 refusée sur Atteint, réouverture sans baisse refusée 400, réouverture à 80 auditée, annulation conservant la progression, passage Abandonné → Atteint fixant 100, retour En cours à 60 puis abandon, modification complète de A avec audit avant/après des cinq champs, modification identique de B sans nouvel audit, 21 modifications invalides 400 sans effet, statistiques et filtres finaux, 404 modification/suppression inexistante, suppression de B avec audit `goal.deleted`, absence, seconde suppression 404, suppression de A et C, état final sans objectif et statistiques à zéro, plafond de 200 objectifs atteint via 200 objectifs créés en base puis création supplémentaire refusée en 400 `GOALS_LIMIT` avec statistiques à 200 et retour à zéro après suppression |
| Rôles système existants après migration Objectifs d’équipe | ✅ ADMIN et MODERATOR `goals.view` + `goals.manage`, SUPPORT `goals.view`, DEVELOPER aucune permission goals |
| Vérification directe API Comptes joueurs Steam (48 contrôles, `scripts/audit-steam-accounts.mjs`) | ✅ 401 sans session (lecture, modification), OpenAPI sans POST ni DELETE, 400 sur scope invalide, recherche trop longue et paramètres répétés, comptes de test issus du dossier joueur ou de la connexion Steam avec identifiants dérivés, recherche par pseudo sans accents, SteamID32 et nom du dossier, filtres Actifs/Suspendus/Désactivés, tri actifs puis suspendus puis désactivés, modification statut/notes normalisée, audit `steam-account.updated` avec instantanés avant/après et SteamID32 seulement, modification identique et PATCH vide sans nouvel audit, notes effacées (`null`), 7 modifications invalides 400 (pseudo, SteamID64, statut, notes, champ supplémentaire), 404 sur compte inexistant, création et suppression manuelles refusées (404) sans effet en base, dossier joueur exposant le compte Steam sans notes internes, statut Suspendu reflété sur le dossier, masquage sans `steam-accounts.view`, rôles personnalisés view seule (lecture 200, modification 403), manage seule (lecture 403, modification 200) et sans permission (403), puis nettoyage |
| Rôles système existants après migration Comptes joueurs Steam | ✅ ADMIN et MODERATOR `steam-accounts.view` + `steam-accounts.manage`, SUPPORT `steam-accounts.view`, DEVELOPER aucune permission comptes Steam ; rôles personnalisés view seule (lecture 200, modification 403), manage seule (lecture 403, modification 200), sans permission (403) |
| UI dans un navigateur réel | ✅ espace joueur `/compte` (connexion Steam OpenID, statuts Suspendu/Désactivé, déconnexion), registre Comptes joueurs Steam et dossier joueur vérifiés dans Chrome réel ; build non déployé en production |
| Déploiement production | ❌ non déployé (migrations, addon 0.2.2 et permissions s'appliqueront au déploiement) |

### Restant

Discord est livré et validé en production pour `PING`, OAuth et `/redcore serveur`.
Les quatre sous-commandes et le refus sans permission ont été validés localement par
interactions Ed25519 signées le 14 novembre 2026 ; il reste à les exécuter dans le
client Discord réel avec un second compte non staff. Voir `docs/DISCORD.md`.

---

## Règles de livraison

1. Une fonctionnalité n'est déclarée `live` que si son backend et son UI fonctionnent.
2. Un bouton sans backend est désactivé avec un message explicite.
3. Aucune donnée de démonstration n'est affichée sans le préfixe `[DEMO]`.
4. Toute nouvelle phase commence par ce tableau : terminé, testé, dépendances, restant.
