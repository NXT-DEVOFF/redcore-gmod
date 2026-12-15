# Déploiement REDCORE

Ce guide décrit comment mettre REDCORE en production sur un hébergeur quelconque.
Aucun nom d'hôte ni secret n'y figure : les valeurs réelles vivent dans les variables
d'environnement du panel d'hébergement, jamais dans le dépôt.

## 1. Prérequis incompressibles

| Besoin | Exigence | Pourquoi |
| --- | --- | --- |
| Node.js | ≥ 20, processus persistants | API NestJS + (selon topologie) serveur Next.js |
| Base de données | MySQL 8+ ou MariaDB 10.6+ | 31 tables métier (+ `_prisma_migrations`), migrations `migrate deploy` |
| Reverse proxy | Routage `/api/*` vers l'API, le reste vers le frontend | Les cookies restent same-origin |
| HTTPS | Certificat valide | Cookies `Secure`, 2FA, tunnel Cloudflare conseillé |
| Redis | Recommandé en multi-instances | Présence temps réel partagée ; mémoire sinon |

**Sans Node.js ni processus persistants** (hébergement statique + PHP uniquement), le
backend REDCORE **ne peut pas tourner** : seule la topologie B ci-dessous est envisageable.

## 2. Artefacts à construire (en local ou CI)

```bash
npm run build          # shared + api (tsc) + web (next build)
```

- API : `apps/api/dist/main.js` (+ `apps/api/prisma/` pour les migrations).
- Web : `apps/web/.next/` (serveur Node) **ou** export statique (topologie B).
- Addon : `addon/redcore/` tel quel vers `garrysmod/addons/redcore`.

## 3. Topologie A — hôte Node unique (recommandée)

1. Uploader le dépôt (sans `.env`, sans `node_modules` si le panel installe).
2. Définir les variables d'environnement (noms : voir `.env.example`, jamais de valeurs
   dans le dépôt) : `NODE_ENV=production`, `APP_ORIGIN` (URL publique exacte),
   `DATABASE_URL`, `REDIS_URL` (si dispo), `JWT_SECRET` (≥ 32 octets), `APP_ENCRYPTION_KEY`
   (32 octets base64), `API_INTERNAL_URL` (pour le rewrite Next → Nest).
3. `npx prisma migrate deploy` depuis `apps/api` (**sauvegarder la base avant**).
4. Seed initial une seule fois (`db:seed`) pour les rôles et le compte propriétaire,
   puis changer son mot de passe.
5. Démarrer l'API (`node apps/api/dist/main.js`, port `API_PORT`) via le superviseur du
   panel (startup command, PM2, systemd…).
6. Démarrer le web (`next start -p 3000` ou via le même superviseur).
7. Reverse proxy : `/api/*` → API, `/` → web. Vérifier que l'en-tête `Origin` public est
   celui d'`APP_ORIGIN` (protection CSRF).
8. Clés Pterodactyl : à saisir dans Paramètres → Intégrations (chiffrées en base).

## 4. Topologie B — frontend statique + API distante

Si l'hôte web ne fait que du statique :

1. Exporter le web (`output: 'export'` dans un profil de build dédié — **pas** la config
   par défaut, qui repose sur les rewrites serveur).
2. Pointer le frontend vers l'API distante (variable publique dédiée) ; l'API distante
   doit autoriser cette origine exacte en CORS et la protection CSRF doit la connaître.
3. Cookies inter-origines : `SameSite=None; Secure` obligatoires, donc HTTPS des deux
   côtés. Tester login, refresh et 2FA de bout en bout.
4. Héberger l'API + MySQL sur un second hôte remplissant les prérequis (topologie A).

## 5. Vérifications post-déploiement

- `GET /api/health` → `database: up`.
- Login propriétaire → dashboard avec zéros réels, pas d'erreurs console navigateur.
- Écriture avec `Origin` étranger → `403 INVALID_ORIGIN`.
- `GET /api/auth/me` sans cookie → `401`.
- Pterodactyl : Paramètres → Tester les clés → inventaire visible.
- Addon : dépôt dans `garrysmod/addons/redcore`, ConVars renseignées, redémarrage,
  heartbeat visible dans Serveurs → Agent.

