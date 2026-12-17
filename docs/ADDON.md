# Addon REDCORE pour Garry's Mod

## 1. Installation

1. Copier le dossier `addon/redcore` dans `garrysmod/addons/redcore` du serveur.
2. Ajouter dans `garrysmod/cfg/server.cfg` (ou dans le fichier désigné par la ConVar
   `servercfgfile`) :

```cfg
redcore_api_url      "https://redcore.bl-host.fr"
redcore_server_id    "IDENTIFIANT_DU_SERVEUR"
redcore_token        "rcag_..."
redcore_staff_groups "superadmin,admin"
redcore_allow_console 1
sv_hibernate_think   1
```

GMod exécute `server.cfg` avant de charger les addons : les ConVars `redcore_*`
n’existent pas encore et leurs lignes sont ignorées. Depuis l’addon 0.2.5, si les
ConVars sont vides après le chargement de la carte, l’addon demande au moteur de
ré-exécuter `server.cfg` (ou le fichier désigné par `servercfgfile`), attend un
court délai puis démarre l’agent. Aucun fichier Lua séparé n’est nécessaire.

Lua ne peut pas relire `server.cfg` (`file.Open` refuse ce fichier) : l’addon passe
par la commande console `exec`. `server.cfg` est donc exécuté une seconde fois au
démarrage, et à chaque `redcore_restart`. Ses commandes doivent rester idempotentes :
évitez `lua_run` ou toute commande à effet de bord irréversible.

`sv_hibernate_think 1` est indispensable sur un serveur vide : sans lui, GMod
hiberne et gèle les timers Lua, donc l’agent cesse d’envoyer les heartbeats.
L’addon 0.2.5 le force aussi au démarrage de l’agent.

Au démarrage, le premier heartbeat sert de sonde : si Steam HTTP n’est pas encore
prêt, l’addon réessaie toutes les 2 s sans afficher d’erreur (réseau ou HTTP) pendant
20 s. Au-delà, les erreurs sont affichées et la synchronisation initiale (événement
ONLINE, addons, sanctions, console) se fait au premier heartbeat réussi. La ligne
`[REDCORE] Agent 0.2.5 connecte a l API (HTTP 200).` confirme que l’agent communique
avec l’API.

3. Redémarrer le serveur. La console doit afficher `[REDCORE] Agent 0.2.5 demarre`,
puis `[REDCORE] Agent 0.2.5 connecte a l API (HTTP 200).`.

Le jeton se génère dans **Serveurs → (serveur) → Agent → Regenerer**. Il n'est affiché
qu'une seule fois. Ne le placez jamais dans un fichier client ni dans un dépôt.

### ConVars

| ConVar | Défaut | Rôle |
| --- | --- | --- |
| `redcore_api_url` | vide | URL de base de l'API, sans `/api` |
| `redcore_server_id` | vide | Identifiant du serveur dans REDCORE |
| `redcore_token` | vide | Jeton agent `rcag_…` |
| `redcore_staff_groups` | `superadmin,admin` | Groupes autorisés à ouvrir le menu |
| `redcore_allow_console` | `1` | Autorise l'exécution console distante |
| `redcore_allow_lua` | `0` | Autorise l'exécution des déploiements Lua approuvés depuis REDCORE |
| `redcore_heartbeat_interval` | `15` | Secondes entre deux heartbeats (min. 5) |
| `redcore_players_interval` | `10` | Secondes entre deux instantanés joueurs (min. 5) |
| `redcore_debug` | `0` | Journalisation verbeuse |
| `redcore_anticheat` | `1` | Active les détecteurs anticheat |
| `redcore_ac_speed_max` | `850` | Vitesse horizontale maximale (unités/s) |
| `redcore_ac_damage_max` | `300` | Dégâts unitaires maximaux |
| `redcore_ac_headshot_ratio` | `0.85` | Ratio de tirs à la tête avant alerte |
| `redcore_ac_min_hits` | `15` | Tirs minimum avant analyse du ratio |
| `redcore_ac_prop_limit` | `25` | Props maximum sur 10 s |
| `redcore_ac_chat_limit` | `8` | Messages maximum sur 10 s |
| `redcore_ac_money_delta` | `250000` | Gain d'argent maximal sans transaction |

