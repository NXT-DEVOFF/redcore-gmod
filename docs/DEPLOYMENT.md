# Déploiement REDCORE sur le VPS de production

Ce guide décrit la production réelle de REDCORE : le VPS `RedCore-Nexou`
(`https://redcore.bl-host.fr`), accessible en SSH root, avec l'API sous systemd,
le site statique et le reverse proxy sous nginx, et MariaDB en local.
Aucun secret n'y figure : le mot de passe SSH et les secrets applicatifs restent
dans le `.env` local ou sur le serveur, jamais dans le dépôt.

## 1. Architecture de production

| Composant | Emplacement / valeur |
| --- | --- |
| Domaine public | `https://redcore.bl-host.fr` |
| Accès déploiement | SSH `root@193.31.15.149` (port `22`), empreinte d'hôte épinglée |
| Site statique (export Next) | `/var/www/redcore/` |
| Code API | `/opt/redcore/app/` |
| API compilée | `/opt/redcore/app/apps/api/dist/` |
| Package partagé | `/opt/redcore/app/packages/shared/dist/` |
| Service API | `redcore-api.service` (systemd, utilisateur `redcore`, `WorkingDirectory=/opt/redcore/app`, écoute `127.0.0.1:4000`) |
| Reverse proxy | nginx, site `/etc/nginx/sites-available/redcore.bl-host.fr`, TLS Let's Encrypt |
| En-têtes de sécurité | `/etc/nginx/snippets/redcore-headers.conf` |
| Base de données | MariaDB locale, base `redcore` |
| Journaux API | `journalctl -u redcore-api` |
| Journaux nginx | `/var/log/nginx/access.log`, `/var/log/nginx/error.log` |

## 2. Prérequis et artefacts

Côté local : Node.js ≥ 20, `npm install`, accès SSH root au VPS et variables
`DEPLOY_*` renseignées dans `.env` (voir §3).

```bash
NEXT_STATIC_EXPORT=1 npm run build
```

Le build produit trois artefacts déployés ensemble :

- `apps/web/out` → site statique Next (`/var/www/redcore`) ;
- `apps/api/dist` → API NestJS (`/opt/redcore/app/apps/api/dist`) ;
- `packages/shared/dist` → package partagé (`/opt/redcore/app/packages/shared/dist`).

L'addon Garry's Mod (`addon/redcore`) se déploie sur le serveur de jeu, jamais
sur le VPS web.

## 3. Configuration du déploiement

`scripts/deploy-production.mjs` lit les variables `DEPLOY_*` depuis
l'environnement ou le `.env` local. Ne jamais versionner `DEPLOY_PASSWORD`.

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `DEPLOY_HOST` | hôte SSH du VPS | requis (`193.31.15.149` en production) |
| `DEPLOY_PORT` | port SSH | `22` |
| `DEPLOY_USER` | utilisateur SSH | `root` |
| `DEPLOY_PASSWORD` | mot de passe SSH root | requis, jamais affiché ni journalisé |
| `DEPLOY_HOST_FINGERPRINT` | empreinte `SHA256:…` de la clé d'hôte | requis, le script refuse si elle diffère |
| `DEPLOY_PUBLIC_URL` | origine publique pour les contrôles | `https://redcore.bl-host.fr` |
| `DEPLOY_WEB_ROOT` | racine du site statique | `/var/www/redcore` |
| `DEPLOY_APP_ROOT` | racine du code API | `/opt/redcore/app` |
| `DEPLOY_SERVICE` | unité systemd de l'API | `redcore-api` |
| `DEPLOY_NGINX_SERVICE` | unité systemd de nginx | `nginx` |
| `DEPLOY_ARCHIVE_DIR` | dossier local des archives | `.tmp/deploy` |

Valeurs de production connues au 17 décembre 2026 (à vérifier avant le premier
déploiement depuis un nouveau poste) :

```dotenv
DEPLOY_HOST=193.31.15.149
DEPLOY_PORT=22
DEPLOY_USER=root
DEPLOY_HOST_FINGERPRINT=SHA256:KudeWd+CWRAxAoHhkvkL8NyoeNP8kkTd69pP2Jm7NIw
DEPLOY_PUBLIC_URL=https://redcore.bl-host.fr
DEPLOY_WEB_ROOT=/var/www/redcore
DEPLOY_APP_ROOT=/opt/redcore/app
DEPLOY_SERVICE=redcore-api
DEPLOY_NGINX_SERVICE=nginx
```

L'empreinte peut être relue avec `ssh-keyscan -t ed25519 193.31.15.149 | ssh-keygen -lf -`.
Si le VPS est réinstallé, la clé d'hôte change : mettre à jour
`DEPLOY_HOST_FINGERPRINT` après vérification, le script refuse toute autre clé.

## 4. Commandes

```bash
npm run deploy:package                 # build + archives tar.gz, aucun réseau
npm run deploy:package -- --skip-build # réutilise les artefacts déjà construits
npm run deploy:prod                    # build + déploiement complet sur le VPS
npm run deploy:prod -- --skip-build    # réutilise les artefacts déjà construits
npm run deploy:prod -- --no-auto-rollback
npm run deploy:backups                 # liste les points de retour complets
npm run deploy:rollback                # restaure la sauvegarde la plus récente
npm run deploy:rollback -- --stamp=20261217031152
```

