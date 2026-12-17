--[[ REDCORE — sv_commands.lua : execution des commandes de l'agent et du menu ]]

local RC = REDCORE

local CONSOLE_BLOCKLIST = {
    quit = true,
    exit = true,
    _restart = true,
    restart = true,
    rcon_password = true,
}

local MAX_TELEPORT_COORD = 32768

local function isFiniteNumber(value)
    return isnumber(value) and value == value and value ~= math.huge and value ~= -math.huge
end

local function findPlayer(steamId)
    if not isstring(steamId) then return nil end
    for _, ply in ipairs(player.GetAll()) do
        if IsValid(ply) and ply:SteamID64() == steamId then return ply end
    end
    return nil
end

local function text(value, maxLength)
    if not isstring(value) then return nil end
    local trimmed = string.Trim(value)
    if trimmed == "" then return nil end
    return string.Left(trimmed, maxLength or 512)
end

-- ------------------------------------------------------------ agent (web)

--- Execute une commande delivree par le backend. Retourne ok, sortie.
function RC.ExecuteCommand(command)
    if not istable(command) then return false, "Commande invalide." end
    local kind = string.lower(tostring(command.type or ""))
    local payload = istable(command.payload) and command.payload or {}
    local config = RC.GetConfig()

    if kind == "console" then
        if not config.allowConsole then
            return false, "Execution console desactivee par redcore_allow_console."
        end
        local line = text(payload.command, 500)
        if not line then return false, "Commande vide." end
        if string.find(line, "[\r\n;]") then
            return false, "Commande refusee : une seule ligne sans separateur ; est autorisee."
        end
        local first = string.lower(string.match(line, "^%s*([^%s]+)") or "")
        first = string.gsub(first, "^[\"']+", "")
        first = string.gsub(first, "[\"']+$", "")
        first = string.gsub(first, "^[%+%-]+", "")
        if
            CONSOLE_BLOCKLIST[first]
            or string.sub(first, 1, 4) == "lua_"
            or string.sub(first, 1, 8) == "redcore_"
        then
            return false, "Commande bloquee par l'agent : " .. first
        end
        RC.QueueConsole(line, "COMMAND")
        RC.Log("Commande console distante : %s", line)
        game.ConsoleCommand(line .. "\n")
        return true, "Commande transmise a la console serveur (la sortie n'est pas capturee par l'agent)."
    end

    if kind == "sync_sanctions" then
        RC.RefreshSanctions()
        return true, "Synchronisation des sanctions demandee."
    end

    if kind == "lua" then
        if not config.allowLua then
            return false, "Execution Lua desactivee. Activez redcore_allow_lua uniquement pour un serveur de test ou un deploiement approuve."
        end
        local code = payload.code
        if not isstring(code) or code == "" then return false, "Code Lua vide." end
        if #code > 180000 then return false, "Code Lua trop volumineux (180000 caracteres maximum)." end
        local chunk, compileError = loadstring(code, "@redcore_deployment")
        if not chunk then return false, "Compilation Lua refusee : " .. tostring(compileError) end
        local ok, result = pcall(chunk)
        if not ok then return false, "Execution Lua en echec : " .. tostring(result) end
        RC.QueueConsole(
            string.format("Deploiement Lua execute (version %s).", tostring(payload.version or "inconnue")),
            "AGENT"
        )
        return true, "Extrait Lua compile et execute."
    end

    if kind == "files" then
        local path = string.lower(tostring(payload.path or "addons"))
        path = string.gsub(path, "/+$", "")
        if #path > 200 then return false, "Chemin trop long." end
        local validPath = path == "addons" or string.match(path, "^addons/[%w_%-%./]+$")
        if not validPath or string.find(path, "..", 1, true) or string.find(path, "//", 1, true) then
            return false, "Chemin refuse : seul le dossier addons est explorable."
        end
        local files, directories = file.Find(path .. "/*", "GAME")
        local lines = {}
        for _, directory in ipairs(directories or {}) do
            table.insert(lines, directory .. "/")
        end
        for _, name in ipairs(files or {}) do
            local size = file.Size(path .. "/" .. name, "GAME") or 0
            table.insert(lines, string.format("%s (%d o)", name, size))
        end
        if #lines == 0 then
            return true, "Dossier vide ou introuvable : " .. path
        end
        table.sort(lines)
        return true, table.concat(lines, "\n")
    end

    if kind == "announce" then
        local message = text(payload.text, 480)
        if not message then return false, "Message vide." end
        PrintMessage(HUD_PRINTTALK, "[REDCORE] " .. message)
        RC.QueueConsole("Annonce : " .. message, "AGENT")
        return true, "Annonce diffusee."
    end

    local target = findPlayer(payload.steamId)
    if not target then
        return false, "Joueur introuvable ou deconnecte."
    end

    if kind == "give_money" then
        local amount = tonumber(payload.amount)
        if not (isnumber(amount) and amount >= 1 and amount <= 10000000 and amount == math.floor(amount)) then
            return false, "Montant de recompense invalide."
        end
        if not (DarkRP and target.addMoney) then
            return false, "DarkRP n'est pas charge : attribution d'argent indisponible."
        end
        local ok, addError = pcall(function()
            target:addMoney(amount)
        end)
        if not ok then
            return false, "Attribution refusee par DarkRP : " .. tostring(addError)
        end
        local label = text(payload.reason, 200) or "Recompense"
        target:ChatPrint(string.format("[REDCORE] Recompense recue : %s (+%d$)", label, amount))
        RC.QueueConsole(string.format("Recompense de %d$ a %s (%s).", amount, target:Nick(), label), "AGENT")
        return true, string.format("Recompense de %d$ appliquee a %s.", amount, target:Nick())
    end

    if kind == "give_item" then
        local class = text(payload.itemClass, 80)
        if not class or not string.match(class, "^[%w_%-]+$") then
            return false, "Classe d'objet invalide."
        end
        local quantity = tonumber(payload.quantity)
        if not (isnumber(quantity) and quantity >= 1 and quantity <= 10 and quantity == math.floor(quantity)) then
            return false, "Quantite d'objets invalide."
        end
        if not weapons.GetStored(class) then
            return false, "Classe d'objet inconnue (arme/SWEP attendue) : " .. class
        end
        local given = 0
        for _ = 1, quantity do
            local givenOk, weapon = pcall(function()
                return target:Give(class)
            end)
            if not givenOk or not IsValid(weapon) then
                local detail = not givenOk and (" Erreur : " .. tostring(weapon)) or ""
                return false, string.format("Attribution interrompue : %d/%d objet(s) remis.%s", given, quantity, detail)
            end
            given = given + 1
        end
        local label = text(payload.reason, 200) or "Recompense"
        target:ChatPrint(string.format("[REDCORE] Recompense recue : %s (%dx %s)", label, quantity, class))
        RC.QueueConsole(string.format("Recompense de %dx %s a %s (%s).", quantity, class, target:Nick(), label), "AGENT")
        return true, string.format("%d objet(s) %s remis a %s.", quantity, class, target:Nick())
    end

    if kind == "give_vehicle" then
        local class = text(payload.itemClass, 80)
        if not class or not string.match(class, "^[%w_%-]+$") then
            return false, "Classe de vehicule invalide."
        end
        local vehicles = list.Get("Vehicles") or {}
        if not scripted_ents.GetStored(class) and not vehicles[class] then
            return false, "Classe de vehicule inconnue : " .. class
        end
        local vehicle = ents.Create(class)
        if not IsValid(vehicle) then
            return false, "Creation du vehicule impossible : " .. class
        end
        local spawned, spawnError = pcall(function()
            vehicle:SetPos(target:GetPos() + target:GetForward() * 140 + Vector(0, 0, 24))
            vehicle:SetAngles(Angle(0, target:EyeAngles().y, 0))
            vehicle:Spawn()
            vehicle:Activate()
        end)
        if not spawned or not IsValid(vehicle) then
            if IsValid(vehicle) then vehicle:Remove() end
            return false, "Spawn du vehicule refuse : " .. tostring(spawnError)
        end
        local entered, enterResult = pcall(function()
            return target:EnterVehicle(vehicle)
        end)
        if not entered or not enterResult or not IsValid(vehicle) then
            if IsValid(vehicle) then vehicle:Remove() end
            return false, "Entree dans le vehicule impossible : " .. tostring(enterResult)
        end
        local label = text(payload.reason, 200) or "Recompense"
        target:ChatPrint(string.format("[REDCORE] Recompense recue : %s (%s)", label, class))
        RC.QueueConsole(string.format("Vehicule %s remis a %s (%s).", class, target:Nick(), label), "AGENT")
        return true, string.format("Vehicule %s remis a %s.", class, target:Nick())
    end

    if kind == "kick" then
        local reason = text(payload.reason, 200) or "Decision administrative"
        target:Kick("REDCORE — " .. reason)
        RC.QueueConsole(string.format("Kick de %s : %s", target:Nick(), reason), "AGENT")
        return true, "Joueur expulse."
    end

    if kind == "message" then
        local message = text(payload.text, 480)
        if not message then return false, "Message vide." end
        target:ChatPrint("[REDCORE] " .. message)
        return true, "Message transmis."
    end

    if kind == "teleport" then
        local x, y, z = payload.x, payload.y, payload.z
        if not (isFiniteNumber(x) and isFiniteNumber(y) and isFiniteNumber(z)) then
            return false, "Coordonnees invalides."
        end
        if math.abs(x) > MAX_TELEPORT_COORD or math.abs(y) > MAX_TELEPORT_COORD or math.abs(z) > MAX_TELEPORT_COORD then
            return false, "Coordonnees hors limites."
        end
        target:SetPos(Vector(x, y, z))
        return true, "Joueur teleporte."
    end

    if kind == "slay" then
        target:Kill()
        RC.QueueConsole(string.format("Slay de %s.", target:Nick()), "AGENT")
        return true, "Joueur slay."
    end

    if kind == "freeze" then
        target:Freeze(true)
        return true, "Joueur fige."
    end

    if kind == "unfreeze" then
        target:Freeze(false)
        return true, "Joueur libere."
    end

    if kind == "set_job" then
        if not (DarkRP and DarkRP.getJobByCommand) then
            return false, "DarkRP n'est pas charge : changement de metier indisponible."
        end
        local jobName = text(payload.job, 64)
        if not jobName then return false, "Metier non specifie." end
        local job = DarkRP.getJobByCommand(jobName)
        if not job then return false, "Metier inconnu : " .. jobName end
        local ok = pcall(function()
            target:changeTeam(job.teamID, true)
        end)
        if not ok then return false, "Changement de metier refuse par DarkRP." end
        return true, "Metier applique."
    end

    return false, "Type de commande non supporte par cet agent : " .. kind
end

-- -------------------------------------------------------------- menu jeu

--- Actions locales du menu Derma, toujours verifiees cote serveur.
function RC.ExecuteMenuAction(actor, action, targetSteam, argument)
    if not RC.IsStaff(actor) then
        RC.Denied(actor, action)
        return false, "Permissions insuffisantes."
    end

    local kind = string.lower(tostring(action or ""))
    local target = findPlayer(targetSteam)

    if kind == "refresh" then
        return true, "Liste actualisee."
    end

    if not IsValid(target) then
        return false, "Joueur introuvable."
    end

    if not RC.CanTarget(actor, target) then
        return false, "Cible protegee."
    end

    local label = string.format("%s -> %s (%s)", actor:Nick(), target:Nick(), kind)

    if kind == "kick" then
        local reason = text(argument, 200) or "Decision administrative"
        RC.QueueConsole(label .. " : " .. reason, "AGENT")
        target:Kick("REDCORE — " .. reason)
        return true, "Joueur expulse."
    elseif kind == "slay" then
        target:Kill()
        RC.QueueConsole(label, "AGENT")
        return true, "Joueur slay."
    elseif kind == "freeze" then
        target:Freeze(true)
        RC.QueueConsole(label, "AGENT")
        return true, "Joueur fige."
    elseif kind == "unfreeze" then
        target:Freeze(false)
        RC.QueueConsole(label, "AGENT")
        return true, "Joueur libere."
    elseif kind == "goto" then
        actor:SetPos(target:GetPos() + Vector(0, 0, 24))
        RC.QueueConsole(label, "AGENT")
        return true, "Teleportation effectuee."
    elseif kind == "bring" then
        target:SetPos(actor:GetPos() + Vector(0, 0, 24))
        RC.QueueConsole(label, "AGENT")
        return true, "Joueur ramene."
    elseif kind == "message" then
        local message = text(argument, 480)
        if not message then return false, "Message vide." end
        target:ChatPrint("[REDCORE] " .. message)
        RC.QueueConsole(label, "AGENT")
        return true, "Message transmis."
    end

    return false, "Action non supportee."
end
