--[[
    REDCORE — sv_screen.lua : observation de l'ecran en jeu (staff, via l'API).

    L'API indique les joueurs dont l'ecran est observe ; le serveur demande une
    capture au client cible, recoit l'image JPEG par morceaux, la re-encode en
    base64 et la pousse vers l'API. Les images ne sont jamais ecrites sur disque.
]]

local RC = REDCORE

util.AddNetworkString("redcore_screen_req")
util.AddNetworkString("redcore_screen_res")

local POLL_INTERVAL = 1.0
local CAPTURE_INTERVAL = 0.85
local PENDING_TIMEOUT = 2.5
local CHUNK_SIZE = 24000
local MAX_RAW_BYTES = 580000
local MAX_CHUNKS = 25
local MAX_POLL_FAILURES = 4
local MAX_WIDTH = 7680
local MAX_HEIGHT = 4320
local MAX_REQUEST_ID_LENGTH = 96

local active = {}
local pending = {}
local pendingBySteam = {}
local lastCapture = {}
local uploading = {}
local notified = {}
local pollInFlight = false
local pollFailures = 0
local lastPoll = 0
local nextRequest = 0
local started = false

local function findPlayer(steamId)
    if not isstring(steamId) then return nil end
    for _, ply in ipairs(player.GetAll()) do
        if IsValid(ply) and not ply:IsBot() and ply:SteamID64() == steamId then
            return ply
        end
    end
    return nil
end

local function clearPendingForSteam(steamId)
    local requestId = pendingBySteam[steamId]
    if requestId then
        pending[requestId] = nil
        pendingBySteam[steamId] = nil
    end
end

local function notifyTarget(target, steamId)
    if not IsValid(target) or not isstring(steamId) or notified[steamId] then return end
    notified[steamId] = true
    target:ChatPrint("[REDCORE] Un membre du staff observe votre ecran en jeu.")
    if RC.QueueConsole then
        RC.QueueConsole(
            string.format("Observation de l'ecran de %s demandee depuis le site.", target:Nick()),
            "AGENT"
        )
    end
end

local function setTargets(list)
    local nextActive = {}
    if istable(list) then
        for _, steamId in ipairs(list) do
            if isstring(steamId) and #steamId == 17 and string.match(steamId, "^%d+$") then
                nextActive[steamId] = true
            end
        end
    end

    for steamId in pairs(active) do
        if not nextActive[steamId] then
            clearPendingForSteam(steamId)
            lastCapture[steamId] = nil
            notified[steamId] = nil
        end
    end

    for steamId in pairs(nextActive) do
        local target = findPlayer(steamId)
        if target then notifyTarget(target, steamId) end
    end

    active = nextActive
end

local function pollRequests()
    if pollInFlight or not RC.IsConfigured() then return end
    local now = SysTime()
    if now - lastPoll < POLL_INTERVAL then return end
    lastPoll = now
    pollInFlight = true

    local answered = false
    local launched = RC.Get("/screen-requests", function(code, body)
        answered = true
        pollInFlight = false
        if code and code >= 200 and code < 300 then
            pollFailures = 0
            local parsed = RC.DecodeJson(tostring(body or ""))
            if istable(parsed) and istable(parsed.requests) then
                setTargets(parsed.requests)
            end
        else
            pollFailures = pollFailures + 1
            if pollFailures >= MAX_POLL_FAILURES then setTargets({}) end
        end
    end, true)

    if not launched and not answered then
        pollInFlight = false
        pollFailures = pollFailures + 1
        if pollFailures >= MAX_POLL_FAILURES then setTargets({}) end
    end
end

local function uploadFrame(steamId, raw, width, height)
    if uploading[steamId] then return end
    uploading[steamId] = true

    local encoded, base64 = pcall(util.Base64Encode, raw, true)
    if not encoded or not isstring(base64) or #base64 == 0 or #base64 > 800000 then
        uploading[steamId] = false
        return
    end

    local built, payload = pcall(function()
        return util.TableToJSON({
            steamId = steamId,
            image = base64,
            mimeType = "image/jpeg",
            width = width,
            height = height,
        }, false)
    end)
    if not built or payload == nil then
        uploading[steamId] = false
        return
    end

    local called, sent = pcall(RC.Post, "/screens", payload, function()
        uploading[steamId] = false
    end, true)
    if not called then
        uploading[steamId] = false
        if RC.Debug then RC.Debug("Envoi image impossible : %s", tostring(sent)) end
        return
    end
    if not sent then
        uploading[steamId] = false
    end
end

local function sendCaptureRequest(target, steamId)
    if pendingBySteam[steamId] then return end
    nextRequest = nextRequest + 1
    local requestId = string.format("%s-%d-%d", steamId, math.floor(SysTime() * 1000), nextRequest)
    pending[requestId] = {
        steamId = steamId,
        startedAt = SysTime(),
        chunks = {},
        count = 0,
        totalChunks = 0,
        totalSize = 0,
        bytes = 0,
        width = 0,
        height = 0,
    }
    pendingBySteam[steamId] = requestId
    lastCapture[steamId] = SysTime()

    net.Start("redcore_screen_req")
    net.WriteString(requestId)
    net.Send(target)
