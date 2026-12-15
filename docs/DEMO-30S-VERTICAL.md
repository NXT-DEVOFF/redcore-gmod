# REDCORE — Script vertical 30 s · TikTok / YouTube Shorts

**Format :** 9:16 · 1080 × 1920 · 30 fps · 30,0 s exactement (900 frames)  
**Plateformes :** TikTok, YouTube Shorts  
**Source :** adaptation condensée de `docs/DEMO-60S.md`  
**Angle :** « Un seul écran pour voir, modérer et enquêter. »

> **Règles de vérité**
> - Utiliser les données réelles de production ; ne jamais fabriquer un joueur, un score,
>   un badge ou un résultat de console.
> - Ne pas créer de sanction réelle pendant le tournage.
> - Masquer les SteamID complets, e-mails, IP, jetons et secrets.
> - Pour Discord, montrer uniquement `/redcore serveur`, commande validée. Ne pas montrer
>   ni suggérer les autres sous-commandes.
> - Le plan Discord doit rester dans un salon de test dédié, sans messages privés visibles.
> - Si une preuve manque, couper le plan ou retirer la promesse correspondante ; ne pas la
>   remplacer par une donnée inventée.

---

## 1. Intention

Le 60 s explique le produit. Le 30 s doit **prouver** en gardant une seule idée par
séquence :

- **0–3 s :** capter avec le problème, sans introduction de logo.
- **3–26,8 s :** enchaîner les preuves : réseau, console, anticheat, sanctions, monitor,
  Discord.
- **26,8–30 s :** marque, promesse et URL.

Le montage conserve les cinq fonctions du script original, mais supprime les transitions
contemplatives, les lower-thirds, les détails OAuth et les explications secondaires.
Chaque plan dure 3 s maximum.

---

## 2. Format vertical

### 2.1 Cadre et zones sûres

- **Canvas :** 1080 × 1920, noir profond REDCORE ; aucun fond blanc, aucune bande noire
  latérale.
- **Zone utile :** x = 80–940, y = 260–1500.
- **Réservé en haut :** 260 px pour l'interface de la plateforme.
- **Réservé en bas :** 420 px pour la légende, les boutons et la barre d'action.
- **Réservé à droite :** 140 px pour les icônes TikTok.
- **Textes :** jamais sous y = 1500 ; jamais dans les 140 px de droite.
- **Accroche :** y = 300–820.
- **Sous-titres / textes courants :** y = 1200–1460, sur deux lignes maximum.
- **End card :** logo au centre, tagline vers y = 1120, URL vers y = 1280, mention légale
  vers y = 1370.

Cette marge est volontairement conservatrice : TikTok et YouTube Shorts ajoutent leurs
propres interfaces au-dessus de la vidéo.

### 2.2 Recadrage de l'interface

Le master 16:9 ne doit pas être simplement étiré ni réduit avec des bandes noires.

- **Source recommandée :** réenregistrer en 2560 × 1440 minimum, 3840 × 2160 si possible,
  navigateur à 125–150 %.
- Le plein cadre 9:16 exige un recadrage d'environ **1,78×** d'une source 1080p : l'interface
  perdrait en netteté. Une source 1080p ne doit pas être agrandie de plus de 133 %.
- Recadrer horizontalement autour d'un seul élément actif : un KPI, une carte agent, une
  ligne de preuve, un bouton. Ne jamais montrer tout un tableau large dans 1080 px de large.
- Pour une modale, garder le titre, la valeur clé et l'action dans le cadre ; le reste peut
  être coupé.
- Pour un tableau, montrer 2 à 4 lignes significatives, pas la table entière.
- Utiliser `SC-01` à `SC-19` comme **états d'écran de référence**, pas comme fichiers à
  réutiliser tels quels.

### 2.3 Typographie et mouvement

