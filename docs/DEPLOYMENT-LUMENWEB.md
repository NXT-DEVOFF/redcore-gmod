# Déploiement REDCORE sur LumenWEB (Pterodactyl) — document historique obsolète

> **Archive historique — ne plus utiliser pour la production.** Depuis le
> 17 décembre 2026, REDCORE tourne sur le VPS `RedCore-Nexou`
> (`https://redcore.bl-host.fr`) avec SSH, systemd et nginx. La procédure
> actuelle est dans [DEPLOYMENT.md](DEPLOYMENT.md). Ce document conserve
> l'historique de l'ancien conteneur LumenWEB (`redcore.bl-host.site`).

Cible : **https://redcore.bl-host.site** (slot `Web | Redcore`, node
`kdevnode.bl-host.fr`). Le site DUC en production sur le même slot reste
intact et prioritaire.

## 1. Topologie effectivement en place

Un seul conteneur Docker (egg LumenWEB : nginx + php-fpm + cloudflared),
**sans accès shell** (exec et PTY refusés : le nœud n'autorise que SFTP).
Node.js 24 et npm sont présents dans l'image, et `shell_exec` est autorisé
côté PHP : c'est par PHP que l'API est installée, migrée et démarrée.

| Composant | Emplacement / valeur |
| --- | --- |
| Frontend (export statique Next) | `/home/container/webroot/redcore-web/` |
| API NestJS | `/home/container/redcore-api/` (dist, prisma, shared, .env) |
| Port interne de l'API | `127.0.0.1:4100` |
| Base de données | MariaDB 10.11.14, base `s5_marseillerp` (allouée au slot web) |
| Reverse proxy | `config/nginx.conf`, second `server` `redcore.bl-host.site` |
| Démarrage de l'API | `webroot/rc-boot.php`, déclenché par nginx |
| Journaux | `/home/container/logs/api.log`, `deploy.log`, `npm-install.log` |

## 2. Pièges de l'egg (vérifiés, à ne pas réintroduire)

1. **`root` réécrit au démarrage** : l'egg remplace toutes les lignes `root`
   par `$WEBSITE_ROOT` (`webroot`). Aucun `root` dédié donc : le frontend est
   servi via `location ^~ /redcore-web/ { alias ...; }` (l'`alias` survit).
2. **`try_files` = boucle 500** : avec des dossiers sans index, le fallback
   retombait sur lui-même. Remplacé par trois `rewrite ... last` explicites.
3. **Statut du fallback SPA** : `error_page 404 =200 /redcore-web/index.html;`
   au niveau `server` (le `=200` est indispensable, sinon le routeur client
   reçoit des 404).
4. **Routes dynamiques de l'export statique** : `/players/<id>` et `/servers/<id>`
   sont pré-rendues avec la sentinelle `unknown` (`players/unknown.html`,
   `servers/unknown.html` et leurs charges RSC `.txt`). Leur identifiant réel est
   relu dans l'URL par l'application. Sans réécriture du reverse proxy, ces URL
   tombent sur le fallback SPA (`index.html`, tableau de bord) et ni la fiche
   joueur ni l'écran en jeu ne s'affichent. Ajouter ces règles avant le fallback :

   ```nginx
   location ~ ^/players/[^/]+\.txt$ { rewrite ^ /redcore-web/players/unknown.txt last; }
   location ~ ^/players/[^/]+(?:\.html)?/?$ { rewrite ^ /redcore-web/players/unknown.html last; }
   location ~ ^/servers/[^/]+\.txt$ { rewrite ^ /redcore-web/servers/unknown.txt last; }
   location ~ ^/servers/[^/]+(?:\.html)?/?$ { rewrite ^ /redcore-web/servers/unknown.html last; }
   ```

   Le motif exige un segment après `/players/` : `/players` (annuaire) et
   `/players/<id>` ne se confondent pas. La query string (`?_rsc=…`) est conservée
   par `rewrite`. Après modification : `nginx -s reload -c /home/container/config/nginx.conf`.
   Contrôle : `curl -s https://<domaine>/players/<id> | grep -o 'players/%5Bid%5D/page-'`
   doit renvoyer le chunk de la fiche, pas celui de `index.html`.
5. **Pas de shell** : tout passe par `rc-task.php` (jeton, supprimé depuis) ou
   `rc-boot.php`; ne jamais compter sur SSH.
6. **`npm` exige `HOME`** : sans `HOME=/home/container`, npm échoue avec
   `uv_os_homedir returned ENOENT`.
7. **`npx` ne trouve pas les binaires locaux** : utiliser
   `./node_modules/.bin/prisma` (et `.../tsx`), pas `npx`.

## 3. Redémarrage et auto-démarrage

Au redémarrage du conteneur, nginx repart et l'API Node **ne tourne plus**.
Le premier appel à `/api/*` renvoie alors :

1. `502` en interne → `error_page 502 504 = @rc_boot` ;
2. `@rc_boot` exécute `rc-boot.php`, qui lance l'API si `127.0.0.1:4100`
   ne répond pas (secrets lus depuis `.env`, jamais en argument). Un verrou
   `flock` + une fenêtre de 20 s empêchent la tempête de démarrages : sans
   cela, chaque requête 503 lançait un processus Node supplémentaire ;
3. réponse `503 {"status":"starting","retryAfter":5}` ;
4. environ 15 s plus tard, `/api/health` répond `200` avec `database: up`.

Vérifié en conditions réelles après redémarrage du conteneur.

### 3 bis. Réglages nginx pour éviter les 502 intermittents

Un 502 HTML renvoyé par nginx (et non le JSON `503 starting` de `rc-boot.php`)
signifie que la requête n'a pas atteint l'API ou que le proxy n'a pas intercepté
l'erreur. À vérifier dans le `server` du domaine (production actuelle :
`redcore.bl-host.fr` ; le reste du document mentionne encore `.site`), pour le
préfixe `/api/` :

```nginx
upstream redcore_api {
    server 127.0.0.1:4100;
    keepalive 16;
}

location /api/ {
    proxy_pass http://redcore_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_connect_timeout 5s;
    proxy_send_timeout 60s;
    proxy_read_timeout 60s;
    proxy_intercept_errors on;
    error_page 502 504 = @rc_boot;
}
```

Si un bloc `upstream redcore_api` existe déjà dans `config/nginx.conf`,
réutiliser son nom au lieu d'en déclarer un second (nginx refuse les doublons).

Points importants :

- `proxy_http_version 1.1` + `Connection ""` + `keepalive 16` réutilisent les
  connexions vers Node au lieu d'en ouvrir une par requête (l'agent sonde
  `/api/agent/commands` en continu).