end

local function tick()
    if not started then return end
    if not RC.IsConfigured() then
        if next(active) then setTargets({}) end
        return
    end

    pollRequests()

    local now = SysTime()
    for requestId, entry in pairs(pending) do
        if now - entry.startedAt >= PENDING_TIMEOUT then
            pending[requestId] = nil
            if pendingBySteam[entry.steamId] == requestId then
                pendingBySteam[entry.steamId] = nil
            end
        end
    end

    for steamId in pairs(active) do
        local target = findPlayer(steamId)
        if target and not notified[steamId] then
            notifyTarget(target, steamId)
        end
        if
            target
            and not uploading[steamId]
            and not pendingBySteam[steamId]
            and now - (lastCapture[steamId] or 0) >= CAPTURE_INTERVAL
        then
            sendCaptureRequest(target, steamId)
        end
    end
end

local function abortPending(entry, requestId)
    pending[requestId] = nil
    if entry and pendingBySteam[entry.steamId] == requestId then
        pendingBySteam[entry.steamId] = nil
    end
end

net.Receive("redcore_screen_res", function(_, ply)
    if not IsValid(ply) then return end

    -- Message client non fiable : toutes les tailles sont validees et toute
    -- erreur de lecture est absorbe pour ne pas laisser remonter un Lua error.
    local handled, handlerError = pcall(function()
        local requestId = net.ReadString()
        if not isstring(requestId) or #requestId < 1 or #requestId > MAX_REQUEST_ID_LENGTH then return end
        local width = net.ReadUInt(16)
        local height = net.ReadUInt(16)
        local totalSize = net.ReadUInt(32)
        local index = net.ReadUInt(16)
        local totalChunks = net.ReadUInt(16)
        local chunkLength = net.ReadUInt(16)
        if chunkLength < 1 or chunkLength > CHUNK_SIZE then return end
        local chunk = net.ReadData(chunkLength)
        if not isstring(chunk) or #chunk ~= chunkLength then return end

        local entry = pending[requestId]
        if not entry then return end
        if ply:SteamID64() ~= entry.steamId then return end
        if not active[entry.steamId] then
            abortPending(entry, requestId)
            return
        end
        if totalChunks < 1 or totalChunks > MAX_CHUNKS then return end
        if totalSize < 1 or totalSize > MAX_RAW_BYTES then return end
        if index < 1 or index > totalChunks then return end
        if width < 1 or width > MAX_WIDTH or height < 1 or height > MAX_HEIGHT then return end

        if not entry.headerSet then
            entry.headerSet = true
            entry.totalChunks = totalChunks
            entry.totalSize = totalSize
            entry.width = width
            entry.height = height
        elseif entry.totalChunks ~= totalChunks or entry.totalSize ~= totalSize then
            abortPending(entry, requestId)
            return
        end

        if not entry.chunks[index] then
            entry.bytes = (entry.bytes or 0) + #chunk
            if entry.bytes > entry.totalSize then
                abortPending(entry, requestId)
                return
            end
            entry.chunks[index] = chunk
            entry.count = entry.count + 1
        end
        if entry.count < entry.totalChunks then return end

        abortPending(entry, requestId)
        local parts = {}
        local received = 0
        for chunkIndex = 1, entry.totalChunks do
            local part = entry.chunks[chunkIndex]
            if not part then return end
            parts[chunkIndex] = part
            received = received + #part
        end
        if received ~= entry.totalSize then return end

        local raw = table.concat(parts)
        -- Signature JPEG (FF D8 FF) : refuse tout autre contenu.
        if string.sub(raw, 1, 3) ~= "\255\216\255" then return end
        uploadFrame(entry.steamId, raw, entry.width, entry.height)
    end)
    if not handled and RC.Debug then
        RC.Debug("Message ecran malforme ignore : %s", tostring(handlerError))
    end
end)

-- Un joueur qui se reconnecte pendant une observation doit etre prevenu a nouveau.
hook.Add("PlayerDisconnected", "RedcoreScreenDisconnect", function(ply)
    if not IsValid(ply) then return end
    local steamId = ply:SteamID64()
    if not isstring(steamId) then return end
    clearPendingForSteam(steamId)
    active[steamId] = nil
    lastCapture[steamId] = nil
    notified[steamId] = nil
end)

--- Demarre (ou redemarre) la boucle d'observation. Appelee par StartAgent.
function RC.StartScreenAgent()
    started = true
    active = {}
    pending = {}
    pendingBySteam = {}
    lastCapture = {}
    uploading = {}
    notified = {}
    pollInFlight = false
    pollFailures = 0
    lastPoll = 0
    timer.Remove("RedcoreScreenTick")
    timer.Create("RedcoreScreenTick", 0.25, 0, tick)
end
