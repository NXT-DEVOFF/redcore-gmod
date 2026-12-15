# REDCORE — plan de lancement de 65 % à 100 %

**Date de référence :** 15 novembre 2026  
**Périmètre :** REDCORE uniquement (site, API, agent GMod, Discord, exploitation).  
**Base de départ :** estimation produit **65 %**. Elle est cohérente avec
l’audit : **8/15 P0 PASS**, **0/10 P1 PASS** au sens “preuve de recette signée”,
même si les preuves locales récentes (156/156, E2E 11/11, backup/restore local)
réduisent le risque technique.

> **Règle :** aucune case ne passe à `PASS` sans preuve datée et reproductible.
> Un lancement commercial à 100 % exige tous les P0 et P1 `PASS`, pas seulement
> les tests unitaires.

---

## 1. Définition du 100 %

Le lancement est à 100 % lorsque :

1. **tous les P0** de [ACCEPTANCE-AUDIT.md](ACCEPTANCE-AUDIT.md) sont `PASS` ;
2. **tous les P1** sont `PASS`, ou font l’objet d’une dérogation écrite du
   propriétaire **si le lancement est un pilote**, ce qui ne permet pas de dire
   « 100 % » ;
3. chaque preuve contient date, environnement, commande/capture, résultat brut,
   identifiant de l’objet testé et testeur ;
4. la production a été redéployée avec les correctifs, puis testée en smoke ;
5. une sauvegarde de production a été restaurée sur une base de test ;
6. la supervision externe a déclenché une alerte contrôlée ;
7. les documents légaux, les prix et les conditions commerciales sont validés ;
8. la recette est signée par produit, ops et, pour la vente, légal/finance.

Le 100 % n’est donc pas « 27 modules live » : c’est **27 modules live + parcours
réels + exploitation + conformité**.

---

## 2. Écart actuel, sans maquillage

| Bloc | État réel | Ce qui manque pour le lancement |
| --- | --- | --- |
| Socle web/API | 27/27 modules `live`, 156/156 contrôles locaux, E2E local 11/11 | E2E à rejouer sur l’environnement de préproduction/production et à brancher dans la CI |
| GMod | R05/R06 PASS (heartbeat, console) | R07/R08/R09 FAIL, R19 FAIL, R20 partiel : joueur Steam réel, serveur TEST, sanctions, menu, anticheat, cache |
| Discord | R10 PASS ; R11/R12 partiels | Second compte non staff, exécution des quatre commandes dans le client, refus de permission |
| Commercial | pages et code préparés | R17 juridique, R18 Stripe/paiement/fulfillment, R27 périmètre et prix |
| Intégrations | aucune clé réelle | R21 webhook, R22 IA, R23 email/SMTP |
| Exploitation | backup local prouvé | R24 backup/restore production, R25 supervision externe, R28 charge/rétention |
| Documentation | bonne couverture | R29 : mettre à jour les affirmations historiques, index de preuves |

**Conséquence :** le code est largement prêt, mais le lancement ne l’est pas. Le
plan ci-dessous attaque d’abord les dépendances qui bloquent plusieurs critères
à la fois.

---

## 3. Les huit entrées externes à débloquer en premier

Sans ces éléments, aucune organisation ne peut honnêtement dépasser ~65–75 %.
Les demander le **jour 0** est le principal levier de délai.

