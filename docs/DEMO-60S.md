# REDCORE — Storyboard de démo vidéo · 60 secondes

**Format :** 16:9 · 1920×1080 · 30 fps · 60 s  
**Tournage :** enregistrement écran 60 fps, conformé en 30 fps au montage.  
**Public :** propriétaires de serveurs Garry's Mod / DarkRP et réseaux multi-serveurs.  
**Angle :** « Un seul écran pour voir, modérer et enquêter. »  
**Promesse :** montrer des fonctions réelles, avec les données de production, sans
simuler un joueur ni promettre une fonction non validée.

> **Règle de tournage :** utiliser le serveur `MarseilleRP | Garry's Mod` et les
> données réelles de production. Ne jamais afficher un jeton, un mot de passe, une
> adresse e-mail ou un SteamID complet. Ne pas créer de sanction réelle pendant la
> démo. Ne pas filmer les sous-commandes Discord non encore validées : le plan 05
> montre uniquement `/redcore serveur`, qui est validé.
>
> **Captures :** les identifiants `SC-01` à `SC-19` ci-dessous sont les captures de
> référence à extraire de l'enregistrement. Elles ne sont pas versionnées dans le
> dépôt : les seules images déjà fournies sont les assets de marque (`assets/`).
> La planche de captures décrit précisément l'état attendu de chaque frame.

---

## 0. Les cinq fonctionnalités retenues

| # | Fonctionnalité | Écran à montrer | Ce que ça vend |
| --- | --- | --- | --- |
| 01 | **Pilotage temps réel** | Dashboard, fiche serveur, agent, ressources Pterodactyl, console | Un seul endroit pour savoir si le réseau tourne |
| 02 | **Anticheat explicable** | Règles, score de risque, preuves, file de triage | On ne bannit pas sur une boîte noire |
| 03 | **Sanctions centralisées** | Types de sanctions, historique, synchronisation agent | Une décision staff = une trace, partout |
| 04 | **Player Monitor & enquêtes** | Carte live, heatmap, dossier d'enquête, export PDF | Comprendre le comportement, pas seulement punir |
| 05 | **Discord** | `/redcore serveur` et réponse dans le salon | Le staff reste dans son outil quotidien |

Les fonctions IA, webhook Discord et paiement sont volontairement hors script :
elles ne sont pas validées de bout en bout.

---

## 1. Grammaire visuelle

### 1.1 Mouvements de caméra

L’écran est la source ; les mouvements sont des recadrages numériques lents,
jamais des effets de caméra virtuelle spectaculaires.

| Code | Mouvement | Réalisation | Usage |
| --- | --- | --- | --- |
| `STATIQUE` | Aucun mouvement | Frame stable, curseur seul | Réponse à lire, toast |
| `PUSH` | Zoom avant | 100 % → 104–108 %, 1,8–2,4 s, ease-out | Attirer vers un KPI, un badge, une preuve |
| `PUSH-FORT` | Zoom avant marqué | 100 % → 110–112 %, 0,8–1,2 s | Ouverture d'une modale, montée de tension |
| `PAN` | Glissement horizontal | 2–3 % de largeur, linéaire, 1,5–2,2 s | Passer d'une colonne à l'autre |
| `TILT` | Glissement vertical | 2–4 % de hauteur, ease-in-out | Descendre du titre vers une liste |
| `RECADRE` | Changement de cadre | Coupe + nouveau cadrage, aucun zoom | Passer d'un écran à une zone précise |
| `SUIVI` | Curseur suivi | Léger retard de 4–6 frames, jamais de shake | Montrer une action sans accélérer l'UI |

**Limites :** ne jamais dépasser 112 % de zoom sur une capture 1080p ; au-delà,
les textes de l'interface perdent en netteté. Le curseur se déplace à vitesse
constante, avec une pause de 200–300 ms avant chaque clic.

### 1.2 Transitions

