# Audit de recette global — REDCORE

**Date :** 13 novembre 2026  
**Versions :** REDCORE `0.1.0`, addon GMod `0.2.0`.  
**Périmètre :** production `https://redcore.bl-host.site`, addon GMod, application
Discord, Pterodactyl.  
**Méthode :** tests automatisés exécutés le 13/11, contrôles HTTP de production,
puis revue des preuves de recette antérieures explicitement datées.  
**Nature :** audit de recette, pas audit juridique ni test de pénétration.  
**Plan d’action priorisé :** [LAUNCH-PLAN-100.md](LAUNCH-PLAN-100.md).  
**Règle :** un critère n'est `PASS` que s'il a une preuve reproductible ou une
preuve de production datée. Une fonction implémentée mais non exercée dans les
conditions réelles reste `FAIL` ou `PARTIEL`.

---

## 1. Définition du « 100 % »

Le seuil de recette est atteint lorsque :

1. **tous les critères P0 et P1 sont `PASS`** ;
2. chaque preuve est jointe (commande, résultat, date, environnement) ;
3. aucun blocage P0 n'est déplacé en « connu » sans acceptation écrite du
   propriétaire du produit ;
4. les critères P2 sont soit `PASS`, soit formellement acceptés comme dette
   non bloquante ;
5. une personne habilitée signe la recette produit et, pour la vente, les
   validations légale et financière.

Les tests unitaires qui passent ne suffisent donc pas à déclarer un produit
« 100 % prêt ». Ils prouvent le code, pas le parcours client, les permissions
réelles, les intégrations tierces ni les obligations commerciales.

---

## 2. Verdict global

| Produit | Socle technique | Recette fonctionnelle | Recette commerciale | Verdict 100 % |
| --- | --- | --- | --- | --- |
| **REDCORE** | PASS | PARTIEL | FAIL | **NON** |

### Comptage des critères

| Produit | P0 PASS | P0 restants | P1 PASS | P1 restants | Lecture |
| --- | ---: | ---: | ---: | ---: | --- |
| REDCORE | 8 / 15 | 7 (dont 2 partiels) | 0 / 10 | 10 (dont 1 partiel) | Le socle et plusieurs modules passent ; le jeu réel, Discord (client réel) et le commercial bloquent. |

**Conclusion :** REDCORE ne peut pas être annoncé à 100 % aujourd'hui.
Les points restants ne sont pas tous des bugs : plusieurs sont des tests avec
un joueur, un second compte Discord, un prestataire de paiement ou des documents
juridiques. Ils restent néanmoins obligatoires pour la recette finale.

---

## 3. Preuves exécutées pendant cet audit

| Contrôle | Commande / source | Résultat observé |
| --- | --- | --- |
| Tests REDCORE | `npm test` | **8/8 PASS** |
| Typecheck REDCORE | `npm run typecheck` | **0 erreur** |
| Smoke production REDCORE | `npm run smoke:prod` | **PASS** (`SMOKE_OK`) le 17 novembre 2026 avec le compte propriétaire de production : refus 401 Discord, facturation et export CSV authentifié en `text/csv` |
| Interactions Discord locales | harness Ed25519 signé sur service compilé et Prisma simulé | **8/8** contrôles, dont 4 sous-commandes autorisées et 4 refus sans permission avec 0 lecture base |
| Santé REDCORE | `GET /api/health` | **200**, `database: up` |
| Page login | `GET /login` | **200** (page servie ; ne prouve pas un login complet) |

Preuves antérieures réutilisées, non rejouées intégralement dans cet audit :

- audit local REDCORE authentifié : **156/156** contrôles, catalogue **27/27**,
  export **44 fichiers HTML** ;
- installation GMod 0.2.0 : heartbeat et commande console `DONE` vérifiés ;
- Pterodactyl : 8 serveurs listés et ressources réelles du serveur
  `MarseilleRP | Garry's Mod` lues ;
