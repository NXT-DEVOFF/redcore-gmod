# Recette GMod — serveur TEST, compte Steam dédié, sanctions et anticheat

**Statut du kit :** préparé le 15 novembre 2026.  
**Statut de la recette :** **non exécutée** tant qu’un serveur GMod de test et un
compte Steam dédié ne sont pas fournis. Les critères R07, R08, R09, R19 et R20
restent donc `FAIL` ou `PARTIEL` dans [ACCEPTANCE-AUDIT.md](ACCEPTANCE-AUDIT.md).

Ce document prépare une recette **réelle**, pas une simulation. Le compte Steam,
le client Garry’s Mod, DarkRP et le serveur de jeu sont des dépendances externes :
le dépôt fournit la configuration, l’addon, les scénarios, les commandes de
vérification et le nettoyage, mais ne peut pas créer un compte Steam à ta place.

## 1. Règles de sécurité

- **Ne jamais tester sur le serveur de production** ni sur un joueur réel.
- Utiliser une **API et une base locales** par défaut. Le script refuse une API
  non loopback sauf autorisation explicite.
- Un **SteamID64 de test** dédié est obligatoire. Ne jamais mettre un SteamID de
  production dans les sanctions de recette.
- Le jeton-agent et le mot de passe du serveur de test ne doivent apparaître ni
  dans un dépôt, ni dans une capture, ni dans une conversation.
- Toute sanction créée par la recette porte le préfixe `[RECETTE-GMOD]` et doit
  être levée avec `npm run gmod:cleanup` à la fin.
- Le compte de test ne doit pas être staff : les détecteurs anticheat excluent
  les staffs, les bots et les observateurs.
- Ne pas utiliser de logiciel de triche. Le scénario anticheat utilise un
  comportement de chat contrôlé, pas un cheat client.

## 2. Ce que le kit fournit

| Élément | Fichier / commande |
| --- | --- |
| Addon serveur | `addon/redcore/` (version `0.2.0`) |
| Config de serveur TEST | `tools/gmod-acceptance/server.test.cfg.template` |
| Création du serveur TEST + jeton + config | `npm run gmod:prepare` |
| Création d’une sanction de scénario | `npm run gmod:seed -- --type BAN` |
| Vérification API/agent/détections | `npm run gmod:verify` |
| Nettoyage des sanctions de recette | `npm run gmod:cleanup` |
| Preuve et critères PASS/FAIL | ce document, sections 6 à 8 |

Le script `scripts/gmod-acceptance.mjs` :

1. se connecte avec le compte propriétaire local (`OWNER_EMAIL` /
   `OWNER_PASSWORD` du `.env`, jamais affichés) ;
2. crée ou retrouve un serveur `gmod-acceptance` en environnement `TEST` ;
3. génère un jeton agent et une configuration serveur dans
   `.tmp/gmod-acceptance/server.test.cfg` (droits restreints, `.tmp/` ignoré) ;
4. copie l’addon si `GMOD_ADDONS_DIR` est fourni ;
5. peut créer une sanction, vérifier l’état et lever les sanctions de recette.

Il **ne crée pas** de compte Steam, ne démarre pas `srcds`, ne clique pas dans le
menu Derma et ne fabrique pas de détection anticheat.

## 3. Prérequis

### 3.1 Serveur Garry’s Mod de test

- Un serveur **distinct de la production**, sur un port distinct (exemple
  `27016`), avec assez de RAM pour DarkRP.
- Garry’s Mod dédié (`srcds`) ou une instance Pterodactyl dédiée.
- **DarkRP** installé pour le scénario `JAIL` : sans DarkRP, `Player:arrest()`
  n’existe pas et le jail ne peut pas être validé.
- **ULX** (ou un système de groupes équivalent) pour créer le compte staff.
- Une carte DarkRP, par exemple `rp_downtown_v4c_v2` ; `gm_construct` ne suffit
  pas pour tester le jail.
- L’addon REDCORE installé dans `garrysmod/addons/redcore`.
- Le serveur doit pouvoir joindre l’API de test. Si le serveur GMod tourne sur la
  même machine que l’API locale, `http://127.0.0.1:4000` convient. Dans un
  conteneur Pterodactyl, `127.0.0.1` désigne le conteneur : utiliser l’IP LAN de
  la machine ou un tunnel dédié vers l’API de test, jamais l’API de production.