| # | Entrée | Débloque | Responsable | Délai typique | Si absent |
| --- | --- | --- | --- | --- | --- |
| E1 | Serveur GMod TEST + deux comptes Steam (joueur dédié, staff) | R07, R08, R09, R19, R20 | Ops GMod | 1–2 j | Pas de validation du cœur jeu ; pas de 100 % |
| E2 | Second compte Discord non staff + permission `Gérer les webhooks` (ou webhook créé manuellement) | R11, R12, R21 | Admin Discord | 0,5–1 j | Commandes/permissions et patch notes non prouvées |
| E4 | Entité juridique, coordonnées, CGU/CGV, confidentialité, DPA, relecture juriste | R17 | Légal | 3–7 j | Interdiction de vendre |
| E5 | Compte Stripe test, trois prix `price_...`, secret webhook, carte de test | R18 | Finance | 1–2 j | Aucun paiement testable |
| E6 | Clé fournisseur IA + fournisseur email/SMTP et adresse d’envoi | R22, R23 | Produit / Ops | 0,5–1 j | Patch notes IA et reset mot de passe non validés |
| E7 | Accès DB/SSH production + canal d’alerte (Discord, email ou supervision) | R24, R25 | Ops | 0,5–1 j | Pas de preuve de sauvegarde/alerte |
| E8 | Décision écrite : mono-instance ou multi-tenant, limites, prix, essai, remboursement, cible de charge | R27, R28 | Produit | 1 j | Périmètre commercial instable, test de charge non représentatif |

**Règle de gestion :** E1, E4 et E5 sont sur le chemin critique. E2, E6, E7 et E8
peuvent avancer en parallèle.

---

## 4. Séquence recommandée

### Phase 0 — Débloquer et geler le périmètre (J0–J1)

- Envoyer les demandes E1 à E8 le même jour ; nommer un responsable par ligne.
- Geler le périmètre : pas de nouveau module, pas de multi-tenant, pas de
  refonte visuelle pendant la recette.
- Choisir le mode de lancement : **pilote mono-instance** ou **vente publique**.
  Le pilote peut tolérer une dérogation écrite sur un P1 ; la vente publique non.
- Créer un tableau de suivi unique avec les IDs R01–R29 et un statut
  `TODO / EN COURS / PASS / FAIL / BLOQUÉ`.

**Sortie de phase :** toutes les demandes externes envoyées ; décision de
périmètre écrite ; aucune dépendance critique sans propriétaire.

### Phase 1 — P0 en parallèle (J1–J5)

**Lot A — GMod réel (chemin critique)**
1. Installer le serveur TEST (port séparé, DarkRP + ULX).
2. Créer les comptes Steam dédiés et renseigner les SteamID64.
3. `npm run gmod:prepare`, copier la config et l’addon, démarrer, vérifier
   `redcore_status` / `redcore_test`.
4. Dérouler R07 (ban, tempban, blacklist, mute, gag), R08 (warn, jail),
   R09 (menu Derma) selon [GMOD-ACCEPTANCE.md](GMOD-ACCEPTANCE.md).
5. Corriger tout écart code/config, puis rejouer le scénario complet.
6. Nettoyer : `npm run gmod:cleanup`, arrêter le serveur, révoquer le jeton.

**Lot B — Discord réel**
1. Se connecter avec le second compte non staff.
2. Exécuter `/redcore serveur`, `joueur`, `sanctions`, `liaison` avec le compte
   autorisé ; vérifier les réponses.
3. Vérifier le refus et l’absence de données avec le compte non staff.
4. Créer un webhook de test, publier une note, vérifier le message, puis
   supprimer le webhook si c’est un test.
5. Joindre les captures et les IDs de messages.

**Lot C — Commercial**
1. Lancer la revue juridique en parallèle (E4).
2. Créer les prix Stripe test et le webhook (E5).
3. Décider du fulfillment : activation automatique de l’offre ou procédure
   manuelle documentée et testée. Le webhook actuel journalise mais n’active pas
   encore l’offre : c’est un **écart de lancement** à trancher.

**Sortie de phase :** R07, R08, R09, R11, R12, R17, R18 en `PASS` ou avec un
plan de correction daté.

### Phase 2 — P1 et intégrations (J5–J8)

- **R19** : déclencher `chat.spam` avec le joueur test, vérifier la détection, le
  score, le triage et l’action manuelle. Ne pas injecter de fausse détection.
- **R20** : créer un mute, arrêter l’API, reconnecter le joueur, vérifier le
  cache, redémarrer l’API, vérifier le heartbeat, nettoyer.
- **R21** : webhook réel et publication d’une note.
- **R22** : clé IA, génération relue et publiée.
- **R23** : email de reset reçu, lien suivi jusqu’au changement de mot de passe.
- **R24** : dump de production, restauration sur base de test, comparaison des
  tables et migrations.