`redcore_token` est une ConVar protégée en lecture client : l'addon ne la transmet jamais
à un joueur.

## 2. Ce que l'agent envoie

| Requête | Fréquence | Contenu |
| --- | --- | --- |
| `POST /api/agent/heartbeat` | 15 s | version, carte, gamemode, joueurs, slots, FPS, uptime |
| `POST /api/agent/players` | 10 s (+ sur connexion) | SteamID64, pseudo, métier, ping, argent, vie, armure, position, staff |
| `POST /api/agent/console` | 5 s si file non vide | lignes `AGENT`, `COMMAND`, `SYSTEM` |
| `POST /api/agent/detections` | 5 s ou sur alerte critique | détections anticheat (règle, SteamID, sévérité, preuves) |
| `POST /api/agent/events` | à l'événement | `ONLINE`, `OFFLINE`, `LUA_ERROR` |
| `POST /api/agent/addons` | au démarrage | addons Workshop détectés |
| `GET /api/agent/commands` | 5 s | commandes en attente ou `DELIVERED` non confirmées depuis plus de 30 s (reprise) |
| `POST /api/agent/commands/:id/result` | après exécution (réessayé si échec réseau) | `DONE`/`FAILED` + sortie |
| `GET /api/agent/sanctions` | 5 min | cache local des sanctions actives |
| `GET /api/agent/screen-requests` | 1 s | joueurs dont l'écran est observé par le staff |
| `POST /api/agent/screens` | ~2 images/s max par joueur observé, ralenti si l'envoi ou la capture est lent | image JPEG base64 (mémoire API éphémère) |

Toutes les requêtes portent `x-redcore-server` et `x-redcore-token`.

## 3. Commandes supportées

| Type | Payload | Effet |
| --- | --- | --- |
| `console` | `{ command }` | `game.ConsoleCommand` (une seule ligne sans `;`, blocage de `quit`/`exit`/`restart`, `lua_*`, `redcore_*` et `rcon_password`, désactivable) |
| `kick` | `{ steamId, reason }` | `Player:Kick` |
| `message` | `{ steamId, text }` | message privé en chat |
| `announce` | `{ text }` | annonce globale |
| `teleport` | `{ steamId, x, y, z }` | téléportation administrative |
| `slay` | `{ steamId }` | `Player:Kill` |
| `freeze` / `unfreeze` | `{ steamId }` | `Player:Freeze` |
| `set_job` | `{ steamId, job }` | changement de métier DarkRP (si DarkRP chargé) |
| `give_money` | `{ steamId, amount, reason }` | prime en argent en jeu via `Player:addMoney` (si DarkRP chargé) |
| `give_item` | `{ steamId, itemClass, quantity, reason }` | remet 1 à 10 armes/SWEP via `Player:Give` (classe enregistrée dans `weapons`) |
| `give_vehicle` | `{ steamId, itemClass, quantity: 1, reason }` | crée et spawne un véhicule près du joueur puis le fait monter dedans (`EnterVehicle`) |
| `sync_sanctions` | — | force la synchronisation des sanctions |

`give_money`, `give_item` et `give_vehicle` (addon 0.2.2) n'ont pas encore été exécutés
dans un serveur GMod/DarkRP réel. `give_money` appelle `Player:addMoney` de DarkRP et
refuse l'action si DarkRP n'est pas chargé. `give_item` vérifie que la classe est une
arme/SWEP connue avant de remettre chaque exemplaire ; `give_vehicle` vérifie que la
classe est un véhicule connu (`scripted_ents` ou liste `Vehicles`), refuse le spawn ou
l'entrée en cas d'échec et supprime l'entité créée si le joueur ne peut pas monter.

`lua` (exécution ad-hoc) est **refusé par l'API** (`LUA_EXEC_DISABLED`) jusqu'au Studio et
au pipeline de déploiement (Phase 5), qui exigeront une validation humaine.

La sortie des commandes console n'est pas capturable en Lua. L'agent renvoie donc un
accusé explicite, pas une sortie inventée.

## 4. Sanctions et cache local