### 3.2 Compte Steam dédié

Créer **un compte Steam de test** (ou deux, voir ci-dessous) :

- compte dédié, **pas** le compte d’un joueur de production ;
- Garry’s Mod acheté sur ce compte ;
- Steam Guard activé ; ne jamais désactiver la protection du compte ;
- pseudo explicite, par exemple `REDCORE Test Player` ;
- aucune sanction VAC, aucun cheat, aucun logiciel tiers ;
- utilisé uniquement pour ce serveur de test ;
- SteamID64 relevé depuis le profil ou `status` en jeu, stocké dans le `.env`
  local, jamais dans un document public.

Deux comptes sont recommandés :

| Compte | Rôle | Usage |
| --- | --- | --- |
| `REDCORE Test Player` | joueur cible, **non staff** | sanctions, jail, warn, anticheat |
| `REDCORE Test Staff` | staff du serveur de test | menu Derma et actions R09 |

À défaut de second compte, le compte staff existant peut ouvrir le menu, mais le
joueur cible doit rester un compte dédié et non staff. Ne jamais bannir le compte
staff ou un compte de production pour ce test.

### 3.3 Environnement local

```bash
# Terminal 1 — base et API locales
docker compose up -d db
npm run db:deploy -w @redcore/api
npm run start:dev -w @redcore/api

# Terminal 2 — interface web locale
npm run dev -w @redcore/web
```

L’API doit répondre sur `http://127.0.0.1:4000/api/health`. Le site local est sur
`http://127.0.0.1:3000` et sert de console d’administration pour les sanctions et
l’anticheat.

## 4. Préparer le serveur TEST et la configuration

Dans un terminal, avec les variables de test **non versionnées** :

```bash
export GMOD_ACCEPTANCE_API_URL="http://127.0.0.1:4000"
export GMOD_TEST_STEAM_ID="7656119xxxxxxxxxx"       # SteamID64 du joueur test
export GMOD_TEST_STAFF_STEAM_ID="7656119xxxxxxxxxx" # optionnel, pour la preuve
export GMOD_ADDONS_DIR="/chemin/du/serveur/garrysmod/addons"
npm run gmod:prepare
```

Sous PowerShell, utiliser `$env:GMOD_TEST_STEAM_ID = "..."` etc.

Le script affiche un identifiant de serveur, un préfixe de jeton et le chemin de
la configuration. Le jeton complet et le mot de passe du serveur sont uniquement
dans les fichiers `.tmp/gmod-acceptance/` (non versionnés).

Copier ensuite :

```text
.tmp/gmod-acceptance/server.test.cfg  ->  garrysmod/cfg/server.test.cfg
addon/redcore/                        ->  garrysmod/addons/redcore/
```

Le template contient des **seuils anticheat de recette** (`chat_limit 3`,
`speed_max 300`, etc.). Ne jamais copier ces valeurs en production.

## 5. Démarrer le serveur de test

### Option A — SRCDS local

```bash
cd /chemin/du/serveur/garrysmod
./srcds_run -console -game garrysmod \
  +map rp_downtown_v4c_v2 +maxplayers 8 +exec server.test.cfg
```

Sous Windows :

```powershell
srcds.exe -console -game garrysmod +map rp_downtown_v4c_v2 +maxplayers 8 +exec server.test.cfg
```

### Option B — Pterodactyl dédié

1. Créer une **nouvelle instance** avec l’egg Garry’s Mod, une allocation et un
   volume séparés ; ne pas réutiliser l’instance de production.
2. Choisir la carte DarkRP et installer DarkRP + ULX.
3. Téléverser `addon/redcore` dans `garrysmod/addons/redcore`.
4. Téléverser `server.test.cfg` dans `garrysmod/cfg/`.
5. Ajouter `+exec server.test.cfg` aux paramètres de démarrage (ou exécuter
   `exec server.test.cfg` en console après le démarrage).
