--[[
    REDCORE — cl_screen.lua
    Capture locale de l'ecran uniquement a la demande du serveur (staff autorise).
    La capture est faite dans PostRender (sinon l'image est noire), compressee en
    JPEG puis envoyee au serveur par morceaux pour respecter la limite de 64 Ko
    des messages net. Le joueur voit un bandeau discret pendant l'observation.

    Pour limiter l'impact sur le joueur, la qualite JPEG s'adapte a la resolution,
    au poids de l'image et au temps de capture. Une capture trop lourde est
    immediatement retentee avec une qualite reduite plutot que d'etre perdue.
]]

local CHUNK_SIZE = 24000
local MAX_RAW_BYTES = 580000
local SEND_DELAY = 0.045
local SEND_TIMER = "RedcoreScreenSend"
-- Le serveur envoie un arret explicite ; ce delai ne sert que de secours si
-- le serveur ou l'agent s'interrompt sans message (timeout HTTP max 12 s + backoff).
local NOTICE_FALLBACK_DURATION = 16

local MIN_QUALITY = 24
local QUALITY_STANDARD = 44
local QUALITY_4K = 34
local HEAVY_FRAME_BYTES = 150000
local LIGHT_FRAME_BYTES = 70000
local HEAVY_CAPTURE_MS = 28
local QUALITY_STEP_DOWN = 6
local QUALITY_STEP_UP = 3
local OVERFLOW_QUALITY_PENALTY = 12

local pendingRequest = nil
local sendQueue = nil
local observing = false
local lastObservedAt = 0
local qualityLevel = nil

local function finishSend()
    sendQueue = nil
    if timer.Exists(SEND_TIMER) then
        timer.Remove(SEND_TIMER)
    end
end

local function sendNextChunk()
    if not sendQueue then
        finishSend()
        return
    end
    local entry = sendQueue
    local startPos = (entry.index - 1) * CHUNK_SIZE + 1
    local chunk = string.sub(entry.data, startPos, startPos + CHUNK_SIZE - 1)
    if not isstring(chunk) or #chunk == 0 then
        finishSend()
        return
    end

    net.Start("redcore_screen_res")
    net.WriteString(entry.requestId)
    net.WriteUInt(entry.width, 16)
    net.WriteUInt(entry.height, 16)
    net.WriteUInt(entry.totalSize, 32)
    net.WriteUInt(entry.index, 16)
    net.WriteUInt(entry.totalChunks, 16)
    net.WriteUInt(#chunk, 16)
    net.WriteData(chunk, #chunk)
    net.SendToServer()

    entry.index = entry.index + 1
    if entry.index > entry.totalChunks then
        finishSend()
    end
end

local function qualityCap(width, height)
    if width * height > 2500000 then
        return QUALITY_4K
    end
    return QUALITY_STANDARD
end

local function captureFrame(width, height, quality)
    local startedAt = RealTime()
    local ok, data = pcall(render.Capture, {
        format = "jpeg",
        quality = quality,
        x = 0,
        y = 0,
        w = width,
        h = height,
        alpha = false,
    })
    local elapsedMs = (RealTime() - startedAt) * 1000
    return ok, data, elapsedMs
end

net.Receive("redcore_screen_req", function()
    local requestId = net.ReadString()
    if isstring(requestId) and #requestId > 0 and #requestId <= 96 then
        pendingRequest = requestId
        observing = true
        lastObservedAt = RealTime()
    end
end)

net.Receive("redcore_screen_stop", function()
    observing = false
    pendingRequest = nil
    lastObservedAt = 0
    if sendQueue then
        finishSend()
    end
end)

hook.Add("PostRender", "RedcoreScreenCapture", function()
    if not pendingRequest or sendQueue then return end
    local requestId = pendingRequest
    pendingRequest = nil

    local width, height = ScrW(), ScrH()
    if not isnumber(width) or not isnumber(height) or width <= 0 or height <= 0 then return end

    local cap = qualityCap(width, height)
    if not qualityLevel then
        qualityLevel = cap
    elseif qualityLevel > cap then
        qualityLevel = cap
    elseif qualityLevel < MIN_QUALITY then
        qualityLevel = MIN_QUALITY
    end

    local quality = math.floor(qualityLevel + 0.5)
    local ok, data, elapsedMs = captureFrame(width, height, quality)
    if not ok or not isstring(data) or #data == 0 then return end

    local retried = false
    if #data > MAX_RAW_BYTES then
        if quality <= MIN_QUALITY then return end
        retried = true
        quality = math.max(MIN_QUALITY, quality - OVERFLOW_QUALITY_PENALTY)
        qualityLevel = quality
        ok, data, elapsedMs = captureFrame(width, height, quality)
        if not ok or not isstring(data) or #data == 0 or #data > MAX_RAW_BYTES then return end
    end

    -- Ajuste la qualite de la prochaine image : on baisse si l'image ou la
    -- capture est lourde, on remonte doucement quand tout est leger et rapide.
    if #data > HEAVY_FRAME_BYTES or elapsedMs >= HEAVY_CAPTURE_MS then
        qualityLevel = math.max(MIN_QUALITY, qualityLevel - QUALITY_STEP_DOWN)
    elseif not retried and #data < LIGHT_FRAME_BYTES and elapsedMs < HEAVY_CAPTURE_MS / 2 then
        qualityLevel = math.min(cap, qualityLevel + QUALITY_STEP_UP)
    end

    -- Une capture lente est signalee au serveur : il espace les demandes pour
    -- ne pas saccader le jeu du joueur sur une machine modeste.
    if elapsedMs >= HEAVY_CAPTURE_MS then
        local roundedMs = math.min(60000, math.max(0, math.floor(elapsedMs + 0.5)))
        net.Start("redcore_screen_load")
        net.WriteUInt(roundedMs, 16)
        net.SendToServer()
    end

    sendQueue = {
        requestId = requestId,
        data = data,
        width = width,
        height = height,
        totalSize = #data,
        totalChunks = math.ceil(#data / CHUNK_SIZE),
        index = 1,
    }
    if timer.Exists(SEND_TIMER) then timer.Remove(SEND_TIMER) end
    timer.Create(SEND_TIMER, SEND_DELAY, 0, sendNextChunk)
    sendNextChunk()
end)

hook.Add("HUDPaint", "RedcoreScreenNotice", function()
    if not observing or RealTime() - lastObservedAt > NOTICE_FALLBACK_DURATION then return end
    local label = "Ecran observe par le staff REDCORE"
    surface.SetFont("Trebuchet18")
    local textWidth, textHeight = surface.GetTextSize(label)
    local x = ScrW() - textWidth - 34
    local y = ScrH() - textHeight - 30
    surface.SetDrawColor(12, 14, 20, 190)
    surface.DrawRect(x - 10, y - 6, textWidth + 20, textHeight + 12)
    surface.SetDrawColor(225, 50, 70, 255)
    surface.DrawRect(x - 10, y - 6, 3, textHeight + 12)
    surface.SetTextColor(235, 238, 245, 230)
    surface.SetTextPos(x, y)
    surface.DrawText(label)
end)