- **R25** : supervision externe de `/api/health`, du heartbeat agent et de la
  base ; provoquer une alerte contrôlée.
- **R26** : rejouer l’E2E sur l’environnement cible et l’ajouter à la CI.
- **R28** : définir la cible de charge (serveurs, joueurs, requêtes/s), exécuter
  le test, vérifier la purge de rétention.
- **R27** : publier la décision de périmètre et les limites.

**Sortie de phase :** tous les P1 ont une preuve ou un écart explicitement
accepté ; aucune correction P0 ouverte.

### Phase 3 — Répétition générale (J8–J10)

1. Sauvegarde de production fraîche et test de restauration.
2. Déploiement sur staging avec le build exact de production.
3. Smoke API, login, catalogue 27/27, E2E, Discord, GMod.
4. Test de rollback : redémarrer l’ancienne version et vérifier `/api/health`.
5. Test d’alerte : couper un composant, recevoir l’alerte, rétablir.
6. Vérifier les pages légales, les prix et les CGU par rapport aux prix Stripe.
7. Vérifier qu’aucun secret n’apparaît dans les logs, captures ou réponses.
8. Relire `R29` et corriger les affirmations historiques fausses.

**Sortie de phase :** répétition réussie, aucun P0 ouvert, P1 acceptés
formellement ou fermés.

### Phase 4 — Signature et lancement (J10–J12)

- Constituer l’index de preuves : un fichier par critère, avec date,
  environnement, commande, résultat et testeur.
- Réunion go/no-go avec Produit, Dev, Ops, Légal, Finance.
- Signer la recette et la décision commerciale.
- Déployer en production avec fenêtre de maintenance, sauvegarde préalable et
  rollback prêt.
- Surveiller les 24 premières heures : health, heartbeat, erreurs 5xx, files,
  paiements, emails, alertes.
- Faire un bilan J+1 et J+7 ; ne pas fermer l’hypercare avant.

---

## 5. Backlog priorisé

### P0 — bloquants

| Priorité | ID | Action | Dépendance | Effort | Preuve de sortie |
| ---: | --- | --- | --- | ---: | --- |
| 1 | R07 | Sanctions à la connexion : ban, tempban, blacklist, mute, gag | E1 | 1,5 j | matrice 5/5 + console + audit |
| 2 | R08 | Warn et jail réels sous DarkRP | E1 + DarkRP | 1 j | chat warn + arrest/libération |
| 3 | R09 | Menu Derma staff et actions | E1 + ULX | 0,5 j | captures + logs + cible test |
| 6 | R11 | Trois sous-commandes Discord réelles | E2 | 0,5 j | réponses + captures |
| 7 | R12 | Refus d’un membre non staff | E2 | 0,25 j | refus + 0 donnée |
| 8 | R17 | Documents légaux et DPA validés | E4 | 3–7 j | documents + validation juriste |
| 9 | R18 | Paiement/essai/remboursement testés | E4, E5 | 1–2 j | session Stripe + webhook + audit |
| 10 | R27 | Périmètre commercial écrit | E8 | 0,5 j | décision signée |

> R27 est classé P1 dans l’audit mais il conditionne R17/R18 ; le traiter comme
> un prérequis de lancement commercial.

### P1 — nécessaires avant trafic réel

| Priorité | ID | Action | Dépendance | Effort | Preuve de sortie |
| ---: | --- | --- | --- | ---: | --- |
| 1 | R19 | Anticheat réel avec joueur | E1 | 0,5 j | `chat.spam` + triage + action manuelle |
| 2 | R20 | Cache de sanctions et reconnexion | E1 | 0,5 j | mute appliqué API coupée + heartbeat rétabli |
| 3 | R21 | Webhook patch notes | E2 | 0,25 j | message reçu |
| 4 | R22 | Fournisseur IA réel | E6 | 0,5 j | note générée/relue |
| 5 | R23 | Email transactionnel et reset | E6 | 0,5 j | email reçu + lien testé |
| 6 | R24 | Backup/restore production | E7 | 0,5 j | dump + restauration + comptages |
| 7 | R25 | Supervision externe | E7 | 0,5 j | alerte health + heartbeat |
| 8 | R26 | E2E sur cible + CI | staging | 0,5 j | 11/11 ou plus, reproductible |
| 9 | R28 | Charge et rétention | E8 | 1 j | rapport + purge vérifiée |
| 10 | R29 (P2) | Documentation cohérente | — | 0,25 j | audit mis à jour, contradictions supprimées |