| Code | Transition | Durée | Quand l'utiliser |
| --- | --- | --- | --- |
| `CUT` | Coupe franche | 0 frame | Transition par défaut, sur le beat |
| `MATCH` | Coupe sur un élément commun | 0 frame | Badge rouge → badge rouge, carte → carte |
| `DIP` | Fondu au noir puis retour | 4–6 frames | Fin d'une section, respiration |
| `BLUR` | Flou de défocus court | 4–6 frames | Preuve → section suivante, sans flash |
| `ZOOM-THROUGH` | Traversée d'un clic | 4–6 frames | Dashboard → fiche serveur |
| `FADE` | Fondu propre | 8–12 frames | Entrée/sortie de l'end card uniquement |

Le montage reste sur des coupes franches. Aucun flash blanc, glitch ou transition
« trailer » : le produit doit rester crédible et lisible.

### 1.3 Incrustations et safe area

- Lower-third à gauche, base à `y=920 px` sur 1080p ; largeur maximale 42 %.
- Barre rouge de 3 px, texte blanc, fond noir à 72 % ; entrée/sortie en 6 frames.
- Numéro de section (`01`–`05`) en petites capitales, puis titre en une ligne.
- Les incrustations ne doivent jamais recouvrir un KPI, un bouton cliqué ou une
  preuve JSON.
- Captions : blanc, contour sombre 1 px, taille 34–38 px, une à deux lignes.
- Aucun logo animé en boucle ; le logo RC apparaît à l'ouverture et à l'end card.

---

## 2. Storyboard plan par plan

### 2.1 Ouverture — 00:00 à 00:04

| # | TC | Durée | Capture | Cadrage et mouvement | Action | Transition | Audio / texte |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S00.1 | 00:00.0–00:01.2 | 1,2 s | `SC-01` dashboard large | `PUSH` 100→103 %, centre haut ; logo RC en overlay 20 % | Aucune interaction | `CUT` sur le premier impact | Nappe + impact logo ; `REDCORE — centre de commandement GMod` |
| S00.2 | 00:01.2–00:02.2 | 1,0 s | `SC-02` fiche serveur | `PUSH-FORT` 100→108 % sur la carte agent | Aucune interaction | `CUT` | Respiration courte |
| S00.3 | 00:02.2–00:03.2 | 1,0 s | `SC-07` modale anticheat | `PUSH-FORT` 100→110 % sur le score rouge | Aucune interaction | `CUT` | Tick discret |
| S00.4 | 00:03.2–00:04.0 | 0,8 s | `SC-13` carte live | `PAN` gauche→droite 2 %, puis `PUSH` 102 % | Aucune interaction | `DIP` 4 frames vers le noir | Impact logo ; titre reste 0,5 s |

**Réalisation :** ces quatre frames sont des **stills animés** extraits de
l'enregistrement ; ne pas fabriquer une interaction pour l'ouverture. Le logo RC
peut être incrusté en overlay, mais jamais devant une donnée sensible.

### 2.2 01 — Tout le réseau, en temps réel · 00:04 à 00:16

| # | TC | Durée | Capture | Cadrage et mouvement | Action | Transition | Audio / texte |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S01.1 | 00:04.0–00:06.8 | 2,8 s | `SC-01` dashboard | `PUSH` 100→104 %, ancre sur la rangée de KPI ; `PAN` 2 % vers la droite | Curseur entre par la droite ; survole `Serveurs en ligne`, puis `Agents connectes` | `ZOOM-THROUGH` au clic sur `MarseilleRP / Garry's Mod` | VO 01 ; lower-third `01 · TOUT LE RÉSEAU` |
| S01.2 | 00:06.8–00:09.2 | 2,4 s | `SC-02` fiche serveur | `RECADRE` sur la fiche ; `TILT` de 3 % vers les KPI | Aucun clic ; laisser lire `Agent 0.2.0`, FPS, uptime | `CUT` | VO 01 ; `Agent 0.2.0 · heartbeat live` |
| S01.3 | 00:09.2–00:11.2 | 2,0 s | `SC-03` ressources Pterodactyl | `PAN` 3 % vers la carte de droite ; `PUSH` 104 % sur `running` | Curseur s'arrête sur les valeurs CPU/RAM/uptime | `CUT` | VO 01 ; `Pterodactyl · running` |
| S01.4 | 00:11.2–00:13.5 | 2,3 s | `SC-04` console | `RECADRE` sur l'onglet Console ; `TILT` vers le champ de commande | Cliquer dans le champ, saisir `redcore_status`, sans appuyer sur Entrée avant 13,4 s | `CUT` sur l'envoi | Sons de frappe discrets |
| S01.5 | 00:13.5–00:16.0 | 2,5 s | `SC-05` commande `DONE` | `PUSH` 100→106 % sur la carte `Commandes recentes` ; ancre sur le badge vert | Attendre le résultat réel `DONE` ; ne pas couper avant | `CUT` sur le mot « résultat » | VO 01 ; lower-third `Pterodactyl · console → DONE` |

