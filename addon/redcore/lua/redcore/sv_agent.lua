--[[
    REDCORE — sv_agent.lua
    Agent serveur : heartbeat, joueurs/positions, console, evenements,
    inventaire d'addons, file de commandes et cache de sanctions.

    Toutes les requetes sont signees par les en-tetes x-redcore-server et
    x-redcore-token. Le jeton reste en ConVar serveur et n'est jamais transmis
    a un client.
]]

local RC = REDCORE
local state = {
    online = false,
    lastHeartbeat = 0,
    lastHeartbeatOk = 0,
    lastHttpStatus = 0,
    lastError = nil,
    lastPlayers = 0,
    lastConsole = 0,
    lastCommands = 0,
    lastSanctions = 0,
    lastEconomy = 0,
    economySeq = 0,
    playersDirty = true,
    bootPending = false,
    bootDeadline = nil,
    bootLastProbe = 0,
    bootProbeInFlight = false,
    initialSyncPending = false,
}

local consoleQueue = {}
local economyQueue = {}
local lastMoney = {}
local MAX_CONSOLE_QUEUE = 300
local MAX_ECONOMY_QUEUE = 100
local STARTUP_RETRY_INTERVAL = 2
local STARTUP_GRACE_SEC = 20
local sanctionsBySteam = {}
local jailedBySteam = {}

local pendingResults = {}
local commandCache = {}
local commandsInFlight = false
local sanctionsInFlight = false
local consoleInFlight = false
local economyInFlight = false
local lastResultRetry = 0
local luaErrorInProgress = false
local lastLuaErrorDetail = nil
local lastLuaErrorAt = 0
local MAX_PENDING_RESULTS = 100
local RESULT_RETRY_INTERVAL = 5
local MAX_RESULT_ATTEMPTS = 20
local MAX_COMMANDS_PER_POLL = 20
local LUA_ERROR_THROTTLE_SEC = 2
local COMMAND_ID_PATTERN = "^[%w_%-]+$"
local COMMAND_CACHE_TTL = 900
local MAX_COMMAND_CACHE = 500

local function requeueFront(queue, batch, maxSize)
    for index = #batch, 1, -1 do
        table.insert(queue, 1, batch[index])
    end
    while #queue > maxSize do
        table.remove(queue, 1)
    end
end

RC.ConsoleQueue = consoleQueue

function RC.QueueConsole(message, stream)
    consoleQueue[#consoleQueue + 1] = {
        stream = stream or "AGENT",
        line = string.Left(tostring(message or ""), 3800),
    }
    while #consoleQueue > MAX_CONSOLE_QUEUE do
        table.remove(consoleQueue, 1)
    end
end

function RC.AgentOnline()
    return state.online
end

-- ------------------------------------------------------------------ HTTP

local function credentials()
    local config = RC.GetConfig()
    if config.apiUrl == "" or config.serverId == "" or config.token == "" then
        return nil
    end
    return config, {
        ["Content-Type"] = "application/json",
        ["x-redcore-server"] = config.serverId,
        ["x-redcore-token"] = config.token,
    }
end

local function httpErrorHint(code)
    if code == 401 then
        return " Jeton refuse : verifie redcore_token (prefixe rcag_, jeton non regenere sur le site)."
    elseif code == 404 then
        return " URL incorrecte : redcore_api_url doit etre l'origine du site, sans /api."
    elseif code == 429 then
        return " Trop de requetes : attends une minute avant de reessayer."
    elseif code >= 500 then
        return " Erreur cote API : verifie /api/health et les journaux du site."
    end
    return ""
end

function RC.AgentHttpError(code, path, body)
    local detail = string.Left(tostring(body or ""), 180)
    MsgC(
        RC.Colors.accent, RC.Prefix, RC.Colors.ink,
        string.format(" API HTTP %d sur %s : %s%s\n", code, path, detail, httpErrorHint(code))
    )
end

local function inStartupGrace()
    return state.bootPending and state.bootDeadline and SysTime() < state.bootDeadline
end

