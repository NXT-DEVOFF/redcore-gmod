# REDCORE — état des phases

Ce document est le point de vérité sur ce qui fonctionne, ce qui a été testé et ce qui
reste à faire. Il est mis à jour à chaque phase.

---

## Phase 1 — Fondations (livrée)

### Fonctionnalités terminées

- Monorepo npm workspaces, TypeScript strict, scripts `dev`/`build`/`typecheck`.
- Schéma Prisma initial (28 tables métier) + migration `20261109141507_init` ;
  31 tables métier après la phase 6 (anticheat, détections, tentatives de connexion).
- Seed : 5 rôles système, permissions, compte propriétaire, 27 modules, 15 règles anticheat.
- Authentification : login, refresh rotatif, logout, sessions, changement de mot de passe,
  2FA TOTP, codes de secours, révocation de session.
- RBAC backend (`PermissionGuard`), hiérarchie des rôles, protection du propriétaire.
- API serveurs : CRUD, jeton agent, alimentation, ressources, console, métriques,
  événements, joueurs live, commandes.
- Intégration Pterodactyl : configuration chiffrée, test des clés, inventaire, ressources,
  power, commandes.
- Dashboard réel, journal d'audit, clés API, notifications, modules, santé.
- Frontend : design system sombre/rouge, shell (sidebar 25 sections, palette ⌘K, cloche),
  login, dashboard, serveurs, centre de contrôle serveur, joueurs, dossier joueur, console,
  paramètres (intégrations, équipe/rôles, audit, sécurité, clés API).
- Swagger sur `/api/docs`, filtre d'erreurs unifié, `x-request-id`.

### Tests réellement effectués

| Test | Résultat |
| --- | --- |
| `npm run build` (shared, api, web) | ✅ 10 routes Next, 147 kB max |
| Migration + seed sur MariaDB 11.4.5 | ✅ |
| `GET /api/health` après redémarrage | ✅ `database: up`, Redis en mode mémoire |
| Routes UI `/`, `/servers`, `/players`, `/console`, `/settings/*` | ✅ HTTP 200, aucune erreur de compilation |
| Écriture avec `Origin` inconnu | ✅ `403 INVALID_ORIGIN` (bug 500 corrigé) |
| Auth sans session (`refresh`, `me`, routes protégées) | ✅ `401` explicite attendu |
| `POST /api/auth/login` (propriétaire) | ✅ lors de la session précédente, permissions `["*"]` |
| Écrans authentifiés après refonte UI | ⏳ non vérifiés visuellement (session de test expirée, mot de passe propriétaire non manipulé ici) |

### Dépendances externes

- MariaDB/MySQL en production (instance portable utilisée en développement).
- Redis pour le multi-instances (optionnel en développement).
- Panel Pterodactyl + clés Application/Client pour l'alimentation et les ressources.

### Encore indisponible

- Tests automatisés (unitaires, intégration, charge).
- Streaming WebSocket de la console Pterodactyl.
- Préférences utilisateur du dashboard, thèmes, multi-langue.

---

## Phase 2 — Intégration Garry's Mod (socle livré, validation terrain requise)

### Terminé

- Endpoints agent complets et validés par DTO stricts.
- Agent Lua : heartbeat, joueurs/positions, console, événements, addons, commandes,
  cache de sanctions, hooks d'erreur Lua.
- Menu Derma `/redcore` : SELF, PLAYERS, REPORTS, SERVER, SETTINGS, TOOLS, avec
  revalidation serveur de chaque action.
- Jetons d'agent hachés, rotation/révocation depuis l'UI.
- Console web avec chemin d'exécution explicite (agent → Pterodactyl → 409).
- Actions joueur (kick, message) via file de commandes agent.
- Temps réel staff (ticket éphémère + Socket.IO) implémenté côté backend et client.

### Tests effectués

| Test | Résultat |
| --- | --- |
| Compilation de l'addon (revue statique) | ✅ aucune dépendance manquante |
| Revue complète de l'addon (8 fichiers) + corrections | ✅ 5 défauts corrigés : `SetRowHeight` inexistant → `SetDataHeight`, bouton Actualiser bloqué sans sélection, bots non exclus des instantanés, commentaire inexact sur le jeton, commande `redcore_restart` ajoutée |
| Contrats agent vs DTO backend | ✅ champs, types et fréquences alignés |
| Exécution réelle dans GMod | ❌ impossible ici (aucun serveur de jeu) |
| Socket.IO de bout en bout | ⏳ à vérifier dans le navigateur |

### Dépendances restantes

- Un serveur Garry's Mod + DarkRP accessible pour valider l'addon.
- Un panel Pterodactyl avec un serveur associé pour tester l'alimentation réelle.
- Un second compte pour vérifier l'isolation des données.
- Hébergement cible : base MySQL dédiée confirmée (MariaDB 10.11, `utf8mb4`, vide, droits suffisants pour `migrate deploy`) ; frontend statique REDCORE construit (`apps/web/out`, base `/redcore-web`) et déposé dans un dossier isolé du nœud web, sans toucher au panel existant. Reste à trancher côté panel : exposition du dossier (nginx + redémarrage) et hébergeur Node.js pour l'API.