**Fallback :** si `redcore_status` ne renvoie pas `DONE` dans le temps du plan,
attendre le résultat réel et rallonger le plan ; ne jamais fabriquer le badge.
Si Pterodactyl n'est pas disponible, montrer uniquement l'état agent et retirer
la mention Pterodactyl de la voix off de ce passage.

### 2.3 02 — Un anticheat explicable · 00:16 à 00:28

| # | TC | Durée | Capture | Cadrage et mouvement | Action | Transition | Audio / texte |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S02.1 | 00:16.0–00:18.8 | 2,8 s | `SC-06` vue anticheat | `TILT` du titre vers les KPI ; `PAN` 2 % vers `Regles actives 15/15` | Laisser lire le nombre de règles et le score | `CUT` | VO 02 ; lower-third `02 · ANTICHEAT` |
| S02.2 | 00:18.8–00:21.0 | 2,2 s | `SC-07` modale détection | `PUSH-FORT` 100→108 % à l'ouverture ; ancre sur gravité + score | Cliquer sur une détection réelle ; ne pas cliquer sur une action | `MATCH` sur le badge rouge de gravité | VO 02 ; `15 règles · score 0–100` |
| S02.3 | 00:21.0–00:24.2 | 3,2 s | `SC-08` preuves | `PAN` verticale lente dans le bloc JSON ; `PUSH` 104 % sur le champ clé | Faire défiler les preuves ; masquer les données sensibles en post | `BLUR` 4 frames vers la section suivante | VO 02 ; `Preuves + triage humain` |
| S02.4 | 00:24.2–00:26.5 | 2,3 s | `SC-08` historique et actions | `TILT` vers `Historique du joueur` ; `STATIQUE` sur `Confirmer` / `Ecarter` | Aucun clic sur une action de sanction | `CUT` | VO 02 ; silence musical court |
| S02.5 | 00:26.5–00:28.0 | 1,5 s | `SC-08` fermeture | `RECADRE` sur le bouton de fermeture ; `PUSH` 102 % | Fermer la modale sans valider | `CUT` vers sanctions | Respiration ; SFX clic |

**Fallback :** s'il n'existe aucune détection réelle à montrer, ne pas fabriquer
une ligne ni un JSON. Montrer l'onglet `Regles` avec les 15 règles et retirer la
phrase sur les preuves de la voix off. Une détection historique réelle est
préférable à une donnée inventée.

### 2.4 03 — Des sanctions qui laissent une trace · 00:28 à 00:40

| # | TC | Durée | Capture | Cadrage et mouvement | Action | Transition | Audio / texte |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S03.1 | 00:28.0–00:30.5 | 2,5 s | `SC-09` liste sanctions | `PUSH` 100→104 % sur les KPI ; `PAN` 2 % vers la liste active | Laisser lire `Bans actifs`, `Mutes actifs`, historique | `CUT` | VO 03 ; lower-third `03 · SANCTIONS` |
| S03.2 | 00:30.5–00:33.5 | 3,0 s | `SC-10` modale nouvelle sanction | `PUSH-FORT` à l'ouverture ; `TILT` sur les champs Type et Portée | Ouvrir le menu Type pour montrer les 8 types ; ne rien saisir de réel | `CUT` | VO 03 ; `Ban · kick · jail · warn` |
| S03.3 | 00:33.5–00:35.8 | 2,3 s | `SC-10` preuves et annulation | `PAN` verticale vers `Preuves` ; `STATIQUE` sur `Annuler` | Faire défiler, puis fermer avec `Annuler` ; aucune création | `CUT` sur le clic | SFX clic ; pas de toast de sanction |
| S03.4 | 00:35.8–00:38.2 | 2,4 s | `SC-11` synchronisation | `RECADRE` sur `Synchroniser` ; `PUSH` 104 % sur le toast | Cliquer sur `Synchroniser`, attendre le toast réel | `CUT` sur le toast | VO 03 ; `Une décision = une trace` |
| S03.5 | 00:38.2–00:40.0 | 1,8 s | `SC-11` toast | `STATIQUE`, puis `PUSH` 102 % sur le nombre d'agents | Laisser lire le nombre réel d'agents synchronisés | `CUT` | Fin de phrase ; respiration |