- L'agent télécharge les sanctions actives toutes les 5 minutes et les conserve en
  mémoire.
- À la connexion, un `ban`, `tempban` ou `blacklist` actif entraîne une expulsion avec le
  motif.
- `mute` et `gag` bloquent le chat (`PlayerSay`), y compris après reconnexion tant que la
  sanction est active.
- Si le backend est indisponible, le dernier cache reste appliqué : les règles essentielles
  survivent à une coupure.
- L'agent applique les `ban`, `tempban` et `blacklist` à la connexion, bloque le chat
  pour `mute`/`gag`, applique `jail` si DarkRP expose `arrest`/`unArrest` (libération
  à expiration ou à révocation) et affiche `warn` en chat. Ces deux derniers points
  restent à valider sur un serveur GMod réel.

## 5. Menu en jeu

Commandes : `/redcore`, `!redcore` ou `redcore_menu` (console).

Onglets : `SELF`, `PLAYERS`, `REPORTS`, `SERVER`, `SETTINGS`, `TOOLS`, `ANTICHEAT`.
L'onglet `ANTICHEAT` affiche l'état du moteur, le nombre de détections et la dernière
alerte ; il ne permet aucune sanction automatique.

- `PLAYERS` : liste en direct, expulsion, slay, freeze/unfreeze, téléportation vers le
  joueur, ramener le joueur, message privé.
- `REPORTS` : rappelle que `/report` crée un vrai ticket, consultable dans REDCORE > Tickets.
- `SERVER` : nom, carte, gamemode, joueurs, état de l'agent, dernier heartbeat, préfixe du jeton et URL API.
- `SETTINGS` : rappelle que la configuration se fait dans `server.cfg` et comment lancer le diagnostic.
- `TOOLS` : copier son SteamID64, ouvrir le panneau, rafraîchir.

Chaque action est **revalidée côté serveur** (`RC.IsStaff`, cible protégée si superadmin)
et journalisée dans la file de console remontée au backend.

## 6. Écran en jeu et actions depuis le site

Depuis l'addon 0.2.5, le dossier joueur du site (`/players/[id]`) permet au staff autorisé
de voir l'écran en jeu d'un joueur connecté et d'agir sur lui :

- **Temps réel et état de l’agent** : la fiche joueur se met à jour par WebSocket
  (statut, ping, métier, sanctions créées ou levées) avec un rafraîchissement de secours
  toutes les 15 s. Un badge et un bandeau explicite signalent quand l’agent du serveur
  est hors ligne, antérieur à 0.2.5 ou sans version exploitable ; l’observation d’écran
  est alors désactivée et le bandeau renvoie au diagnostic serveur pour les porteurs de
  `servers.view`.
- **Écran en jeu** (`players.screen`, accordée par défaut à ADMIN et MODERATOR ; OWNER
  conserve le joker) : bouton « Regarder l'écran » qui demande une capture au serveur
  (jusqu'à ~2 images/s), lequel la demande au client cible. Le client adapte la qualité
  JPEG à la résolution, au poids de l'image et au temps de capture, avec une nouvelle
  tentative immédiate à qualité réduite si l'image dépasse 580 Ko. Une capture de plus
  de 28 ms est signalée au serveur. Le serveur adapte aussi le rythme : un signal de
  charge, un envoi lent ou en échec espace les captures pour limiter l'impact sur la
  machine et la connexion du joueur, puis revient progressivement à 0,5 s. Le site
  sonde l'API toutes les 250 ms avec la dernière révision reçue : tant que l'image n'a
  pas changé, l'API répond sans renvoyer l'image, et la nouvelle image est décodée
  avant affichage pour éviter les clignotements. L'image JPEG est envoyée par morceaux
  (limite net de 64 Ko), transmise à l'API en base64 et conservée uniquement en mémoire
  pendant l'observation (jamais en base ni sur disque). Le suivi s'arrête au clic sur
  « Arrêter », à la fermeture de la page ou après 15 s sans renouvellement. Pendant
  l'observation, le bandeau du joueur reste affiché même si un envoi ralentit ; le
  serveur lui envoie un arrêt explicite dès que l'observation cesse (délai de secours
  de 16 s).
