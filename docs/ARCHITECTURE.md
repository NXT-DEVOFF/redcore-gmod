# Architecture REDCORE

## 1. Monorepo

```
apps/api        NestJS 10, Prisma, Socket.IO, cron
apps/web        Next.js (App Router), React, Tailwind CSS 4
packages/shared Catalogue de permissions, modules, types, constantes
addon/redcore   Addon Lua (agent serveur + menu Derma)
docs            Documentation
```

`@redcore/shared` est transpilé par Next (`transpilePackages`) et compilé en CommonJS
pour Nest. Il ne dépend d'aucun runtime : il peut être importé par le backend, le
frontend et les scripts.

## 2. Flux de requêtes

```
Navigateur ──▶ Next.js :3000 ──rewrite /api──▶ NestJS :4000 ──▶ Prisma ──▶ MariaDB
     │                                              │
     └── cookie httpOnly rc_at / rc_rt              └── Redis (cache + présence)
```

- Le navigateur ne connaît jamais l'URL interne de l'API ni un jeton.
- `apps/web/lib/api.ts` ajoute `credentials: include`, tente un refresh silencieux une
  fois sur `401`, puis propage une `ApiError` typée (`status`, `code`, `message`).
- Les erreurs backend suivent un format unique :
  `{ statusCode, code, message, details?, requestId }` (filtre global).

## 3. Agent Garry's Mod

```
Serveur GMod ──HTTP POST/GET──▶ /api/agent/* ──AgentAuthGuard──▶ AgentService
                                                                    │
                                              LiveState (mémoire/Redis) + Prisma
```

- Authentification par en-têtes `x-redcore-server` + `x-redcore-token`.
- Jeton `rcag_…` haché SHA-256 en base, préfixe de 16 caractères conservé pour l'UI.
- L'agent pousse : heartbeat/métriques, joueurs + positions, console, événements,
  addons, transactions économiques et reports `/report` ; il tire : commandes en attente
  et sanctions actives. Les positions sont persistées au plus une fois par minute.
- Les commandes sont livrées une seule fois (`PENDING → DELIVERED`), puis
  `DONE`/`FAILED` avec sortie.
- L'agent n'expose aucun secret au client : les ConVars sont lues côté serveur.

## 4. Temps réel (staff)

- `POST /api/realtime/ticket` exige une session, retourne un ticket éphémère (60 s).
- Socket.IO s'authentifie avec ce ticket ; le cookie `rc_at` n'est jamais lu par le JS.
- Événements : `server:updated`, `server:metrics`, `players:updated`, `console:line`,
  `command:result`, `notification`.
- Les handlers UI sont dans `apps/web/lib/use-realtime.ts` ; les abonnements serveur
  passent par `server:subscribe`. `server:updated` n'est émis qu'à la connexion de l'agent
  ou lors d'un vrai changement de statut, jamais à chaque heartbeat.

## 5. Modèle de données (31 tables métier)

| Groupe | Tables |
| --- | --- |
| Identité | `User`, `Role`, `RolePermission`, `Session`, `ApiKey`, `AuditLog` |
| Réseau | `GameServer`, `ServerEvent`, `ServerMetric`, `ConsoleLog`, `ServerAddon`, `AgentCommand` |
| Joueurs | `Player`, `PlayerIdentity`, `PlayerSession`, `PlayerJobStat`, `PlayerPositionSample` |
| Modération | `Sanction`, `Ticket`, `TicketMessage`, `InvestigationCase`, `CaseEntry` |
| DarkRP | `DarkrpJob`, `EconomyTransaction` |
| Exploitation | `Deployment`, `Automation`, `Backup` |
| Développement | `LuaSnippet` |
| Système | `PterodactylIntegration`, `ModuleState`, `Notification` |
| Sécurité | `AnticheatRule`, `AnticheatDetection`, `LoginAttempt` |

Toutes les tables utilisent des identifiants CUID, des horodatages et des index sur les
colonnes filtrées (`steamId`, `serverId`, `createdAt`, `status`).

## 6. Permissions

- Catalogue `PERMISSION_GROUPS` dans `packages/shared/src/permissions.ts`.
- Permission = `domaine.action` ; `domaine.*` et `*` sont supportés.
- `PermissionGuard` relit les permissions effectives **à chaque requête** (rôle + base),
  pas seulement au login : une révocation est immédiate.
- 5 rôles système : `OWNER` (joker), `ADMIN`, `MODERATOR`, `DEVELOPER`, `SUPPORT`.
- Hiérarchie : un compte ne peut pas agir sur un rôle de priorité supérieure ou égale, ni
  modifier son propre rôle/statut.