Sans sous-commande, le script affiche l'usage et ne fait rien.
Test local reproductible du script et du rollback, sans SSH : `npm run test:deploy`.

### Ce que fait `deploy`

1. **Configuration** : valide les variables `DEPLOY_*` avant de lancer le build.
2. **Build** : `NEXT_STATIC_EXPORT=1 npm run build` (sauf `--skip-build`) :
   shared, API et export statique web.
3. **Archives** : fabrique `redcore-web-prod.tar.gz`,
   `redcore-api-dist-prod.tar.gz` et `redcore-shared-prod.tar.gz` dans
   `.tmp/deploy`, relit l'archive et vérifie `index.html`, `main.js` et
   `index.js`. Tous les chemins sont POSIX (`/`).
4. **Connexion SSH** : vérifie l'empreinte de l'hôte par rapport à
   `DEPLOY_HOST_FINGERPRINT`, puis se connecte en SSH/SFTP (mot de passe jamais
   affiché).
5. **Contrôles préalables distants** (aucune modification n'a encore lieu) :
   utilisateur root, présence de `systemctl`, `tar`, `nginx`, unité
   `redcore-api.service`, nginx actif, dossiers cibles présents, absence de
   sauvegarde `.old-<stamp>` déjà existante, `nginx -t` valide.
6. **Migrations Prisma** : exécute `prisma migrate status` sur le VPS avec
   l'environnement de production (`apps/api/scripts/with-env.mjs`, `.env` racine
   ou `apps/api/.env`). Si une migration est en attente ou si l'état est
   illisible, le déploiement s'arrête **avant tout upload et toute bascule**.
7. **Transfert** : copie les trois archives par SFTP dans un dossier temporaire
   `/tmp/redcore-deploy.XXXXXXXX`, avec contrôle de taille après transfert.