- Accroche : 80–96 px, gras, blanc ou rouge clair.
- Texte courant : 52–58 px, blanc, contour noir 2 px et fond noir à 55 %.
- Deux lignes maximum, 30 caractères par ligne.
- Une seule idée textuelle à la fois ; ne pas empiler accroche, légende et lower-third.
- Mouvements : `CUT` par défaut, `PUSH` 2–4 %, un seul `BLUR` court. Pas de shake, pas de
  glitch, pas de flash blanc.
- Curseur réel visible ; garder une pause de 200 ms avant chaque clic.

---

## 3. Structure

| Séquence | TC | Rôle |
| --- | --- | --- |
| Hook | 00:00.0–00:03.0 | Problème + promesse |
| Réseau | 00:03.0–00:09.5 | Dashboard, agent, Pterodactyl, console |
| Anticheat | 00:09.5–00:14.3 | Règles, score, preuves, triage |
| Sanctions | 00:14.3–00:17.3 | Trace et synchronisation |
| Monitor | 00:17.3–00:22.0 | Live, heatmap, enquête, PDF |
| Discord | 00:22.0–00:26.8 | `/redcore serveur` et réponse |
| End card | 00:26.8–00:30.0 | Marque et URL |

---

## 4. Plan par plan

Les captures `SC-XX` renvoient à la planche de `docs/DEMO-60S.md`. Les textes indiqués sont
les accroches à l'écran ; les sous-titres de la voix off sont dans la section 5.

| # | TC | Durée | Source | Recadrage et action | Texte à l'écran |
| --- | --- | --- | --- | --- | --- |
| V01 | 00:00.0–00:01.4 | 1,4 s | `SC-01` dashboard | Cadre vertical serré sur la rangée de KPI ; `PUSH-FORT` sur le cartouche serveur ; logo RC discret dans la zone utile, au-dessus du cartouche. Aucune interaction. Coupe sèche à 01,4 s, sur la montée de la question. | `DIX OUTILS ?` / `POUR UN SERVEUR DARKRP` |
| V02 | 00:01.4–00:03.0 | 1,6 s | `SC-02` fiche serveur | `PUSH` sur la carte agent et le heartbeat réel ; coupe nette à 03,0 s. | `UN SEUL ÉCRAN.` / `REDCORE` |
| V03 | 00:03.0–00:05.0 | 2,0 s | `SC-01` puis `SC-02` | Coupe interne à 04,0 s : serveurs et KPI, puis carte agent, FPS et uptime. `PAN` vertical léger ; valeurs réelles. | `TEMPS RÉEL` |
| V04 | 00:05.0–00:06.6 | 1,6 s | `SC-03` ressources Pterodactyl | `PUSH` sur `running`, CPU et RAM ; ne pas inventer de chiffres. Le badge doit être réel. | `PTERODACTYL` / `RUNNING` |
| V05 | 00:06.6–00:08.2 | 1,6 s | `SC-04` console | Champ déjà rempli avec `redcore_status` ; cliquer dedans, puis envoyer à 08,1 s. Pas de frappe accélérée. | `CONSOLE` |
| V06 | 00:08.2–00:09.5 | 1,3 s | `SC-05` commande terminée | `PUSH` sur le badge `DONE` réel et la carte « commandes récentes ». Ne pas couper avant le résultat. | `DONE` |
| V07 | 00:09.5–00:11.5 | 2,0 s | `SC-06` vue anticheat | `TILT` du titre vers le compteur `15/15`. Laisser lire le nombre de règles. | `15 RÈGLES ACTIVES` |
| V08 | 00:11.5–00:13.2 | 1,7 s | `SC-07` modale détection | Ouvrir une détection réelle ; `PUSH` sur gravité et score. Masquer le SteamID. | `SCORE DE RISQUE` |
| V09 | 00:13.2–00:14.3 | 1,1 s | `SC-08` preuves | `PAN` dans le bloc JSON ; cadrer les boutons `Confirmer` et `Écarter` sans clic. Masquer IP et identifiants. | `PREUVES` / `TRIAGE HUMAIN` |
| V10 | 00:14.3–00:17.3 | 3,0 s | `SC-09` puis `SC-11` | Liste des sanctions ; cliquer `Synchroniser` à 15,2 s, puis attendre le toast réel jusqu'à 17,2 s. Aucune création de sanction. | `UNE DÉCISION = UNE TRACE` / `SYNCHRONISÉ` après le toast |
| V11 | 00:17.3–00:19.0 | 1,7 s | `SC-13` carte live | `SUIVI` lent d'une trace existante ; valeurs et positions réelles. Si aucun joueur live : libellé `TRACES HISTORIQUES`. | `POSITIONS LIVE` |
| V12 | 00:19.0–00:20.6 | 1,6 s | `SC-14` heatmap | Période réelle déjà sélectionnée (`24 h` ou `7 j`) ; `PUSH` sur la grille et les zones chaudes. | `HEATMAP` |
| V13 | 00:20.6–00:22.0 | 1,4 s | `SC-15` puis `SC-16` | Dossier réel déjà ouvert ; cliquer sur l'export, puis montrer le PDF ou le téléchargement. Aucun contenu nominatif visible. | `ENQUÊTE → PDF` |
| V14 | 00:22.0–00:23.8 | 1,8 s | `SC-17` Discord | Salon de test, client sombre, aucune liste de serveurs ni MP visible. Commande `/redcore serveur` déjà saisie ; appuyer sur Entrée à 23,8 s. | `DEPUIS DISCORD` |
| V15 | 00:23.8–00:26.8 | 3,0 s | `SC-18` réponse Discord | Attendre la réponse réelle du bot ; `PUSH` très lent sur l'embed. Aucun autre clic. | `/redcore serveur` |
| V16 | 00:26.8–00:28.4 | 1,6 s | `SC-19` end card | Logo et bannière adaptés au 9:16, sans étirement. `FADE` 6 frames. | `REDCORE` |
| V17 | 00:28.4–00:30.0 | 1,6 s | `SC-19` end card | Tenir le cadre ; léger `PUSH` 101 %. Musique seule. | `Un seul écran pour voir, modérer et enquêter.` / `redcore.bl-host.site` / `Démo produit — données de production` |

