# Kit de recette GMod

Le mode d’emploi complet est dans
[`docs/GMOD-ACCEPTANCE.md`](../../docs/GMOD-ACCEPTANCE.md) : serveur GMod TEST,
compte Steam dédié, sanctions, menu staff, anticheat et cache hors ligne.

```bash
npm run gmod:prepare
npm run gmod:seed -- --type WARN
npm run gmod:verify
npm run gmod:cleanup
```

`server.test.cfg.template` est rendu dans
`.tmp/gmod-acceptance/server.test.cfg` avec un jeton agent dédié. Ce fichier
contient des secrets locaux : ne pas le versionner ni le joindre aux preuves.