**Note de tournage :** ne pas valider une vraie sanction sur un joueur de
production. Le plan montre l'interface et la synchronisation, pas un ban réel.
Le toast de synchronisation est sûr : il ne crée aucune sanction.

### 2.5 04 — Comprendre avant de punir · 00:40 à 00:52

| # | TC | Durée | Capture | Cadrage et mouvement | Action | Transition | Audio / texte |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S04.1 | 00:40.0–00:42.8 | 2,8 s | `SC-12` Player Monitor | `TILT` du titre vers les KPI ; `PAN` 2 % vers la liste des joueurs | Aucune création ; laisser lire les compteurs réels | `CUT` | VO 04 ; lower-third `04 · PLAYER MONITOR` |
| S04.2 | 00:42.8–00:45.6 | 2,8 s | `SC-13` carte live | `PAN` lent sur la carte ; `SUIVI` d'une trace existante | Survoler un point ou une trace ; ne pas inventer de joueur | `MATCH` sur l'accent rouge de la carte | VO 04 ; `Live map` |
| S04.3 | 00:45.6–00:48.0 | 2,4 s | `SC-14` heatmap | `CUT` vers heatmap ; `PUSH` 104 % sur la grille ; `PAN` diagonal léger | Choisir une période réelle (`24 h` ou `7 j`) ; montrer les zones chaudes | `CUT` | VO 04 ; `Heatmap 6 h–7 j` |
| S04.4 | 00:48.0–00:50.5 | 2,5 s | `SC-15` dossier d'enquête | `RECADRE` sur la liste ; `TILT` dans la modale | Ouvrir un dossier existant ; montrer chronologie et preuves | `CUT` | VO 04 ; `Dossier d'enquête` |
| S04.5 | 00:50.5–00:52.0 | 1,5 s | `SC-16` export PDF | `PUSH` 104 % sur le bouton d'export ; `STATIQUE` sur le PDF généré | Exporter réellement ; montrer le PDF ou le téléchargement | `CUT` vers Discord | VO 04 ; `→ PDF` |

**Fallback :** si aucun joueur n'est connecté, utiliser l'historique réel des
positions et l'indiquer visuellement. Ne jamais fabriquer un point live. Si aucun
dossier réel n'existe, montrer la liste vide et retirer la phrase « chaque
enquête » ; ne pas créer un faux dossier pour la vidéo.

### 2.6 05 — Discord, puis end card · 00:52 à 01:00

| # | TC | Durée | Capture | Cadrage et mouvement | Action | Transition | Audio / texte |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S05.1 | 00:52.0–00:54.4 | 2,4 s | `SC-17` commande Discord | `STATIQUE` sur le salon ; `PUSH` 102 % très lent | Taper `/redcore serveur` dans le champ ; ne pas envoyer avant 54,4 s | `CUT` sur Entrée | VO 05 ; lower-third `05 · DISCORD` |
| S05.2 | 00:54.4–00:57.2 | 2,8 s | `SC-18` réponse Discord | `PUSH` 104 % sur l'embed de réponse ; `STATIQUE` pour lire | Envoyer, attendre la réponse réelle du bot ; aucun autre clic | `CUT` vers noir | VO 05 ; `/redcore serveur` |
| S05.3 | 00:57.2–00:58.6 | 1,4 s | `SC-19` end card | Logo + bannière, `FADE` 8 frames | Aucune interaction | `FADE` | `REDCORE` ; `redcore.bl-host.site` |
| S05.4 | 00:58.6–01:00.0 | 1,4 s | `SC-19` end card | `STATIQUE` ; léger `PUSH` 101 % | Tenir l'écran | `FADE` audio | Mention discrète `Démo produit — données de production` |

**Règle Discord :** uniquement `/redcore serveur`, commande validée. Ne pas
montrer ni suggérer que `/redcore joueur`, `/redcore sanctions` ou
`/redcore liaison` sont validées dans le client réel.

---

## 3. Planche de captures d'écran

Les captures sont à extraire de l'enregistrement ou à prendre après stabilisation
de l'interface. Nommer les fichiers `SC-XX_description_1920x1080.png` et conserver
les versions brutes pour le montage.

| ID | Fichier cible | Écran / route | État exact à capturer | Données à masquer |
| --- | --- | --- | --- | --- |
| `SC-01` | `SC-01_dashboard-wide.png` | `/` | KPI visibles, `MarseilleRP` dans la flotte, agent en ligne | E-mail, notifications, jeton |
| `SC-02` | `SC-02_server-detail.png` | `/servers/<id>` | Vue d'ensemble, Agent `0.2.0`, FPS, uptime | SteamID éventuel, e-mail |
| `SC-03` | `SC-03_pterodactyl-resources.png` | même fiche, carte droite | `running`, CPU, RAM, uptime panel réels | Identifiant serveur panel si non public |
| `SC-04` | `SC-04_console-command.png` | même fiche, onglet Console | `redcore_status` saisi, avant envoi | Aucune ligne de console sensible |
| `SC-05` | `SC-05_console-done.png` | même fiche, commandes récentes | Badge `DONE` réel | Sortie de commande si elle contient un secret |
| `SC-06` | `SC-06_anticheat-overview.png` | `/modules/anticheat` | KPI, `Regles actives 15/15`, file de triage | SteamID complet |
| `SC-07` | `SC-07_detection-score.png` | modale de détection | Règle, gravité, score, occurrences, agent | SteamID, preuves sensibles |
| `SC-08` | `SC-08_evidence-scroll.png` | modale, bas | Preuves JSON, historique, boutons de triage | IP, jetons, identifiants complets |
| `SC-09` | `SC-09_sanctions-list.png` | `/modules/sanctions` | KPI, liste active, historique | SteamID, motifs sensibles |
| `SC-10` | `SC-10_sanction-modal.png` | modale `Nouvelle sanction` | Liste des 8 types, champs visibles, aucun envoi | Aucune valeur réelle saisie |
| `SC-11` | `SC-11_sync-toast.png` | sanctions après clic | Toast `Synchronisation terminee`, nombre réel | Aucune donnée joueur |
| `SC-12` | `SC-12_player-monitor.png` | `/modules/monitor` | KPI et joueurs/staff réels | SteamID, e-mail, permissions |
| `SC-13` | `SC-13_live-map.png` | `/modules/map` | Positions ou traces historiques réelles | SteamID, noms si nécessaire |
| `SC-14` | `SC-14_heatmap.png` | `/modules/heatmap` | Grille et période réelles, zones chaudes | Aucune donnée nominative |
| `SC-15` | `SC-15_investigation.png` | `/modules/investigations` | Dossier réel, chronologie et preuves | Notes internes, identités |
| `SC-16` | `SC-16_pdf-export.png` | dossier, export | PDF réel ou téléchargement visible | Contenu du PDF hors champ |
| `SC-17` | `SC-17_discord-command.png` | Discord, salon cible | `/redcore serveur` tapé, autocomplétion visible | Messages privés, membres, notifications |
| `SC-18` | `SC-18_discord-response.png` | Discord, même salon | Réponse réelle du bot, embed serveur | Pseudo staff si non autorisé |
| `SC-19` | `SC-19_end-card.png` | asset de marque | Logo + bannière + URL | Aucune donnée |

### 3.1 Assets de marque disponibles

Le logo et la bannière existent déjà dans le dépôt et servent à l'ouverture et à
l'end card. Ne pas recréer un logo différent pour la vidéo.

![Logo REDCORE](../assets/redcore-logo.svg)

![Bannière REDCORE — 1200×630](../assets/redcore-banner-1200x630.png)

La bannière source est aussi disponible dans `assets/redcore-banner.html` pour
une adaptation de format si nécessaire.

---

## 4. Voix off, musique et habillage

### 4.1 Voix off alignée

| TC | Voix off |
| --- | --- |
| 00:00–00:04 | « Piloter un réseau DarkRP ne devrait pas demander dix outils. » |
| 00:04–00:16 | « Un dashboard unique. Chaque serveur, son agent, ses FPS et son uptime en temps réel — avec Pterodactyl branché. La console exécute vos commandes et renvoie le résultat. » |
| 00:16–00:28 | « L'anticheat corrèle quinze règles, calcule un score de risque et conserve les preuves. Vous confirmez ou vous écartez ; aucune sanction automatique sans votre configuration. » |
| 00:28–00:40 | « Chaque sanction est tracée, motivée et synchronisée avec l'agent : ban, kick, jail ou warn. Le staff garde l'historique ; le joueur reçoit la règle à la connexion. » |
| 00:40–00:52 | « Le Player Monitor affiche les positions en direct. La heatmap révèle les zones à risque. Chaque enquête rassemble les preuves et s'exporte en PDF. » |
| 00:52–00:57 | « Depuis Discord, `/redcore serveur` vous répond. Toute l'équipe travaille dans le même centre de commandement. » |
| 00:57–01:00 | « REDCORE. » |

**Durée de lecture estimée :** 50–54 s de parole, avec les respirations et les
coupes. Garder 6–10 s de marge pour l'end card. Si la voix déborde, raccourcir
les phrases de présentation, jamais les noms de fonctions ni les limites.

### 4.2 Audio

- **Musique :** lit électronique minimal, 90–100 BPM, sans voix.
- **Ducking :** baisser la musique de 12 dB sous la voix off.
- **SFX :** impact discret sur le logo, tick sur les coupes, clic sur les actions,
  petit chime sur `DONE` et sur le toast de synchronisation.
- **Silences :** un demi-temps de silence avant l'end card pour laisser respirer
  la phrase « REDCORE ».
- **Mix :** voix à −16 LUFS intégré, musique à −28 LUFS, vrai peak sous −1 dBTP.

### 4.3 Habillage

- Lower-third rouge, numéro de section, typographie du produit.
- Captions blanches avec contour sombre, lisibles sans son.
- Curseur réel, mouvements lents et assumés ; masquer les notifications système.
- Aucun écran vide complété par une fausse donnée.
- Conserver la cohérence des données entre les frames : même serveur, mêmes
  chiffres, même session.

---

## 5. Checklist avant d'enregistrer

- [ ] Production `redcore.bl-host.site` accessible et serveur `MarseilleRP` en ligne.
- [ ] Agent `0.2.0` connecté ; `redcore_status` répond `DONE`.
- [ ] Pterodactyl affiche des ressources réelles.
- [ ] Anticheat : au moins une détection ou un historique réel à montrer.
- [ ] Sanctions : historique réel présent ; ne pas créer de sanction pendant la démo.
- [ ] Carte / heatmap : traces historiques réelles disponibles.
- [ ] Discord : session staff connectée ; `/redcore serveur` fonctionne.
- [ ] Navigateur : 1920×1080, zoom 100 %, barre de favoris masquée, notifications coupées.
- [ ] Captures `SC-01` à `SC-19` réalisées et nommées selon la planche.
- [ ] SteamID complets, e-mails, jetons, IP et secrets masqués en post.
- [ ] Aucune notification, aucun onglet privé, aucun devtools visible.
- [ ] Les fonctions non validées (IA, webhook, sous-commandes Discord, actions
      joueur) ne sont pas présentées comme testées.
- [ ] Relecture finale : la vidéo décrit ce qui est montré, pas ce qui reste à faire.

---

## 6. Export et livraison

- **Master :** 1920×1080, 30 fps, H.264 High, AAC 192 kb/s, 48 kHz.
- **Version courte :** 9:16 recadrée avec les mêmes captions, sans changer l'ordre
  des plans ni les limites affichées.
- **Fichiers :** master MP4, version verticale, fichier de sous-titres SRT.
- **Contrôle final :** visionner sans son pour vérifier la lisibilité des
  incrustations, puis avec son pour vérifier la synchronisation des coupes.