## 6. Déploiement scripté (hôte sans shell : SFTP + PHP)

`scripts/deploy-production.mjs` rend la mise en production reproductible : mêmes
archives, mêmes chemins, même contrôle final. Il ne suppose ni SSH interactif ni
shell sur l'hôte — seulement SFTP et le port PHP interne.

```bash
npm run deploy:package            # construit et fabrique les archives, sans réseau
npm run deploy:prod               # build + archives + upload + bascule + santé
npm run deploy:prod -- --skip-build   # réutilise les artefacts déjà construits
npm run deploy:backups            # liste les points de retour disponibles
npm run deploy:rollback           # restaure la sauvegarde la plus récente
npm run deploy:rollback -- --stamp=20261117202357
```

Il n'y a aucune sous-commande par défaut : sans `package`, `deploy`, `rollback` ou
`backups`, le script affiche l'usage et ne fait rien.

Configuration par variables d'environnement (ou dans le `.env` local, jamais
versionné) :

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `DEPLOY_HOST` | hôte SFTP | requis |
| `DEPLOY_USER` / `DEPLOY_PASSWORD` | identifiants SFTP | requis |
| `DEPLOY_HOST_FINGERPRINT` | empreinte `SHA256:…` de la clé d'hôte | requis (refus si absente ou différente) |
| `DEPLOY_PORT` | port SFTP | `2022` |
| `DEPLOY_HELPER_PORT` | port PHP interne qui exécute le helper | `25569` |
| `DEPLOY_REMOTE_ROOT` | racine du conteneur côté PHP | `/home/container` |
| `DEPLOY_SFTP_PREFIX` | préfixe SFTP si l'hôte n'est pas chrooté | vide |
| `DEPLOY_PUBLIC_URL` | origine publique pour `/api/health` | `https://redcore.bl-host.site` |
| `DEPLOY_ARCHIVE_DIR` | dossier local des archives | `.tmp/deploy` |

### Ce que fait `deploy`

1. **Build** `NEXT_STATIC_EXPORT=1 npm run build` (sauf `--skip-build`) : API `dist`,
   shared `dist`, export statique `apps/web/out`.
