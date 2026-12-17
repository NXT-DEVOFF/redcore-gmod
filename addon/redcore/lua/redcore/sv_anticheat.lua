--[[
    REDCORE — sv_anticheat.lua
    Moteur de detection cote serveur de jeu.

    Principes :
    - aucune sanction automatique cote Lua : les detections sont remontees au
      backend, qui applique la politique configuree (par defaut : observation) ;
    - les membres du staff et les bots sont exclus des detecteurs ;
    - chaque regle a un temps de recharge pour eviter le flood ;
    - les detections sont expliquees (message + preuves) et horodatees.

    Les cles de regles doivent rester identiques au catalogue partage
    `packages/shared/src/anticheat.ts`.
]]

local RC = REDCORE
local state = {
    enabled = true,
    queue = {},
    detections = 0,
    lastDetection = nil,
}
local metaBySteam = {}
local MAX_QUEUE = 200
local TICK_INTERVAL = 1

local function now()
    return SysTime()
end

local function config()
    return RC.GetConfig()
end

local function isExempt(ply)
    if not IsValid(ply) or ply:IsBot() then return true end
    if RC.IsStaff and RC.IsStaff(ply) then return true end
    if ply:GetObserverMode() ~= OBS_MODE_NONE then return true end
    return false
end

local function metaFor(ply)
    if not IsValid(ply) then return nil end
    local steamId = ply:SteamID64()
    if not isstring(steamId) or #steamId ~= 17 then return nil end

    local meta = metaBySteam[steamId]
    if not meta then
        meta = {
            spawnAt = now(),
            lastPos = nil,
            lastPosAt = 0,
            speedStrikes = 0,
            flyStrikes = 0,
            noHealthLoss = 0,
            lastHealth = ply:Health(),
            lastArmor = ply:Armor(),
            lastMoney = nil,
            lastMoneyAt = 0,
            hits = 0,
            headshots = 0,
            wallbangs = 0,
            snapStrikes = 0,
            lastDir = nil,
            lastShotAt = 0,
            propTimes = {},
            chatTimes = {},
            commandStrikes = 0,
            lastReport = {},
            invisibleAt = 0,
            healthAnomalyAt = 0,
        }
        metaBySteam[steamId] = meta
    end
    return meta
end

local function canReport(meta, ruleKey, severity)
    local cooldown = severity == "CRITICAL" and 8 or 20
    local last = meta.lastReport[ruleKey] or 0
    if now() - last < cooldown then return false end
    meta.lastReport[ruleKey] = now()
    return true
end

