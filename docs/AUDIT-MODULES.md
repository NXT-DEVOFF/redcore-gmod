# Audit des modules REDCORE — 13 novembre 2026, mise à jour du 16 décembre 2026

## Périmètre exécuté

- API NestJS locale authentifiée avec le compte propriétaire du seed.
- Base MariaDB locale portable sur `127.0.0.1:3307`, migrations phase 7, Discord, portail (`20261215150000_portal_player`, `20261215160000_portal_role_permissions`), récompenses (`20261215170000_rewards`), appels de sanctions (`20261215180000_sanction_appeals`), rapports personnalisés (`20261215190000_reports`), thèmes personnalisés (`20261215200000_themes`), widgets du tableau de bord (`20261215210000_widgets`), marketplace de modules (`20261215220000_marketplace`), journal de bord (`20261215230000_handover`), sondages internes (`20261215234500_polls`), événements RP (`20261215235500_events`), base de connaissances (`20261215235900_knowledge`), recrutements (`20261216000000_recruitment`), planning staff (`20261216010000_planning`), objectifs d’équipe (`20261216020000_goals`), comptes joueurs Steam (`20261216030000_steam_accounts`) et récompenses en objets/véhicules (`20261216040000_reward_items`) appliquées.
- Agent Garry's Mod simulé par HTTP avec un jeton réel créé par l'API.
- Export statique local régénéré et pages du catalogue vérifiées.
- Aucun test d'écriture n'a été exécuté sur la base de production.

## Résultats globaux

| Contrôle | Résultat |
| --- | --- |
| Contrôles fonctionnels automatisés | **476/476** |
| Pages du catalogue dans l'export local | **42/42** |
| `npm run typecheck` | **0 erreur** |
| `npm test` | **25/25** |
| Build Next.js + export statique | **succès, 67 pages statiques (65 fichiers HTML)** |
| Syntaxe Lua 5.1 des fichiers addon | **9/9** (parseur `luaparse`, sans exécution GMod) |
| Parcours navigateur authentifié local | **login, console, paramètres, intégrations et Discord chargés** |
| API locale | health 200, base `up` |
| Routes protégées sans session | 401 |
| Documentation OpenAPI publique `/api/openapi.json` | 200 |

Le script reproductible est dans `scripts/audit-modules.mjs`. Il cible uniquement
`http://127.0.0.1:4000` et nécessite la base et l'API locales. Avant de le lancer
sur une base neuve, appliquez les migrations :
`npm run db:deploy -w @redcore/api`. Sans la migration Discord, `/discord/status`
renvoie `PRISMA_P2021` et la recette échoue à 155/156.

## Ce qui est validé dans le périmètre local

Lorsque indiqué « agent simulé », la commande a réellement été créée, livrée par
l'API à l'agent de test, puis son résultat a été remonté ; le code Lua n'a pas été
exécuté dans Garry's Mod.

| Module | Tests effectués | Verdict |
| --- | --- | --- |
| Auth | login, session, sessions actives, refus 401 sans session | 100 % local |
| Dashboard | lecture, agents en ligne, données agent | 100 % local |
| Serveurs | création, lecture, modification, jeton agent, heartbeat, suppression | 100 % local — Pterodactyl validé séparément en production |
| Portail joueur | portail public sans session, lecture des posts en 401 sans session, création brouillon, refus des champs nuls en 400, brouillon absent du public, publication, actualité visible, suppression, serveur TEST masqué | 100 % local — serveur GMod réel et navigateur non testés |
| Joueurs | lecture, positions, commande KICK livrée à l'agent simulé | 100 % local |
| Player Monitor | joueurs et positions live | 100 % local |
| Carte Live | positions, pistes, filtres métier/recherche, plan technique dérivé | 100 % local |
| Heatmap | échantillons de positions réellement persistés | 100 % local |
| Staff | lecture, création/modification/suppression rôle et utilisateur | 100 % local |
| Sanctions | création WARN, envoi agent, révocation | 100 % local — action GMod réelle non testée |
| Tickets | ticket web, ticket `/report` agent, message, changement de statut | 100 % local |
| Investigations | dossier, preuves, accès nominatifs, export PDF réel (`%PDF`) | 100 % local |
| Anticheat | règles, détection agent, lecture des détections | 100 % local — règle Lua réelle non testée |
| Économie | ingestion agent, résumé, classes de richesse, anomalies, correction contrôlée | 100 % local |
| Récompenses | création/modification/suppression de primes argent, objet et véhicule, validations 400 (classe absente, montant interdit), refus joueur hors ligne, refus de `GIVE_MONEY`/`GIVE_ITEM`/`GIVE_VEHICLE` par l'endpoint générique, attribution des trois types à un joueur connecté, commandes `GIVE_MONEY`/`GIVE_ITEM`/`GIVE_VEHICLE` livrées et accusées, statuts `COMPLETED` et statistiques par type, lecture sans session 401 | 100 % local — `addMoney` DarkRP réel, `Player:Give`, spawn de véhicule et navigateur non testés |
| Appels de sanctions | dépôt public sans session (réponse générique), refus SteamID/message, lecture staff 401 sans session, appel lié à la sanction active, décision invalide 400, acceptation avec levée de la sanction, refus sans levée | 100 % local — resynchronisation agent réelle et navigateur non testés |
| Rapports personnalisés | création, validations 400, modification, exécution sur données réelles, export CSV, 404, 401 sans session, permissions par indicateur (ADMIN vs MODERATOR) | 100 % local — navigateur non testé |
| Thèmes personnalisés | presets et couleur personnalisée, contrôle de contraste, lecture publique, 401 sans session, 400 sur entrées invalides, synchronisation avec la marque, audit avant/après, ADMIN sans `themes.manage` → 403 | 100 % local — navigateur non testé |
| Widgets du tableau de bord | composition personnelle (activation, ordre, masquage), 401 sans session, 400 sur entrées invalides, isolation entre comptes, audit avant/après, permissions `widgets.view`/`widgets.manage`, rendu réel du dashboard par widgets | 100 % local — navigateur non testé |
| Marketplace de modules | catalogue local des 42 modules, état d’activation (`ModuleState`), 401 sans session, 400/404 sur entrées invalides, activation/désactivation persistée et auditée, permissions `marketplace.view`/`marketplace.manage`, mode lecture seule | 100 % local — navigateur non testé |
| Journal de bord | notes CRUD, épinglage, recherche et filtres catégorie/serveur, validation stricte, audit avant/après, permissions `handover.view`/`handover.manage`, rôles personnalisés et mode lecture seule | 100 % local — navigateur non testé |
| Sondages internes | sondages à choix unique, vote unique par compte, clôture manuelle ou datée, expiration, validation stricte, audit avant/après, permissions `polls.view`/`polls.vote`/`polls.manage`, rôles personnalisés et mode lecture seule | 100 % local — navigateur non testé |
| Événements RP | agenda staff (période ISO avec fuseau, catégorie, statut, lieu, capacité, serveur optionnel), validation stricte des dates calendaires, filtres Actifs/Archivés/serveur, tri, audit avant/après, permissions `events.view`/`events.manage`, rôles personnalisés et mode lecture seule | 100 % local — navigateur non testé |
| Base de connaissances | articles internes (procédures, règlement, tutoriels, FAQ), brouillons masqués aux lecteurs sans `knowledge.manage`, publication/archivage, épinglage, recherche et filtres, statistiques de visibilité, audit avant/après, permissions `knowledge.view`/`knowledge.manage`, rôles personnalisés et mode lecture seule | 100 % local — navigateur non testé |
| Recrutements | suivi des candidatures staff (poste, contact, motivation, note interne), statut initial Nouvelle obligatoire, étapes jusqu’à Accepté/Refusé, recherche et filtres, statistiques, audit avant/après, permissions `recruitment.view`/`recruitment.manage`, rôles personnalisés et mode lecture seule | 100 % local — navigateur non testé |
| Planning staff | créneaux de garde (membre assigné, début/fin, notes), statut dérivé des horaires (À venir, En cours, Passé), recherche et filtres, statistiques, audit avant/après, permissions `planning.view`/`planning.manage`, rôles personnalisés et mode lecture seule | 100 % local — navigateur non testé |
| Objectifs d’équipe | objectifs internes (responsable, échéance facultative, progression 0–100, statut En cours/Atteint/Abandonné), recherche et filtres, statistiques, règles de cohérence progression/statut, audit avant/après, permissions `goals.view`/`goals.manage`, rôles personnalisés et mode lecture seule | 100 % local — navigateur non testé |
| Comptes joueurs Steam | registre alimenté automatiquement par le dossier joueur (agent) ou la connexion Steam OpenID, sans création ni suppression manuelle par le staff (SteamID64 validé, SteamID32 et URL dérivés, pseudo synchronisé avec le dossier joueur, source du compte, statut Actif/Suspendu/Désactivé et notes internes modifiables seuls, statut bloquant uniquement l’espace joueur et l’envoi d’une récompense, pas la connexion au serveur de jeu, encart réciproque sur le dossier joueur avec statut et lien vers le registre filtré), connexion Steam OpenID et espace joueur `/compte` (compte, dossier de jeu, sanctions, appels), recherche et filtres, statistiques, audit avant/après sans SteamID64 complet, permissions `steam-accounts.view`/`steam-accounts.manage`, rôles personnalisés et mode lecture seule | 100 % local — registre, dossier joueur et espace joueur `/compte` testés dans Chrome réel |
| DarkRP | CRUD métier, publication, génération Lua, commande agent, déploiement SUCCEEDED | 100 % local — application DarkRP réelle non testée |
| Addons | inventaire, conflits de versions/ateliers, exploration `FILES` par l'agent | 100 % local — sortie réelle GMod non testée |
| Studio Lua | création, analyse, modification d'extrait | 100 % local |
| Assistant IA | statut et erreur `503 AI_NOT_CONFIGURED` explicite | 100 % local — aucun appel réel sans clé |
| Console | commande console, livraison agent, résultat, historique | 100 % local — streaming Pterodactyl absent |
| Déploiements | création, approbation, exécution, succès simulé, rollback | 100 % local — Lua réel non exécuté |
| Analytics | agrégations quotidiennes, KPI, comparaison serveurs, export CSV | 100 % local |
| Automatisations | création, exécution manuelle, journal, suppression | 100 % local |
| Sauvegardes | création, empreinte SHA-256, restauration sélective, suppression | 100 % local |
| Journaux | lecture console et résumé | 100 % local |
| Audit | lecture du journal | 100 % local |
| Clés API | création LIVE/TEST, lecture, refus d'écriture en TEST, quota modifiable, révocation | 100 % local |
| OpenAPI | `/api/docs` et `/api/openapi.json` servis | 100 % local |
| Paramètres | lecture, activation/désactivation d'un module | 100 % local |
| Notifications | lecture, marquage tout lu | 100 % local |