6. Vérifier que le conteneur peut joindre l’URL d’API de test ; ne pas utiliser
   `127.0.0.1` depuis le conteneur.

### Vérification agent

En console serveur, avec un compte staff ou la console :

```text
redcore_status
redcore_test
```

Attendu :

- `Agent connecte` ;
- URL API correcte, identifiant du serveur TEST, préfixe de jeton ;
- heartbeat récent et HTTP 2xx ;
- dans le site local, le serveur `REDCORE — Recette GMod` apparaît avec
  `agent.online = true` et la version `0.2.0`.

Puis :

```bash
npm run gmod:verify
```

La commande échoue si l’agent est hors ligne. Elle affiche aussi les sanctions
actives, les commandes, les détections anticheat et les dernières lignes utiles
de console, sans afficher le jeton ni le SteamID complet.

## 6. Scénarios sanctions (R07/R08)

Le joueur test se connecte au serveur. Le staff ouvre le site local
`http://127.0.0.1:3000` → **Sanctions**, ou utilise les commandes ci-dessous.
Le script `seed` crée une sanction **limitée au serveur TEST**, avec le préfixe
de recette et `applyImmediately` quand l’API le permet.

### 6.1 Ban, tempban, blacklist

Pour chaque type, dans l’ordre :

```bash
# Le joueur est connecté : BAN doit le déconnecter immédiatement.
npm run gmod:seed -- --type BAN
# Attendu : kick immédiat, puis reconnexion refusée avec le motif REDCORE.
npm run gmod:verify
npm run gmod:cleanup

# Tempban 1 h
npm run gmod:seed -- --type TEMPBAN
# Attendu : reconnexion refusée tant que la sanction est active.
npm run gmod:cleanup

# Blacklist réseau limitée au serveur de test dans ce kit
npm run gmod:seed -- --type BLACKLIST
# Attendu : reconnexion refusée.
npm run gmod:cleanup
```

Preuves attendues :

- ligne console `Sanction ban/tempban/blacklist appliquee ...` ;
- déconnexion immédiate pour `BAN` si le joueur est en ligne ;
- reconnexion refusée après `PlayerInitialSpawn` (un court spawn peut précéder
  le kick de 3 secondes ; c’est le comportement actuel) ;
- sanction `active` puis `revoked` dans le site ;
- entrée d’audit `sanction.*.created` et `sanction.revoked`.

### 6.2 Mute et gag

Le joueur test est connecté, non staff.

```bash
npm run gmod:seed -- --type MUTE
# Attendre la synchronisation (commande SYNC_SANCTIONS, puis cache agent).
# Le joueur envoie un message : il doit être bloqué et voir le message REDCORE.
npm run gmod:cleanup

npm run gmod:seed -- --type GAG
# Même contrôle.
npm run gmod:cleanup
```

`MUTE` et `GAG` sont traités de la même façon par l’agent actuel : blocage du
chat via `PlayerSay`. Le vocal n’est pas géré par l’addon ; ne pas déclarer le
vocal validé.

### 6.3 Warn

```bash
npm run gmod:seed -- --type WARN
# Demander au joueur de se reconnecter (EnforceSanctions s'exécute au spawn).
# Attendu : ChatPrint « [REDCORE] Avertissement : ... ».
npm run gmod:cleanup
```

Le warn n’est pas une action immédiate : il est appliqué par
`EnforceSanctions` au prochain spawn/reconnexion. C’est le comportement attendu.

### 6.4 Jail (DarkRP obligatoire)

```bash
npm run gmod:seed -- --type JAIL
# Demander au joueur de se reconnecter pour déclencher EnforceSanctions.
# Attendu : arrest() DarkRP, joueur en jail, ligne console « Jail applique ».
npm run gmod:verify
npm run gmod:cleanup
# Attendu : unArrest() à la synchronisation suivante (libération).
```

Si `Player:arrest` est absent, le module doit ignorer le jail avec un message de
debug ; le test est alors **FAIL** pour R08, pas un faux PASS. Vérifier que
DarkRP est bien chargé.

### 6.5 Kick (contrôle complémentaire)

```bash
npm run gmod:seed -- --type KICK
# Attendu : expulsion immédiate avec le motif.
```