8. **Extraction et validation** : extrait chaque archive dans un dossier
   frère `.new-<stamp>`, vérifie les fichiers obligatoires, applique
   `chmod -R u=rwX,go=rX` (lecture par nginx et par l'utilisateur `redcore`).
9. **Bascule atomique** : renomme les dossiers courants en sauvegardes, puis
   les dossiers `.new-<stamp>` en dossiers courants :
   - `/var/www/redcore.old-<stamp>` ;
   - `/opt/redcore/app/apps/api/dist.old-<stamp>` ;
   - `/opt/redcore/app/packages/shared/dist.old-<stamp>`.
   Si une bascule échoue, les bascules déjà effectuées sont annulées.
10. **Redémarrage et contrôle** : `systemctl restart redcore-api`, attente de
    l'état `active`, puis `nginx -t && systemctl reload nginx`. Le script
    vérifie ensuite `GET /api/health` (`200`, `status: ok`, `database: up`) et
    `GET /login` (`200`, contient `REDCORE`) pendant 60 s.
11. **Rollback automatique** : si le redémarrage, nginx ou la santé échoue, le
    script restaure le stamp créé, redémarre l'API, recharge nginx et revérifie
    la santé (`--no-auto-rollback` pour désactiver).
12. **Purge** : après santé confirmée, seules les deux générations de sauvegarde
    les plus récentes sont conservées. Une purge ratée est signalée
    (`PRUNE_FAIL`) sans invalider le déploiement. Le dossier temporaire distant
    est supprimé en fin de déploiement ; un échec de nettoyage est ignoré.

### Migrations Prisma (hors script)

Le script ne joue jamais les migrations : il refuse de basculer si elles sont
en attente. Il ne transfère que les builds (`dist`, `out`) : pour un changement
de schéma, récupérez d'abord la nouvelle révision du dépôt dans
`/opt/redcore/app`, exécutez `npm ci` et `npm run prisma:generate`, puis
**sauvegardez la base avant** et, depuis `/opt/redcore/app` :

```bash
cd /opt/redcore/app
node scripts/db-backup.mjs
npm run db:deploy -w @redcore/api
systemctl restart redcore-api
```

Vérifier ensuite `/api/health` et les journaux `journalctl -u redcore-api -n 80 --no-pager`.
Le rollback fichier ne restaure pas la base : voir `docs/BACKUP-RESTORE.md`.

## 5. Nginx de production

Configuration : `/etc/nginx/sites-available/redcore.bl-host.fr` (activée dans
`sites-enabled`), racine `/var/www/redcore`, certificat Let's Encrypt, en-têtes
de sécurité inclus depuis `/etc/nginx/snippets/redcore-headers.conf`.
Extrait des règles critiques :

```nginx
upstream redcore_api {
    server 127.0.0.1:4000;
    keepalive 16;
}

server {
    server_name redcore.bl-host.fr;
    root /var/www/redcore;
    keepalive_timeout 60s;
    include /etc/nginx/snippets/redcore-headers.conf;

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
        error_page 502 504 = @api_unavailable;
    }

    location @api_unavailable {
        default_type application/json;
        return 503 '{"statusCode":503,"code":"API_UNAVAILABLE","message":"API indisponible."}';
    }

    # Routes dynamiques de l'export statique : /players/<id> et /servers/<id>.
    # try_files sert directement le fichier sentinelle sans relancer de rewrite.
    location ~ ^/players/[^/]+\.txt$ { try_files /players/unknown.txt =404; }
    location ~ ^/players/[^/]+(?:\.html)?/?$ { try_files /players/unknown.html =404; }
    location ~ ^/servers/[^/]+\.txt$ { try_files /servers/unknown.txt =404; }
    location ~ ^/servers/[^/]+(?:\.html)?/?$ { try_files /servers/unknown.html =404; }
}
```

Points à conserver :

- `proxy_http_version 1.1` + `Connection ""` + `keepalive 16` et
  `keepalive_timeout 60s` gardent les connexions vers l'API ouvertes sans 502
  intermittents ;
- `proxy_intercept_errors on` + `error_page 502 504 = @api_unavailable`
  renvoient un JSON 503 lisible quand l'API est indisponible ;
- les locations `/players` et `/servers` passent avant le fallback SPA, sinon
  les fiches dynamiques tombent sur `index.html` ;
- après toute modification : `nginx -t && systemctl reload nginx`.

Le script de déploiement exécute déjà `nginx -t` avant la bascule et
`systemctl reload nginx` après. Les en-têtes de sécurité sont définis dans
`/etc/nginx/snippets/redcore-headers.conf` et inclus au niveau du `server`.

## 6. Retour arrière

### 6.1 Rollback automatique

Voir §4 : en cas d'échec après la bascule, le script restaure le stamp courant
et relance l'API et nginx.

### 6.2 Rollback manuel par le script

```bash
npm run deploy:backups                               # liste les stamps complets
npm run deploy:rollback                              # restaure le plus récent
npm run deploy:rollback -- --stamp=20261217031152    # point précis
```

Un stamp n'est proposé que si les **trois** sauvegardes `.old-<stamp>` existent.
Le rollback déplace les dossiers courants en `.failed-<nouvel horodatage>`,
restaure les trois sauvegardes, redémarre `redcore-api`, recharge nginx et
vérifie `/api/health` et `/login`. Les dossiers `*.failed-*` restent sur le VPS
pour diagnostic et se suppriment une fois l'incident clos.

### 6.3 Rollback manuel d'urgence sur le VPS

```bash
ssh root@193.31.15.149
systemctl status redcore-api --no-pager
journalctl -u redcore-api -n 100 --no-pager
nginx -t

# Exemple pour le stamp 20261217031152 :
FAILED=$(date -u +%Y%m%d%H%M%S)
mv /var/www/redcore /var/www/redcore.failed-$FAILED
mv /var/www/redcore.old-20261217031152 /var/www/redcore
mv /opt/redcore/app/apps/api/dist /opt/redcore/app/apps/api/dist.failed-$FAILED
mv /opt/redcore/app/apps/api/dist.old-20261217031152 /opt/redcore/app/apps/api/dist
mv /opt/redcore/app/packages/shared/dist /opt/redcore/app/packages/shared/dist.failed-$FAILED
mv /opt/redcore/app/packages/shared/dist.old-20261217031152 /opt/redcore/app/packages/shared/dist

systemctl restart redcore-api
nginx -t && systemctl reload nginx
curl -fsS https://redcore.bl-host.fr/api/health
```

Si le déploiement comportait une migration de schéma, restaurer la sauvegarde
SQL correspondante (`docs/BACKUP-RESTORE.md`).

## 7. Vérifications post-déploiement

- `GET https://redcore.bl-host.fr/api/health` → `200`, `status: ok`, `database: up`.
- `GET https://redcore.bl-host.fr/login` → `200`, page REDCORE.
- `GET https://redcore.bl-host.fr/players/<id>` → chunk de la fiche joueur,
  pas `index.html` ; idem `/servers/<id>`.
- `systemctl is-active redcore-api` → `active`.
- `nginx -t` → `syntax is ok` / `test is successful`.
- `npm run smoke:prod` (avec `OWNER_EMAIL` / `OWNER_PASSWORD` valides ou
  `REDCORE_OWNER_EMAIL` / `REDCORE_OWNER_PASSWORD`) pour les contrôles
  authentifiés ; `REDCORE_URL` permet de cibler une autre origine.
- Addon GMod : dépôt dans `garrysmod/addons/redcore`, ConVars renseignées,
  redémarrage ou rechargement de carte, puis heartbeat et version visibles dans
  Serveurs → Agent (`redcore_status` / `redcore_test` en console).

## 8. Notes Pterodactyl et addon

- L'addon GMod se déploie sur l'instance **serveur de jeu**, jamais sur le VPS
  web.
- L'ancien document `docs/DEPLOYMENT-LUMENWEB.md` décrit le conteneur
  LumenWEB (`redcore.bl-host.site`) : il est conservé comme archive historique
  et ne s'applique plus à la production actuelle.
