# Discord — application, OAuth et commandes slash

État au **13 novembre 2026** : l’application réelle **REDCORE** est configurée en
production. Le `PING` du portail a été accepté, la liaison OAuth du compte
`pilon.666` est enregistrée et la commande `/redcore` est publiée sur le serveur
`⚡ • Marseille Roleplay | Garry's Mod`. Le module est passé `live` après le test
réel de `/redcore serveur`.

## 1. Ce qui est implémenté

| Fonction | Backend | Interface |
| --- | --- | --- |
| Webhook Patch notes / messages staff | existant, chiffré | page Discord |
| Application Discord (client ID, secret, bot token, clé publique) | `GET/PUT /api/discord/integration` | Paramètres → Intégrations |
| Secrets | AES-256-GCM, jamais renvoyés en clair | champs masqués |
| Liaison OAuth | `GET /api/discord/oauth/start`, callback public avec état HMAC | bouton « Lier mon compte » |
| Déliaison | `DELETE /api/discord/link` | bouton « Délier » |
| Enregistrement des commandes | `POST /api/discord/commands/register` | bouton « Enregistrer les commandes » |
| Interactions Discord | `POST /api/discord/interactions` | endpoint à déclarer dans Discord |
| Commandes | `/redcore joueur`, `sanctions`, `serveur`, `liaison` | réponses embed / éphémères |

Les commandes sont réservées aux membres du serveur Discord disposant de
`ADMINISTRATOR` ou `MANAGE_GUILD`. Les données joueur ne sont donc pas exposées à
un membre quelconque du serveur.

## 2. Configuration dans le portail Discord

Créer ou ouvrir l’application sur <https://discord.com/developers/applications>,
puis renseigner :

### OAuth2

- **Redirect** :
  `https://redcore.bl-host.site/api/discord/oauth/callback`
- Scope utilisé : `identify`
- Copier le **Client ID** et le **Client Secret**.

### Bot

- Copier le **Bot Token** (ne jamais le coller dans le chat).
- Inviter le bot sur le serveur Discord avec les scopes
  `bot` et `applications.commands`.
- Le bot doit être présent sur le serveur pour enregistrer des commandes de
  guilde (`guildId` renseigné).

### General Information

- Copier l’**Application ID** (client ID).
- Copier la **Public Key** (hexadécimale de 64 caractères).
- Déclarer l’**Interactions Endpoint URL** :
  `https://redcore.bl-host.site/api/discord/interactions`

Discord envoie immédiatement un `PING` signé à cette URL. Le endpoint vérifie la
signature Ed25519 sur le **corps brut** et répond `{"type":1}`.

## 3. Configuration dans REDCORE

1. Se connecter avec un compte disposant de `discord.manage`.
2. ouvrir **Paramètres → Intégrations → Application Discord**.
3. Renseigner :
   - Client ID
   - Client Secret
   - Bot Token
   - Public Key
   - Guild ID (optionnel ; recommandé pour des commandes immédiatement disponibles)
   - Application active
4. Enregistrer.
5. Cliquer sur **Enregistrer les commandes**. Sans `guildId`, Discord publie les
   commandes globalement, ce qui peut prendre du temps à apparaître. Avec un
   `guildId`, l’enregistrement remplace les commandes de guilde et vide les
   éventuelles commandes globales de la même application pour éviter les doublons.
6. Cliquer sur **Lier mon compte** et autoriser Discord.
7. Dans Discord, tester `/redcore serveur`.

Le même état est visible sur **Discord** dans le menu principal : application,
compte lié, webhook et capacités.

## 4. Sécurité

- Le client secret et le bot token sont chiffrés côté API avec
  `APP_ENCRYPTION_KEY` (AES-256-GCM) et ne sont jamais renvoyés au navigateur.
- Le callback OAuth exige une session REDCORE active. L’état signé HMAC est lié à
  l’utilisateur de cette session et expire après 10 minutes : un état généré par
  un autre compte est refusé, ce qui bloque une liaison OAuth forcée.
- Le jeton OAuth Discord n’est pas persisté : il sert uniquement à lire
  l’identité (`id`, `username`, avatar).
- La signature des interactions est vérifiée avec la clé publique Ed25519, sur
  le corps brut, avec une tolérance d’horodatage de 5 minutes.
- L’endpoint `/api/discord/interactions` est le seul exempté de la protection
  CSRF pour les écritures : Discord n’envoie pas de cookie et l’authenticité
  repose exclusivement sur la signature.
- Un compte Discord ne peut être lié qu’à un seul compte REDCORE et inversement.
- Les commandes sont réservées aux permissions de gestion du serveur Discord.
- Chaque configuration, liaison, déliaison et publication de commandes est
  journalisée dans l’audit.

## 5. Dépannage