---

## 5. Voix off alignée

Voix française, ton confiant et posé, sans voix de trailer. Débit moyen : 150–165 mots par
minute. Les respirations indiquées sont aussi importantes que les mots.

| TC | Voix off | Intention |
| --- | --- | --- |
| 00:00.3–00:02.3 | « Dix outils pour un serveur DarkRP ? » | Question directe, montée légère |
| 00:02.4–00:03.2 | « Un seul écran. » | Réponse nette, plus basse |
| 00:03.4–00:06.0 | « Serveurs, agents, FPS, uptime : le réseau en temps réel. » | Liste rythmée, appui sur « temps réel » |
| 00:06.0–00:06.8 | « Pterodactyl branché. » | Concret, sans emphase |
| 00:07.0–00:09.4 | « La console exécute et renvoie le résultat. » | Preuve, ton neutre |
| 00:09.6–00:14.2 | « L'anticheat corrèle quinze règles, calcule un score et garde les preuves. » | Explicatif, jamais alarmiste |
| 00:14.4–00:17.2 | « Chaque sanction est tracée et synchronisée avec l'agent. » | Ferme sur « tracée » et « synchronisée » |
| 00:17.4–00:21.9 | « Positions live, heatmap, enquêtes : les preuves s'exportent en PDF. » | Fluide, presque énumératif |
| 00:22.1–00:25.8 | « Et depuis Discord, `/redcore serveur` vous répond. » | Complice, sans surjouer |
| 00:26.9–00:27.7 | « REDCORE. » | Sec, définitif |
| 00:27.8–00:30.0 | *Silence voix ; musique seule.* | Laisser respirer l'end card |