Le kick n’est pas dans la liste R07 mais valide le chemin `KICK` de l’agent.

## 7. Menu Derma (R09)

1. Connecter le compte staff (`REDCORE Test Staff`).
2. En console serveur, donner le groupe :
   ```text
   ulx adduser <nom_ou_steamid_du_staff> superadmin
   ```
   Ou utiliser le groupe `admin`/`superadmin` déjà prévu par
   `redcore_staff_groups`.
3. Taper `/redcore` ou `!redcore`.
4. Vérifier les onglets `SELF`, `PLAYERS`, `REPORTS`, `SERVER`, `SETTINGS`,
   `TOOLS`, `ANTICHEAT`.
5. Sur le joueur test :
   - `freeze` puis `unfreeze` : le joueur ne bouge plus puis rebouge ;
   - `slay` : le joueur meurt ;
   - `goto` / `bring` : téléportation ;
   - `message` : message privé visible ;
   - `kick` : expulsion.
6. Vérifier qu’un joueur non staff ne peut pas ouvrir le menu et qu’une cible
   superadmin est protégée si l’auteur ne l’est pas.

Preuves : captures du menu, chat de la cible, lignes `RC.QueueConsole` dans la
console, absence de secret affiché.

## 8. Anticheat (R19)

Le scénario le plus simple et reproductible est `chat.spam`. La configuration de
test abaisse `redcore_ac_chat_limit` à `3` et le joueur test ne doit pas être
staff, bot ou observateur.

1. Connecter le joueur test.
2. Envoyer **4 messages en moins de 10 secondes** dans le chat.
3. Attendre le flush (jusqu’à 5 s) et vérifier la console :
   ```text
   [AC] chat.spam — <joueur> (LOW) : ...
   ```
4. Ouvrir `/modules/anticheat` sur le site local :
   - détection `chat.spam` visible ;
   - statut `OPEN` ;
   - preuve `count` et `windowSec` ;
   - aucune sanction automatique (action par défaut `NONE`).
5. Ouvrir le détail, puis appliquer une action manuelle `KICK` sur le joueur.
6. Vérifier :
   - commande agent livrée et `DONE` ;
   - joueur déconnecté ;
   - décision/action auditée ;
   - aucune action automatique non configurée.

Si `chat.spam` ne remonte pas : vérifier `redcore_anticheat 1`, le groupe du
joueur, `redcore_ac_chat_limit 3`, puis la console et
`GET /api/anticheat/detections`. Ne pas créer une fausse détection via l’API
pour valider R19.

Un second scénario optionnel `movement.noclip` peut être provoqué par le staff
sur le serveur de test (changement de `MoveType`), mais il ne doit être déclaré
que si la détection Lua réelle est observée. Le scénario chat est suffisant pour
R19 si toutes les preuves ci-dessus sont présentes.

## 9. Cache hors ligne (R20)

1. Créer un `MUTE` (ou `GAG`) avec `npm run gmod:seed -- --type MUTE`.
2. Attendre la synchronisation, vérifier que le chat est bloqué.
3. **Arrêter l’API locale** (garder le serveur GMod et le client).
4. Reconnecter le joueur test.
5. Attendu : le chat reste bloqué, car le cache Lua des sanctions est encore en
   mémoire ; aucune sanction n’est inventée.
6. Redémarrer l’API ; exécuter `redcore_test` puis `npm run gmod:verify`.
7. Attendu : heartbeat de nouveau `online`, sanctions toujours actives.
8. `npm run gmod:cleanup`, puis reconnecter le joueur : le chat doit être
   débloqué.

Si l’API est arrêtée, la console web n’est plus disponible : utilisez la console
du serveur GMod et le client. Ne pas confondre une coupure réseau du serveur GMod
avec une coupure de l’API.

## 10. Preuves et critères PASS/FAIL

Créer un dossier de preuve horodaté :

```bash
mkdir -p ".tmp/gmod-acceptance/evidence/$(date -u +%Y%m%dT%H%M%SZ)"
npm run gmod:verify > ".tmp/gmod-acceptance/evidence/$(date -u +%Y%m%dT%H%M%SZ)/verify.txt"
```