## Modules partiels confirmés

Aucun. Discord a été validé en production le 13 novembre 2026 : application
réelle configurée, `PING` accepté par Discord, compte OAuth `pilon.666` lié et
commande de guilde `/redcore` exécutée avec réponse du bot. Le module est passé
`live`.

## Modules planifiés

Aucun. Analytics, Automatisations et Sauvegardes ont désormais leur API, leur
persistance et leur page dédiée.

## Intégrations externes non validées

| Dépendance | Résultat |
| --- | --- |
| Serveur Garry's Mod réel | non testé : aucun serveur/agent GMod fourni |
| Assistant IA | statut et erreur 503 explicite testés ; aucun appel réel faute de clé fournisseur |
| Pterodactyl | **validé en production** : clés `ptla`/`ptlc` acceptées, 8 serveurs listés, `/api/servers/:id/resources` renvoie l’état réel `running` avec CPU, RAM, disque, réseau et uptime |
| Webhook Discord | envoi non testé : aucun webhook fourni ; le refus explicite est vérifié |
| Application / bot Discord | **validé en production** : application `REDCORE`, `PING` accepté, OAuth `pilon.666` lié, commande `/redcore` enregistrée sur le serveur `1425146368623644794` et `/redcore serveur` exécutée avec réponse |
| Navigateur authentifié | parcours local testé et parcours production vérifié : login propriétaire, intégrations Discord/Pterodactyl, compte lié et catalogue chargés |

## Déploiement

Le build et les migrations `20261111150000_phase7_operations` et
`20261111170000_query_performance` ont été validés en local puis déployés en
production le 11 novembre 2026. La production `https://redcore.bl-host.site`
exécute le build phase 7 et les contrôles publics (santé API, pages, en-têtes)
passent. Le smoke authentifié du 11 novembre 2026 a réussi : login, API phase 7,
contrôle CSRF et souscription WebSocket validés. Le mot de passe propriétaire a
été réinitialisé et le nouveau secret est conservé dans un fichier 0600 sur le
serveur, à récupérer puis supprimer.

Le 12 novembre 2026, la migration `20261112090000_discord_application` a été
appliquée en production (9 migrations). Le build API + export statique a été
déployé. Le smoke authentifié du 12 novembre passe pour les routes Discord :
`/discord/status` et `/discord/integration` répondent 200 avec le compte OWNER,
`/discord/integration` sans session répond 401, le callback OAuth incomplet
redirige vers le panel, et une requête d’interaction avec une fausse signature
et une origine Discord n’est pas bloquée par la protection CSRF (elle atteint
le service, qui répond 503 tant que l’application n’est pas configurée). La
vérification cryptographique locale Ed25519 est également validée : signature
correcte acceptée, corps altéré, signature invalide et horodatage expiré
refusés. Un `PING` signé avec une application Discord de test locale a répondu
`200 {type:1}` ; la même requête avec une signature invalide a reçu 401. Cela
valide le chemin cryptographique et le endpoint, pas l’application réelle de
l’administrateur : le `PING` réel, l’OAuth et les commandes restent à tester
avec ses identifiants Discord.

Le 12 novembre 2026, le diagnostic agent a été renforcé et déployé : l’onglet
Agent affiche désormais le seuil réel, la cause probable et les commandes
`redcore_status` / `redcore_test`. Les alertes OFFLINE ne sont plus recréées à
chaque tick lorsque Pterodactyl remet le statut à jour. Vérification production :
le dernier événement OFFLINE datait de 23:53:00, avant le redémarrage de l’API,
et aucun nouvel événement n’a été créé ensuite. Le serveur `teste` n’avait
toutefois envoyé aucun heartbeat depuis 03:26 (version 0.1.0) ; la validation
réelle de l’addon 0.2.0 sur un serveur GMod reste à faire.

Le 13 novembre 2026, l’intégration Pterodactyl a été activée en production :
clés `ptla`/`ptlc` validées (latence 133 ms), 8 serveurs listés et ressources
réelles lues pour `MarseilleRP | Garry's Mod` (`013bc0af`) : état `running`, CPU
2,287 %, RAM 143 630 336 octets, disque 17 386 030 850 octets, uptime 218 287 705
ms. Le serveur `teste` reste associé au même identifiant panel `013bc0af` ; il
faudra corriger cet identifiant si les deux serveurs de jeu sont distincts. Le
heartbeat agent reste la source de vérité pour l’état en jeu.

Le 13 novembre 2026 à 17:44 CET, le build local avec Discord `live` a été déployé
en production (API + export statique, sans nouvelle migration). Les archives ont
été extraites dans `webroot` et `redcore-api`, les anciens répertoires ont été
conservés sous `.old-20261113164328`, puis le conteneur `Web | Redcore` a été
redémarré. Contrôles après redémarrage : `/api/health` répond 200 avec la base
`up`, `/api/settings/modules` renvoie 27 modules et 27 `live` (Discord `live`),
la page Paramètres ne montre plus de badge `partiel`, et
`/api/servers/cmwasdk2k000arvswbm9140ph/resources` répond 200 avec l’état
`running`. Une interaction sans signature reçoit bien `401
DISCORD_SIGNATURE_MISSING`. Le déploiement est donc effectif en production, pas
seulement local.

## Mise à jour du 15 décembre 2026 — Portail joueur

Le module Portail joueur a été ajouté au catalogue local (28e module `live`) sans
déploiement en production. Les migrations `20261215150000_portal_player` et
`20261215160000_portal_role_permissions` ont été appliquées sur la MariaDB portable
locale ; l'API et l'export statique ont été reconstruits.

- `scripts/audit-modules.mjs` : **265/265 contrôles** au total, dont 11 pour le portail
  (portail public sans session, lecture des posts en 401 sans session, création
  brouillon, refus des champs nuls en 400, brouillon absent du public, publication,
  actualité visible, suppression, serveur `TEST` masqué, page du catalogue).
- Export statique : 60 pages générées, `/portal` et `/modules/portal` présents,
  35/35 pages du catalogue.
- Vérification complémentaire avec un serveur `PRODUCTION` de test et l'agent simulé :
  heartbeat `metrics.players=7` sans snapshot → portail public `ONLINE`, 7 joueurs,
  statistiques cohérentes, réponse limitée à `slug`, `name`, `description`, `status`,
  `maxPlayers`, `playersOnline` et `maintenance`.
- Permissions : la migration `20261215160000_portal_role_permissions` accorde
  `portal.view` à ADMIN/MODERATOR/SUPPORT et `portal.manage` à ADMIN sur les rôles
  système existants (vérifié en base locale).
- `PATCH /api/portal/posts/:id` avec `title`, `content`, `excerpt`, `status` ou
  `pinned` à `null` : 400.
- `GET /api/portal` sans session : 200 ; `GET /api/portal/posts` sans session : 401.
- `npm test` : 17/17 ; `npm run typecheck` : 0 erreur ; builds API et web : succès.

Limites : UI non testée dans un navigateur réel ; serveur GMod réel non testé ; build
non déployé en production.

## Mise à jour du 15 décembre 2026 — Récompenses

Le module Récompenses (29e module `live`) a été ajouté localement. La migration
`20261215170000_rewards` ajoute les tables `Reward` et `RewardGrant`, la valeur d'enum
`AgentCommandType.GIVE_MONEY` et les permissions `rewards.view` (ADMIN, MODERATOR) et
`rewards.manage` (ADMIN) sur les rôles système existants.

- `scripts/audit-modules.mjs` : **11 contrôles Récompenses** (création et modification
  de prime, refus d'une commande `GIVE_MONEY` par l'endpoint générique
  `/servers/:id/commands` en 400, refus d'un joueur hors ligne, attribution à un joueur
  connecté, commande `give_money` livrée, statut `COMPLETED` après accusé agent,
  suppression de prime, lecture protégée et page du catalogue).
- Vérification directe complémentaire (35 contrôles) : lecture sans session → 401,
  CRUD prime, `PATCH` avec `name`/`amount`/`enabled`/`description` à `null` → 400,
  montants booléen/chaîne/décimal refusés en 400 (`true`, `"3000"`, `12.5`),
  commandes `GIVE_MONEY`/`LUA`/`CONSOLE` refusées par `/servers/:id/commands` (400)
  tandis que `KICK` reste acceptée (202), attribution `PENDING`, payload `give_money`
  conforme (montant 4500), `DONE` → `COMPLETED` et statistiques mises à jour,
  `FAILED` → `FAILED` avec erreur agent, suppression d'une prime → historique conservé
  avec `rewardId` nul. L'accusé agent ne met à jour que l'attribution liée à la
  commande (`commandId`) et au serveur (`serverId`).