- Discord : application `REDCORE`, `PING` accepté, OAuth `pilon.666` lié,
  `/redcore serveur` exécutée.

Ces preuves sont utiles mais ne remplacent pas les tests manquants ci-dessous.

---

## 4. Checklist REDCORE

### 4.1 Critères P0 — bloquants pour une recette à 100 %

| ID | Critère d'acceptation | Preuve attendue / commande | Statut | Propriétaire |
| --- | --- | --- | --- | --- |
| R01 | Production accessible en HTTPS, API et base saines | `curl` health 200, `database: up`, certificat valide | **PASS** | Ops |
| R02 | Authentification, RBAC, 2FA et sessions révocables fonctionnels | Parcours propriétaire + compte non privilégié ; refus 401/403 ; test 2FA | **PASS** (preuves locales/production antérieures) | Dev |
| R03 | Catalogue de 27 modules déployé et déclaré `live` | `/api/settings/modules` : 27 modules, 27 `live`, 0 `partial` | **PASS** (preuve du 13/11) | Produit |
| R04 | Contrôles API/export locaux sans régression | `scripts/audit-modules.mjs` : **156/156**, export 27 pages | **PASS** (preuve du 13/11) | Dev |
| R05 | Agent GMod : heartbeat continu | `redcore_status`, `redcore_test`, heartbeat visible dans Serveurs | **PASS** | Ops GMod |
| R06 | Agent GMod : commande console exécutée et résultat remonté | Console web → commande → statut `DONE` | **PASS** | Ops GMod |
| R07 | Sanctions à la connexion : ban, tempban, blacklist, mute, gag | Compte joueur de test ; sanction web ; reconnexion ; chat bloqué/expulsion attendue | **FAIL** | Ops GMod |
| R08 | Jail et warn réellement appliqués en jeu | Cible de test ; `jail` puis libération/expiration ; `warn` visible dans le chat | **FAIL** | Ops GMod |
| R09 | Menu Derma utilisable par un joueur staff | Connexion avec le groupe staff ; `/redcore` ; actions sur une cible de test | **FAIL** | Ops GMod |
| R10 | Discord : application, PING, OAuth et `/redcore serveur` | `PING` accepté, compte lié, réponse du bot | **PASS** | Admin Discord |
| R11 | Discord : `/redcore joueur`, `sanctions` et `liaison` | Exécution réelle des trois sous-commandes avec réponses attendues | **PARTIEL** : routage et réponses validés localement par interactions Ed25519 signées ; exécution dans le client Discord restant | Admin Discord |
| R12 | Discord : refus d'un membre sans `ADMINISTRATOR`/`MANAGE_GUILD` | Second compte Discord sans rôle ; réponse refusée et aucune donnée joueur | **PARTIEL** : refus local validé avec 0 lecture base ; second compte Discord réel restant | Admin Discord |
| R13 | Pterodactyl : inventaire et ressources réelles | Serveur lié ; `/resources` 200 ; CPU/RAM/disque cohérents | **PASS** | Ops |
| R17 | Mentions légales, CGU/CGV, confidentialité et DPA | Documents publiés et validés ; entité de vente identifiée | **FAIL** : pages brouillon ajoutées, entité et validation juridique manquantes | Légal |
| R18 | Paiement, facturation, essai et remboursement | Parcours d'achat réel ou fournisseur de paiement configuré et testé | **FAIL** : adaptateur Stripe Checkout et webhook ajouté, aucun prix/clé/paiement testé | Finance |

> Note : les critères R14 à R16 (licence) ont été retirés du plan de recette.

### 4.2 Critères P1 — nécessaires avant trafic commercial réel