Ne pas joindre le contenu de `runtime.json` ni `server.test.cfg` (secrets).

Tableau à remplir :

| Date | ID | Scénario | Attendu | Observé | Verdict | Preuve |
| --- | --- | --- | --- | --- | --- | --- |
|  | R07 | BAN | kick puis reconnexion refusée |  | PASS/FAIL |  |
|  | R07 | TEMPBAN | reconnexion refusée |  | PASS/FAIL |  |
|  | R07 | BLACKLIST | reconnexion refusée |  | PASS/FAIL |  |
|  | R07 | MUTE | chat bloqué |  | PASS/FAIL |  |
|  | R07 | GAG | chat bloqué |  | PASS/FAIL |  |
|  | R08 | WARN | message d’avertissement |  | PASS/FAIL |  |
|  | R08 | JAIL | arrest puis libération |  | PASS/FAIL |  |
|  | R09 | Menu | menu staff et 3 actions |  | PASS/FAIL |  |
|  | R19 | chat.spam | détection + triage manuel |  | PASS/FAIL |  |
|  | R20 | cache | mute appliqué API arrêtée |  | PASS/FAIL |  |

Règles :

- un scénario est `PASS` seulement si le comportement observé correspond à
  l’attendu et si la preuve est jointe ;
- un jail impossible faute de DarkRP est `FAIL`, pas « non applicable » ;
- une détection créée à la main par HTTP n’est pas une preuve R19 ;
- les sanctions de recette doivent être levées avant la fin ;
- le serveur de test ne doit pas recevoir de trafic de production.

## 11. Nettoyage

```bash
npm run gmod:cleanup
# Vérifier que la sortie indique revoked=N et test_player=xxxxx…xxxx

# Après validation, si le serveur TEST ne sert plus :
npm run gmod:cleanup -- --remove-server
```

Puis :

1. arrêter le serveur GMod de test ;
2. supprimer `garrysmod/addons/redcore` de l’instance de test ;
3. supprimer `.tmp/gmod-acceptance/` (config et mot de passe) ;
4. révoquer le jeton agent ou supprimer le serveur TEST depuis le site ;
5. ne jamais réutiliser le jeton de test en production.

## 12. Dépannage

| Symptôme | Vérification |
| --- | --- |
| `Agent non configure` | `redcore_api_url`, `redcore_server_id`, `redcore_token` ; `redcore_restart` après modification |
| `API HTTP 401` | jeton régénéré ou serveur différent ; relancer `npm run gmod:prepare` |
| `API HTTP 404` | URL sans `/api`, origine correcte |
| Agent hors ligne dans le site | heartbeat `redcore_test`, pare-feu, `sv_hibernate_think 1` |
| Le joueur n’est pas kické | vérifier que `BAN` est actif et que le cache a été rafraîchi ; reconnecter |
| Mute non appliqué | le joueur doit être non staff ; attendre `SYNC_SANCTIONS` et le cache |
| Jail absent | DarkRP non chargé ou `arrest()` indisponible ; R08 FAIL |
| Pas de détection chat | `redcore_anticheat 1`, joueur non staff, 4 messages en 10 s, limite 3 |
| Le script refuse l’API | API non loopback ; utiliser l’API locale ou `GMOD_ACCEPTANCE_ALLOW_REMOTE=1` sur une API de test dédiée |

## 13. Limites de ce kit

- Il ne crée ni compte Steam, ni licence Garry’s Mod, ni serveur Pterodactyl.
- Il ne remplace pas un test dans le client GMod : le menu Derma, le chat et les
  expulsions doivent être constatés par un humain.
- Il ne déclare pas R07/R08/R09/R19/R20 `PASS` à ta place.
- Il ne teste pas le vocal, les captures d’écran ou un système de triche réel.
- Le mot de passe du serveur de test et le jeton agent restent locaux ; ne pas
  les joindre aux preuves.

Une fois les preuves recueillies, mettre à jour
[ACCEPTANCE-AUDIT.md](ACCEPTANCE-AUDIT.md) avec les résultats réels et les
fichiers de preuve, puis faire signer la recette par l’ops GMod.