- Permissions vérifiées en base locale : ADMIN `rewards.view` + `rewards.manage`,
  MODERATOR `rewards.view`.
- Addon Lua 0.2.1 : commande `give_money` ajoutée (`Player:addMoney` DarkRP, refus si
  DarkRP absent). Elle n'a pas été exécutée dans un serveur GMod réel.

Limites : UI non testée dans un navigateur réel ; `give_money` non exécuté dans GMod ;
build non déployé en production.

## Mise à jour du 15 décembre 2026 — Appels de sanctions

Le module Appels de sanctions (30e module `live`, phase 8) a été ajouté localement. La
migration `20261215180000_sanction_appeals` ajoute la table `SanctionAppeal` et les
permissions `appeals.view` (ADMIN, MODERATOR, SUPPORT) et `appeals.manage` (ADMIN,
MODERATOR) sur les rôles système existants.

- `scripts/audit-modules.mjs` : **11 contrôles Appels de sanctions** (création d'une
  sanction liée, dépôt public sans session avec réponse générique, refus SteamID invalide
  et message trop court, lecture staff en 401 sans session, appel en attente lié à la
  sanction active, décision avec statut invalide en 400, acceptation avec levée de la
  sanction liée, vérification de la sanction levée, page du catalogue).
- Vérification directe complémentaire (25 + 28 contrôles) : réponse publique sans SteamID
  ni message, message vide (espaces) → 400, décision sans session → 401, note `null` et
  `revokeSanction: "oui"` ou `null` → 400, acceptation → `ACCEPTED` + sanction levée
  avec motif `Appel accepte`, rejeu → 409, second appel refusé → sanction conservée
  active, filtre d'état invalide → 400. Correctifs post-audit vérifiés : pagination
  (`page`/`pageSize` validés, `page=0`, `pageSize=101`, `page=2abc` → 400), décision
  concurrente → un 200 et un 409 avec statut et sanction cohérents, SUPPORT lit les
  appels avec détails de sanction masqués (`sanctionLinked` vrai, `sanction` nul) et
  reçoit 403 sur `/sanctions` et la décision d'un appel.
- Permissions vérifiées en base locale : ADMIN/MODERATOR `appeals.view` +
  `appeals.manage`, SUPPORT `appeals.view` (détails de sanction masqués sans
  `sanctions.view`).
- File paginée (25 par page) avec filtre d'état et recherche serveur ; décision via
  transition conditionnelle `PENDING` ; notification aux porteurs de `appeals.view` au
  dépôt ; limite de débit du dépôt public : 5 requêtes par minute.

Limites : UI non testée dans un navigateur réel ; resynchronisation réelle des agents
lors de la levée d'une sanction non testée dans GMod ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Rapports personnalisés

Le module Rapports personnalisés (31e module `live`, phase 8) a été ajouté localement.
La migration `20261215190000_reports` ajoute la table `SavedReport`, l'enum `ReportKind`
et les permissions `reports.view` (ADMIN, MODERATOR) et `reports.manage` (ADMIN) sur les
rôles système existants.

- `scripts/audit-modules.mjs` : **12 contrôles Rapports personnalisés** (lecture de la
  liste, refus 400 d'un nom court, d'un type inconnu, d'un regroupement incompatible et
  d'une période nulle, création valide, exécution sur les tickets réels, modification
  avec vérification de l'entrée d'audit avant/après, export CSV avec en-têtes,
  suppression, second indicateur `SANCTIONS` exécuté sur les sanctions réelles, page du
  catalogue).
- Vérification directe complémentaire (55 contrôles) : 401 sans session (liste et
  export), validations 400 (nom `null`, période 366 ou décimale, limite 4/101/texte),
  création/modification/suppression et 404 sur rapport inexistant, noms présents dans
  l'audit `report.created` et instantané avant/après dans `report.updated`, changement de
  type sans regroupement appliquant le défaut, PATCH invalide sans effet, exécution réelle
  (ticket ouvert compté, action `report.created` présente avec limite 100 ; structure du
  rapport sessions vérifiée, table locale vide), totaux et bornes cohérents, export CSV conforme (`Statut,Volume`,
  nom de fichier, nombre de lignes, `text/csv`). Compte MODERATOR temporaire : ne voit
  que les rapports `SANCTIONS`/`TICKETS`, exécute un rapport tickets, reçoit 403 sur
  `STAFF_ACTIVITY` (sans `audit.view`), sur `SESSIONS` (sans `analytics.view`) et sur
  toutes les écritures (`reports.manage` requis).
- Permissions vérifiées en base locale : ADMIN `reports.view` + `reports.manage`,
  MODERATOR `reports.view`.
- Indicateurs : sanctions (type/portée), tickets (statut/priorité/catégorie), anticheat
  (règle/gravité/état), activité staff par action d'audit, sessions par jour. La liste,
  l'exécution et l'export filtrent selon la permission de données de l'indicateur.
- Export CSV : cellules échappées, préfixe `'` pour les valeurs commençant par `=`, `+`,
  `-` ou `@`, y compris après espaces, contrôles ou BOM (test unitaire partagé) ; plafond
  de 200 rapports enregistrés. Les regroupements du DTO sont dérivés de `REPORT_KINDS`
  (`REPORT_GROUP_KEYS`).

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Thèmes personnalisés

Le module Thèmes personnalisés (32e module `live`, phase 8) a été ajouté localement. La
migration `20261215200000_themes` ajoute `themePreset` et `accentColor` à `SiteBranding`
et accorde `themes.view` au rôle ADMIN ; `themes.manage` reste portée par le joker OWNER
ou un rôle personnalisé autorisé.

- `scripts/audit-modules.mjs` : **12 contrôles Thèmes personnalisés** (thème public sans
  session et canaux RGB, refus 401 sans session, preset inconnu 400, couleur invalide 400,
  couleur trop claire 400, enregistrement du preset `ocean` et vérification publique,
  couleur personnalisée `#226688` avec variantes dérivées, marque publique synchronisée,
  audit `theme.updated` avant/après, retour au thème par défaut, page du catalogue).
  Les tests partagés couvrent les contrastes des presets et des variantes dérivées
  (accent et variante claire sur blanc, variante claire sur fond sombre, accents très
  sombres).
- Vérification directe complémentaire (36 contrôles) : lecture publique, 12 cas invalides
  400 (preset absent/`null`/inconnu, couleur absente/`null`/texte/courte/non hex/nombre,
  `#ffff00`/`#ffffff`/`#aaaaaa`), preset océan, couleur fournie ignorée pour un preset,
  couleur `#226688` et palette dérivée exacte (`34 102 136`), marque publique qui reflète
  le thème sans perdre son nom, enregistrement de la marque qui conserve le thème, audit
  avant/après, rôle ADMIN avec `themes.view` sans `themes.manage` → 403 sur `PUT /themes`
  et `PUT /settings/branding`, retour au thème par défaut.
- Permissions vérifiées en base locale : ADMIN `themes.view` uniquement.
- Palettes : 6 presets partagés + mode personnalisé `#RRGGBB` ; contraste minimal 3:1 avec
  le texte blanc pour les couleurs personnalisées (accent et variante claire utilisée au
  survol des boutons) et 4.5:1 de la variante claire sur les surfaces sombres ; variantes
  claire/foncée/voile et canaux RGB calculés dans `packages/shared/src/themes.ts`. Le
  type `ThemeView` est partagé API/interface et les variables CSS sont centralisées dans
  `themeCssVariables`.
- Interface : application des variables CSS à tout le site via `BrandingProvider` (login,
  portail, panneau), graphiques et composants d’accent basculés en variables CSS, aperçu
  en direct avant enregistrement ; la page `/modules/themes` exige `themes.view` (message
  d’accès refusé sinon). Le logo et le favicon restent inchangés. La heatmap utilise
  `rgb(var(--color-accent-rgb) / alpha)`, syntaxe compatible avec les canaux séparés par
  des espaces.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Widgets du tableau de bord

Le module Widgets du tableau de bord (33e module `live`, phase 8) a été ajouté localement.
La migration `20261215210000_widgets` crée la table `DashboardLayout` (composition JSON
personnelle par utilisateur, cascade à la suppression du compte) et accorde
`widgets.view` + `widgets.manage` aux rôles ADMIN, MODERATOR, DEVELOPER et SUPPORT.

- `scripts/audit-modules.mjs` : **18 contrôles Widgets** (composition personnelle et
  catalogue complet, refus 401 sans session en lecture et écriture, widget inconnu 400,
  doublons 400, format invalide 400, corps sans widgets 400, doublon après espaces 400,
  casse de clé refusée 400, entrée non texte 400, champ supplémentaire 400, ordre
  personnalisé enregistré et relu, normalisation des espaces, audit `widgets.updated`
  avant/après, tableau vide accepté, retour aux 12 widgets par défaut, page du
  catalogue).