**Total parlé :** 25,0 s environ, avec 5 s de respiration et de musique. Ne pas accélérer la
voix pour remplir les silences.

---

## 6. Textes et sous-titres

- Les textes de la colonne « Texte à l'écran » sont des **accroches**, pas un doublon des
  sous-titres.
- Pour une version accessible, reprendre la voix off en sous-titres incrustés, mêmes
  timecodes que la section 5, deux lignes de 30 caractères maximum. Supprimer alors les
  accroches redondantes sur les plans concernés.
- Les sous-titres doivent rester dans la zone x = 80–940, y = 1200–1460.
- Blanc, contour noir 2 px, fond noir à 55 % ; jamais de texte fin, jamais de gris peu
  contrasté.
- Ne pas utiliser les sous-titres automatiques de la plateforme comme source finale : ils
  déforment les noms propres et les commandes.

---

## 7. Audio

- **Musique :** même direction que le 60 s, électronique minimale 90–100 BPM, sans voix.
- **Ducking :** musique à −28 LUFS sous la voix, voix à −16 LUFS dans le mix de travail.
- **Master social :** −14 LUFS intégré, vrai peak sous −1 dBTP, 48 kHz.
- **SFX :** impact discret à 00:00 et 00:26.8 ; clic sur la console et la synchronisation ;
  petit chime sur `DONE` et sur le toast. Pas de riser, pas de whoosh envahissant.
- **Silence :** après « REDCORE. », garder 2,3 s de musique seule sur l'end card. Pas de voix
  après 27,7 s.

---

## 8. Variantes et repli

Toute coupe de repli doit être compensée en tenant le plan de preuve voisin ou l'end card
1 à 2 secondes de plus. La durée finale reste **30,0 s**.

| Condition | Adaptation |
| --- | --- |
| Pterodactyl indisponible | Couper V04 ; garder la carte agent et retirer « Pterodactyl branché » de la voix off. |
| Aucune détection réelle | Garder V07 avec les 15 règles ; supprimer V08 et V09 ; retirer score et preuves de la voix off. Ne jamais fabriquer une détection. |
| Console sans résultat `DONE` | Couper V05–V06 et rallonger le plan agent ; ne pas afficher un faux badge. |
| Aucun joueur live | Afficher les traces historiques réelles et le libellé `TRACES HISTORIQUES` ; remplacer « live » par « traces » dans la voix off. |
| Aucun dossier ou PDF réel | Couper V13 ; retirer « enquêtes » et « PDF » de la voix off. |
| `/redcore serveur` indisponible | Ne pas remplacer par une autre sous-commande. Couper la séquence Discord et ne pas publier cette version tant que la commande validée n'est pas disponible. |
| Synchronisation sans toast réel | Retirer le mot `SYNCHRONISÉ` et la promesse de synchronisation ; ne pas simuler le toast. |

---

## 9. Checklist avant export

- [ ] Durée finale exactement **30,0 s / 900 frames** ; aucun plan noir involontaire.
- [ ] Hook lisible dès la première frame, sans son.
- [ ] Pas de séquence de logo avant le hook ; aucun texte hors zone sûre.
- [ ] Source verticale nette : pas d'étirement, pas de texte d'interface illisible.
- [ ] Données réelles uniquement ; SteamID, e-mails, IP et secrets masqués.
- [ ] Aucune sanction créée ; `DONE` et toast de synchronisation réels.
- [ ] Discord : uniquement `/redcore serveur`, salon de test propre.
- [ ] Voix off complète, sans chevauchement avec les respirations prévues.
- [ ] Sous-titres ou accroches lisibles sans son, deux lignes maximum.
- [ ] Musique duckée, voix intelligible, master à −14 LUFS et −1 dBTP.
- [ ] End card tenue au moins 2 s avec l'URL.
- [ ] Export H.264, AAC 192 kb/s, 1080 × 1920, 30 fps, sans bandes noires.
- [ ] Visionnage muet puis sonore ; vérifier le loop et la première seconde.