| Symptôme | Cause probable |
| --- | --- |
| `401 DISCORD_SIGNATURE_INVALID` | Public Key incorrecte, endpoint différent ou proxy qui modifie le corps |
| `503 DISCORD_INTERACTIONS_NOT_CONFIGURED` | application absente ou désactivée |
| `503 DISCORD_NOT_CONFIGURED` sur OAuth | application non enregistrée |
| `409 DISCORD_ACCOUNT_ALREADY_LINKED` | ce compte Discord est déjà lié à un autre compte REDCORE |
| commandes absentes | commandes non enregistrées, bot absent du serveur, mauvais `guildId`, ou propagation globale |
| commandes en double | commandes globales et commandes de guilde encore actives ; cliquer sur **Enregistrer les commandes** après déploiement du correctif : le backend vide la portée globale quand un `guildId` est configuré |
| OAuth `redirect_uri` invalide | l’URL de redirection ne correspond pas exactement à celle du portail |
| Callback renvoie vers `?discord=error` | session REDCORE expirée pendant l’autorisation, état expiré ou compte Discord déjà lié |
| `403` sur l’interaction | l’endpoint a été appelé avec une origine non Discord ; ce n’est pas le chemin normal |

## 6. Validation production (13 novembre 2026)

| Contrôle | Preuve |
| --- | --- |
| Application réelle | `REDCORE`, client ID `1570267188823326730` |
| Interactions Endpoint | `https://redcore.bl-host.site/api/discord/interactions`, sauvegarde acceptée par Discord (PING) |
| OAuth Redirect | `https://redcore.bl-host.site/api/discord/oauth/callback`, valeur exacte enregistrée |
| Liaison OAuth | compte `pilon.666` (`Nexou`, `1362471495204474950`) lié, audit `discord.account.linked` |
| Commandes | commande de guilde `/redcore` enregistrée sur `1425146368623644794`, options `joueur`, `sanctions`, `serveur`, `liaison` |
| Exécution réelle | `/redcore serveur` exécutée par le propriétaire, réponse du bot reçue |
| Pterodactyl | clés validées, 8 serveurs listés, ressources réelles du serveur `MarseilleRP | Garry's Mod` (`013bc0af`) |
| Déploiement | build 27 `live` déployé le 13 novembre 2026 à 17:44 CET ; endpoint actif (401 sans signature), page Intégrations sans badge `partiel` |

### Correctif doublon — déploiement du 15 novembre 2026

Le service compilé `dist/discord/discord-application.service.js` a été déployé
seul en production (le web et la couche commerciale n’ont pas été redéployés).
La version précédente est conservée dans
`redcore-api/dist/discord/discord-application.service.js.old-20261115000503`.

| Contrôle | Résultat |
| --- | --- |
| Hash distant | `9c0e1f824f97f0a7184283153a4e15e0f47b4a4e2d16035ed2c28d624a345111`, identique au build local |
| API après redémarrage | `GET /api/health` → `200`, base `up`, uptime réinitialisé |
| Portée globale Discord | `0` commande |
| Portée de guilde `1425146368623644794` | `1` commande `redcore` avec `joueur`, `sanctions`, `serveur`, `liaison` |
| Helper temporaire | supprimé |

La portée globale a été vidée via l’API Discord. Le correctif garantit qu’une
nouvelle publication avec `guildId` vide aussi cette portée avant d’installer
les commandes de guilde. Un rafraîchissement complet du client Discord
(`Ctrl+R` ou redémarrage) peut rester nécessaire pour faire disparaître une
suggestion déjà mise en cache localement.

### Validation locale complémentaire (14 novembre 2026)

Un harness local a signé des interactions Ed25519 avec une paire de clés de test
et appelé le service Discord compilé, avec un Prisma simulé :

| Contrôle | Résultat |
| --- | --- |
| `/redcore joueur` avec `ADMINISTRATOR` | PASS — embed joueur |
| `/redcore sanctions` avec `ADMINISTRATOR` | PASS — embed sanctions |
| `/redcore serveur` avec `MANAGE_GUILD` | PASS — embed serveur |
| `/redcore liaison` avec `ADMINISTRATOR` | PASS — réponse éphémère |
| Les 4 sous-commandes avec `permissions=0` | PASS — refus éphémère et **0 lecture en base** |
| Membre avec permissions ordinaires (`VIEW_CHANNEL`, `SEND_MESSAGES`) | PASS — refus éphémère, **0 lecture en base** |
| Interaction sans `member` (DM) | PASS — refus éphémère, aucune donnée exposée |

Cette validation couvre le routage, le contrôle de permission et l’absence de
lecture avant autorisation. Elle ne remplace pas un test dans le client Discord :
le payload réel de Discord et le comportement avec un second compte non staff
restent à confirmer.

### Reste à couvrir

- Exécuter les quatre sous-commandes dans le client Discord réel, avec un compte
  autorisé puis un second compte sans `ADMINISTRATOR`/`MANAGE_GUILD`.
- Confirmer que Discord transmet bien les permissions calculées du membre dans
  le champ `member.permissions` sur le serveur cible.
- Le webhook Discord et le serveur GMod réel restent hors de ce périmètre.

### Webhook — contrôle du 15 novembre 2026

Le bot a tenté de créer un webhook de test dans les salons `commandes`,
`annonces-développement`, `logs-discord`, `chat-developpeurs` et
`moderator-only`. Discord a répondu **403 Missing Permissions** (`50013`) dans
chacun : le bot n’a pas `Gérer les webhooks`. Le webhook doit donc être créé par
le propriétaire du serveur (Paramètres du salon → Intégrations → Webhooks) ou le
bot doit recevoir cette permission. Aucun webhook n’a été conservé.