- Vérification directe complémentaire (42 contrôles) : catalogue de 12 widgets sans donnée
  sensible, 13 cas invalides 400 (corps vide, `null`, texte, objet, clé inconnue, casse,
  doublons exacts ou après espaces, entrées nombre/`null`/objet, plus de 12 widgets, champ
  supplémentaire interdit), normalisation des espaces, ordre personnalisé relu, audit
  `widgets.updated` avec composition avant/après et historique, tableau vide accepté,
  tous les widgets dans l’ordre du catalogue, compte ADMIN temporaire opérationnel,
  isolation des compositions entre comptes, rôle personnalisé `widgets.view` seul →
  lecture 200 et écriture 403 `MISSING_PERMISSION`, rôle sans permission → 403 en lecture
  et écriture, composition initiale restaurée.
- Permissions vérifiées en base locale : ADMIN, MODERATOR, DEVELOPER et SUPPORT
  possèdent `widgets.view` et `widgets.manage`.
- Intégration dashboard : les 12 widgets (6 indicateurs, charge CPU, alertes, flotte,
  activité staff, déploiements, accès rapides) sont rendus dans une grille adaptative selon
  la composition personnelle du compte ; un tableau de bord vide affiche un message et un
  lien vers la configuration ; les accès rapides proviennent du registre des modules
  (`quickAction`) et filtrent selon les permissions ; le bouton Actualiser recharge aussi
  la composition ; les libellés d’action s’adaptent au mode lecture seule.
- Interface `/modules/widgets` : activation/masquage, ordre (monter/descendre), aperçu
  ordonné, réinitialisation, enregistrement, mode lecture seule sans `widgets.manage`,
  message d’accès refusé sans `widgets.view`.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Marketplace de modules

Le module Marketplace de modules (34e module `live`, phase 8) a été ajouté localement.
La migration `20261215220000_marketplace` accorde `marketplace.view` à ADMIN, MODERATOR,
DEVELOPER et SUPPORT et `marketplace.manage` à ADMIN (OWNER conserve le joker `*`) ;
aucune table supplémentaire n’est créée.

- `scripts/audit-modules.mjs` : **14 contrôles Marketplace** (lecture du catalogue, refus
  401 sans session en lecture et écriture, module inconnu 404, clé en majuscules 404,
  `enabled` non booléen 400, `enabled` absent 400, champ supplémentaire 400,
  désactivation d’`analytics`, état relu, audit `module.toggled` avec source `marketplace`
  et état avant/après, toggle identique sans double audit, réactivation, page du
  catalogue).
- Vérification directe complémentaire (47 contrôles) : 34 modules uniques et sans donnée
  sensible, statistiques et groupes cohérents, champs complets, 401 sans session, 404
  module inconnu et clé en majuscules, 400 sur `enabled` chaîne/`null`/nombre/absent et
  champ supplémentaire, activation/désactivation persistée et auditée, toggle idempotent
  sans double audit, rôle personnalisé `marketplace.view` seul → lecture 200 (accessibilité
  filtrée) et écriture 403, rôle sans permission → 403 lecture/écriture, rôle
  `marketplace.view` + `marketplace.manage` → écriture 200, état final 34 modules actifs.
- Permissions vérifiées en base locale : ADMIN `marketplace.view` + `marketplace.manage`,
  MODERATOR, DEVELOPER et SUPPORT `marketplace.view`.
- État des modules centralisé dans `ModuleStateService` (partagé par Paramètres et
  Marketplace) : upsert `ModuleState` + audit `module.toggled` idempotent et format
  unique. Désactiver un module le masque de la navigation et des accès rapides (session
  web informée par `/api/settings/modules`, actualisée après chaque changement dans le
  marketplace ou les Paramètres) ; les routes API restent protégées par les permissions.
- `recentChanges` n’est renseigné que pour les comptes portant `audit.view` ; les autres
  rôles reçoivent un tableau vide et ne voient pas le panneau des derniers changements.
- Interface `/modules/marketplace` : recherche, filtres groupe/état, statistiques,
  interrupteur d’activation nommé par module (`aria-label`, désactivé sans
  `marketplace.manage`), liens vers les modules accessibles, derniers changements
  audités, message d’accès refusé sans `marketplace.view`. Catalogue local uniquement :
  aucun téléchargement ni paiement.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Journal de bord

Le module Journal de bord (35e module `live`, phase 8) a été ajouté localement.
La migration `20261215230000_handover` crée la table `HandoverNote` et accorde
`handover.view` à ADMIN, MODERATOR et SUPPORT, ainsi que `handover.manage` à ADMIN et
MODERATOR (OWNER conserve le joker `*`).

- `scripts/audit-modules.mjs` : **18 contrôles Journal de bord** (lecture `/handover`,
  refus 401 sans session en lecture et écriture, champs invalides 400, filtre catégorie
  invalide 400, paramètres de requête répétés → 400 et paramètre imbriqué sans erreur
  serveur, champ supplémentaire 400, création, note épinglée en tête, recherche +
  catégorie, modification avec audit avant/après (contenu inclus), `pinned` non booléen
  400, serveur inconnu 400, modification identique sans audit, suppression, absence après
  suppression, 404 sur note inexistante, page du catalogue).
- Vérification directe complémentaire (55 contrôles) : 401 sans session, validations 400
  (titre/contenu/catégorie/`pinned`/champ supplémentaire/serveur inconnu, recherche
  > 100 caractères, filtre serveur > 64), paramètres de requête répétés → 400 et
  paramètre imbriqué sans erreur serveur, création de notes avec et sans serveur
  (instantané du nom), tri des épinglées, recherche et filtres catégorie (insensible à la
  casse)/serveur, statistiques et liste des serveurs, épinglage sans mise à jour de
  `editedAt`, audit `handover.note.updated` avant/après avec contenu, PATCH sans
  changement sans nouvel audit, PATCH `null`/`pinned` texte/champ supplémentaire refusés
  en 400, changement serveur/catégorie/contenu audité avec instantanés complets,
  suppression et 404 au second appel, audit `handover.note.deleted`, rôle personnalisé
  `handover.view` seul → lecture 200, serveurs masqués (sans `servers.view`) et écriture
  403, rôle `handover.view` + `handover.manage` → CRUD 200/201 avec auteur affiché par nom
  et rattachement serveur 403 sans `servers.view`, rôle sans permission → 403, état final
  sans note de vérification.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `handover.view` +
  `handover.manage`, SUPPORT `handover.view`.
- Interface `/modules/handover` : recherche différée et filtres catégorie/serveur
  appliqués par l’API (plus de double filtrage divergent), statistiques globales, liste
  progressive par blocs de 30 notes, création/édition en modale (`NoteCard` et
  `NoteFormModal` extraits), épinglage, suppression confirmée, mode lecture seule sans
  `handover.manage`, message d’accès refusé sans `handover.view`. La liste des serveurs et
  le sélecteur de rattachement n’apparaissent qu’avec `servers.view`. Aucun e-mail n’est
  exposé dans les notes (nom d’affichage de l’auteur).

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Sondages internes

Le module Sondages internes (36e module `live`, phase 8) a été ajouté localement.
La migration `20261215234500_polls` crée les tables `Poll`, `PollOption` et `PollVote`
(contrainte d’unicité `pollId` + `userId`) et accorde `polls.view` et `polls.vote` à
ADMIN, MODERATOR, DEVELOPER et SUPPORT, ainsi que `polls.manage` à ADMIN et MODERATOR
(OWNER conserve le joker `*`).

- `scripts/audit-modules.mjs` : **29 contrôles Sondages internes** (lecture `/polls`,
  refus 401 sans session en lecture, création et vote, champs invalides 400, question
  non textuelle 400, options dupliquées/vides 400, date invalide 400, champ
  supplémentaire 400, création, sondage ouvert sans vote, statut invalide 400, second
  sondage pour contrôle croisé, option d’un autre sondage 400, option inconnue 400,
  vote valide, double vote 409, audit `poll.voted`, clôture, vote après clôture 409
  `POLL_CLOSED`, réouverture avec date passée explicite refusée 400, modification avec
  audit avant/après, modification identique sans audit, suppression des sondages,
  absence, 404 sur sondage inexistant, page du catalogue).
- Vérification directe complémentaire (88 contrôles) : 401 sans session, validations 400
  (question, description, options, date, statut, champ supplémentaire, types non
  textuels), création de trois sondages (options ordonnées, date de clôture, expiration
  proche), statistiques et tri (ouverts avant fermés), modification identique
  idempotente, rôles personnalisés gestion / vote / lecture seule / sans permission
  avec 403 attendus, vote 200 puis double vote 409 `ALREADY_VOTED`, option inconnue ou
  d’un autre sondage 400, vote sur sondage inexistant 404, résultats 100 %, 50/50 puis
  33.3/66.7/0 avec trois votants, expiration automatique par date sans modifier le
  statut stocké puis 409 `POLL_CLOSED`, modification d’un sondage expiré sans renvoyer
  sa date (200, toujours fermé, date conservée), réouverture avec date passée explicite
  refusée 400 `INVALID_CLOSES_AT`, réouverture explicite `status: OPEN` seule (200,
  date passée effacée, audit `poll.updated` avec `closesAt`), clôture manuelle et vote
  refusé, audits `poll.created`, `poll.updated` avant/après, `poll.voted` (une entrée
  par vote avec option) et `poll.deleted` (compteurs), suppressions et 404, état final
  sans sondage de vérification.
- Contrat de réouverture / édition : un `PATCH` partiel sans date n’est pas bloqué par
  une date passée et ne modifie pas la date ; une date explicitement fournie doit être
  future (date inchangée au millième acceptée) ; `status: OPEN` sur un sondage expiré
  efface sa date passée (date passée explicite avec `OPEN` → 400). L’API ne charge que
  le vote du compte courant (`_count` pour les totaux) et l’UI n’envoie que les champs
  modifiés, sans troncature des secondes.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `polls.view` + `polls.vote`
  + `polls.manage`, DEVELOPER et SUPPORT `polls.view` + `polls.vote`.