- **Transparence** : le joueur reçoit `Un membre du staff observe votre ecran en jeu.`
  dans son chat et voit un bandeau « Ecran observe par le staff REDCORE » tant que
  l'observation dure. Le début et la fin de l'observation sont inscrits au journal d'audit
  (`player.screen.watch`, `player.screen.stop`).
- **Actions sur le joueur** (`players.action`) : message privé, expulsion (motif),
  freeze, libération, slay et téléportation par coordonnées, envoyés à l'agent via la file
  de commandes (`/servers/:id/commands`). Le bouton « Sanctionner » (`sanctions.manage`)
  crée un `WARN`, `KICK`, `JAIL`, `MUTE`, `GAG`, `TEMPBAN`, `BAN` ou `BLACKLIST` avec
  portée réseau ou serveur actuel, puis resynchronise les agents.
- **Limites** : l'image ne contient pas les incrustations Steam/Discord et reste noire si
  le menu Échap est ouvert. Le client cible doit avoir téléchargé l'addon 0.2.5 (automatique
  à la connexion) ; un joueur avec un addon plus ancien ne répond pas aux demandes de
  capture. L'observation avec un vrai client GMod reste à valider en jeu.

## 7. Sécurité

- Aucun secret dans les fichiers client ; le jeton reste en ConVar serveur.
- `sv_permissions.lua` vérifie `IsSuperAdmin`/`IsAdmin`, les groupes configurés, puis ULX
  si présent.
- Les actions du menu ne peuvent pas viser un superadmin si l'auteur ne l'est pas.
- Le backend revérifie les permissions web avant de créer une commande ; un agent
  compromis ne peut pas élever un joueur.
- Commandes console : une seule ligne sans `\r`, `\n` ni `;`, liste de blocage étendue
  (`quit`, `exit`, `restart`, `_restart`, `rcon_password`) et refus de tout préfixe
  `lua_` ou `redcore_` (guillemets et préfixes `+`/`-` neutralisés), pour empêcher la
  modification du jeton, de l'URL API ou l'activation du Lua via l'agent ; téléportations
  limitées à des coordonnées finies dans `±32768`.
- Agent : sondages `/commands` et `/sanctions` non concurrents, envois console, économie
  et détections limités à une requête en vol, identifiants de commande validés. L'API
  repropose après 30 s une commande `DELIVERED` sans résultat ; l'agent garde un cache
  des commandes exécutées et renvoie leur résultat sans les réexécuter (et réessaie un
  résultat en échec sans relancer la commande). Les files console, économie et détections
  sont remises en file en cas d'échec d'envoi ; le gestionnaire d'erreurs Lua est protégé
  contre la récursion et les rafales. Un `/report` n'affiche « transmis » qu'après accord
  de l'API, sinon le joueur peut réessayer.
- Menu : actions limitées à 4 par seconde et par joueur, erreurs internes converties en
  refus, refus journalisés au plus une fois toutes les 3 s par joueur, ouverture d'URL
  limitée à `http://` ou `https://`.
- L'observation d'écran exige `players.screen` côté API, ne transmet jamais le jeton au
  client, ne demande la capture qu'au joueur ciblé, valide l'identifiant, les tailles,
  les dimensions, la somme des morceaux et la signature JPEG, absorbe les messages
  malformés, et ne garde les images qu'en mémoire. Une déconnexion annule la demande en
  cours et la réobservation notifie à nouveau le joueur.
- Limite : les actions du menu ne créent pas encore d'entrée d'audit web ; elles sont
  tracées dans la console du serveur (donc dans `ConsoleLog`). L'audit unifié arrive avec
  le module de sanctions.

## 8. Limites connues