- L'API règle `keepAliveTimeout` à 65 s, soit plus que le `keepalive_timeout`
  nginx par défaut (60 s) : c'est nginx qui ferme la connexion inactive en
  premier, et Node ne coupe pas une socket au moment où nginx la réutilise
  (cause classique de 502 aléatoires).
- `proxy_intercept_errors on` est nécessaire pour que les 502/504 produits par
  l'API ou par le proxy soient remplacés par `@rc_boot` ; sans lui, nginx peut
  renvoyer sa page HTML `502 Bad Gateway` à l'agent.
- Ne pas inclure `503` dans `error_page` : l'API renvoie elle-même un JSON
  `503 DATABASE_UNAVAILABLE` quand la base est momentanément indisponible.
  L'intercepter masquerait ce diagnostic ; le `503 starting` est produit
  directement par `@rc_boot`.
- Après modification : `nginx -t -c /home/container/config/nginx.conf` puis
  `nginx -s reload -c /home/container/config/nginx.conf`. Si un 502 HTML
  persiste, consulter `/home/container/logs/api.log` (erreurs `Exception non
  geree`, `Promesse rejetee non geree`, `Base de donnees indisponible`) et
  vérifier que `rc-boot.php` arrive bien à relancer `node dist/main.js`.

## 4. Configuration