| ID | Critère d'acceptation | Preuve attendue / commande | Statut | Propriétaire |
| --- | --- | --- | --- | --- |
| R19 | Anticheat validé avec un vrai joueur | Au moins une règle déclenchée par un client de test ; détection visible ; action manuelle tracée | **FAIL** | Ops GMod |
| R20 | Cache de sanctions et reconnexion après coupure backend | Couper l'API/agent ; vérifier le dernier cache ; reconnecter et vérifier le heartbeat | **PARTIEL** (implémenté, non testé en jeu) | Ops GMod |
| R21 | Webhook Discord de patch notes réel | Webhook fourni ; publication d'une note ; message reçu | **FAIL** | Admin Discord |
| R22 | Assistant IA avec un vrai fournisseur | Clé fournisseur configurée ; génération relue et publiée | **FAIL** | Produit |
| R23 | Email transactionnel et reset de mot de passe | Fournisseur SMTP/API ; email reçu ; lien testé | **FAIL** | Ops |
| R24 | Sauvegarde DB réelle et restauration testée | Dump horodaté ; restauration sur base de test ; contrôle des lignes | **FAIL** | Ops |
| R25 | Supervision externe de l'API et du heartbeat | Alerte sur health non-200 et agent silencieux ; test de déclenchement | **FAIL** | Ops |
| R26 | Suite E2E navigateur des parcours critiques | Login, dashboard, serveur, sanction, console, paramètres : PASS reproductible | **FAIL** | Dev |
| R27 | Décision de périmètre commercial | Mono-instance ou multi-tenant ; limites et prix écrits | **FAIL** | Produit |
| R28 | Charge et rétention des métriques | Test de charge représentatif ; purge/archivage documenté et vérifié | **FAIL** | Ops |

### 4.3 Critère P2 — dette non bloquante mais à corriger

| ID | Critère | Constat | Statut |
| --- | --- | --- | --- |
| R29 | Documentation cohérente avec l'état réel | `docs/AUDIT-MODULES.md` affirme encore qu'aucun serveur GMod réel n'a été testé, alors que l'addon 0.2.0 a depuis un heartbeat et une commande console validés. Le README conserve aussi des limites historiques. | **FAIL** |

---

## 5. Chemin ordonné vers 100 %

### Phase A — REDCORE : jeu réel et Discord (P0)

1. **Créer un serveur ou une session de test** avec un compte Steam dédié et
   l'addon 0.2.0. Ne pas utiliser un joueur de production comme cible de ban.
2. Vérifier `redcore_status` et `redcore_test` en console.
3. Depuis le web, créer un `warn`, un `jail`, un `kick`, un `mute` et un `gag`
   sur le compte de test. Reconnecter le compte et vérifier le comportement.
4. Vérifier les lignes `Player`, `Sanction`, `Audit`, l'historique de console et
   les événements de l'agent.
5. Ouvrir `/redcore` avec un compte staff ; tester freeze, slay, téléportation et
   message privé.
6. Avec un second compte Discord sans rôle élevé, exécuter `/redcore serveur`
   puis `/redcore joueur` ; vérifier le refus et l'absence de données joueur.
7. Avec le compte staff, exécuter les quatre sous-commandes et joindre les
   réponses.
8. Provoquer une détection anticheat contrôlée avec le client de test ; vérifier
   la détection, le score, le triage et l'absence d'action automatique non
   autorisée.

**Critère de sortie :** R07, R08, R09, R11, R12 et R19 `PASS`.

### Phase B — REDCORE : intégrations tierces (P1)

1. Couper l'API/agent, vérifier que le dernier cache de sanctions est appliqué,
   reconnecter le client de test et vérifier le heartbeat.
2. Fournir un webhook Discord de test, publier une note et vérifier le message.
3. Configurer une clé fournisseur IA, générer une note, la relire et la publier.
4. Configurer un fournisseur email, demander un reset et suivre le lien reçu.
5. Exécuter un dump réel, restaurer sur une base de test et comparer les
   comptages.
6. Brancher une supervision externe sur `/api/health` et sur le heartbeat ;
   provoquer une alerte contrôlée.
7. Ajouter une suite E2E navigateur sur les parcours critiques.