- L'observation de l'écran en jeu (0.2.5) est une capture JPEG adaptative (jusqu'à
  environ 2 images/s, qualité et rythme réduits automatiquement si l'envoi est lourd),
  limitée au staff porteur de `players.screen`, signalée au joueur en jeu et jamais
  conservée. Elle ne capture pas les overlays Steam/Discord et reste noire si le menu
  Échap est ouvert. Elle n'a pas encore été testée avec un vrai client GMod.
- Les positions ne sont collectées que pour l'administration ; la rétention est contrôlée
  par le backend (`METRICS_RETENTION_DAYS` pour les métriques, purge à venir pour les
  positions historiques).
- L'agent ne remplace pas le panel : il ajoute une voie de commande et de télémétrie.
- L’addon 0.2.0 a été exécuté sur un serveur GMod réel de production : heartbeat
  continu, `redcore_status`, commandes console et cycle `DONE` vérifiés. Les actions
  nécessitant un joueur (jail, warn, sanctions à la connexion) restent à valider avec
  un client GMod connecté.
- Les détecteurs anticheat sont documentés dans `docs/ANTICHEAT.md` ; leur validation
  avec un vrai joueur reste indispensable avant d'activer une action automatique.

### Tests de non-régression de l'observation d'écran

`npm test` exécute aussi ces tests (ou `npm run test:addon` seul pour la partie Lua) :

- `apps/api/test/player-screen.test.mjs` : bail actif, expiration et renouvellement,
  arrêt manuel, observateurs multiples, TTL des images, refus hors ligne ou joueur
  inconnu, refus d’un agent antérieur à 0.2.5 ou sans version exploitable (409
  `AGENT_VERSION_UNSUPPORTED`), validation des images, révisions et réponse allégée
  `?since=`, entrées d'audit `player.screen.watch` / `player.screen.stop` et permission
  `players.screen` du contrôleur ;
- `addon/test/sv_screen.test.lua` : interrogation silencieuse, notification au joueur,
  expiration des demandes, réassemblage des morceaux, rejets (expéditeur, signature,
  tailles, en-têtes), envoi vers `/screens`, arrêt notifié au joueur et cadence adaptative
  (envoi lent, rapide, en échec ou capture lente signalée par le client) ;
- `addon/test/cl_screen.test.lua` : capture dans `PostRender`, qualité JPEG adaptative
  (44 en 1080p, 34 en 4K, baisse sur image lourde, nouvelle tentative si l'image dépasse
  580 Ko), signal de charge sur capture lente, découpage en morceaux de 24 Ko, bandeau
  HUD maintenu puis retiré sur arrêt explicite, annulation de l'envoi et refus des
  captures invalides ;
- `addon/test/sv_commands.test.lua` : blocage des commandes console multi-lignes,
  préfixes `lua_*`/`redcore_*` et commandes d'arrêt, coordonnées de téléportation
  finies et bornées, nettoyage des véhicules et action de menu en cas d'échec ;
- `addon/test/sv_agent.test.lua` : remise en file des lignes console et transactions
  après échec, verrous d'envoi console/économie, sondages `/commands` non concurrents,
  validation des identifiants, résultats de commandes réessayés sans réexécution,
  redélivrance dédupliquée, verrou `/sanctions`, reports et garde anti-récursion de
  `OnLuaError` ;
- `apps/api/test/agent-commands.test.mjs` : livraison des commandes `PENDING`, reprise
  des commandes `DELIVERED` non confirmées après 30 s et protection contre l'écrasement
  d'un résultat arrivé entre-temps ;
- `addon/test/sv_anticheat.test.lua` : détection d'alpha via le 4e retour de `GetColor`,
  envoi unique des détections, remise en file après échec HTTP ou refus de lancement,
  détection de commande réservée répétée ;
- `addon/test/sv_menu_net.test.lua` : permissions staff/cible protégée, limitation des
  refus et des actions menu, erreur interne convertie en refus, `/report` confirmé
  uniquement après accord API et cooldown libéré en cas d'échec ;
- `addon/test/sh_util.test.lua` : décodage JSON robuste (valeurs vides, non texte,
  réponse non table, erreur de décodage absorbée).

Les tests Lua tournent avec fengari, sans serveur Garry's Mod ; les tests API
utilisent un faux Prisma, un faux état temps réel et un faux journal d'audit.

### Tests de non-régression du journal de modération

`apps/api/test/player-moderation-log.test.mjs` vérifie l’agrégation du journal
unifié de la fiche joueur : actions envoyées avec leur résultat et leur statut
(en attente, transmise, terminée, échouée, expirée), sanctions actives, levées
ou expirées, observations d’écran avec auteur et heure, ordre chronologique et
masquage des observations sans permission `players.screen`. Il utilise un faux
Prisma, sans base réelle.

### Tests de non-régression du temps réel de la fiche joueur

`apps/api/test/player-realtime.test.mjs` vérifie la comparaison des versions de
l’agent (seuil 0.2.5, 0.2.10 supportée, version inconnue refusée), l’état de l’agent
en ligne, hors ligne ou obsolète exposé par `GET /players/:id`, la diffusion
`players:updated`, `sanctions:updated` et `agent:presence` aux bonnes permissions,
ainsi que l’émission de présence au heartbeat et à la bascule hors ligne.

## 9. Recette avec un serveur de test

La procédure complète pour préparer un serveur GMod `TEST`, un compte Steam
dédié, les scénarios sanctions et anticheat, et les preuves PASS/FAIL est dans
[GMOD-ACCEPTANCE.md](GMOD-ACCEPTANCE.md). Le kit est exposé par les commandes
`npm run gmod:prepare`, `gmod:seed`, `gmod:verify` et `gmod:cleanup`.

## 10. Dépannage et diagnostic

Depuis la version 0.2.0, trois commandes serveur ne révèlent jamais le jeton complet :

| Commande | Effet |
| --- | --- |
| `redcore_status` | Affiche l’URL API normalisée, le serveur, le préfixe du jeton, l’état en ligne, le dernier heartbeat, le dernier code HTTP et la dernière erreur. |
| `redcore_test` | Envoie immédiatement un heartbeat et affiche le résultat HTTP. |
| `redcore_restart` | Ré-exécute `server.cfg` (ou `servercfgfile`) pour recharger les ConVars, puis redémarre l’agent sans redémarrer le serveur. |

`redcore_api_url` est normalisée : un slash final ou un suffixe `/api` est retiré
proactivement, car l’addon ajoute lui-même `/api/agent`. Le message de démarrage
le signale si une correction a eu lieu.

| Symptôme | Cause probable |
| --- | --- |
| `Agent non configure` | ConVars absentes de `garrysmod/cfg/server.cfg` (ou du fichier `servercfgfile`), URL sans `http(s)://`, identifiant trop court ou jeton ne commençant pas par `rcag_` ; après correction dans `server.cfg` : `redcore_restart`. Vérifier aussi la console : les lignes `ConVars redcore_* non chargees au demarrage.` puis `Re-execution de server.cfg avant redemarrage de l'agent.` (ou le nom de `servercfgfile`) doivent précéder `Agent 0.2.5 demarre`, puis `Agent 0.2.5 connecte a l API (HTTP 200).` |
| `API HTTP 401` | Jeton révoqué, régénéré sur le site ou serveur mal identifié |
| `API HTTP 404` | `redcore_api_url` pointe vers une mauvaise base ; l’URL doit être l’origine du site, sans `/api` |
| `API HTTP 429` | Limiteur de l’API : attendre une minute |
| Aucune image d'écran | Vérifier que le serveur exécute bien l'addon 0.2.5 (`redcore_status` / version de l'agent), que le joueur est en ligne avec le menu Échap fermé et que le compte staff possède `players.screen`. La capture s'arrête si le joueur se déconnecte ou si l'onglet est masqué (bail de 15 s) ; le rythme ralentit automatiquement si les envois du joueur sont lents. |
| `Echec reseau vers ...` | Le serveur GMod ne joint pas `redcore_api_url`. Les échecs des 20 premières secondes (Steam HTTP pas encore prêt) sont silencieux et retentés toutes les 2 s ; au-delà, vérifier la valeur avec `redcore_status` : l’URL de production est `https://redcore.bl-host.fr`, sans `/api` (l’ancien domaine `redcore.bl-host.site` ne répond plus). Vérifier ensuite DNS, HTTPS et pare-feu, puis `redcore_test`. Après modification de `server.cfg` : redémarrer le serveur ou lancer `redcore_restart`. |
| Menu vide | Agent non configuré (le menu reste utilisable) ou joueur sans groupe staff |
| Aucune sanction | Table vide côté backend (normal en Phase 1) |