`/home/container/redcore-api/.env` (0600, généré sur le serveur, jamais
versionné ni affiché) : `NODE_ENV=production`, `APP_ORIGIN` et
`PUBLIC_SOCKET_URL` = `https://redcore.bl-host.site`, `API_PORT=4100`,
`DATABASE_URL` (mot de passe encodé en pourcent), `JWT_SECRET`,
`APP_ENCRYPTION_KEY`, `OWNER_*`, rétentions.

Le compte propriétaire est **nxt@bl-host.fr** (rôle OWNER, `permissions: ["*"]`).
`OWNER_PASSWORD` dans `.env` ne sert qu'à la **création initiale** du compte :
si le propriétaire a changé son mot de passe, cette valeur n'est plus la source
de vérité et le seed ne réinitialise pas un compte existant. Le mot de passe a été généré sur le serveur ; le fichier
`/home/container/redcore-api/COMPTE-PROPRIETAIRE.txt` (0600) a servi de relais
initial et peut être supprimé. Le script `scripts/set-password.js` permet de
définir un mot de passe sans redéployer :
`HOME=/home/container node scripts/set-password.js <email> <motdepasse>`
(il révoque aussi les sessions existantes du compte).

## 4 bis. État réel des modules (catalogue en base)

Le code courant enregistre 27 modules : **27 live** et **0 partiel**.
Discord dispose désormais du code OAuth, des commandes slash et de l’endpoint
d’interactions signé ; il reste à saisir l’application réelle et à la valider.
Les modules analytics, automatisations et backups disposent de leur API et de leur
page dédiée ; map, investigations, economy, darkrp, addons et api ont été complétés
lors de la phase 7. Aucun module n'est planifié. Le détail anticheat est dans
`docs/ANTICHEAT.md` et l'audit local dans `docs/AUDIT-MODULES.md`.

**État au 11 novembre 2026 :** la production `redcore.bl-host.site` a reçu le build
phase 7. Les migrations `20261111150000_phase7_operations` et
`20261111170000_query_performance` sont appliquées (9 migrations au total après l’ajout Discord), le
catalogue de 27 modules est seedé et l'API comme l'export statique ont été
redémarrés. Les contrôles publics passent. Le smoke authentifié du 11 novembre
2026 a réussi : login, dashboard, serveurs, joueurs, analytics, automatisations,
sauvegardes, contrôle CSRF et souscription WebSocket (`server:subscribe`) sont
validés. Le mot de passe propriétaire a été réinitialisé (2FA inactive) et le
nouveau secret est dans `/home/container/redcore-api/COMPTE-PROPRIETAIRE-NOUVEAU.txt`
(0600), à récupérer puis supprimer. Le `.env` a été resynchronisé avec ce mot
de passe (0600) et les sessions propriétaire existantes ont été révoquées.

**Mise à jour du 12 novembre 2026 :** le diagnostic agent et l’addon 0.2.0 ont été
déployés (API + export statique, sans migration). L’onglet Agent explique
l’absence de heartbeat, affiche le seuil réel et propose `redcore_status` /
`redcore_test`. Le cron ne recrée plus d’événement OFFLINE à chaque minute :
contrôle après redémarrage, dernier événement à 23:53:00 et aucun nouveau.
Le serveur `teste` reste hors ligne (dernier heartbeat le 11 novembre à 03:26,
version 0.1.0) : il faut démarrer le serveur GMod et y charger l’addon 0.2.0
avec les ConVars à jour. Le site ne peut pas fabriquer ce heartbeat.

**Mise à jour Discord du 13 novembre 2026 :** l’application réelle `REDCORE`
(client ID `1570267188823326730`) est configurée en production. Le `PING` du
portail Discord a été accepté, la liaison OAuth du compte `pilon.666` (`Nexou`)
est enregistrée et la commande de guilde `/redcore` est publiée sur
`1425146368623644794`. `/redcore serveur` a été exécutée avec une réponse du bot.
Le module Discord est passé `live` ; procédure et limites dans `docs/DISCORD.md`.

