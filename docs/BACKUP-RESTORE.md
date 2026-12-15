# Sauvegarde et restauration — REDCORE

Ce runbook couvre la base MariaDB de production. Les sauvegardes applicatives
intégrées (module Sauvegardes) ne restaurent que la configuration métier ; elles ne
remplacent pas un dump SQL complet.

## Prérequis

- Accès SSH au serveur qui héberge MariaDB, ou accès réseau au port 3306.
- `mariadb-dump` (ou `mysqldump`) installé.
- `DATABASE_URL` de production disponible dans l’environnement, jamais dans le dépôt.
- Un répertoire de destination chiffré ou à accès restreint.

## Scripts reproductibles du dépôt

```bash
npm run db:backup
npm run db:restore:test
```

`db:backup` lit `DATABASE_URL`, produit `.tmp/backups/redcore-<stamp>.sql.gz`
et son fichier `.sha256`. Il refuse une sauvegarde vide. `db:restore:test`
revalide l’empreinte, recrée `redcore_restore_test`, restaure le dump et compare
le nombre de tables ainsi que `_prisma_migrations`. Il ne touche jamais la base
source.

**Preuve locale du 15 novembre 2026 :** `42` tables source, `42` tables
restaurées, `9` migrations, dump de `49 069` octets. Cette preuve couvre la
base MariaDB locale ; la sauvegarde de la base de production doit être exécutée
avec les accès SSH/DB de production et conservée hors site.

## Sauvegarde quotidienne

```bash
set -euo pipefail
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="/var/backups/redcore"
mkdir -p "$DEST"
mariadb-dump \
  --defaults-extra-file="$HOME/.my.cnf" \
  --single-transaction --quick --routines --triggers \
  --default-character-set=utf8mb4 \
  "$DATABASE_NAME" | gzip -9 > "$DEST/redcore-$STAMP.sql.gz"
sha256sum "$DEST/redcore-$STAMP.sql.gz" > "$DEST/redcore-$STAMP.sql.gz.sha256"
find "$DEST" -name 'redcore-*.sql.gz' -mtime +30 -delete
```

Configurer le même dump avant chaque migration Prisma et avant chaque déploiement
majeur. Conserver au minimum 7 sauvegardes quotidiennes et 3 mensuelles hors site.

## Vérification

```bash
gzip -t redcore-<stamp>.sql.gz
sha256sum -c redcore-<stamp>.sql.gz.sha256
zgrep -c 'CREATE TABLE' redcore-<stamp>.sql.gz
```

Le dump doit contenir `_prisma_migrations` et les 41 tables métier.

## Restauration (jamais directement en production)

1. Créer une base vide `redcore_restore_test`.
2. Restaurer le dump dans cette base.
3. Lancer `npx prisma migrate status` avec l’URL de test ; aucune migration ne doit
   être manquante.
4. Démarrer une instance API de test sur cette base et vérifier `/api/health`,
   le login et le catalogue 27 modules.
5. Seulement après validation, planifier la restauration de production :
   arrêter l’API, sauvegarder la base actuelle, restaurer, vérifier, redémarrer.
6. Tester une restauration complète au moins une fois par trimestre.

## Ce qui n’est pas couvert

- Les fichiers uploadés (logos) et les secrets du panel Pterodactyl.
- Les journaux et métriques historiques au-delà de la rétention applicative.
- Les snapshots JSON du module Sauvegardes, qui ne contiennent pas les lignes joueurs.