- Interface `/modules/polls` (`page.tsx`, `poll-card.tsx`, `poll-form-modal.tsx`) :
  filtre Tous/Ouverts/Fermés, statistiques globales, vote avec confirmation puis
  définitif, barres de résultats avec pourcentage, clôture/réouverture rapide (une date
  passée est effacée par le serveur à la réouverture), création avec 2 à 8 options et
  clôture facultative, édition sans modifier les options (envoi des seuls champs
  modifiés, date inchangée préservée à la seconde), suppression confirmée, messages
  d’accès refusé sans `polls.view` et de lecture seule sans `polls.vote` / `polls.manage`.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Événements RP

Le module Événements RP (37e module `live`, phase 8) a été ajouté localement.
La migration `20261215235500_events` crée la table `RpEvent` (FK serveur facultative
`ON DELETE SET NULL`, instantané `serverName`) et accorde `events.view` à ADMIN,
MODERATOR, DEVELOPER et SUPPORT, ainsi que `events.manage` à ADMIN et MODERATOR
(OWNER conserve le joker `*`).

- `scripts/audit-modules.mjs` : **27 contrôles Événements RP** (lecture `/events`,
  refus 401 sans session en lecture et écriture, champs invalides 400, dates
  calendaires impossibles ou sans fuseau refusées 400, catégorie invalide 400,
  période invalide 400, début passé 400, capacité texte 400, capacité zéro 400, champ
  supplémentaire 400, création, présence avec libellés et instantané serveur, filtre
  `archived` excluant un événement planifié, filtre invalide 400, paramètres répétés
  400, statut invalide 400, capacité non entière 400, modification avec audit
  avant/après, modification identique sans audit, fin avant début 400, début passé en
  modification 400, serveur inconnu 400, suppression, absence, 404 sur événement
  inexistant, page du catalogue).
- Vérification directe complémentaire (118 contrôles) : 401 sans session, validations 400
  (titre, description, catégorie, dates, capacité, lieu, serveur inconnu, champ
  supplémentaire, types non textuels), dates calendaires impossibles (`2027-02-30`),
  sans fuseau, seules ou avec décalage invalide refusées, décalage `+02:00` normalisé en
  UTC, rôles personnalisés (gestion avec `servers.view`, gestion sans `servers.view` →
  serveurs masqués et rattachement 403, lecture seule 403 en écriture, sans permission
  403), création de quatre événements, filtres `upcoming`/`archived`/serveur (statistiques
  globales conservées), tri actifs avant archivés, `scope` insensible à la casse, filtres
  invalides/répétés/trop longs refusés, modification identique idempotente, 18 validations
  400 en modification, renommage serveur → instantané actualisé et audité, modification
  partielle d’un événement commencé (dates conservées), date de début inchangée passée
  acceptée, nouvelle date passée refusée, prolongation de fin acceptée, événement terminé
  non replanifiable sans prolongation (`400 EVENT_ENDED`), replanification acceptée avec
  fin future, modification complète (lieu effacé, capacité et serveur retirés), audits
  `event.created`, `event.updated` avant/après complets et `event.deleted`, 404, état
  final sans événement de vérification.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `events.view` +
  `events.manage`, DEVELOPER et SUPPORT `events.view`.
- Format de date : ISO 8601 complet avec fuseau (`Z` ou `±HH:MM`, secondes facultatives,
  millisecondes 1–3 chiffres) ; les dates impossibles et sans fuseau sont refusées au lieu
  d’être décalées silencieusement. Un événement commencé ou terminé reste modifiable sans
  renvoyer ses dates ; une demande explicite de statut Planifié/En cours exige une fin
  future (`EVENT_ENDED` sinon).
- Interface `/modules/events` (`page.tsx`, `event-card.tsx`, `event-form-modal.tsx`) :
  onglets Tous / Actifs / Archivés alignés sur les statuts, filtre serveur, statistiques
  et compteurs globaux clairement libellés, affichage progressif par blocs de 30, envoi
  des seuls champs modifiés (dates inchangées préservées à la milliseconde), suppression
  confirmée, réinitialisation du filtre serveur si la liste devient vide, message adapté
  quand aucun serveur n’existe, boutons désactivés pendant une action.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Base de connaissances

Le module Base de connaissances (38e module `live`, phase 8) a été ajouté localement.
La migration `20261215235900_knowledge` crée la table `KnowledgeArticle` et accorde
`knowledge.view` à ADMIN, MODERATOR, DEVELOPER et SUPPORT, ainsi que `knowledge.manage`
à ADMIN et MODERATOR (OWNER conserve le joker `*`).

- `scripts/audit-modules.mjs` : **26 contrôles Base de connaissances** (lecture
  `/knowledge`, refus 401 sans session en lecture et écriture, champs invalides 400,
  catégorie invalide 400, statut invalide 400, contenu trop court 400, `pinned` texte
  400, champ supplémentaire 400, création brouillon 201, audit de création, présence avec
  libellés et statistiques, filtre statut publié excluant le brouillon, filtre catégorie
  et recherche, filtre statut invalide 400, paramètres répétés 400, modification avec
  audit avant/après, modification identique sans audit, contenu nul 400, titre trop long
  400, statut invalide 400, suppression, audit de suppression, absence, 404 sur article
  inexistant, page du catalogue).
- Vérification directe complémentaire (93 contrôles) : 401 sans session (lecture,
  création, modification, suppression), 14 créations invalides 400, 14 modifications
  invalides 400, rôles personnalisés (gestion, lecture seule 403 en écriture, sans
  permission 403), brouillons masqués aux lecteurs sans `knowledge.manage` (liste,
  recherche, filtre `status=DRAFT` → 403 `KNOWLEDGE_DRAFT_FORBIDDEN`, statistiques
  limitées aux articles visibles), création de trois articles (espaces retirés,
  catégorie/statut insensibles à la casse, brouillon par défaut, publié + épinglé,
  archivé), tri épinglé en tête, filtres statut/catégorie/recherche et filtres combinés,
  filtres invalides/répétés/trop longs refusés, paramètre imbriqué sans erreur serveur,
  modification complète avec audit avant/après, modification identique idempotente sans
  audit, modification partielle `pinned`, passage brouillon puis archivé avec visibilité
  lecteur associée, 404 article inexistant, suppression et audit
  `knowledge.article.deleted`, seconde suppression 404, état final sans article et
  statistiques à zéro.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `knowledge.view` +
  `knowledge.manage`, DEVELOPER et SUPPORT `knowledge.view`.
- Contrat de visibilité : les brouillons sont réservés aux porteurs de
  `knowledge.manage` ; les articles publiés et archivés sont visibles par les porteurs de
  `knowledge.view`. Les statistiques renvoyées portent sur les articles visibles du
  compte (total, publiés, brouillons, archivés).
- Interface `/modules/knowledge` (`page.tsx`, `knowledge-card.tsx`,
  `knowledge-form-modal.tsx`) : onglets Tous / Publiés / Brouillons / Archivés (onglet et
  statistique Brouillons masqués sans `knowledge.manage`), recherche différée, filtre
  catégorie, contenu long repliable, épinglage rapide, suppression confirmée, édition
  par champs modifiés uniquement, badge « résultat(s) sur total » distinct du compteur
  simple, boutons désactivés pendant une action.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Recrutements

Le module Recrutements (39e module `live`, phase 8) a été ajouté localement.
La migration `20261216000000_recruitment` crée la table `RecruitmentCandidate` et
accorde `recruitment.view` à ADMIN, MODERATOR et SUPPORT, ainsi que
`recruitment.manage` à ADMIN et MODERATOR (OWNER conserve le joker `*`) ; DEVELOPER
ne reçoit aucune permission recrutement.

- `scripts/audit-modules.mjs` : **25 contrôles Recrutements** (lecture `/recruitment`,
  refus 401 sans session en lecture et écriture, champs invalides 400, statut invalide
  400, statut explicite refusé à la création 400, motivation trop courte 400, note
  interne trop longue 400, champ supplémentaire 400, création 201, audit de création,
  présence avec libellés et statistiques, filtre statut excluant une nouvelle
  candidature, recherche, filtre statut invalide 400, paramètres répétés 400,
  modification avec audit avant/après, modification identique sans audit, statut
  invalide 400 en modification, nom nul 400, suppression, audit de suppression, absence,
  404 sur candidature inexistante, page du catalogue).
- Vérification directe complémentaire (95 contrôles) : 401 sans session (lecture,
  création, modification, suppression), 20 créations invalides 400 (dont `status`
  `ACCEPTED` et `NEW` refusés à la création), 19 modifications invalides 400, rôles
  personnalisés (gestion, lecture seule 403 en écriture, sans permission 403), création
  de trois candidatures (espaces retirés, statut Nouvelle par défaut, note vide
  normalisée à `null`, passage en Accepté/Refusé insensible à la casse par modification,
  aucun e-mail de compte exposé), statistiques globales, filtres statut et recherche
  (nom, poste, contact) y compris combinés, filtres invalides/répétés/trop longs
  refusés, paramètre imbriqué sans erreur serveur, modification complète avec audit
  avant/après, modification identique idempotente sans audit, modification partielle du
  statut seul, effacement de note interne audité, 404 candidature inexistante,
  suppression et audit `recruitment.candidate.deleted`, seconde suppression 404, état
  final sans candidature et statistiques à zéro.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `recruitment.view` +
  `recruitment.manage`, SUPPORT `recruitment.view`, DEVELOPER aucune permission.