2. **Archives ZIP à chemins POSIX**, écrites par le script lui-même (aucune dépendance
   d'archivage) : chaque nom utilise `/`, et l'archive est relue pour vérifier qu'aucun
   `\` ne subsiste et que `index.html`, `main.js`, `index.js` sont présents. Un ZIP
   Windows avec `\` casse l'extraction PHP (`Cannot find module './common/common.module'`).
3. **Contrôle des migrations** : `prisma migrate status` est exécuté sur la base de
   production avant tout transfert. Un schema non a jour (ou un etat que Prisma ne
   peut pas confirmer) arrete le deploiement **sans upload ni bascule**, avec le detail
   et le renvoi vers la procedure (`docs/DEPLOYMENT-LUMENWEB.md` §5.8). Le script ne
   joue jamais les migrations lui-meme.
4. **Upload SFTP** vers `tmp/`, avec contrôle de taille après transfert.
5. **Helper PHP temporaire** (`scripts/deploy-helper.php`, nom aléatoire + jeton, supprimé
   dans tous les cas) qui extrait dans `*.new`, valide les fichiers attendus, puis bascule
   les trois répertoires par `rename()` : `redcore-web`, `redcore-api/dist`,
   `redcore-api/shared`. Si une bascule échoue, les précédentes sont annulées.
6. **Redémarrage de l'API** : arrêt des processus `node dist/main.js`, puis relance
   `setsid nohup` avec `HOME` défini et journalisation dans `logs/api.log`.
7. **Vérification automatique** : `/api/health` doit répondre `200` avec
   `status: ok` et `database: up` dans les 60 s. Sinon le script relance **le rollback
   automatiquement** et se termine en code 1 (`--no-auto-rollback` pour le désactiver).
8. **Purge des sauvegardes** uniquement après santé confirmée : seules les deux
   générations les plus récentes sont conservées (`KEEP_BACKUPS=2`). La purge ne touche
   qu'aux stamps dont les trois répertoires `.old-<stamp>` existent ; une purge qui
   échoue est signalée (`PRUNE_FAIL`) sans invalider le déploiement.

Le SFTP du panel est chrooté sur la racine du conteneur (`realpath('.')` renvoie `/`) :
les chemins SFTP sont relatifs (`webroot/…`, `tmp/…`) alors que le PHP, lui, utilise des
chemins absolus (`/home/container/…`). C'est la cause de l'erreur `404 File not found`
si l'on écrit un chemin absolu via SFTP.

### Limites

- Les **migrations Prisma** ne sont pas automatisées : `prisma migrate deploy` reste une
  étape manuelle, base sauvegardée avant. `deploy` refuse simplement de basculer tant
  qu'elles sont en attente.
- La rétention des sauvegardes est automatique (deux générations). `rollback` ne purge
  rien : les répertoires `*.failed-<stamp>` d'un retour arrière restent à supprimer à la
  main une fois l'incident clos.
- `deploy:package` est sûr hors ligne ; `deploy` et `rollback` agissent sur la production.

## 7. Retour arrière

Deux niveaux, du plus rapide au plus complet.

### 7.1 Rollback fichier automatique (recommandé)

Chaque déploiement conserve l'installation précédente sous un horodatage unique :

- `webroot/redcore-web.old-<stamp>`
- `redcore-api/dist.old-<stamp>`
- `redcore-api/shared.old-<stamp>`

`npm run deploy:backups` liste les horodatages présents **dans les trois** répertoires
(une sauvegarde incomplète est ignorée). Puis :

```bash
npm run deploy:rollback                              # le plus récent
npm run deploy:rollback -- --stamp=20261117202357    # un point précis
```

La restauration remet les trois répertoires en place, déplace l'installation fautive en
`*.failed-<nouvel horodatage>` (rien n'est perdu), redémarre l'API et revérifie
`/api/health`. En cas d'échec de santé après déploiement, cette même procédure est
déclenchée automatiquement.

### 7.2 Rollback manuel (si le helper n'est pas utilisable)

1. Identifier les sauvegardes : lister `webroot/redcore-web.old-*` et
   `redcore-api/{dist,shared}.old-*` via SFTP.
2. Renommer l'installation courante en `*.failed-<stamp>`, puis la sauvegarde en nom
   courant (`rename`, jamais de copie récursive : elle dépasse le délai PHP).
3. Redémarrer l'API (arrêt du processus `node dist/main.js`, relance identique à
   `rc-boot.php`) ou redémarrer le conteneur.
4. Vérifier `/api/health` (`status: ok`, `database: up`), puis le login propriétaire.
5. Si le déploiement comportait une migration de schéma : restaurer la sauvegarde SQL
   correspondante (`npm run db:backup` avant migration, `docs/BACKUP-RESTORE.md`).

### 7.3 Après un rollback

- La cause doit être corrigée avant toute nouvelle tentative : le rollback ne répare pas
  l'archive, il remet seulement la version précédente en service.
- Les répertoires `*.failed-*` servent de preuve pour le diagnostic ; les supprimer une
  fois l'incident clos.

## 8. Notes Pterodactyl

- Certains eggs « web » ne fournissent ni Node ni MySQL : vérifier les onglets
  *Startup*, *Databases* et *Network* du panel avant de promettre un déploiement.
- L'addon GMod se déploie sur l'instance **serveur de jeu**, jamais sur l'instance web.
- Le SFTP seul ne démarre aucun service : toute mise en production suppose un accès au
  panel (commande de démarrage, variables, allocations réseau).