### P2 — après le lancement

- Portail joueur, marketplace, thèmes personnalisés, multi-tenant.
- Capture d’écran anticheat, détection de triche plus avancée.
- Optimisations de performance non bloquantes.

---

## 6. Quick wins à faire pendant les attentes externes

1. **R29** : corriger les docs qui disent encore « aucun serveur GMod réel »
   alors que le heartbeat/console sont validés.
2. **R26** : brancher l’E2E Chrome dans la CI ou dans un job staging.
3. **R25** : préparer le monitor externe et le test d’alerte, même avant d’avoir
   le fournisseur définitif.
4. **R24** : préparer la fenêtre de backup production et le script de
   restauration ; ne pas attendre le jour du lancement.
5. **R18** : préparer les trois prix Stripe et le scénario de test avec cartes de
   test ; l’entité juridique peut arriver en parallèle.
6. **R21** : créer le webhook manuellement (le bot n’a pas `Gérer les webhooks`)
   et le stocker dans le gestionnaire de secrets.
7. **R22/R23** : choisir les fournisseurs et les variables d’environnement ;
   l’intégration est déjà codée, il manque les clés.
8. **R27** : écrire la décision mono-instance, les limites et la politique de
   remboursement ; cela débloque les CGU et Stripe.

---

## 7. Dépendances et chemin critique

```text
E1 GMod/Steam ──► R07/R08/R09 ──► R19/R20 ──► répétition GMod
E2 Discord ─────► R11/R12 ──────► R21
E4 Juridique ───► R17 ──────────► CGU/CGV/DPA
E4 + E5 Stripe ─► R18 ──────────► paiement test ──► signature finance
E6 IA/SMTP ─────► R22/R23
E7 Ops ─────────► R24/R25 ──────► alerte + restauration
E8 Périmètre ───► R27/R28 ──────► tarification et charge
```

**Chemin critique réel :** E1 (GMod) et E4/E5 (juridique + paiement). Les autres
lots peuvent avancer en parallèle. Un lancement commercial ne peut pas être
accéléré en codant plus vite si le juriste, Stripe ou le compte Steam manquent.

---

## 8. RACI synthétique

| Rôle | Responsabilités |
| --- | --- |
| Produit | périmètre, prix, décision go/no-go, signature |
| Dev | correctifs, build, déploiement staging, E2E, preuves techniques |
| Ops GMod | serveur TEST, comptes Steam, sanctions, menu, anticheat, logs |
| Admin Discord | second compte, rôles, webhook, exécution des commandes |
| Ops/Infra | backup/restore, supervision, rollback, alertes |
| Légal | entité, CGU/CGV, confidentialité, DPA, validation |
| Finance | Stripe, prix, taxes, facturation, remboursement |
| Support | runbook incident, hypercare, réponses clients |

Une seule personne peut cumuler plusieurs rôles dans une petite structure, mais
chaque ligne doit avoir un nom avant J0.

---

## 9. Registre des risques