- Contrat de création : le statut initial est toujours `NEW` (Nouvelle) ; tout champ
  `status` envoyé à `POST /api/recruitment` est refusé en 400. Le statut se modifie
  ensuite par `PATCH` (`NEW`, `REVIEW`, `INTERVIEW`, `ACCEPTED`, `REJECTED`, insensible à
  la casse). Les notes internes peuvent être effacées avec `internalNote: null`.
- Interface `/modules/recruitment` (`page.tsx`, `recruitment-card.tsx`,
  `recruitment-form-modal.tsx`) : onglets Toutes / Nouvelles / En revue / Entretien /
  Acceptées / Refusées avec compteurs, recherche différée sur candidat/poste/contact,
  statistiques (total, à traiter, acceptées, refusées), motivation longue repliable,
  note interne encadrée, statut verrouillé à Nouvelle à la création, édition par champs
  modifiés uniquement, suppression confirmée, badge « résultat(s) sur total » distinct
  du compteur simple, boutons désactivés pendant une action.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Planning staff

Le module Planning staff (40e module `live`, phase 8) a été ajouté localement.
La migration `20261216010000_planning` crée la table `StaffShift` et accorde
`planning.view` à ADMIN, MODERATOR et SUPPORT, ainsi que `planning.manage` à ADMIN
et MODERATOR (OWNER conserve le joker `*`) ; DEVELOPER ne reçoit aucune permission
planning.

- `scripts/audit-modules.mjs` : **26 contrôles Planning staff** (lecture `/planning`,
  refus 401 sans session en lecture et écriture, filtre `scope` invalide 400,
  paramètres répétés ou imbriqués, champs invalides 400, date sans fuseau 400, fin
  avant début 400, début passé 400, champ supplémentaire 400, création 201, audit de
  création, présence avec statut À venir et statistiques, filtre Passés excluant un
  créneau à venir, modification avec audit avant/après, modification identique sans
  audit, titre nul 400, période invalide 400, nouveau début passé 400, effacement des
  notes audité, suppression, audit de suppression, absence, 404 sur créneau inexistant,
  statut En cours calculé après le début réel, page du catalogue).
- Vérification directe complémentaire (126 contrôles) : 401 sans session (lecture,
  création, modification, suppression), 24 créations invalides 400, validations de
  requête (scope invalide, recherche trop longue, paramètres répétés, paramètre
  imbriqué ignoré sans erreur serveur, scope insensible à la casse), rôles personnalisés
  (gestion, lecture seule 403 en écriture, sans permission 403), création de trois
  créneaux (espaces retirés, notes vides normalisées à `null`, statut À venir, auteur
  par nom), tri par début croissant et statistiques globales, recherches par titre et
  par membre insensibles à la casse et aux accents, filtres À venir / En cours / Passés, audit de
  création complet, modification complète avec audit avant/après des cinq champs,
  modification identique sans nouvel audit, notes blanches normalisées à `null` et
  effacement audité, 17 modifications invalides 400 sans effet, 404 modification et
  suppression inexistantes, passage réel À venir → En cours → Passé, modification du
  titre d’un créneau passé sans renvoyer ses dates, nouveau début passé refusé,
  suppression et audit `planning.shift.deleted`, absence, seconde suppression 404, état
  final sans créneau et statistiques à zéro.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `planning.view` +
  `planning.manage`, SUPPORT `planning.view`, DEVELOPER aucune permission planning.
- Contrat de statut : le statut (`UPCOMING` À venir, `ONGOING` En cours, `PAST` Passé)
  est dérivé des horaires à chaque lecture (début inclus, fin exclue pour En cours ;
  fin incluse pour Passé) ; aucun champ `status` n’est accepté à l’écriture. En
  modification, une date de début inchangée reste acceptée même passée, mais toute
  nouvelle date de début doit être future et la fin doit rester postérieure au début.
- Interface `/modules/planning` (`page.tsx`, `shift-form-modal.tsx`,
  `shift-card.tsx`) : onglets Tous / À venir / En cours / Passés avec compteurs,
  recherche différée sur intitulé/membre, statistiques (total, à venir, en cours,
  passés), actualisation silencieuse toutes les 30 s pour suivre les changements de
  statut dérivés des horaires, formulaire avec dates locales converties en ISO, notes
  longues repliables, édition par champs modifiés uniquement (dates d’origine
  conservées), suppression confirmée, badge « résultat(s) sur total » distinct du
  compteur simple, boutons désactivés pendant une action.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Objectifs d’équipe

Le module Objectifs d’équipe (41e module `live`, phase 8) a été ajouté localement.
La migration `20261216020000_goals` crée la table `TeamGoal` et accorde
`goals.view` à ADMIN, MODERATOR et SUPPORT, ainsi que `goals.manage` à ADMIN
et MODERATOR (OWNER conserve le joker `*`) ; DEVELOPER ne reçoit aucune permission
goals.

- `scripts/audit-modules.mjs` : **30 contrôles Objectifs d’équipe** (lecture `/goals`,
  refus 401 sans session en lecture et écriture, filtre `scope` invalide 400,
  paramètres répétés ou imbriqués, champs invalides 400, date calendaire impossible
  400, date passée 400, progression 100 refusée à la création, champ supplémentaire
  400, `status` fourni refusé à la création, création 201, audit de création, présence
  avec statut En cours et statistiques, filtre Atteints excluant un objectif en cours,
  modification complète avec audit avant/après, modification identique sans audit,
  passage à Atteint fixant la progression à 100 et audité, progression 90 refusée sur
  un objectif Atteint, réouverture En cours sans baisse refusée 400, réouverture avec
  progression 80 acceptée, progression 100 refusée sur un objectif En cours, annulation
  conservant la progression, titre nul 400, nouvelle échéance passée 400, suppression,
  audit de suppression, absence, 404 sur objectif inexistant, page du catalogue).
- Vérification directe complémentaire (154 contrôles) : 401 sans session (lecture,
  création, modification, suppression), 26 créations invalides 400, validations de
  requête (scope invalide, recherche trop longue, paramètres répétés, paramètre
  imbriqué ignoré sans erreur serveur, scope insensible à la casse), rôles personnalisés
  (gestion, lecture seule 403 en écriture, sans permission 403), objectifs initialement
  vides et statistiques à zéro, création de trois objectifs A/B/C (espaces retirés,
  description blanche normalisée à `null`, échéance facultative, statut initial En
  cours, progression 0 par défaut ou saisie), tri des objectifs En cours par échéance
  la plus proche puis sans échéance en dernier, statistiques globales et progression
  moyenne arrondie, recherches par titre, responsable et description insensibles à la
  casse et aux accents, filtres En cours / Atteints / Abandonnés, audit de création
  complet pour A/B/C, échéance d’A repassée en base via Prisma : tri en retard puis
  modification avec la même échéance passée acceptée 200 et conservée, rôle gestion
  (lecture, création, modification, suppression), rôle lecture seule (lecture 200,
  écriture 403), rôle sans permission (403), objectif
  A inchangé après refus 403, effacement de description audité, progression 100
  refusée sur un objectif En cours, passage à Atteint fixant la progression à 100 et
  audit `changedFields` statut + progression, progression 90 refusée sur un objectif
  Atteint, réouverture En cours sans baisse refusée 400, réouverture avec progression
  80 auditée avant/après, progression 100 refusée après réouverture, annulation
  conservant la progression, passage Abandonné → Atteint fixant 100, retour En cours à
  60 puis nouvel abandon, modification complète de A (cinq champs, avant/après
  audit), modification identique de B sans nouvel audit, 21 modifications invalides
  400 sans effet (types, `null`, bornes, statut invalide, champ supplémentaire,
  conflit Atteint + progression 50), statistiques et filtres finaux (2 En cours,
  1 Abandonné, moyenne 40), 404 modification et suppression inexistantes, suppression
  de B avec audit `goal.deleted`, absence, seconde suppression 404, suppression de A
  et C, état final sans objectif et statistiques à zéro, plafond de 200 objectifs
  atteint via 200 objectifs créés en base puis création supplémentaire refusée en 400
  `GOALS_LIMIT` avec statistiques à 200, suppression des objectifs de test et retour
  à un état vide.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `goals.view` +
  `goals.manage`, SUPPORT `goals.view`, DEVELOPER aucune permission goals.
- Contrat progression/statut : à la création, le statut est toujours `ACTIVE` (tout
  `status` fourni est refusé en 400) et `progress` vaut 0 par défaut ; `progress=100`
  est refusé tant que le statut reste `ACTIVE`. Passer à `DONE` sans préciser de
  progression force `progress=100` et l’audit inclut `status` et `progress` ; `DONE`
  avec une progression différente de 100 est refusé, `ACTIVE` avec 100 aussi (y
  compris en rouvrant un objectif Atteint sans baisser la progression). `CANCELLED`
  accepte toute progression. En modification, une échéance inchangée (même passée)
  reste acceptée ; toute nouvelle échéance passée est refusée. Ces règles sont
  centralisées dans `packages/shared/src/goals.ts` (`resolveGoalProgress`,
  `isGoalProgressConsistent`, `goalDueDateError`) et partagées entre l’API et
  l’interface ; un test unitaire dédié couvre les transitions et les échéances.