**Mise à jour Pterodactyl du 13 novembre 2026 :** l’intégration est active en
production. Les clés `ptla`/`ptlc` sont validées (latence 133 ms), 8 serveurs sont
listés et les ressources réelles de `MarseilleRP | Garry's Mod` (`013bc0af`) sont
lues : état `running`, CPU 2,287 %, RAM 143 Mo, uptime 218 287 705 ms. Les deux
serveurs (`MarseilleRP | DarkRP` et `teste`) portent encore le même identifiant
panel `013bc0af` ; corriger l’identifiant si ce sont deux serveurs distincts.

**Mise à jour catalogue du 13 novembre 2026 (17:44 CET) :** le build avec les 27
modules `live` et Discord `live` a été déployé en production (API + export
statique, sans migration). Les archives ont été extraites dans `webroot` et
`redcore-api`, les anciens répertoires conservés sous `.old-20261113164328`, puis
le conteneur `Web | Redcore` a été redémarré. Le File Manager de ce panel
n’affiche pas d’action « Unarchive » ; l’extraction a été faite par l’API client
`POST /api/client/servers/{uuid}/files/decompress` avec `{root, file}`. Contrôles
après redémarrage : `/api/health` 200 (base `up`), 27/27 modules `live`,
paramètres sans badge `partiel`, ressources Pterodactyl 200 en état `running`, et
interaction Discord non signée refusée en 401. La page `/settings/integrations`
a été rechargée sans cache pour confirmer le nouveau build.

## 4 ter. En-têtes de sécurité pour l'export statique

`NEXT_STATIC_EXPORT=1` ne peut pas appliquer `headers()` de Next.js. Le reverse
proxy frontal doit ajouter ces en-têtes (à adapter au domaine réel) :

```nginx
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Resource-Policy "same-origin" always;
add_header Content-Security-Policy "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:" always;
add_header Strict-Transport-Security "max-age=15552000; includeSubDomains" always;
```

`add_header` n'est pas hérité dans un bloc `location` qui définit ses propres
en-têtes : placer ces directives au niveau `server`, ou les répéter dans chaque
`location`. Vérifier après déploiement que `/` et `/_next/*` renvoient bien les
en-têtes et que l'API n'est pas joignable directement sans le proxy.

Côté API, conserver `TRUST_PROXY=loopback` quand nginx est sur le même hôte.
Si l'API est exposée directement, laisser `TRUST_PROXY=false` pour empêcher un
client de forger `X-Forwarded-For` et de contourner les limites de connexion.

## 5. Mise à jour du code — procédure réellement utilisée

Cette section décrit la mise en production telle qu'elle est exécutée sur ce slot
(dernière exécution : 17 novembre 2026, stamps `20261117220924` et
`20261117221059`). Elle est automatisée par `scripts/deploy-production.mjs`
(`npm run deploy:prod`), qui enchaîne exactement les étapes ci-dessous ; chacune
peut être rejouée à la main si le helper PHP est indisponible.

### 5.1 Build des trois artefacts

```bash
NEXT_STATIC_EXPORT=1 npm run build
```

| Artefact | Source locale | Destination distante |
| --- | --- | --- |
| Frontend (export statique) | `apps/web/out` | `/home/container/webroot/redcore-web/` |
| API compilée | `apps/api/dist` | `/home/container/redcore-api/dist/` |
| Package partagé | `packages/shared/dist` | `/home/container/redcore-api/shared/` |

`apps/web/.next` n'est jamais déployé : ce slot sert un export statique, dont les
rewrites Next sont désactivés (`NEXT_STATIC_EXPORT=1`). Le répertoire `prisma/`
n'est transféré que si le schéma change (§5.8).

### 5.2 Génération des ZIP à chemins POSIX

```bash
npm run deploy:package          # ou : node scripts/deploy-production.mjs package
```

