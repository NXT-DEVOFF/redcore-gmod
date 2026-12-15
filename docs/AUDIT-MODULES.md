# Audit des modules REDCORE — 13 novembre 2026

## Périmètre exécuté

- API NestJS locale authentifiée avec le compte propriétaire du seed.
- Base MariaDB locale portable sur `127.0.0.1:3307`, migrations phase 7 et Discord appliquées.
- Agent Garry's Mod simulé par HTTP avec un jeton réel créé par l'API.
- Export statique local régénéré et pages du catalogue vérifiées.
- Aucun test d'écriture n'a été exécuté sur la base de production.

## Résultats globaux

| Contrôle | Résultat |
| --- | --- |
| Contrôles fonctionnels automatisés | **156/156** |
| Pages du catalogue dans l'export local | **27/27** |
| `npm run typecheck` | **0 erreur** |
| `npm test` | **8/8** |
| Build Next.js + export statique | **succès, 44 fichiers HTML** |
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

## Conclusion

Le catalogue contient **27 modules `live`**, **0 module `partial`** et **0 module
`planned`**, et ce build est déployé en production depuis le 13 novembre 2026.
Les **156 contrôles locaux** passent. Discord et Pterodactyl sont désormais
validés en production. Les limites restantes sont externes au code du
catalogue : aucun serveur GMod réel n’a encore envoyé de heartbeat, aucun webhook
Discord n’a été fourni et aucune clé de fournisseur IA n’est configurée. Ces
points ne sont pas déclarés validés.