--- Met une detection en file. Le backend est seul juge de la suite.
local function report(ruleKey, ply, severity, message, evidence)
    if not state.enabled or not IsValid(ply) then return end
    if isExempt(ply) then return end

    local meta = metaFor(ply)
    if not meta or not canReport(meta, ruleKey, severity) then return end

    local steamId = ply:SteamID64()
    local entry = {
        ruleKey = ruleKey,
        steamId = steamId,
        playerName = string.Left(ply:Nick(), 120),
        severity = severity,
        message = string.Left(tostring(message or ""), 2000),
        evidence = istable(evidence) and evidence or {},
        occurredAt = os.date("!%Y-%m-%dT%H:%M:%SZ"),
    }

    state.queue[#state.queue + 1] = entry
    while #state.queue > MAX_QUEUE do table.remove(state.queue, 1) end
    state.detections = state.detections + 1
    state.lastDetection = {
        ruleKey = ruleKey,
        playerName = entry.playerName,
        severity = severity,
        at = entry.occurredAt,
    }

    RC.QueueConsole(
        string.format("[AC] %s — %s (%s) : %s", ruleKey, entry.playerName, severity, entry.message),
        "SYSTEM"
    )

    if severity == "CRITICAL" and RC.FlushDetections then
        RC.FlushDetections()
    end
end

local function requeueDetections(batch)
    for index = #batch, 1, -1 do
        table.insert(state.queue, 1, batch[index])
    end
    while #state.queue > MAX_QUEUE do
        table.remove(state.queue, 1)
    end
end

local flushInFlight = false

--- Vide la file vers le backend. Appele par l'agent et apres une alerte critique.
function RC.FlushDetections()
    if flushInFlight or #state.queue == 0 then return end
    if not RC.IsConfigured() then return end
    flushInFlight = true

    local batch = {}
    for _ = 1, math.min(#state.queue, 40) do
        batch[#batch + 1] = table.remove(state.queue, 1)
    end

    local body = '{"detections":' .. RC.JsonArray(batch, function(item)
        return item
    end) .. "}"
    local settled = false
    local called, sent = pcall(RC.Post, "/detections", body, function(code)
        settled = true
        flushInFlight = false
        if code and code >= 200 and code < 300 then return end
        requeueDetections(batch)
    end)
    if not called then
        if not settled then
            settled = true
            flushInFlight = false
            requeueDetections(batch)
        end
        if RC.Debug then RC.Debug("Envoi detections impossible : %s", tostring(sent)) end
        return
    end
    if not sent and not settled then
        settled = true
        flushInFlight = false
        requeueDetections(batch)
    end
end

function RC.GetAnticheatSummary()
    return {
        enabled = state.enabled,
        detections = state.detections,
        queued = #state.queue,
        last = state.lastDetection,
    }
end

-- ------------------------------------------------------------ deplacement

local function checkSpeed(ply, meta, time)
    local position = ply:GetPos()
    if not position then return end

    if not meta.lastPos then
        meta.lastPos = position
        meta.lastPosAt = time
        return
    end

    local elapsed = time - meta.lastPosAt
    if elapsed < 0.45 then return end

    local dx = position.x - meta.lastPos.x
    local dy = position.y - meta.lastPos.y
    local distance = math.sqrt(dx * dx + dy * dy)
    local speed = distance / math.max(elapsed, 0.01)

    local fromPos = meta.lastPos
    meta.lastPos = position
    meta.lastPosAt = time

    -- Teleportation franche : on ne compte pas comme de la vitesse.
    if distance > 1500 then
        meta.speedStrikes = 0
        report("movement.teleport", ply, "HIGH",
            string.format("Deplacement de %.0f unites en %.2f s.", distance, elapsed),
            {
                distance = math.Round(distance),
                elapsedSec = math.Round(elapsed * 100) / 100,
                from = { x = math.Round(fromPos.x), y = math.Round(fromPos.y), z = math.Round(fromPos.z) },
                to = { x = math.Round(position.x), y = math.Round(position.y), z = math.Round(position.z) },
                map = game.GetMap(),
            })
        return
    end

    if time - meta.spawnAt < 8 then return end
    if ply:InVehicle() or ply:GetMoveType() == MOVETYPE_NOCLIP then return end

    local limit = config().acSpeedMax
    if speed > limit then
        meta.speedStrikes = meta.speedStrikes + 1
    else
        meta.speedStrikes = math.max(0, meta.speedStrikes - 1)
    end

    if meta.speedStrikes >= 3 then
        meta.speedStrikes = 0
        report("movement.speed", ply, "HIGH",
            string.format("Vitesse horizontale de %.0f u/s (limite %.0f).", speed, limit),
            {
                speed = math.Round(speed),
                limit = limit,
                position = { x = math.Round(position.x), y = math.Round(position.y), z = math.Round(position.z) },
                map = game.GetMap(),
            })
    end
end

local function checkMovement(ply, meta, time)
    if ply:GetMoveType() == MOVETYPE_NOCLIP then
        report("movement.noclip", ply, "HIGH", "Joueur en NOCLIP sans permission staff.", {
            moveType = "NOCLIP",
            map = game.GetMap(),
        })
        return
    end

    if ply:GetMoveType() == MOVETYPE_FLY or ply:GetMoveType() == MOVETYPE_FLYGRAVITY then
        report("movement.fly", ply, "HIGH", "Mode de deplacement vol actif.", {
            moveType = tostring(ply:GetMoveType()),
            position = RC.Position(ply),
        })
        return
    end

    if not ply:IsOnGround() and ply:GetVelocity().z > 180 and not ply:InVehicle() then
        local position = ply:GetPos()
        local ground = util.TraceLine({
            start = position,
            endpos = position - Vector(0, 0, 600),
            mask = MASK_SOLID_BRUSHONLY,
            filter = ply,
        })
        if not ground.Hit then
            meta.flyStrikes = meta.flyStrikes + 1
        else
            meta.flyStrikes = math.max(0, meta.flyStrikes - 1)
        end

        if meta.flyStrikes >= 4 then
            meta.flyStrikes = 0
            report("movement.fly", ply, "HIGH", "Ascension sans sol proche detectee.", {
                position = RC.Position(ply),
                verticalSpeed = math.Round(ply:GetVelocity().z),
                map = game.GetMap(),
            })
        end
    else
        meta.flyStrikes = math.max(0, meta.flyStrikes - 1)
    end
end

-- --------------------------------------------------------------- integrite

local function checkIntegrity(ply, meta, time)
    local health = ply:Health()
    local armor = ply:Armor()

    if health > 1000 or health < 0 or armor > 1000 then
        if time - meta.healthAnomalyAt > 20 then
            meta.healthAnomalyAt = time
            report("exploit.health_anomaly", ply, "HIGH",
                string.format("Sante/armure hors limites (sante %d, armure %d).", health, armor),
                { health = health, armor = armor, maxHealth = ply:GetMaxHealth() })
        end
    end

    local noDraw = ply:GetNoDraw()
    local _, _, _, colorAlpha = ply:GetColor()
    local alpha = isnumber(colorAlpha) and colorAlpha or 255
    if (noDraw or alpha < 255) and time - meta.invisibleAt > 30 then
        meta.invisibleAt = time
        report("exploit.invisible", ply, "HIGH",
            noDraw and "Joueur en no-draw." or string.format("Alpha de couleur anormal (%s).", tostring(alpha)),
            { noDraw = noDraw, alpha = alpha })
    end
end

-- ---------------------------------------------------------------- economie

local function checkMoney(ply, meta, time)
    if not DarkRP or not ply.getDarkRPVar then return end
    if time - meta.lastMoneyAt < 2 then return end

    local money = RC.GetMoney(ply)
    meta.lastMoneyAt = time
    if not isnumber(money) then return end

    if meta.lastMoney then
        local delta = money - meta.lastMoney
        if delta >= config().acMoneyDelta then
            report("economy.money_inject", ply, "CRITICAL",
                string.format("Argent gagne sans transaction connue : +%s $.", string.Comma(math.Round(delta))),
                {
                    previous = math.Round(meta.lastMoney),
                    current = math.Round(money),
                    delta = math.Round(delta),
                    job = RC.GetJob(ply),
                })
        end
    end
    meta.lastMoney = money
end

-- ------------------------------------------------------------------ combat

hook.Add("EntityFireBullets", "RedcoreAnticheatAim", function(ent, data)
    if not state.enabled or not IsValid(ent) or not ent:IsPlayer() then return end
    if isExempt(ent) then return end

    local meta = metaFor(ent)
    if not meta then return end
    local direction = data and data.Dir
    if not direction then return end
    direction = direction:GetNormalized()

    local time = now()
    if meta.lastDir and time - meta.lastShotAt < 0.25 then
        local dot = math.Clamp(meta.lastDir:Dot(direction), -1, 1)
        local angle = math.deg(math.acos(dot))
        if angle > 55 then
            meta.snapStrikes = meta.snapStrikes + 1
        else
            meta.snapStrikes = math.max(0, meta.snapStrikes - 1)
        end
    else
        meta.snapStrikes = math.max(0, meta.snapStrikes - 1)
    end

    meta.lastDir = direction
    meta.lastShotAt = time

    -- Un snap isole n'est pas une preuve : on exige des rotations repetees et
    -- un volume de tirs deja touche.
    if meta.snapStrikes >= 6 and meta.hits >= 10 then
        meta.snapStrikes = 0
        report("combat.aim_snap", ent, "MEDIUM",
            "Rotations de visee brutales repetees entre deux tirs.",
            { hits = meta.hits, headshots = meta.headshots, angleThreshold = 55 })
    end
end)

hook.Add("EntityTakeDamage", "RedcoreAnticheatDamage", function(target, dmginfo)
    if not state.enabled or not dmginfo then return end

    local attacker = dmginfo:GetAttacker()
    local damage = dmginfo:GetDamage() or 0

    if IsValid(target) and target:IsPlayer() and not isExempt(target) then
        local victimMeta = metaFor(target)
        if victimMeta then
            victimMeta.lastHealth = target:Health()
            victimMeta.lastArmor = target:Armor()
        end
    end

    if not IsValid(attacker) or not attacker:IsPlayer() or isExempt(attacker) then return end
    if not dmginfo:IsBulletDamage() then return end

    local meta = metaFor(attacker)
    if not meta then return end

    meta.hits = meta.hits + 1
    local hitGroup = dmginfo:GetHitGroup()
    if hitGroup == HITGROUP_HEAD then
        meta.headshots = meta.headshots + 1
    end

    if meta.hits >= config().acMinHits then
        local ratio = meta.headshots / meta.hits
        if ratio >= config().acHeadshotRatio then
            report("combat.headshot_ratio", attacker, "MEDIUM",
                string.format("Ratio de tirs a la tete de %.0f%% sur %d tirs.", ratio * 100, meta.hits),
                { hits = meta.hits, headshots = meta.headshots, ratio = math.Round(ratio * 100) / 100 })
        end
    end

    if damage > config().acDamageMax then
        report("combat.damage_anomaly", attacker, "HIGH",
            string.format("Degats unitaires de %.0f (limite %.0f).", damage, config().acDamageMax),
            { damage = math.Round(damage), weapon = IsValid(dmginfo:GetInflictor()) and dmginfo:GetInflictor():GetClass() or "inconnue" })
    end

    if IsValid(target) and target:IsPlayer() and target ~= attacker then
        local trace = util.TraceLine({
            start = attacker:GetShootPos(),
            endpos = target:WorldSpaceCenter(),
            mask = MASK_SOLID_BRUSHONLY,
            filter = { attacker, target },
        })
        if trace.Hit and trace.Fraction < 0.95 then
            meta.wallbangs = meta.wallbangs + 1
            if meta.wallbangs >= 5 then
                meta.wallbangs = 0
                report("combat.wallbang", attacker, "LOW",
                    "Degats par balle a travers un obstacle plein.",
                    { obstacle = trace.HitTexture, distance = math.Round(trace.Fraction * 100) })
            end
        end
    end
end)

hook.Add("PostEntityTakeDamage", "RedcoreAnticheatGodmode", function(ent, dmginfo, tookDamage)
    if not state.enabled or not IsValid(ent) or not ent:IsPlayer() then return end
    if isExempt(ent) then return end

    local meta = metaFor(ent)
    if not meta or not dmginfo then return end
    local damage = dmginfo:GetDamage() or 0
    if damage < 15 then return end

    local healthUnchanged = ent:Health() >= meta.lastHealth
    local armorUnchanged = ent:Armor() >= meta.lastArmor

    if tookDamage or not healthUnchanged or not armorUnchanged then
        meta.noHealthLoss = math.max(0, meta.noHealthLoss - 1)
        return
    end

    meta.noHealthLoss = meta.noHealthLoss + 1
    if meta.noHealthLoss >= 3 then
        meta.noHealthLoss = 0
        report("exploit.godmode", ent, "CRITICAL",
            "Degats encaisses sans perte de sante ni d'armure.",
            {
                damage = math.Round(damage),
                health = ent:Health(),
                armor = ent:Armor(),
                flagGodmode = ent:IsFlagSet(FL_GODMODE),
            })
    end
end)

-- -------------------------------------------------------------- props/chat

hook.Add("PlayerSpawnedProp", "RedcoreAnticheatProps", function(ply, model, ent)
    if not state.enabled or isExempt(ply) then return end
    local meta = metaFor(ply)
    if not meta then return end

    local time = now()
    table.insert(meta.propTimes, time)
    while #meta.propTimes > 0 and time - meta.propTimes[1] > 10 do
        table.remove(meta.propTimes, 1)
    end

    local limit = config().acPropLimit
    if #meta.propTimes > limit then
        meta.propTimes = {}
        report("exploit.prop_spam", ply, "MEDIUM",
            string.format("%d props crees en moins de 10 secondes (limite %d).", limit + 1, limit),
            { count = limit + 1, windowSec = 10, model = tostring(model), map = game.GetMap() })
    end
end)

hook.Add("PlayerSpawnedSENT", "RedcoreAnticheatSENT", function(ply, ent)
    if not state.enabled or isExempt(ply) then return end
    local meta = metaFor(ply)
    if not meta then return end

    local time = now()
    table.insert(meta.propTimes, time)
    while #meta.propTimes > 0 and time - meta.propTimes[1] > 10 do
        table.remove(meta.propTimes, 1)
    end
    if #meta.propTimes > config().acPropLimit then
        meta.propTimes = {}
        report("exploit.prop_spam", ply, "MEDIUM",
            "Creation excessive d'entites en moins de 10 secondes.",
            { count = config().acPropLimit + 1, windowSec = 10, class = IsValid(ent) and ent:GetClass() or "inconnue" })
    end
end)

local RESTRICTED_COMMANDS = {
    god = true,
    noclip = true,
    give = true,
    lua_run = true,
    lua_openscript = true,
    ulx = true,
    sethealth = true,
    ent_create = true,
    sv_cheats = true,
}

hook.Add("PlayerSay", "RedcoreAnticheatChat", function(ply, text)
    if not state.enabled or not IsValid(ply) or isExempt(ply) then return end
    local meta = metaFor(ply)
    if not meta then return end

    local time = now()
    table.insert(meta.chatTimes, time)
    while #meta.chatTimes > 0 and time - meta.chatTimes[1] > 10 do
        table.remove(meta.chatTimes, 1)
    end

    local limit = config().acChatLimit
    if #meta.chatTimes > limit then
        meta.chatTimes = {}
        report("chat.spam", ply, "LOW",
            string.format("%d messages en 10 secondes (limite %d).", limit + 1, limit),
            { count = limit + 1, windowSec = 10 })
    end

    local normalized = string.lower(string.Trim(text or ""))
    local command = string.match(normalized, "^[/!]?([%w_]+)")
    if command and RESTRICTED_COMMANDS[command] then
        meta.commandStrikes = meta.commandStrikes + 1
        if meta.commandStrikes >= 3 then
            meta.commandStrikes = 0
            report("chat.command_abuse", ply, "HIGH",
                string.format("Tentatives repetees de commande reservee : %s.", command),
                { command = command, attempts = 3 })
        end
    end

    return nil
end)

-- ---------------------------------------------------------------- lifecycle

hook.Add("PlayerInitialSpawn", "RedcoreAnticheatSpawn", function(ply)
    local steamId = IsValid(ply) and ply:SteamID64() or nil
    if steamId then metaBySteam[steamId] = nil end
    metaFor(ply)
end)

hook.Add("PlayerDisconnected", "RedcoreAnticheatDisconnect", function(ply)
    local steamId = IsValid(ply) and ply:SteamID64() or nil
    if steamId then metaBySteam[steamId] = nil end
end)

function RC.AnticheatTick()
    if not state.enabled then return end
    local time = now()

    for _, ply in ipairs(player.GetAll()) do
        if IsValid(ply) and not ply:IsBot() and ply:Alive() then
            local meta = metaFor(ply)
            if meta then
                checkSpeed(ply, meta, time)
                checkMovement(ply, meta, time)
                checkIntegrity(ply, meta, time)
                checkMoney(ply, meta, time)
            end
        end
    end
end

function RC.StartAnticheat()
    state.enabled = config().anticheat
    timer.Remove("RedcoreAnticheatTick")
    if not state.enabled then
        RC.Log("Anticheat REDCORE desactive par redcore_anticheat 0.")
        return
    end
    timer.Create("RedcoreAnticheatTick", TICK_INTERVAL, 0, RC.AnticheatTick)
    RC.Log("Anticheat REDCORE actif (15 detecteurs, mode observation par defaut).")
end

RC.StartAnticheat()