Trois archives sont écrites dans `.tmp/deploy/` : `redcore-web-prod.zip`,
`redcore-api-dist-prod.zip`, `redcore-shared-prod.zip`. Le script les fabrique
lui-même (aucune dépendance d'archivage), puis **relit le répertoire central** de
chaque archive pour contrôler :

- tous les noms utilisent `/`, aucun `\` ne subsiste ;
- l'entrée obligatoire est présente : `index.html` (web), `main.js` (API),
  `index.js` (shared) ;
- le nombre de fichiers, la taille et le SHA-256 sont affichés pour comparaison
  entre deux exécutions.

Ces contrôles existent à cause de l'incident du 17 novembre 2026 : un ZIP créé
sous Windows avec des séparateurs `\` a été extrait en fichiers littéralement
nommés `common\common.module.js`. L'API répondait alors `503` avec
`Cannot find module './common/common.module'`. Un `\` dans une archive n'est pas
une erreur d'extraction : c'est une panne au démarrage.

### 5.3 Dépôt SFTP et piège du chroot

Avant tout transfert, le script exécute sur le serveur
`./node_modules/.bin/prisma migrate status` (avec `HOME=/home/container`) et refuse
de continuer si la sortie n'est pas propre : migrations en attente, schéma
incohérent, ou CLI incapable de répondre. Le message donne les dernières lignes
de Prisma et renvoie à §5.8 ; rien n'est envoyé, rien n'est basculé. C'est le seul
moyen fiable de connaître l'état de la base de production : l'API n'a pas de
route qui l'expose.

Les archives sont envoyées dans `tmp/` de la racine du conteneur
(`/home/container/tmp/`), puis la taille distante est comparée à la taille locale.

Le SFTP du panel est **chrooté sur la racine du conteneur** : `realpath('.')`
renvoie `/`. Les chemins SFTP sont donc relatifs :

```
webroot/redcore-web.new          tmp/redcore-web-prod.zip
redcore-api/dist.new             tmp/redcore-api-dist-prod.zip
redcore-api/shared.new           tmp/redcore-shared-prod.zip
```

tandis que le PHP, qui tourne sur l'hôte réel, utilise des chemins absolus
(`/home/container/…`). Écrire un chemin absolu via SFTP crée une arborescence
imbriquée `home/container/…` dans le chroot, le helper répond
`404 File not found`, et rien n'est déployé. Le script sépare les deux
(`DEPLOY_SFTP_PREFIX` si un hôte n'est pas chrooté).

Le helper PHP (`scripts/deploy-helper.php`) est déposé sous un nom aléatoire
`rc-deploy-<aléa>.php`, avec un jeton `hash_equals`, appelé en `POST` sur le port
interne `25569`, puis supprimé dans tous les cas.

### 5.4 Vérification avant bascule

Le helper extrait chaque archive dans un répertoire `.new` (jamais par-dessus
l'installation en service), puis vérifie la présence de :

- `webroot/redcore-web.new/index.html`
- `redcore-api/dist.new/main.js`
- `redcore-api/shared.new/index.js`

Il applique ensuite les droits `0755` aux répertoires et `0644` aux fichiers.
Sans cela, une extraction PHP peut produire des fichiers `0600` : nginx renvoie
`403` sur `/_next/*` et le navigateur affiche `ChunkLoadError`.

### 5.5 Bascule atomique et sauvegardes `.old-*`

La bascule se fait par `rename()`, jamais par copie en place (une copie
récursive dépasse le délai PHP et laisse un déploiement partiel) :

```
redcore-web.new   → redcore-web      (l'ancien devient redcore-web.old-<stamp>)
dist.new          → dist             (l'ancien devient dist.old-<stamp>)
shared.new        → shared           (l'ancien devient shared.old-<stamp>)
```

`<stamp>` est l'horodatage `YYYYMMDDHHMMSS` du déploiement, commun aux trois
sauvegardes. Exemple de l'exécution réelle :

```
BACKUPS={"web":"redcore-web.old-20261117221059",
         "dist":"dist.old-20261117221059",
         "shared":"shared.old-20261117221059"}
```

Si une des trois bascules échoue, celles déjà effectuées sont annulées : le site
reste sur la version précédente. Une sauvegarde n'est considérée comme
exploitable que si les **trois** répertoires `.old-<stamp>` existent.

Une fois la santé confirmée, le script purge automatiquement les générations
au-delà des deux plus récentes (`KEEP_BACKUPS=2`) : `PRUNE_KEEP=2 supprimees=N`
puis une ligne `PRUNE <chemin>` par répertoire supprimé. Un stamp incomplet
n'est jamais purgé, et un échec de purge (`PRUNE_FAIL`) n'invalide pas le
déploiement, déjà vérifié.

### 5.6 Redémarrage de l'API

L'API est relancée sans redémarrer le conteneur :

1. arrêt des processus dont la ligne de commande contient `node dist/main.js`
   (`SIGTERM`, puis attente jusqu'à 12 s de l'arrêt propre de l'API, qui borne
   sa fermeture à 10 s ; `SIGKILL` en dernier recours) ;
2. libération du port `127.0.0.1:4100` ;
3. suppression de `/tmp/rc-boot.last` (verrou anti-tempête de `rc-boot.php`) ;
4. relance :

```
cd /home/container/redcore-api &&
HOME=/home/container setsid nohup /usr/bin/node dist/main.js \
  >> /home/container/logs/api.log 2>&1 < /dev/null &
```

`HOME` est obligatoire : sans lui, npm et Prisma échouent
(`uv_os_homedir returned ENOENT`). Le frontend statique n'a besoin d'aucun
redémarrage : la bascule du répertoire suffit. Redémarrer le conteneur n'est
nécessaire que si `config/nginx.conf` a changé ; sinon un
`nginx -s reload -c /home/container/config/nginx.conf` suffit.

### 5.7 Contrôle de santé et rollback automatique

Le script interroge `GET /api/health` toutes les 1,5 s pendant 60 s et exige :

- un statut HTTP `200` ;
- `"status":"ok"` ;
- `"database":"up"`.

Si le contrôle échoue, le script restaure automatiquement le stamp créé par le
déploiement en cours, revérifie la santé, puis sort en code `1`
(`--no-auto-rollback` pour désactiver ce comportement). Un déploiement n'est
« réussi » qu'après ce contrôle : `DEPLOY_OK` n'est affiché qu'à ce moment.

Contrôles complémentaires après un déploiement réussi :

```bash
npm run smoke:prod      # 10 contrôles publics et authentifiés
npm run deploy:backups  # points de retour disponibles
```

**Exécution de référence du 17 novembre 2026 :**

| Heure | Action | Résultat |
| --- | --- | --- |
| 22:09:24 | `deploy --skip-build` | `API_KILLED=1`, `HEALTH_OK`, `DEPLOY_OK` |
| 22:09:49 | `rollback --stamp=20261117220924` | `ROLLBACK_OK`, `database=up` |
| 22:10:59 | `deploy --skip-build` (répétition) | `DEPLOY_OK`, stamp de retour `20261117221059` |
| 22:12 | `npm run smoke:prod` | 10/10 PASS, `SMOKE_OK` |

### 5.8 Migrations Prisma (hors script)

Le déploiement de code ne touche pas au schéma : il vérifie son état et s'arrête
avant la bascule si des migrations sont en attente (voir §5.3). Pour un
changement de schéma, depuis `redcore-api` sur le serveur, **base sauvegardée
avant** :

```bash
HOME=/home/container ./node_modules/.bin/prisma generate
HOME=/home/container ./node_modules/.bin/prisma migrate deploy
HOME=/home/container ./node_modules/.bin/tsx prisma/seed.ts
```

puis redémarrer l'API. Le rollback fichier ne restaure pas la base : voir
`docs/BACKUP-RESTORE.md`.

### 5.9 Retour arrière

```bash
npm run deploy:rollback                              # sauvegarde la plus récente
npm run deploy:rollback -- --stamp=20261117221059    # point précis
```

La restauration remet les trois répertoires `.old-<stamp>` en place, déplace
l'installation fautive en `*.failed-<nouvel horodatage>` (rien n'est perdu),
redémarre l'API et revérifie `/api/health`. Les répertoires `*.failed-*` servent
au diagnostic et se suppriment une fois l'incident clos.

À la main, sans helper : renommer l'installation courante en
`*.failed-<stamp>`, renommer la sauvegarde en nom courant (toujours `rename`,
jamais `cp -a`), redémarrer l'API, vérifier `/api/health`, puis le login
propriétaire.

### 5.10 Recours manuel si le helper est indisponible

1. Envoyer `apps/web/out/` par SFTP dans `webroot/redcore-web/` et **finir par
   `chmod -R a+rX webroot/redcore-web`** (sinon `403` sur `/_next/*`).
2. Envoyer `apps/api/dist` et `packages/shared/dist` dans `redcore-api/`, en
   conservant les répertoires courants sous `.old-<stamp>` avant remplacement.
3. Redémarrer l'API comme en §5.6, puis contrôler `/api/health`.
4. Ne jamais écraser en place ni copier récursivement : `rename` uniquement.

## 6. Recette vérifiée le 2026-11-10 (mise à jour anticheat)

| Contrôle | Résultat |
| --- | --- |
| `GET /` (DUC, hôte par défaut) | 200, page DUC intacte |
| `GET /` (REDCORE) | 200, 9 437 octets |
| `/login`, `/modules/*`, `/servers`, `/_next/*` | 200 |
| URL inconnue, `/players/` (slash final) | 200 vers le routeur client |
| `GET /api/health` | 200, `database: up`, `environment: production` |
| `GET /api/auth/me` sans cookie | 401 |
| `POST /api/auth/login` (Origin légitime) | 200 + cookie httpOnly |
| `GET /api/auth/me` avec cookie | 200, rôle OWNER, `permissions: ["*"]` |
| `GET /api/dashboard` avec cookie | 200 |
| `GET /api/anticheat`, `/rules`, `/detections` | 200 |
| `GET /api/sanctions`, `/api/logs/*`, `/api/audit` | 200 |
| `/modules/anticheat`, `/sanctions`, `/logs`, `/audit` | 200 |
| En-têtes HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy | présents |
| `POST /api/sanctions/sync` avec `Origin` étranger | 403 |
| `POST /api/agent/detections` sans clé | 401 |
| Écriture avec `Origin` étranger | 403 |

## 7. Reste à faire (hors périmètre de ce déploiement)

- ✅ Addon Lua 0.2.0 installé dans `garrysmod/addons/redcore` du serveur
  `MarseilleRP | Garry's Mod` (`013bc0af`), URL API corrigée, identifiant
  `cmwasdk2k000arvswbm9140ph`, `sv_hibernate_think 1`. Heartbeat continu et commande
  console `DONE` vérifiés le 13 novembre 2026. Le placeholder de licence BL-Host
  invalide (`TA-CLE-DE-LICENCE`), qui provoquait une boucle `changelevel`, a été retiré.
- Sous-commandes Discord (`/redcore sanctions`, `joueur`, `liaison`) et refus sans
  permission : validés localement le 14 novembre 2026 par interactions Ed25519
  signées, sans lecture en base avant autorisation. Reste à les exécuter dans le
  client Discord réel avec un second compte non staff.
- Avant d'activer une action anticheat automatique, la tester sur un serveur de
  test : le défaut reste `NONE` (observation).
- L'agent applique les bans, tempbans, blacklists, mutes, gags, jail (si DarkRP
  expose `arrest`/`unArrest`) et warn (message chat) ; la validation en jeu reste
  indispensable.
- Mots de passe ayant transité par un chat (panel, SFTP, base) : à faire tourner.