- Interface `/modules/goals` (`page.tsx`, `goal-form-modal.tsx`, `goal-card.tsx`) :
  onglets Tous / En cours / Atteints / Abandonnés avec compteurs, recherche différée
  sur intitulé/responsable/description, statistiques (total, en cours, atteints,
  progression moyenne), badge « Échéance dépassée » sur les objectifs En cours dont la
  date est passée, barre de progression et description longue repliable, formulaire
  avec statut verrouillé En cours à la création et sélection d’Atteint fixant la
  progression à 100 (quitter Atteint restaure la progression d’origine plutôt que de
  la laisser à 100), édition par champs modifiés uniquement (échéance passée
  inchangée conservée), suppression confirmée, actualisation silencieuse toutes les
  30 s, affichage progressif par blocs de 30, badge « résultat(s) sur total » distinct
  du compteur simple.

Limites : UI non testée dans un navigateur réel ; build non déployé en production.

## Mise à jour du 15 décembre 2026 — Comptes joueurs Steam

Le module Comptes joueurs Steam (42e module `live`, phase 8) a été ajouté localement. La
migration `20261216030000_steam_accounts` ajoute la table `SteamAccount`, l’enum
`SteamAccountStatus` et les permissions `steam-accounts.view` (ADMIN, MODERATOR, SUPPORT)
et `steam-accounts.manage` (ADMIN, MODERATOR) sur les rôles système existants.

- `scripts/audit-modules.mjs` : **26 contrôles Comptes joueurs Steam** (lecture et
  modification refusées sans session, filtre invalide, création et suppression manuelles
  absentes → 404, routes OpenAPI limitées à la lecture et au PATCH statut/notes, espace
  joueur protégé et routes exposées, initiation Steam OpenID avec cookie d’état, compte
  créé automatiquement à partir du dossier joueur ingéré par l’agent avec identifiants
  dérivés et source « Dossier joueur », modification statut/notes avec audit avant/après
  sans SteamID64 complet, modification identique sans audit, resynchronisation du dossier
  joueur (pseudo mis à jour, statut Suspendu et notes conservés), filtres Suspendus/Actifs,
  pseudo et SteamID64 non modifiables, statut invalide, notes trop longues, compte
  suspendu et récompense refusée `STEAM_ACCOUNT_INACTIVE`, compte conservé, page du
  catalogue).
- Vérification directe complémentaire (`scripts/audit-steam-accounts.mjs`, 48 contrôles) :
  401 sans session (lecture, modification), OpenAPI sans POST ni DELETE, 400 sur scope
  invalide, recherche trop longue et paramètres répétés, comptes de test issus du dossier
  joueur ou de la connexion Steam avec identifiants dérivés, recherche par pseudo sans
  accents, SteamID32 et nom du dossier, filtres Actifs/Suspendus/Désactivés, tri actifs
  puis suspendus puis désactivés, modification statut/notes normalisée, audit
  `steam-account.updated` avec instantanés avant/après et SteamID32 seulement, modification
  identique et PATCH vide sans nouvel audit, notes effacées (`null`), 7 modifications
  invalides 400 (pseudo, SteamID64, statut, notes, champ supplémentaire), 404 sur compte
  inexistant, création et suppression manuelles refusées (404) sans effet en base, dossier
  joueur exposant le compte Steam sans notes internes, statut Suspendu reflété sur le
  dossier, masquage sans `steam-accounts.view`, rôles personnalisés view seule (lecture
  200, modification 403), manage seule (lecture 403, modification 200) et sans permission
  (403), puis nettoyage.
- Permissions vérifiées en base locale : ADMIN et MODERATOR `steam-accounts.view` +
  `steam-accounts.manage`, SUPPORT `steam-accounts.view`, DEVELOPER aucune permission.
- Interface `/modules/steam-accounts` (`page.tsx`, `steam-account-card.tsx`,
  `steam-account-form-modal.tsx`) : accès refusé sans `steam-accounts.view`, lecture seule
  sans `steam-accounts.manage`, modale d’édition seule (SteamID64 et pseudo en lecture
  seule, statut et notes modifiables), source du compte affichée (`createdByLabel`), aucun
  bouton de création ou de suppression, notes longues repliables, lien vers le dossier
  joueur et le profil Steam, recherche initiale lue depuis `?q=` (lien entrant du dossier
  joueur), actualisation silencieuse toutes les 30 s, affichage progressif par blocs de 30.
  Le dossier joueur
  `/players/[id]` affiche un encart « Compte Steam » avec le pseudo du registre, le
  badge de statut (Actif, Suspendu, Désactivé ou Non inscrit) et le lien vers
  `/modules/steam-accounts?q=<SteamID64>` ; sans compte lié, il affiche « Aucun compte
  Steam lié à ce dossier ». Le résumé (`id`, `steamId`, `displayName`, `status`) n’est
  renvoyé par `GET /api/players/:id` qu’avec `steam-accounts.view` (sinon message de
  permission requise) et les notes internes ne sont jamais exposées. La recherche du
  registre lit `?q=` comme source de vérité (navigation précédente/suivante, lien de menu
  sans filtre et saisie synchronisée dans l’URL) sans requête initiale non filtrée.
- Identité : `parseSteamAccountId` valide la plage individuelle Valve et dérive le
  SteamID32 et l’URL publique sans appel réseau. Le registre est désormais relié à la
  connexion Steam OpenID et à l’espace joueur (voir la mise à jour ci-dessous) : le statut
  Actif autorise l’espace joueur, Suspendu ou Désactivé bloque la connexion à l’espace
  joueur et révoque les sessions actives. Ce statut ne bloque pas la connexion au serveur
  de jeu (une sanction en jeu reste nécessaire) : il bloque uniquement l’espace joueur
  (pour les joueurs qui l’ont déjà ouvert ou qui tentent de s’y connecter) et l’envoi
  d’une récompense (`STEAM_ACCOUNT_INACTIVE`), refusée pour tout compte non actif.

Limites (périmètre initial) : UI non testée dans un navigateur réel ; registre local seul
avant l’ajout de l’espace joueur ; build non déployé en production.

## Mise à jour du 16 décembre 2026 — Récompenses en objets et véhicules

Le module Récompenses a été étendu aux primes en objets (arme/SWEP, quantité 1 à 10) et
en véhicules (quantité fixe 1), en plus de l'argent. La migration
`20261216040000_reward_items` ajoute l'enum `RewardKind` (`MONEY`, `ITEM`, `VEHICLE`),
les colonnes `kind`, `itemClass` et `quantity` sur `Reward` et `RewardGrant`, le montant
par défaut 0 pour les primes non monétaires, les valeurs d'enum `GIVE_ITEM` et
`GIVE_VEHICLE` et les index de type. Les primes existantes restent `MONEY` avec leur
montant.

- `scripts/audit-modules.mjs` : **29 contrôles Récompenses** (lecture protégée, création
  de primes argent/objet/véhicule avec le payload de l'interface, refus d'un objet sans
  classe et d'un véhicule avec montant, changements de type argent → objet → véhicule →
  argent avec le payload de l'interface, refus de `GIVE_MONEY`, `GIVE_ITEM` et
  `GIVE_VEHICLE` par l'endpoint générique, modification des primes, refus d'un joueur
  hors ligne, attribution des trois types à un joueur connecté, livraison et accusé des
  commandes `give_money`, `give_item` et `give_vehicle`, statuts `COMPLETED` avec
  instantané type/classe/quantité et statistiques par type, suppression des trois primes,
  page exportée).
- Vérifications complémentaires : `npm run typecheck` 0 erreur ; `npm test` 25/25 avec
  les constantes et libellés des types de récompense ; build API réussi ; export
  statique web réussi (67 pages, 65 fichiers HTML, `/modules/rewards` présent).
- Page `/modules/rewards` : choix du type dans le catalogue, classe GMod et quantité
  pour les objets, classe seule pour les véhicules (quantité fixée à 1 lors du changement
  de type), payload sans `amount` pour les types non monétaires, affichage du type, de la
  classe et de la quantité (y compris × 1) dans le catalogue, les attributions et
  l'historique, statistiques des quantités d'objets et de véhicules versés.
- Addon Lua 0.2.2 : commandes `give_money`, `give_item` et `give_vehicle`. `give_item`
  vérifie la classe via `weapons.GetStored` puis remet chaque exemplaire avec
  `Player:Give` ; `give_vehicle` vérifie la classe (entité scriptée ou liste `Vehicles`),
  crée et spawne l'entité près du joueur puis appelle `EnterVehicle`, avec suppression
  de l'entité si le spawn ou l'entrée échoue.

Limites : UI non testée dans un navigateur réel ; les commandes `give_money`, `give_item`
et `give_vehicle` n'ont pas été exécutées dans un serveur GMod/DarkRP réel ; build non
déployé en production.

## Mise à jour du 16 décembre 2026 — Connexion Steam OpenID et espace joueur

La migration `20261216050000_player_auth` ajoute la table `PlayerAuthSession` (session
joueur dédiée, jeton haché SHA-256) et la colonne `SteamAccount.lastLoginAt`. Le registre
staff `SteamAccount` est la référence de la connexion : Actif autorise l’espace joueur,
Suspendu ou Désactivé bloque l’accès à l’espace joueur et révoque les sessions joueur
actives, sans bloquer la connexion au serveur de jeu.

- `scripts/audit-modules.mjs` : **26 contrôles Comptes joueurs Steam** (dont espace joueur
  protégé sans session → 401, routes espace joueur exposées dans OpenAPI, initiation Steam
  OpenID avec cookie d’état httpOnly/SameSite=Lax, page `/compte` exportée ; voir
  l’ajustement du 16 décembre ci-dessous pour l’alimentation automatique des comptes).