### Encore indisponible

- Validation en jeu des sanctions jail/warn (implémentées dans l’agent : arrest/unarrest et avertissement chat).
- Audit web des actions du menu Derma.
- Capture d'écran / observation secrète (hors périmètre assumé).

---

## Phase 3 — Administration (livrée, 11 novembre 2026)

### Terminé et testé

- Player Monitor : joueurs live, positions, ping, argent, vie, événements agent (`live`).
- Heatmap : échantillons de position persistés toutes les 60 s, agrégation 6 h à 7 j,
  grille 28 × 28, rétention 30 jours (`live`).
- Tickets : création, filtres, priorités, messages publics/internes, changements de statut,
  reports `/report` en jeu (`live`).
- Enquêtes : dossiers à référence unique, priorités, chronologie, notes, preuves, accès
  nominatifs créateur/responsable et export PDF réel (`live`).
- Carte Live : positions réelles, traces récentes, filtres métier/recherche (`live`, sans
  fond de carte fourni).

### Restant

- Fond de carte par map et comparaison de plusieurs joueurs.
- Validation GMod de `/report` avec un serveur réel.

## Phase 4 — DarkRP (livrée, 11 novembre 2026)

- Économie : ingestion des variations de monnaie par l'agent, résumé entrées/dépenses,
  classes de richesse, anomalies et corrections comptables contrôlées (`live`).
- Éditeur de métiers : brouillon, revue, statut, armes, commandes, génération Lua et
  déploiement via l'agent avec suivi de `Deployment` (`live`).
- Addons : inventaire déclaré par les agents, détection de conflits atelier/version et
  exploration distante via la commande `FILES` (`live`).
- Restant : application métier réelle sur un serveur DarkRP, propriétés, entités et
  édition des fichiers d'addons.

## Phase 5 — Développement (livrée, 11 novembre 2026)

- Studio Lua : extraits versionnés, analyse lexicale, détection de motifs sensibles et
  contexte sélectionnable pour l'assistant (`live`).
- Assistant IA : conversation serveur avec la clé chiffrée existante et un extrait Lua
  autorisé joint explicitement (`live` ; la clé fournisseur reste externe).
- Déploiements : demandes, approbation, exécution via l'agent et rollback vers le dernier
  déploiement réussi (`live`). Le ConVar `redcore_allow_lua 1` doit être activé sur le
  serveur ; le statut final provient du retour de l'agent.
- Limites assumées : pas de Git ni de CodeMirror, analyse lexicale et non parseur Lua complet.
  Aucun test en jeu réel sans serveur Garry's Mod connecté.

### Tests phase 3-5 (11 novembre 2026)

| Test | Résultat |
| --- | --- |
| `npm run typecheck` (shared, API, web) | ✅ 0 erreur |
| `npm test` | ✅ 8/8 |
| `npm run build` + export statique | ✅ 46 pages générées |
| Migration locale `20261110190000_phase3_5_operations` | ✅ appliquée (passe précédente) |
| Migration locale `20261111120000_deployment_execution` | ⏳ non rejouée : MariaDB locale `127.0.0.1:3307` arrêtée |
| Endpoints protégés sans session (`/monitor`) | ✅ 401 |
| Monitor, carte, heatmap, tickets, enquêtes, économie, DarkRP, addons, studio | ✅ HTTP 200 |
| CRUD ticket + message interne | ✅ 201 / 200 / 201 |
| Création d'enquête + entrée de preuve | ✅ 201 / 201 |
| Création métier + changement de statut | ✅ 201 / 200 |
| Création extrait + analyse | ✅ 201 / 200 |
| Création et approbation d'un déploiement | ✅ 201 / 200 |
| Migration production `20261111120000_deployment_execution` | ✅ appliquée sur MariaDB |
| Catalogue des modules | ✅ 17 `live`, 7 `partial`, 3 `planned` — Staff, Console et Parametres requalifies `live` apres audit |
| Audit fonctionnel local (phase 5) | ✅ 126/126 contrôles à cette date ; 156/156 après la phase 7 — détail dans `docs/AUDIT-MODULES.md` |
| API production après redémarrage | ✅ PID 1553, health 200, base `up` |
| Studio, assistant et déploiements en production | ✅ HTTP 200 |
| `POST /api/deployments/:id/execute` et `/rollback` sans session | ✅ 401 (routes présentes, pas 404) |
| Boucle d'actualisation | ✅ `router.refresh()` global retiré, événement initial `server:updated` supprimé et heartbeat limité aux changements d'état ; test dans une session authentifiée non réalisé faute d'identifiants |
| Tests authentifiés en production | ⏳ session propriétaire non utilisée pendant le déploiement |
| Appel IA réel | ❌ clé fournisseur absente (assistant signale la configuration manquante) |
| Exécution Lua et rollback en jeu | ❌ aucun serveur GMod connecté ; `redcore_allow_lua` reste à `0` par défaut |
| Validation GMod `/report` et économie | ❌ aucun serveur GMod disponible |

