--[[
    REDCORE — cl_screen.lua
    Capture locale de l'ecran uniquement a la demande du serveur (staff autorise).
    La capture est faite dans PostRender (sinon l'image est noire), compressee en
    JPEG puis envoyee au serveur par morceaux pour respecter la limite de 64 Ko
    des messages net. Le joueur voit un bandeau discret pendant l'observation.
]]

local CHUNK_SIZE = 24000
local MAX_RAW_BYTES = 580000
local SEND_DELAY = 0.045
local SEND_TIMER = "RedcoreScreenSend"
local NOTICE_DURATION = 4

local pendingRequest = nil
local sendQueue = nil
local lastObservedAt = 0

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

net.Receive("redcore_screen_req", function()
    local requestId = net.ReadString()
    if isstring(requestId) and #requestId > 0 and #requestId <= 96 then
        pendingRequest = requestId
        lastObservedAt = RealTime()
    end
end)

hook.Add("PostRender", "RedcoreScreenCapture", function()
    if not pendingRequest or sendQueue then return end
    local requestId = pendingRequest
    pendingRequest = nil

    local width, height = ScrW(), ScrH()
    if not isnumber(width) or not isnumber(height) or width <= 0 or height <= 0 then return end
    -- Un ecran 4K compresse plus lourd : on baisse la qualite pour rester sous
    -- la limite de taille et limiter la bande passante.
    local quality = (width * height > 2500000) and 38 or 50
    local ok, data = pcall(render.Capture, {
        format = "jpeg",
        quality = quality,
        x = 0,
        y = 0,
        w = width,
        h = height,
        alpha = false,
    })
    if not ok or not isstring(data) or #data == 0 or #data > MAX_RAW_BYTES then
        return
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
    if RealTime() - lastObservedAt > NOTICE_DURATION then return end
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