- Vérification dédiée `scripts/audit-player-auth.mjs` (**36 contrôles**, faux fournisseur
  OpenID local et API de test isolée sur un port dédié) : 401 sans session (lecture et
  déconnexion), OpenAPI, redirection `checkid_setup` avec `identifier_select` et
  `return_to` sur le callback, cookie d’état `rc_psteam`, rejet sans cookie d’état ou avec
  état modifié, callback valide (`rc_ps` httpOnly/SameSite=Lax/chemin
  `/api/player-auth`), provisionnement d’un compte inconnu dans `SteamAccount` (pseudo du
  dossier joueur, créateur « Connexion Steam OpenID », `lastLoginAt`), session hachée
  SHA-256 liée au compte, `/me` limité au compte, au dossier de jeu, aux sanctions
  (libellés, statut actif, motif de levée) et aux appels du joueur (réponse de l’équipe,
  sanction liée), registre staff visible avec `lastLoginAt` et dossier lié, annotation
  interne du staff sans écraser pseudo ni session, absence de fuite (notes internes,
  preuves, identité du relecteur, autre joueur), cloisonnement des cookies staff/joueur,
  cookie joueur falsifié rejeté et effacé, déconnexion et révocation, `returnTo` externe
  ignoré, compte issu du dossier joueur relié (même identifiant, pseudo synchronisé,
  statut et notes conservés), passage
  Suspendu → session révoquée et `/me` → 401 `STEAM_ACCOUNT_SUSPENDED`, reconnexion
  Suspendu → `account_suspended` sans session et `lastLoginAt` inchangé, Désactivé →
  `account_disabled` sans session, audits `player.login` (provisionnement) et
  `player.login.blocked` (Suspendu et Désactivé) avec SteamID32 seulement, assertion
  falsifiée rejetée par `check_authentication`, réponse `is_valid:false` rejetée,
  fournisseur indisponible → `steam_unavailable`, annulation → `cancelled`, deux premières
  connexions concurrentes (un seul compte provisionné, deux sessions actives), session
  expirée refusée (`PLAYER_SESSION_EXPIRED`), suppression du compte Steam avec cascade
  des sessions et cookie refusé, au-delà de 500 comptes existants la connexion d’un
  nouveau compte reste acceptée (501e compte Actif créé, session ouverte, aucun plafond).
- Correction de l’interblocage des connexions simultanées : la transaction de connexion
  met à jour `SteamAccount.lastLoginAt` avant d’insérer `PlayerAuthSession`. L’ordre
  inverse prenait un verrou partagé sur le compte (clé étrangère) puis attendait son
  verrou exclusif, ce qui provoquait un P2034 aléatoire quand deux callbacks du même
  compte arrivaient ensemble. Le détail d’échec du contrôle concurrent est enrichi
  (redirections, cookies, sessions, pseudo). `scripts/audit-player-auth.mjs` : 36/36 sur
  5 exécutions consécutives ; le journal API indique le code Prisma en cas d’erreur
  inattendue.
- Le plafond de 500 comptes, qui refusait la connexion du 501e joueur
  (`accounts_limit`), est supprimé : le registre et la connexion n’ont plus de limite,
  la liste du registre n’est plus tronquée à 500 lignes et l’erreur `accounts_limit`
  n’existe plus. Le garde de session ne charge plus que `id`, `steamId32` et `status` du
  compte Steam (les notes internes ne sont plus lues à chaque requête joueur).
- Provisionnement centralisé dans `SteamAccountsService.findOrProvisionForPlayerLogin`
  (transaction sérialisable, sans plafond) ; les sessions joueur expirées ou révoquées
  depuis plus de 30 jours sont purgées par `MaintenanceService.applyRetention`.
- Vérifications complémentaires : `npm test` 26/26 ; `npm run typecheck` 0 erreur ; build
  API réussi ; export statique web réussi (68 pages, 66 fichiers HTML, `/compte`
  présent) ; migration appliquée (59 tables, 27 migrations) ;
  `scripts/audit-steam-accounts.mjs` 48/48 ; `scripts/audit-player-auth.mjs` 36/36 sur
  5 exécutions consécutives ; `scripts/audit-modules.mjs` 472/472.
- Interface `/compte` (page statique + `view.tsx`), liens « Espace joueur » dans l’en-tête
  et le pied public, le portail et la page de connexion staff, bouton « Se connecter
  avec Steam », messages d’erreur `steam_error` dédiés, compte Steam, dossier de jeu,
  statistiques, sanctions et appels ; `steam-account-card` et textes du registre staff
  mis à jour (`lastLoginAt`, blocage espace joueur) ; encart réciproque sur le dossier
  joueur et recherche initiale `?q=` du registre.
- Vérification navigateur réelle `/compte` (Chrome headless, **11 contrôles** sur
  l’export statique servi localement avec un faux fournisseur OpenID local) : page non
  connectée sans donnée joueur, clic sur « Se connecter avec Steam », retour sur
  `/compte` avec cookie `rc_ps` httpOnly/SameSite=Lax/chemin `/api/player-auth`,
  compte Actif, dossier de jeu, statistiques, sanctions et appels affichés, notes
  internes/preuves/identité staff/autre joueur masqués, session conservée au
  rechargement, passage Suspendu en session → accès bloqué et cookie effacé,
  reconnexion Suspendu → `account_suspended` sans session, Désactivé →
  `account_disabled` sans session, réactivation puis déconnexion (session révoquée),
  aucune erreur JavaScript.
- Vérification navigateur réelle dossier joueur ↔ registre après refactorisation (Chrome
  headless via Next dev, **7 contrôles**) : encart Compte Steam (pseudo, badge Actif puis
  Suspendu), lien vers `/modules/steam-accounts?q=<SteamID64>`, recherche préremplie et
  filtrée sur le seul compte, retour au registre sans `?q=` réinitialisant la recherche,
  badge Non inscrit et message dédié sans compte, note interne masquée, aucune erreur
  JavaScript. Build non déployé en production.

## Mise à jour du 16 décembre 2026 — Comptes Steam alimentés automatiquement

La création et la suppression manuelles d’un compte Steam par le staff sont retirées
(`POST /api/steam-accounts` et `DELETE /api/steam-accounts/:id` ne sont plus exposés,
réponse 404). Le staff consulte les comptes et modifie seulement le statut et les notes
(`PATCH /api/steam-accounts/:id`) ; le pseudo et le SteamID64 sont en lecture seule.

- Alimentation automatique : un compte est créé à la première connexion Steam OpenID
  (`createdByLabel` « Connexion Steam OpenID ») ou à l’ingestion d’un dossier joueur par
  l’agent (`POST /api/agent/players`, `syncFromPlayerDossiers`, `createdByLabel`
  « Dossier joueur »), avec le statut Actif et sans note. Le pseudo suit le dossier joueur
  lors des synchronisations et des connexions suivantes, sans écraser le statut ni les
  notes internes. Les comptes ne sont jamais supprimés par le staff.
- API : `GET /api/steam-accounts` inchangé (`q`, `scope`, `accounts`, `stats`), `PATCH`
  n’accepte que `status` (Actif/Suspendu/Désactivé, insensible à la casse) et `notes`
  (1000 caractères max, `null` pour effacer) ; tout autre champ est refusé en 400. Audit
  `steam-account.updated` uniquement, avec instantanés avant/après et SteamID32 sans
  SteamID64 complet ; aucune modification si rien ne change.
- Interface `/modules/steam-accounts` : modale d’édition seule (SteamID64 et pseudo en
  lecture seule, statut et notes), source du compte affichée, aucun bouton « Nouveau
  compte » ni « Supprimer ».
- Libellés du statut : dans le registre, dans la modale et sur le dossier joueur,
  Suspendu ou Désactivé est présenté comme bloquant uniquement l’espace joueur (pour les
  joueurs qui l’ont déjà ouvert ou qui tentent de s’y connecter, sessions actives
  révoquées) et l’envoi d’une récompense, jamais la connexion au serveur de jeu.
- Vérifications : `scripts/audit-steam-accounts.mjs` **48/48** ;
  `scripts/audit-modules.mjs` **472/472** (dont 26 contrôles Comptes joueurs Steam et le
  parcours agent → dossier joueur → compte Steam avec resynchronisation d’un joueur
  renommé : pseudo mis à jour, statut Suspendu et notes conservés) ;
  `scripts/audit-player-auth.mjs` **36/36** sur 5 exécutions consécutives (dont connexion
  d’un compte issu du dossier joueur avec pseudo synchronisé et notes conservées) ;
  `npm test` 26/26 ; `npm run typecheck` 0 erreur ; build API et export statique web
  réussis.

## Conclusion

Le catalogue local contient **42 modules `live`**, **0 module `partial`** et **0 module
`planned`**, et les **472 contrôles locaux** passent (dont 36 contrôles dédiés à l’espace
joueur Steam OpenID et 48 pour le registre Steam). Le dernier déploiement en production
(13 novembre 2026) contient 27 modules `live` et ne comprend pas encore le portail joueur,
les récompenses (y compris objets et véhicules), les appels de sanctions, les rapports
personnalisés, les thèmes personnalisés, les widgets du tableau de bord, le marketplace
de modules, le journal de bord, les sondages internes, les événements RP, la base de
connaissances, les recrutements, le planning staff, les objectifs d’équipe, les comptes
joueurs Steam ni l’espace joueur Steam OpenID.
Discord et Pterodactyl sont validés en production. Les limites restantes sont externes au
code du catalogue : aucun serveur GMod réel n’a encore envoyé de heartbeat, aucun webhook
Discord n’a été fourni et aucune clé de fournisseur IA n’est configurée. Ces points ne
sont pas déclarés validés.
