# Anticheat REDCORE

## 1. Principe

Le moteur est **explicable et sous contrôle humain**. L'agent Lua détecte, le backend
valide, déduplique et calcule un score ; l'interface permet de confirmer ou d'écarter une
détection. **Aucune sanction automatique n'est active par défaut** : chaque règle est créée
avec l'action `NONE`. Une action `KICK`, `FREEZE` ou `SLAY` doit être configurée
explicitement par un administrateur disposant de `anticheat.manage`.

Le score de risque d'un joueur est agrégé par détection, plafonné à **100**. Une détection
répétée dans une fenêtre de **5 minutes** incrémente `occurrences` au lieu de créer un
doublon.

## 2. Règles (15)

Le catalogue partagé est `packages/shared/src/anticheat.ts` ; le seed injecte les mêmes
clés en base. Toute clé inconnue envoyée par un agent est rejetée.

| Clé | Règle | Catégorie | Sévérité | Poids | Seuil |
| --- | --- | --- | --- | ---: | ---: |
| `movement.speed` | Vitesse anormale | Déplacement | HIGH | 12 | 3 |
| `movement.teleport` | Téléportation suspecte | Déplacement | HIGH | 10 | 2 |
| `movement.noclip` | Noclip non autorisé | Déplacement | HIGH | 15 | 2 |
| `movement.fly` | Vol / apesanteur | Déplacement | HIGH | 12 | 3 |
| `combat.aim_snap` | Snap de visée | Combat | MEDIUM | 8 | 5 |
| `combat.headshot_ratio` | Ratio de tirs à la tête | Combat | MEDIUM | 8 | 1 |
| `combat.wallbang` | Tirs à travers les murs | Combat | LOW | 6 | 5 |
| `combat.damage_anomaly` | Dégâts anormaux | Combat | HIGH | 10 | 2 |
| `exploit.godmode` | Godmode / invulnérabilité | Exploitation | CRITICAL | 20 | 1 |
| `exploit.health_anomaly` | Santé hors limites | Exploitation | HIGH | 12 | 1 |
| `exploit.prop_spam` | Spam de props | Exploitation | MEDIUM | 8 | 3 |
| `exploit.invisible` | Invisibilité non autorisée | Exploitation | HIGH | 15 | 1 |
| `economy.money_inject` | Injection d'argent | Économie | CRITICAL | 18 | 1 |
| `chat.spam` | Spam du chat | Chat | LOW | 3 | 5 |
| `chat.command_abuse` | Abus de commandes | Chat | HIGH | 10 | 3 |

Les membres du staff, les bots et les joueurs en mode observateur sont exclus des
détecteurs côté Lua. Chaque règle possède un temps de recharge pour éviter le flood.

## 3. Cycle d'une détection

1. L'agent détecte un comportement et empile une entrée (file de 200 maximum).
2. `POST /api/agent/detections` envoie un lot de 40 entrées maximum, authentifié par le
   jeton d'agent du serveur. Un flush immédiat est déclenché sur une alerte `CRITICAL`.
3. Le backend valide la règle, crée le joueur si nécessaire, déduplique sur 5 minutes,
   incrémente le score de risque et journalise l'action.
4. La passerelle temps réel émet l'événement `anticheat:detection` ; la page anticheat
   actualise la liste sans rechargement.
5. Un opérateur ouvre le détail, consulte les preuves, puis **confirme**, **écarte** ou
   applique une action manuelle (kick, freeze, slay). Chaque décision est auditée.

Statuts : `OPEN` (à vérifier), `CONFIRMED` (validée), `DISMISSED` (écartée).

## 4. API et permissions

| Méthode | Route | Permission | Rôle |
| --- | --- | --- | --- |
| GET | `/api/anticheat` | `anticheat.view` | KPI, tendances 24 h, règles |
| GET | `/api/anticheat/detections` | `anticheat.view` | Liste filtrable et paginée |
| GET | `/api/anticheat/detections/:id` | `anticheat.view` | Détail, joueur, sanctions liées |
| PATCH | `/api/anticheat/detections/:id` | `anticheat.manage` | Confirmer / écarter |
| POST | `/api/anticheat/detections/:id/action` | `anticheat.manage` | Kick / freeze / slay |
| POST | `/api/anticheat/players/:steamId/action` | `anticheat.manage` | Action sur un joueur en ligne |
| POST | `/api/anticheat/players/:steamId/risk/reset` | `anticheat.manage` | Remise à zéro du risque |
| GET | `/api/anticheat/rules` | `anticheat.view` | Catalogue et configuration effective |
| PATCH | `/api/anticheat/rules/:key` | `anticheat.manage` | Poids, seuil, activation, action |
| POST | `/api/agent/detections` | jeton d'agent | Ingestion des lots Lua |

Les actions en jeu passent par une commande `AgentCommand` : le navigateur ne parle jamais
directement au serveur de jeu.

## 5. Interface

`/modules/anticheat` propose deux onglets : **Détections** (filtres statut, sévérité, règle,
recherche, pagination) et **Règles** (activation, poids, seuil, action). Le détail affiche
les preuves, l'historique du joueur, les sanctions et les actions disponibles selon les
permissions. Le module `sanctions` permet de créer un ban, mute, kick, jail, warn ou
blacklist et de révoquer une sanction ; les bans/mutes/kicks sont synchronisés aux agents.

## 6. ConVars Lua

| ConVar | Défaut | Effet |
| --- | ---: | --- |
| `redcore_anticheat` | `1` | Active les détecteurs |
| `redcore_ac_speed_max` | `850` | Vitesse horizontale maximale (unités/s) |
| `redcore_ac_damage_max` | `300` | Dégâts unitaires maximaux |
| `redcore_ac_headshot_ratio` | `0.85` | Ratio de tirs à la tête avant alerte |
| `redcore_ac_min_hits` | `15` | Nombre minimum de tirs analysés |
| `redcore_ac_prop_limit` | `25` | Props maximum sur 10 s |
| `redcore_ac_chat_limit` | `8` | Messages maximum sur 10 s |
| `redcore_ac_money_delta` | `250000` | Gain d'argent maximal sans transaction |

## 7. Sécurité et limites

- Aucune capture d'écran, aucun keylogger, aucune exécution Lua arbitraire depuis le web.
- Les détections sont des **indices** : une action automatique mal réglée peut sanctionner
  un joueur légitime. La politique par défaut est l'observation.
- La file Lua est bornée (200) et les lots sont bornés (40) pour éviter de saturer le
  serveur de jeu ou le backend.
- L'agent et le catalogue ont été validés statiquement et par la recette API ; **aucun
  serveur Garry's Mod réel n'était disponible** pour valider les détecteurs en jeu.
- Les actions automatiques doivent être testées sur un serveur de test avant activation en
  production.

Voir aussi `docs/ADDON.md`, `docs/ARCHITECTURE.md` et `docs/DEPLOYMENT-LUMENWEB.md`.