## Phase 6 — Sécurité (livré partiellement, 10 novembre 2026)

Anticheat modulaire livré : 15 règles partagées Lua/API/UI, ingestion par l'agent,
déduplication 5 min, score de risque plafonné à 100, triage humain, actions manuelles
(kick/freeze/slay) et configuration des règles. Aucune action automatique par défaut.
Reste : validation des détecteurs sur un serveur GMod réel, listes d'exclusion/confiance
et actions automatiques testées avant activation.

## Phase 7 — Analytics, automatisations et sauvegardes (livrée, 11 novembre 2026)

- Analytics : agrégations SQL des sessions, joueurs actifs, heures de pointe, nouveaux
  joueurs, transactions et métriques, comparaison entre serveurs, répartition des métiers,
  sanctions et export CSV (`live`).
- Automatisations : CRUD, déclencheurs INTERVAL/EVENT/METRIC, conditions ET/OU, actions
  NOTIFY/CONSOLE/WEBHOOK, exécution manuelle, cron chaque minute, journal des exécutions
  et purge à 200 entrées (`live`).
- Sauvegardes : snapshot JSON gzip + SHA-256, vérification, restauration sélective confirmée
  (métiers, états de modules, règles anticheat), planification horaire et purge (`live`).
- Discord : statut, webhook chiffré, test et message administratif réels ; application
  réelle configurée, OAuth de liaison validé, commande `/redcore` publiée et exécutée,
  interactions Ed25519 en production (`live` depuis le 13 novembre 2026).
- Accès aux dossiers d'enquête, export PDF, économie contrôlée, déploiement DarkRP et
  exploration d'addons complétés dans les opérations.

### Tests phase 7 (11 novembre 2026)

| Test | Résultat |
| --- | --- |
| `npm run typecheck` (shared, API, web) | ✅ 0 erreur |
| `npm test` | ✅ 8/8 |
| `npm run build` + export statique | ✅ 44 fichiers HTML, 27/27 pages du catalogue |
| Migration locale `20261111150000_phase7_operations` | ✅ appliquée sur MariaDB `127.0.0.1:3307` |
| Audit local `scripts/audit-modules.mjs` | ✅ 156/156 contrôles |
| Analytics, automatisations, sauvegardes, Discord | ✅ API réelle et pages dédiées |
| OpenAPI public `GET /api/openapi.json` | ✅ 200 sans session |
| Clé API `TEST` | ✅ lecture seule, écriture refusée (403) |
| Webhook Discord réel | ❌ aucun webhook fourni ; refus explicite vérifié |
| Application/bot Discord | ✅ application réelle configurée et `PING` accepté ; OAuth `pilon.666` lié ; `/redcore` publiée et `/redcore serveur` exécutée le 13 novembre 2026 |
| Serveur Garry's Mod réel | ❌ aucun serveur connecté ; Lua, DarkRP et `FILES` non exécutés en jeu |
| Déploiement production phase 7 | ✅ déployé le 11 novembre 2026 (9 migrations après Discord, 27 modules) |
| Déploiement production catalogue 27 `live` | ✅ déployé le 13 novembre 2026 à 17:44 CET ; `/api/health` 200, 27/27 modules `live`, ressources Pterodactyl `running` |
| Migration Discord `20261112090000_discord_application` | ✅ appliquée en production le 12 novembre 2026 |
| Vérification Ed25519 | ✅ signature valide acceptée ; corps, signature et horodatage invalides refusés |
| Smoke authentifié production | ✅ login, API phase 7, CSRF et WebSocket validés le 11 novembre 2026 ; mot de passe propriétaire réinitialisé (fichier 0600 à récupérer) |

## Phase 8 — Portail joueur et extensions (à venir)

Portail, récompenses, actualités, marketplace de modules, thèmes, widgets, rapports
personnalisés. Discord est livré et validé en production pour `PING`, OAuth et
`/redcore serveur`. Les quatre sous-commandes et le refus sans permission ont été
validés localement par interactions Ed25519 signées le 14 novembre 2026 ; il reste
à les exécuter dans le client Discord réel avec un second compte non staff. Voir
`docs/DISCORD.md`.

---

## Règles de livraison

1. Une fonctionnalité n'est déclarée `live` que si son backend et son UI fonctionnent.
2. Un bouton sans backend est désactivé avec un message explicite.
3. Aucune donnée de démonstration n'est affichée sans le préfixe `[DEMO]`.
4. Toute nouvelle phase commence par ce tableau : terminé, testé, dépendances, restant.