local function request(method, path, body, callback, silent)
    local config, headers = credentials()
    if not config then return false end

    local function handleFailure(err)
        state.lastHttpStatus = 0
        state.lastError = "reseau : " .. tostring(err)
        if path == "/heartbeat" then state.online = false end
        -- Pendant le demarrage, Steam HTTP peut ne pas etre pret : les echecs de
        -- la sonde restent silencieux jusqu'a la fin du delai de grace.
        if not inStartupGrace() and not silent then
            MsgC(
                RC.Colors.accent, RC.Prefix, RC.Colors.ink,
                string.format(
                    " Echec reseau vers %s/api/agent%s : %s (verifie redcore_api_url et la connectivite du serveur).\n",
                    config.apiUrl, path, tostring(err)
                )
            )
        end
        if callback then callback(0, tostring(err)) end
    end

    local ok, launched = pcall(HTTP, {
        method = method,
        url = config.apiUrl .. "/api/agent" .. path,
        body = body,
        headers = headers,
        type = "application/json",
        timeout = 12,
        success = function(code, responseBody)
            state.lastHttpStatus = code
            if code >= 200 and code < 300 then
                state.lastError = nil
                if path == "/heartbeat" then
                    state.online = true
                    state.lastHeartbeatOk = SysTime()
                end
            else
                state.lastError = string.format("HTTP %d sur %s", code, path)
                if path == "/heartbeat" then state.online = false end
                if not inStartupGrace() and not silent then
                    RC.AgentHttpError(code, path, responseBody)
                end
            end
            if callback then callback(code, responseBody) end
        end,
        failed = handleFailure,
    })
    if not ok then
        handleFailure(launched)
        return false
    end
    if launched == false then
        handleFailure("requete refusee")
        return false
    end
    return true
end

function RC.Post(path, body, callback, silent)
    return request("post", path, body, callback, silent)
end

function RC.Get(path, callback, silent)
    return request("get", path, nil, callback, silent)
end

--- Enregistre une transaction economique reelle observee ou signalee par un
--- autre addon. Le montant est signe : positif = entree, negatif = depense.
function RC.RecordEconomy(ply, amount, kind, reason)
    if not IsValid(ply) or ply:IsBot() or not isnumber(amount) or amount == 0 then return end
    local steamId = ply:SteamID64()
    local balance = RC.GetMoney(ply)
    if not isstring(steamId) or #steamId ~= 17 then return end

    state.economySeq = state.economySeq + 1
    economyQueue[#economyQueue + 1] = {
        steamId = steamId,
        playerName = string.Left(ply:Nick(), 120),
        amount = math.Round(amount),
        balanceAfter = balance,
        kind = string.upper(string.Left(tostring(kind or "OBSERVED"), 40)),
        reason = reason and string.Left(tostring(reason), 500) or nil,
        externalId = string.format("%s:%d:%d", steamId, os.time(), state.economySeq),
        occurredAt = os.date("!%Y-%m-%dT%H:%M:%SZ"),
    }
    while #economyQueue > MAX_ECONOMY_QUEUE do
        table.remove(economyQueue, 1)
    end
    lastMoney[steamId] = balance
end

local function observeEconomy()
    for _, ply in ipairs(player.GetAll()) do
        if IsValid(ply) and not ply:IsBot() then
            local steamId = ply:SteamID64()
            local current = RC.GetMoney(ply)
            if isstring(steamId) and isnumber(current) then
                local previous = lastMoney[steamId]
                if previous ~= nil and current ~= previous then
                    RC.RecordEconomy(ply, current - previous, "OBSERVED", "Variation de monnaie detectee par l'agent")
                end
                lastMoney[steamId] = current
            end
        end
    end
end