**Critère de sortie :** R20 à R26 `PASS`.

### Phase C — REDCORE : commercial (P0)

1. Faire rédiger et publier les mentions légales, CGU/CGV, politique de
   confidentialité et DPA.
2. Choisir le périmètre mono-instance ou multi-tenant, le prix, la devise, les
   taxes, l'essai et le remboursement.
3. Brancher et tester le paiement/facturation sur un environnement de test.

**Critère de sortie :** R17, R18 et R27 `PASS`.

---

## 6. Preuves à joindre pour chaque case

Pour chaque critère coché, conserver :

- la date, l'environnement (`production`, `staging`, `local`) et la version ;
- la commande exacte ou la capture d'écran, sans token, clé ni mot de passe ;
- le résultat brut ou un extrait non édulcoré ;
- l'identifiant de l'objet testé (serveur, ticket, audit) ;
- le nom du testeur et, si applicable, le ticket de correction.

Ne jamais joindre : jeton agent, mot de passe, secret Discord, DSN MySQL avec
mot de passe, token OAuth.

---

## 7. Risques de recette

| Risque | Impact | Réduction |
| --- | --- | --- |
| Tester les sanctions sur un joueur réel | Perturbation de production | Compte Steam dédié, serveur de test, aucune sanction permanente |
| Redémarrer le conteneur | Interruption REDCORE | Fenêtre de maintenance, health checks avant/après |
| Utiliser une clé ou un webhook réel | Fuite de secret | Saisie dans le serveur ou le gestionnaire de secrets, jamais dans le chat |
| Confondre test unitaire et recette | Faux « 100 % » | Checklist P0/P1 ci-dessus, preuve par parcours |

---

## 8. Décision de recette

**Aujourd'hui :**

- REDCORE : **NO-GO commercial**. Le socle est solide, mais le cœur GMod avec
  joueur, les permissions Discord et les obligations commerciales ne sont pas
  validés.

**Pour déclarer 100 % :** toutes les cases P0 et P1 de la section 4 doivent
être `PASS`, avec les preuves de la section 6, puis signature produit/ops. Les
points P2 peuvent être acceptés comme dette non bloquante, mais doivent être
tracés.

---

## 9. Mise à jour locale — 15 novembre 2026

Cette mise à jour ne remplace pas les cases `PASS` de production ; elle ajoute
des preuves reproductibles pour les points exécutables localement.

| Contrôle | Résultat |
| --- | --- |
| Tests REDCORE | **8/8** |
| Typecheck monorepo | **0 erreur** |
| Audit local authentifié | **156/156** |
| E2E Chrome/Playwright | **11/11** : login, dashboard, serveurs, joueurs, console, sanctions, paramètres, analytics, Discord, absence d’erreur JS |
| Smoke production | **7/7**, `SMOKE_OK` |
| Sauvegarde/restauration SQL locale | dump de 49 069 octets, **42/42** tables, **9** migrations restaurées |
| Catalogue | **27 live / 0 partial / 0 planned** |

Les points P0/P1 restants nécessitent toujours un joueur GMod réel, un second
compte Discord non staff, un webhook Discord (le bot n’a pas la permission de
créer un webhook), une clé IA/email, un compte Stripe et les informations de
l’entité juridique. Ils ne peuvent pas être déclarés `PASS`
sans ces éléments externes.

**Kit GMod préparé le 15 novembre 2026 :** `docs/GMOD-ACCEPTANCE.md` et
`scripts/gmod-acceptance.mjs` fournissent le serveur `TEST`, la configuration,
les scénarios R07/R08/R09/R19/R20 et le nettoyage. Un serveur `TEST` local et un
jeton agent ont été créés (`gmod-acceptance`, environnement `TEST`), mais aucun
compte Steam ni serveur GMod réel n’a été fourni : ces critères restent donc
`FAIL`/`PARTIEL` jusqu’à l’exécution effective.