| Risque | Impact | Réduction |
| --- | --- | --- |
| Le compte Steam/GMod n’est pas fourni | R07/R08/R09/R19/R20 impossibles | Bloquer la date de lancement ; ne pas simuler |
| DarkRP absent sur le serveur TEST | Jail non testable | Installer DarkRP avant la session |
| Juriste indisponible | R17 non signé, vente interdite | Lancer la revue à J0, pas à J10 |
| Stripe non configuré | Aucun paiement testable | Prix test + webhook + carte de test à J0 |
| Fulfillment manuel après paiement | Client sans accès activé | Décider : automatiser ou procédure manuelle tracée et testée |
| Webhook Discord impossible | R21 bloqué | Créer manuellement ou donner la permission au bot |
| Restauration production non testée | Perte de données au lancement | Backup + restauration sur base de test avant J8 |
| Supervision absente | Panne silencieuse | Brancher health + heartbeat + alerte testée |
| Test de charge non représentatif | Saturation en production | Définir la cible E8 et mesurer, pas seulement “ça marche” |
| Fuite de secret dans une preuve | Incident sécurité | Captures expurgées, stockage local 0600, revue finale |

---

## 10. Checklist des 48 premières heures

- [ ] Nommer le propriétaire de chaque ligne E1–E8.
- [ ] Réserver le serveur GMod TEST et les deux comptes Steam.
- [ ] Créer le webhook Discord et inviter le second compte non staff.
- [ ] Ouvrir le dossier juridique (entité, CGU, confidentialité, DPA).
- [ ] Créer les trois prix Stripe test et le webhook.
- [ ] Choisir IA et SMTP, préparer les variables sans les coller dans le chat.
- [ ] Planifier la fenêtre de backup/restauration production.
- [ ] Décider mono-instance vs multi-tenant, prix, essai, remboursement.
- [ ] Créer le tableau de suivi R01–R29 et l’index de preuves.

---

## 11. Critères de go/no-go

**GO seulement si :**

- tous les P0 et P1 sont `PASS` avec preuves ;
- aucune correction P0 ouverte ;
- backup production restauré avec succès ;
- monitoring health + heartbeat + base opérationnel et alerte testée ;
- paiement test réussi et fulfillment vérifié ;
- pages légales validées et cohérentes avec les prix ;
- rollback testé ;
- smoke production et E2E staging/production réussis ;
- produit, ops, légal et finance signent.

**NO-GO si :**

- un P0 est encore `FAIL` ou seulement « partiel » ;
- le jail ou les sanctions ne sont pas testés avec un vrai client ;
- un paiement ne peut pas être remboursé/testé ;
- les documents légaux sont des brouillons ;
- le backup/restore production n’a pas été prouvé ;
- le monitoring ne peut pas alerter ;
- un secret a fuité dans les preuves.

---

## 12. Estimation de délai

| Scénario | Durée indicative | Condition |
| --- | ---: | --- |
| Accès complets, aucun défaut majeur | **10–12 jours ouvrés** | E1–E8 disponibles à J0, juriste réactif |
| Accès partiels, corrections normales | **15–20 jours ouvrés** | Stripe/juridique ou GMod arrivent en cours de route |
| Dépendances externes tardives | **3–5 semaines** | Le chemin critique reste légal/paiement/GMod |

Ce sont des ordres de grandeur, pas des engagements. Le levier principal est de
fournir les accès externes en premier, pas d’ajouter des développeurs.

---

## 13. Ce qui ne doit pas être fait

- Ne pas déclarer `PASS` une détection anticheat créée par HTTP.
- Ne pas bannir un joueur de production pour la recette.
- Ne pas activer Stripe en production sans test de remboursement et de webhook.
- Ne pas publier les CGU brouillon.
- Ne pas ajouter de nouveaux modules ou du multi-tenant pendant la recette.
- Ne pas déployer un correctif sans smoke et sans rollback.
- Ne pas mettre de jeton, clé, mot de passe ou SteamID complet dans les preuves.

---

## 14. Prochaine action

**Aujourd’hui :** envoyer E1–E8 et remplir le tableau de suivi.  
**Demain :** lancer le lot GMod avec le kit `docs/GMOD-ACCEPTANCE.md` et le lot
commercial/Stripe en parallèle.  
**Cette semaine :** obtenir les premiers `PASS` P0 et planifier la répétition
générale.  

Le plan est volontairement conditionné aux accès externes : sans eux, le code
peut encore être amélioré, mais le pourcentage de préparation au lancement ne
peut pas atteindre 100 % honnêtement.