- Le menu Derma revalide `IsStaff` côté serveur pour chaque action ; masquer un bouton ne
  protège rien.

## 7. Serveurs et Pterodactyl

- `ServerView` agrège la base, l'état temps réel (LiveState) et la liaison Pterodactyl.
- Alimentation : `POST /servers/:id/power` → API client Pterodactyl → statut optimiste
  `STARTING`/`STOPPING`/`OFFLINE`, réconcilié par cron.
- Console : agent si en ligne, sinon Pterodactyl, sinon `409 NO_EXECUTION_PATH`.
- Déploiement : un extrait approuvé est envoyé à l'agent en commande `LUA` ; l'agent
  vérifie `redcore_allow_lua`, compile et exécute le code, puis renvoie le résultat. Le
  déploiement passe `APPROVED → DEPLOYING → SUCCEEDED/FAILED`. Le rollback crée un
  déploiement lié qui rejoue le dernier succès du même serveur et environnement.
- Ressources : lecture directe du panel (`cpu_absolute`, mémoire, disque, réseau).
- Clés chiffrées AES-256-GCM (`APP_ENCRYPTION_KEY`) ; `describeConfig()` ne renvoie que
  des préfixes masqués. Aucune requête Pterodactyl n'est émise depuis le navigateur.

## 8. Jobs planifiés

| Job | Rôle |
| --- | --- |
| Rétention | Purge des métriques/console au-delà de `METRICS_RETENTION_DAYS` |
| Agents hors ligne | Passe un serveur en `OFFLINE` après le seuil de heartbeat |
| Réconciliation Pterodactyl | Aligne le statut local sur l'état réel du panel |

## 9. Frontend

- Layout `(app)` protégé par `RequireAuth` ; sidebar filtrée par permissions.
- Pages livrées : dashboard, serveurs, joueurs, console, notifications, anticheat,
  sanctions, journaux, audit, paramètres, Player Monitor, carte live, heatmap, tickets,
  enquêtes, économie, DarkRP, addons, Studio Lua, assistant IA et déploiements. Les rares
  modules non commencés conservent une page d'attente honnête.
- Primitives UI : `components/ui/core.tsx` (Button, Card, Badge, Field, Input, Switch) et
  `components/ui/overlay.tsx` (Modal, EmptyState, StatCard, Tabs, Table, CopyButton…),
  réexportées par `components/ui.tsx`.
- Graphiques SVG maison (`components/charts.tsx`) : aucune donnée inventée, courbes issues
  des métriques réelles ou état vide explicite.

## 10. Sécurité et exploitation

- Helmet, CORS whitelist, `trust proxy`, `x-request-id` sur chaque réponse.
- CSRF par contrôle d'`Origin` sur les méthodes d'écriture ; `SameSite=Lax` en défense
  complémentaire.
- Rate limiting global et renforcé sur `/auth/login`, `/auth/refresh`.
- Anti-bruteforce : 5 échecs par e-mail ou 25 par IP sur 15 min → verrouillage 15 min
  (`LoginAttempt`, purge après 30 jours).
- Politique de mot de passe : 12 caractères minimum, majuscule, minuscule, chiffre et
  caractère spécial.
- En-têtes de sécurité au reverse proxy : HSTS, CSP, X-Frame-Options, Referrer-Policy,
  Permissions-Policy, X-Content-Type-Options.
- Ingestion agent validée par jeton, déduplication des détections et actions anticheat
  manuelles par défaut (`NONE`).
- Secrets : jamais dans le frontend, jamais dans les logs ; `.env` ignoré par Git.
- En production : HTTPS obligatoire, Redis dédié, sauvegardes MariaDB, supervision des
  crons et rotation des clés (`APP_ENCRYPTION_KEY` et `JWT_SECRET`).
- Limite assumée : la protection CSRF repose sur l'`Origin` et `SameSite` ; un déploiement
  multi-domaines doit ajouter chaque origine à `APP_ORIGIN`/whitelist.

## 11. Décisions techniques

- **Pas de Next SSR authentifié** : l'UI est client-rendered et parle à `/api` en
  same-origin. Cela simplifie les cookies et évite d'exposer l'API.
- **Agent en HTTP polling** : l'addon GMod ne fournit pas de client Socket.IO fiable ;
  le polling signé est robuste aux coupures et compatible avec `http.Post`/`HTTP`.
- **LiveState mémoire + Redis** : le dashboard reste réactif sans Redis en développement ;
  Redis est requis pour plusieurs instances API.
- **Aucun mock** : les pages vides expliquent pourquoi elles le sont.