local function flushEconomy()
    if economyInFlight or #economyQueue == 0 or not RC.IsConfigured() then return end
    economyInFlight = true
    local batch = {}
    for _ = 1, #economyQueue do
        batch[#batch + 1] = table.remove(economyQueue, 1)
    end
    local body = '{"transactions":' .. RC.JsonArray(batch, function(item) return item end) .. "}"
    local settled = false
    local called, sent = pcall(RC.Post, "/economy", body, function(code)
        settled = true
        economyInFlight = false
        if code and code >= 200 and code < 300 then return end
        requeueFront(economyQueue, batch, MAX_ECONOMY_QUEUE)
    end)
    if not called then
        if not settled then
            settled = true
            economyInFlight = false
            requeueFront(economyQueue, batch, MAX_ECONOMY_QUEUE)
        end
        RC.Debug("Envoi economie impossible : %s", tostring(sent))
        return
    end
    if not sent and not settled then
        settled = true
        economyInFlight = false
        requeueFront(economyQueue, batch, MAX_ECONOMY_QUEUE)
    end
end

--- Envoie un report de joueur vers la boite de tickets. Le callback recoit
--- (true) si l'API a accepte le ticket, (false, detail) sinon.
function RC.ReportTicket(ply, message, callback)
    if not IsValid(ply) or ply:IsBot() then return false end
    local steamId = ply:SteamID64()
    if not isstring(steamId) or #steamId ~= 17 then return false end

    local settled = false
    local function finish(ok, detail)
        if settled then return end
        settled = true
        if callback then callback(ok, detail) end
    end
    local body = util.TableToJSON({
        steamId = steamId,
        playerName = string.Left(ply:Nick(), 190),
        message = string.Left(tostring(message or ""), 1000),
    }, false)
    local called, sent = pcall(RC.Post, "/tickets", body, function(code)
        if code and code >= 200 and code < 300 then
            finish(true)
        else
            finish(false, "HTTP " .. tostring(code))
        end
    end)
    if not called then
        finish(false, "erreur interne")
        return false
    end
    if not sent and not settled then finish(false, "envoi impossible") end
    return sent
end

-- ------------------------------------------------------------- heartbeat

--- Synchronisation initiale : executee une seule fois, au premier heartbeat 2xx
--- (pendant ou apres le delai de grace). Envoie l'evenement ONLINE et les donnees
--- initiales, puis marque l'agent comme connecte.
local function finishBoot(code)
    if not state.initialSyncPending then return end
    if not code or code < 200 or code >= 300 then return end

    state.initialSyncPending = false
    state.bootPending = false
    state.bootDeadline = nil
    state.bootProbeInFlight = false
    state.lastHeartbeat = SysTime()
    RC.Log("Agent %s connecte a l API (HTTP %d).", RC.Version, code)
    RC.SendEvent("ONLINE", "INFO", string.format("Agent REDCORE %s connecte sur %s.", RC.Version, game.GetMap()))
    RC.SendAddons()
    RC.RefreshSanctions()
    RC.FlushConsole()
    RC.FlushDetections()
end

local function sendHeartbeat(callback)
    local body = util.TableToJSON({
        agentVersion = RC.Version,
        map = game.GetMap(),
        gamemode = engine.ActiveGamemode(),
        metrics = {
            players = #player.GetAll(),
            maxPlayers = game.MaxPlayers(),
            fps = math.Round(1 / math.max(FrameTime(), 0.0001)),
            uptimeSec = math.floor(SysTime()),
        },
    }, false)

    return RC.Post("/heartbeat", body, function(code, responseBody)
        if code and code >= 200 and code < 300 then
            finishBoot(code)
        end
        if callback then callback(code, responseBody) end
    end)
end

local function probeAgentHttp()
    if state.bootProbeInFlight then return end
    state.bootProbeInFlight = true
    sendHeartbeat(function()
        state.bootProbeInFlight = false
    end)
end

--- Etat lisible par le menu et les commandes de diagnostic. Le jeton complet
--- n'est jamais retourne : uniquement son prefixe public.
function RC.GetAgentStatus()
    local ok, problems, config = RC.ValidateConfig()
    local lastHeartbeatSec = state.lastHeartbeatOk > 0
        and math.max(0, math.floor(SysTime() - state.lastHeartbeatOk))
        or nil

    return {
        configured = ok,
        online = state.online,
        lastHeartbeatSec = lastHeartbeatSec,
        lastHttpStatus = state.lastHttpStatus,
        lastError = state.lastError,
        apiUrl = config.apiUrl,
        serverId = config.serverId,
        tokenPrefix = string.Left(config.token, 12),
        problemText = #problems > 0 and table.concat(problems, " | ") or nil,
    }
end

--- Envoie un heartbeat immediat depuis la console ou le menu.
function RC.TestAgent()
    local ok, problems, config = RC.ValidateConfig()
    if not ok then
        RC.Log("Test impossible : %s", table.concat(problems, " | "))
        return false
    end

    RC.Log("Test heartbeat vers %s ...", config.apiUrl)
    local sent = sendHeartbeat(function(code, responseBody)
        if code >= 200 and code < 300 then
            state.lastHeartbeat = SysTime()
            state.lastHeartbeatOk = SysTime()
            state.online = true
            RC.Log("Test heartbeat OK (HTTP %d).", code)
        else
            RC.Log(
                "Test heartbeat en echec (HTTP %s) : %s",
                tostring(code),
                string.Left(tostring(responseBody or "aucune reponse"), 220)
            )
        end
    end)

    if not sent then
        RC.Log("Test impossible : requete non envoyee.")
        return false
    end
    return true
end

-- --------------------------------------------------------------- players

local function collectPlayers()
    local list = {}

    for _, ply in ipairs(player.GetAll()) do
        if IsValid(ply) and not ply:IsBot() then
            local steamId = ply:SteamID64()
            if isstring(steamId) and #steamId == 17 then
                list[#list + 1] = {
                    steamId = steamId,
                    name = string.Left(ply:Nick(), 120),
                    job = RC.GetJob(ply),
                    ping = math.Round(ply:Ping() or 0),
                    money = RC.GetMoney(ply),
                    health = math.Max(0, math.Round(ply:Health())),
                    armor = math.Max(0, math.Round(ply:Armor())),
                    position = RC.Position(ply),
                    connectedAt = ply.RedcoreConnectedAt,
                    isStaff = RC.IsStaff(ply),
                }
            end
        end
    end

    return list
end

local function sendPlayers()
    local list = collectPlayers()
    local json = '{"players":' .. RC.JsonArray(list, function(item) return item end) .. '}'
    RC.Post("/players", json)
end

-- --------------------------------------------------------------- console

function RC.FlushConsole()
    if consoleInFlight or #consoleQueue == 0 then return end
    if not RC.IsConfigured() then return end
    consoleInFlight = true

    local batch = {}
    for _ = 1, math.min(#consoleQueue, 80) do
        batch[#batch + 1] = table.remove(consoleQueue, 1)
    end

    local json = '{"lines":' .. RC.JsonArray(batch, function(entry)
        return { stream = entry.stream, line = entry.line }
    end) .. "}"
    local settled = false
    local called, sent = pcall(RC.Post, "/console", json, function(code)
        settled = true
        consoleInFlight = false
        if code and code >= 200 and code < 300 then return end
        requeueFront(consoleQueue, batch, MAX_CONSOLE_QUEUE)
    end)
    if not called then
        if not settled then
            settled = true
            consoleInFlight = false
            requeueFront(consoleQueue, batch, MAX_CONSOLE_QUEUE)
        end
        RC.Debug("Envoi console impossible : %s", tostring(sent))
        return
    end
    if not sent and not settled then
        settled = true
        consoleInFlight = false
        requeueFront(consoleQueue, batch, MAX_CONSOLE_QUEUE)
    end
end

-- ---------------------------------------------------------------- events

function RC.SendEvent(eventType, severity, message, metadata)
    local event = {
        type = eventType,
        severity = severity,
        message = string.Left(tostring(message or ""), 1900),
    }
    if istable(metadata) then event.metadata = metadata end

    RC.Post("/events", util.TableToJSON({ events = { event } }, false))
end

-- ---------------------------------------------------------------- addons

function RC.SendAddons()
    local ok, addons = pcall(engine.GetAddons)
    if not ok or not istable(addons) then return end

    local list = {}
    for _, addon in ipairs(addons) do
        local name = addon.title or addon.name
        if isstring(name) and name ~= "" then
            list[#list + 1] = {
                name = string.Left(name, 180),
                workshopId = addon.wsid and tostring(addon.wsid) or nil,
            }
        end
    end

    if #list == 0 then return end
    RC.Post("/addons", '{"addons":' .. RC.JsonArray(list, function(item) return item end) .. "}")
end

-- ------------------------------------------------------------- sanctions

local function sanctionExpiry(sanction)
    if not sanction.expiresAt then return nil end
    local year, month, day, hour, minute, second =
        string.match(tostring(sanction.expiresAt), "^(%d%d%d%d)-(%d%d)-(%d%d)T(%d%d):(%d%d):(%d%d)")
    if not year then return nil end
    return os.time({
        year = tonumber(year),
        month = tonumber(month),
        day = tonumber(day),
        hour = tonumber(hour),
        min = tonumber(minute),
        sec = tonumber(second),
        isdst = false,
    })
end

local function sanctionIsActive(sanction)
    local expires = sanctionExpiry(sanction)
    return expires == nil or os.time() < expires
end

local function hasActiveJail(steamId)
    local sanctions = sanctionsBySteam[steamId]
    if not sanctions then return false end
    for _, sanction in ipairs(sanctions) do
        if sanctionIsActive(sanction) and string.lower(tostring(sanction.type or "")) == "jail" then
            return true
        end
    end
    return false
end

local function findPlayerBySteamId(steamId)
    for _, playerEntity in ipairs(player.GetAll()) do
        if IsValid(playerEntity) and playerEntity:SteamID64() == steamId then
            return playerEntity
        end
    end
    return nil
end

local function releaseJail(ply)
    if not IsValid(ply) or not ply.unArrest then return end
    local ok, err = pcall(function() ply:unArrest() end)
    if not ok then RC.Debug("Jail : liberation impossible (%s).", tostring(err)) end
end

function RC.RefreshSanctions()
    if sanctionsInFlight or not RC.IsConfigured() then return end
    sanctionsInFlight = true
    local answered = false
    local launched = RC.Get("/sanctions", function(code, body)
        answered = true
        sanctionsInFlight = false
        if code ~= 200 then return end
        local data = RC.DecodeJson(body or "")
        if not istable(data) or not istable(data.sanctions) then return end

        local nextCache = {}
        for _, sanction in ipairs(data.sanctions) do
            if isstring(sanction.steamId) then
                nextCache[sanction.steamId] = nextCache[sanction.steamId] or {}
                table.insert(nextCache[sanction.steamId], sanction)
            end
        end
        sanctionsBySteam = nextCache
        for steamId in pairs(jailedBySteam) do
            if not hasActiveJail(steamId) then
                releaseJail(findPlayerBySteamId(steamId))
                jailedBySteam[steamId] = nil
            end
        end
        RC.Debug("Cache de sanctions synchronise (%d).", #data.sanctions)
    end)
    if not launched and not answered then sanctionsInFlight = false end
end

function RC.IsMuted(ply)
    if not IsValid(ply) or ply:IsBot() then return false end
    local sanctions = sanctionsBySteam[ply:SteamID64()]
    if not sanctions then return false end
    for _, sanction in ipairs(sanctions) do
        if sanctionIsActive(sanction) then
            local kind = string.lower(tostring(sanction.type or ""))
            if kind == "mute" or kind == "gag" then
                return true
            end
        end
    end
    return false
end

function RC.EnforceSanctions(ply)
    if not IsValid(ply) or ply:IsBot() then return end
    local steamId = ply:SteamID64()
    local sanctions = sanctionsBySteam[steamId]
    if not sanctions then return end

    for _, sanction in ipairs(sanctions) do
        if sanctionIsActive(sanction) then
            local kind = string.lower(tostring(sanction.type or ""))
            if kind == "ban" or kind == "tempban" or kind == "blacklist" then
                RC.QueueConsole(
                    string.format("Sanction %s appliquee a %s : %s", kind, ply:Nick(), tostring(sanction.reason)),
                    "AGENT"
                )
                ply:Kick("REDCORE — " .. tostring(sanction.reason or "Sanction active"))
                return
            end
        end
    end

    for _, sanction in ipairs(sanctions) do
        if sanctionIsActive(sanction) then
            local kind = string.lower(tostring(sanction.type or ""))
            if kind == "jail" then
                if not jailedBySteam[steamId] then
                    if ply.arrest then
                        local ok, err = pcall(function() ply:arrest() end)
                        if ok then
                            jailedBySteam[steamId] = true
                            RC.QueueConsole(
                                string.format("Jail applique a %s : %s", ply:Nick(), tostring(sanction.reason)),
                                "AGENT"
                            )
                            local expires = sanctionExpiry(sanction)
                            if expires then
                                timer.Simple(math.max(1, expires - os.time()), function()
                                    if IsValid(ply) and not hasActiveJail(steamId) then
                                        releaseJail(ply)
                                        jailedBySteam[steamId] = nil
                                    end
                                end)
                            end
                        else
                            RC.Debug("Jail : arrest() a echoue (%s).", tostring(err))
                        end
                    else
                        RC.Debug("Jail ignore : DarkRP arrest() indisponible.")
                    end
                end
            elseif kind == "warn" then
                ply.RedcoreWarned = ply.RedcoreWarned or {}
                local warnKey = tostring(sanction.id or sanction.createdAt or sanction.reason or "warn")
                if not ply.RedcoreWarned[warnKey] then
                    ply.RedcoreWarned[warnKey] = true
                    local reason = tostring(sanction.reason or "Sanction active")
                    if ply.ChatPrint then
                        ply:ChatPrint("[REDCORE] Avertissement : " .. reason)
                    end
                    RC.QueueConsole(string.format("Warn applique a %s : %s", ply:Nick(), reason), "AGENT")
                end
            end
        end
    end
end

-- -------------------------------------------------------------- commands

local function isValidCommandId(id)
    return isstring(id) and #id >= 1 and #id <= 64 and string.match(id, COMMAND_ID_PATTERN) ~= nil
end

local function queueCommandResult(entry)
    pendingResults[#pendingResults + 1] = entry
    while #pendingResults > MAX_PENDING_RESULTS do
        table.remove(pendingResults, 1)
    end
end

local function pruneCommandCache(now)
    local count = 0
    local oldestId, oldestAt = nil, nil
    for id, cached in pairs(commandCache) do
        if now - cached.at > COMMAND_CACHE_TTL then
            commandCache[id] = nil
        else
            count = count + 1
            if not oldestAt or cached.at < oldestAt then
                oldestAt = cached.at
                oldestId = id
            end
        end
    end
    while count > MAX_COMMAND_CACHE and oldestId do
        commandCache[oldestId] = nil
        count = count - 1
        oldestId, oldestAt = nil, nil
        for id, cached in pairs(commandCache) do
            if not oldestAt or cached.at < oldestAt then
                oldestAt = cached.at
                oldestId = id
            end
        end
    end
end

local function rememberCommand(entry, now)
    pruneCommandCache(now)
    commandCache[entry.commandId] = { entry = entry, at = now }
end

--- Envoie le resultat d'une commande ; en cas d'echec reseau, le resultat est
--- reessaye plus tard sans jamais re-executer la commande.
local function sendCommandResult(entry)
    if entry.sending then return end
    entry.sending = true
    local settled = false
    local function finish(code)
        if settled then return end
        settled = true
        entry.sending = false
        if code and code >= 200 and code < 300 then return end
        entry.attempts = entry.attempts + 1
        if entry.attempts < MAX_RESULT_ATTEMPTS then
            queueCommandResult(entry)
        else
            RC.Debug("Resultat de commande %s abandonne apres %d tentatives.", tostring(entry.commandId), entry.attempts)
        end
    end
    local called, sent = pcall(RC.Post, entry.path, entry.body, finish)
    if not called then
        finish(0)
        return
    end
    if not sent and not settled then finish(0) end
end

local function retryCommandResults(now)
    if #pendingResults == 0 or now - lastResultRetry < RESULT_RETRY_INTERVAL then return end
    lastResultRetry = now
    local batch = {}
    for _ = 1, math.min(#pendingResults, 10) do
        batch[#batch + 1] = table.remove(pendingResults, 1)
    end
    for _, entry in ipairs(batch) do
        sendCommandResult(entry)
    end
end

local function handleCommand(command)
    if not istable(command) or not isValidCommandId(command.id) then
        RC.Debug("Commande ignoree : identifiant invalide.")
        return
    end
    local now = SysTime()
    local cached = commandCache[command.id]
    if cached then
        cached.at = now
        cached.entry.attempts = 0
        sendCommandResult(cached.entry)
        RC.Debug("Commande %s deja traitee : resultat renvoye sans reexecution.", command.id)
        return
    end
    local called, execOk, execResult = pcall(RC.ExecuteCommand, command)
    local ok, result = execOk, execResult
    if not called then
        ok = false
        result = "Erreur interne de l'agent : " .. tostring(execOk)
    end
    local payload = util.TableToJSON({
        status = ok and "DONE" or "FAILED",
        output = string.Left(tostring(result or ""), 3900),
    }, false)
    local entry = {
        commandId = command.id,
        path = "/commands/" .. command.id .. "/result",
        body = payload,
        attempts = 0,
        sending = false,
    }
    rememberCommand(entry, now)
    sendCommandResult(entry)
    RC.Debug("Commande %s -> %s", tostring(command.type), ok and "DONE" or "FAILED")
end

local function pollCommands()
    if commandsInFlight or not RC.IsConfigured() then return end
    commandsInFlight = true
    local answered = false
    local launched = RC.Get("/commands", function(code, body)
        answered = true
        commandsInFlight = false
        if code ~= 200 then return end
        local data = RC.DecodeJson(body or "")
        if not istable(data) or not istable(data.commands) then return end
        local processed = 0
        for _, command in ipairs(data.commands) do
            processed = processed + 1
            if processed > MAX_COMMANDS_PER_POLL then break end
            handleCommand(command)
        end
    end)
    if not launched and not answered then commandsInFlight = false end
end

-- ------------------------------------------------------------------ hooks

hook.Add("PlayerInitialSpawn", "RedcorePlayerConnected", function(ply)
    ply.RedcoreConnectedAt = os.date("!%Y-%m-%dT%H:%M:%SZ")
    ply.RedcoreWarned = {}
    state.playersDirty = true
    timer.Simple(3, function()
        if IsValid(ply) then
            RC.EnforceSanctions(ply)
        end
    end)
end)

hook.Add("PlayerDisconnected", "RedcorePlayerDisconnected", function(ply)
    state.playersDirty = true
    if IsValid(ply) then
        local steamId = ply:SteamID64()
        jailedBySteam[steamId] = nil
        lastMoney[steamId] = nil
    end
end)

hook.Add("OnLuaError", "RedcoreLuaError", function(errorMessage, stack, name)
    if luaErrorInProgress then return end
    local detail = string.Left(tostring(errorMessage), 1800)
    local now = SysTime()
    if detail == lastLuaErrorDetail and now - lastLuaErrorAt < LUA_ERROR_THROTTLE_SEC then return end
    lastLuaErrorDetail = detail
    lastLuaErrorAt = now
    luaErrorInProgress = true
    local ok = pcall(function()
        RC.QueueConsole(string.format("Erreur Lua (%s) : %s", tostring(name or "?"), detail), "SYSTEM")
        RC.SendEvent("LUA_ERROR", "WARNING", detail)
        if stack then
            RC.Debug("Pile Lua : %s", string.Left(tostring(stack), 1200))
        end
    end)
    luaErrorInProgress = false
    if not ok then
        MsgC(RC.Colors.accent, RC.Prefix, RC.Colors.ink, " Erreur dans le gestionnaire d'erreurs Lua REDCORE.\n")
    end
end)

function RC.StartAgent()
    -- Un serveur vide hiberne et gele les timers Lua. L'agent doit continuer
    -- a envoyer ses heartbeats meme sans joueur connecte.
    RunConsoleCommand("sv_hibernate_think", "1")

    local ok, problems, config = RC.ValidateConfig()
    if not ok then
        RC.Log("Agent non configure : %s", table.concat(problems, " | "))
        return
    end

    if RC.ApiUrlNormalized then
        RC.Log("redcore_api_url normalisee en %s (sans slash final ni /api).", config.apiUrl)
    end

    state.online = false
    state.lastHeartbeatOk = 0
    state.lastHttpStatus = 0
    state.lastError = nil
    state.lastHeartbeat = SysTime()
    state.lastPlayers = 0
    state.lastConsole = 0
    state.lastCommands = 0
    state.lastSanctions = 0
    state.lastEconomy = 0
    state.playersDirty = true
    state.bootPending = true
    state.bootDeadline = SysTime() + STARTUP_GRACE_SEC
    state.bootLastProbe = SysTime()
    state.bootProbeInFlight = false
    state.initialSyncPending = true
    commandsInFlight = false
    sanctionsInFlight = false
    consoleInFlight = false
    economyInFlight = false
    lastResultRetry = 0
    for _, cached in pairs(commandCache) do
        if cached.entry then cached.entry.sending = false end
    end
    for _, entry in ipairs(pendingResults) do
        entry.sending = false
    end

    RC.Log("Agent %s demarre (serveur %s).", RC.Version, config.serverId)

    -- Juste apres InitPostEntity, Steam HTTP n'est pas toujours pret : le premier
    -- heartbeat sert de sonde et est retente sans erreur pendant le delai de grace.
    probeAgentHttp()

    timer.Remove("RedcoreAgentTick")
    timer.Create("RedcoreAgentTick", 1, 0, function()
        if not RC.IsConfigured() then return end
        local config = RC.GetConfig()
        local now = SysTime()

        if state.bootPending then
            if state.bootDeadline and now >= state.bootDeadline then
                state.bootPending = false
                state.bootDeadline = nil
                state.bootProbeInFlight = false
                state.lastHeartbeat = 0
                RC.Log("Connexion HTTP indisponible apres %d s : verification de redcore_api_url et de la connectivite.", STARTUP_GRACE_SEC)
            elseif now - state.bootLastProbe >= STARTUP_RETRY_INTERVAL then
                state.bootLastProbe = now
                probeAgentHttp()
            end
            if state.bootPending then return end
        end

        if now - state.lastHeartbeat >= config.heartbeat then
            state.lastHeartbeat = now
            sendHeartbeat()
        end

        if (state.playersDirty and now - state.lastPlayers >= 3) or now - state.lastPlayers >= config.players then
            state.lastPlayers = now
            state.playersDirty = false
            sendPlayers()
        end

        if now - state.lastConsole >= 5 then
            state.lastConsole = now
            RC.FlushConsole()
            RC.FlushDetections()
        end

        if now - state.lastCommands >= 5 then
            state.lastCommands = now
            pollCommands()
            retryCommandResults(now)
        end

        observeEconomy()
        if now - state.lastEconomy >= 10 then
            state.lastEconomy = now
            flushEconomy()
        end

        if now - state.lastSanctions >= 300 then
            state.lastSanctions = now
            RC.RefreshSanctions()
        end
    end)

    if RC.StartScreenAgent then
        RC.StartScreenAgent()
    end
end

local SERVER_CFG_RELOAD_DELAY = 1

--- Re-execute server.cfg (ou servercfgfile) puis demarre l'agent apres un court
--- delai, pour laisser le moteur traiter la commande exec. Le timer nomme
--- remplace un redemarrage deja en attente.
function RC.ReexecServerCfgAndStartAgent(timerName)
    -- Sans ceci, un serveur vide peut hiberner et geler le timer avant StartAgent.
    RunConsoleCommand("sv_hibernate_think", "1")
    local fileName = RC.ExecServerCfg()
    RC.Log("Re-execution de %s avant redemarrage de l'agent.", fileName)
    timer.Create(timerName, SERVER_CFG_RELOAD_DELAY, 1, function()
        RC.StartAgent()
    end)
    return fileName
end

hook.Add("InitPostEntity", "RedcoreAgentBoot", function()
    -- GMod a execute server.cfg avant la creation des ConVars : on demande au
    -- moteur de le re-executer, puis on laisse la commande exec s'executer avant
    -- de valider la configuration et de demarrer l'agent.
    if RC.NeedsServerCfgAutoLoad() then
        RC.Log("ConVars redcore_* non chargees au demarrage.")
        RC.ReexecServerCfgAndStartAgent("RedcoreAgentRestart")
        return
    end
    RC.StartAgent()
end)

hook.Add("ShutDown", "RedcoreAgentShutdown", function()
    RC.SendEvent("OFFLINE", "INFO", "Serveur en cours d'arret.")
end)
