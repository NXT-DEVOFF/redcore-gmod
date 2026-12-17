-- Tests de non-regression du protocole serveur d'observation d'ecran (sv_screen.lua).
-- Execute avec le VM Lua du depot : npm run test:addon.

SERVER = true

local STEAM_ID = "76561198000000001"
local OTHER_STEAM_ID = "76561198000000002"
local now = 100

local timers = {}
local receives = {}
local networkStrings = {}
local sentNet = {}
local currentNet = nil
local readQueue = {}
local getCalls = {}
local postCalls = {}
local base64Calls = {}
local logs = {}
local jsonMap = {}
local base64Result = nil
local base64Throws = false
local readThrows = false
local postThrows = false
local postLaunch = true
local hooks = {}

hook = {
    Add = function(event, name, fn)
        hooks[event] = hooks[event] or {}
        hooks[event][name] = fn
    end,
}

local target = { valid = true, name = "Joueur Test", steamId = STEAM_ID, chats = {} }
function target:IsBot() return false end
function target:SteamID64() return self.steamId end
function target:Nick() return self.name end
function target:ChatPrint(message) self.chats[#self.chats + 1] = message end

local intruder = { valid = true, name = "Intrus", steamId = OTHER_STEAM_ID, chats = {} }
function intruder:IsBot() return false end
function intruder:SteamID64() return self.steamId end
function intruder:Nick() return self.name end
function intruder:ChatPrint(message) self.chats[#self.chats + 1] = message end

local players = { target, intruder }
function IsValid(ply) return ply ~= nil and ply.valid ~= false end
player = { GetAll = function() return players end }
function SysTime() return now end
function isstring(value) return type(value) == "string" end
function istable(value) return type(value) == "table" end

util = {
    AddNetworkString = function(name) networkStrings[name] = true end,
    JSONToTable = function(raw) return jsonMap[raw] or {} end,
    TableToJSON = function(value) return value end,
    Base64Encode = function(raw, inline)
        base64Calls[#base64Calls + 1] = { raw = raw, inline = inline }
        if base64Throws then error("encodage base64 indisponible") end
        if base64Result ~= nil then return base64Result end
        return "QUJDREVGR0g="
    end,
}

net = {
    Start = function(name)
        currentNet = { name = name, values = {}, data = {} }
    end,
    WriteString = function(value)
        currentNet.values[#currentNet.values + 1] = { kind = "string", value = value }
    end,
    WriteUInt = function(value)
        currentNet.values[#currentNet.values + 1] = { kind = "uint", value = value }
    end,
    WriteData = function(value, length)
        currentNet.data[#currentNet.data + 1] = { value = string.sub(value, 1, length), length = length }
    end,
    Send = function(ply)
        sentNet[#sentNet + 1] = { target = "server", ply = ply, message = currentNet }
    end,
    SendToServer = function()
        error("SendToServer ne doit pas etre appele cote serveur")
    end,
    Receive = function(name, fn) receives[name] = fn end,
    ReadString = function()
        if readThrows then error("lecture net invalide") end
        return table.remove(readQueue, 1)
    end,
    ReadUInt = function() return table.remove(readQueue, 1) end,
    ReadData = function() return table.remove(readQueue, 1) end,
}

timer = {
    Create = function(name, delay, repetitions, fn)
        timers[name] = { delay = delay, repetitions = repetitions, fn = fn }
    end,
    Remove = function(name) timers[name] = nil end,
    Exists = function(name) return timers[name] ~= nil end,
}

REDCORE = {
    Prefix = "[REDCORE]",
    DecodeJson = function(raw) return jsonMap[raw] or {} end,
    IsConfigured = function() return true end,
    QueueConsole = function(message) logs[#logs + 1] = message end,
    Get = function(path, callback, silent)
        getCalls[#getCalls + 1] = { path = path, callback = callback, silent = silent }
        return true
    end,
    Post = function(path, body, callback, silent)
        postCalls[#postCalls + 1] = { path = path, body = body, callback = callback, silent = silent }
        if postThrows then error("envoi image en erreur") end
        return postLaunch
    end,
}

dofile("addon/redcore/lua/redcore/sv_screen.lua")

assert(networkStrings["redcore_screen_req"], "reseau redcore_screen_req enregistre")
assert(networkStrings["redcore_screen_res"], "reseau redcore_screen_res enregistre")
assert(networkStrings["redcore_screen_load"], "reseau redcore_screen_load enregistre")
assert(networkStrings["redcore_screen_stop"], "reseau redcore_screen_stop enregistre")
assert(receives["redcore_screen_res"] ~= nil, "reception redcore_screen_res enregistree")
assert(receives["redcore_screen_load"] ~= nil, "reception redcore_screen_load enregistree")

local function reset(nowStart)
    now = nowStart or 100
    sentNet = {}
    currentNet = nil
    readQueue = {}
    getCalls = {}
    postCalls = {}
    base64Calls = {}
    logs = {}
    jsonMap = {}
    base64Result = nil
    base64Throws = false
    readThrows = false
    postThrows = false
    postLaunch = true
    target.chats = {}
    target.valid = true
    timers = {}
    REDCORE.StartScreenAgent()
end

local function tick()
    assert(timers["RedcoreScreenTick"] ~= nil, "boucle RedcoreScreenTick absente")
    timers["RedcoreScreenTick"].fn()
end

local function observe(nowStart)
    reset(nowStart or 100)
    tick()
    assert(#getCalls == 1, "interrogation /screen-requests attendue")
    jsonMap["OBSERVED"] = { requests = { STEAM_ID } }
    getCalls[1].callback(200, "OBSERVED")
    tick()
    assert(#sentNet == 1, "demande de capture attendue apres observation")
    local message = sentNet[1].message
    assert(message.name == "redcore_screen_req", "message redcore_screen_req attendu")
    assert(sentNet[1].ply == target, "demande envoyee au joueur cible")
    local requestId = message.values[1].value
    assert(isstring(requestId) and #requestId > 0, "identifiant de demande present")
    assert(string.match(requestId, "^" .. STEAM_ID .. "%-%d+%-%d+$") ~= nil, "format de l'identifiant")
    return requestId
end

local function deliver(ply, requestId, width, height, totalSize, index, totalChunks, chunk, declaredLength)
    readQueue = { requestId, width, height, totalSize, index, totalChunks, declaredLength or #chunk, chunk }
    receives["redcore_screen_res"](nil, ply)
end

local function assertNoUpload(label)
    assert(#base64Calls == 0, label .. " : aucun encodage attendu")
    assert(#postCalls == 0, label .. " : aucun envoi attendu")
end

local function jpegPayload(length, fill)
    assert(length >= 3, "charge JPEG de test trop courte")
    return "\255\216\255" .. string.rep(fill or "A", length - 3)
end

-- 1. Demarrage : interrogation silencieuse, puis notification et demande ciblee.
reset(100)
assert(timers["RedcoreScreenTick"] ~= nil, "timer cree au demarrage")
assert(
    timers["RedcoreScreenTick"].delay == 0.25 and timers["RedcoreScreenTick"].repetitions == 0,
    "timer 0.25 s repetitif"
)
tick()
assert(
    #getCalls == 1 and getCalls[1].path == "/screen-requests" and getCalls[1].silent == true,
    "interrogation silencieuse /screen-requests"
)
assert(#sentNet == 0, "aucune capture avant les demandes")
assert(#target.chats == 0 and #logs == 0, "aucune notification avant les demandes")

jsonMap["INVALID"] = { requests = { "123", "7656119800000000x", 42 } }
getCalls[1].callback(200, "INVALID")
tick()
assert(#sentNet == 0 and #target.chats == 0, "identifiants invalides ignores")

now = now + 1.1
tick()
assert(#getCalls == 2 and getCalls[2].silent == true, "nouvelle interrogation apres 1 s")
jsonMap["OBSERVED"] = { requests = { STEAM_ID } }
getCalls[2].callback(200, "OBSERVED")
assert(
    #target.chats == 1 and string.find(target.chats[1], "observe votre ecran", 1, true) ~= nil,
    "le joueur est prevenu en jeu"
)
assert(#logs == 1, "observation journalisee dans la console agent")
tick()
assert(#sentNet == 1, "demande de capture envoyee au joueur")
assert(
    sentNet[1].message.name == "redcore_screen_req" and sentNet[1].ply == target,
    "message et destinataire corrects"
)
local requestId = sentNet[1].message.values[1].value
assert(
    isstring(requestId) and string.match(requestId, "^" .. STEAM_ID .. "%-%d+%-%d+$") ~= nil,
    "identifiant de demande present"
)

tick()
assert(#target.chats == 1 and #logs == 1 and #sentNet == 1, "aucune duplication pendant l'attente")

now = now + 2.6
tick()
assert(#getCalls == 3, "nouvelle interrogation apres expiration")
assert(#sentNet == 2, "nouvelle demande apres expiration")
assert(sentNet[2].message.values[1].value ~= requestId, "nouvel identifiant apres expiration")

jsonMap["EMPTY"] = { requests = {} }
getCalls[3].callback(200, "EMPTY")
assert(
    #sentNet == 3
        and sentNet[3].message.name == "redcore_screen_stop"
        and sentNet[3].ply == target,
    "arret de l'observation notifie au joueur"
)
now = now + 1.2
tick()
assert(#sentNet == 3, "aucune capture apres arret de l'observation")

-- 2. Reponse multi-morceaux, desordre, doublon, upload et blocage pendant l'envoi.
local multiRequestId = observe(100)
local raw = "\255\216\255" .. string.rep("A", 97)
local chunk1 = string.sub(raw, 1, 40)
local chunk2 = string.sub(raw, 41, 80)
local chunk3 = string.sub(raw, 81, 100)
deliver(target, multiRequestId, 1920, 1080, #raw, 3, 3, chunk3)
assertNoUpload("morceau 3 seul")
deliver(target, multiRequestId, 1920, 1080, #raw, 3, 3, chunk3)
assertNoUpload("doublon de morceau")
deliver(target, multiRequestId, 1920, 1080, #raw, 1, 3, chunk1)
assertNoUpload("deux morceaux sur trois")
deliver(target, multiRequestId, 1920, 1080, #raw, 2, 3, chunk2)
assert(
    #base64Calls == 1 and base64Calls[1].raw == raw and base64Calls[1].inline == true,
    "image reassemblee et encodee en base64 inline"
)
assert(#postCalls == 1, "image envoyee a l'API")
assert(postCalls[1].path == "/screens" and postCalls[1].silent == true, "envoi silencieux /screens")
assert(postCalls[1].body.steamId == STEAM_ID, "steamId transmis")
assert(postCalls[1].body.mimeType == "image/jpeg", "type image transmis")
assert(postCalls[1].body.width == 1920 and postCalls[1].body.height == 1080, "dimensions transmises")
assert(postCalls[1].body.image == "QUJDREVGR0g=", "base64 transmis")

now = now + 1.0
tick()
assert(#sentNet == 1, "aucune nouvelle capture pendant l'upload")
postCalls[1].callback(200, '{"ok":true}')
tick()
assert(#sentNet == 1, "delai adapte apres un envoi lent")
now = now + 0.75
tick()
assert(#sentNet == 2, "nouvelle capture apres fin de l'upload et delai adapte")

-- 3. Rejets du protocole : chaque charge est valide par ailleurs pour cibler le controle teste.
local function rejected(label, fn)
    local req = observe(100)
    fn(req)
    assert(#base64Calls == 0, label .. " : aucun encodage")
    assert(#postCalls == 0, label .. " : aucun envoi")
end

local valid100 = jpegPayload(100, "J")

rejected("mauvais expediteur", function(req)
    deliver(intruder, req, 1920, 1080, #valid100, 1, 1, valid100)
end)
rejected("signature non JPEG", function(req)
    local notJpeg = "NOTJPEG" .. string.rep("A", 93)
    deliver(target, req, 1920, 1080, #notJpeg, 1, 1, notJpeg)
end)
rejected("morceau trop grand", function(req)
    local bigChunk = jpegPayload(24001, "A")
    deliver(target, req, 1920, 1080, #bigChunk, 1, 1, bigChunk, #bigChunk)
end)
rejected("morceau vide", function(req)
    deliver(target, req, 1920, 1080, #valid100, 1, 2, "", 0)
    deliver(target, req, 1920, 1080, #valid100, 2, 2, valid100)
end)
rejected("trop de morceaux", function(req)
    local total = 104
    for index = 1, 26 do
        local chunk = (index == 1) and jpegPayload(4, "K") or "KKKK"
        deliver(target, req, 1920, 1080, total, index, 26, chunk)
    end
end)
rejected("taille totale trop grande", function(req)
    local total = 580001
    local bigRaw = jpegPayload(total, "L")
    local offset = 0
    for index = 1, 25 do
        local size = (index == 25) and (total - offset) or 24000
        local chunk = string.sub(bigRaw, offset + 1, offset + size)
        offset = offset + size
        deliver(target, req, 1920, 1080, total, index, 25, chunk)
    end
end)
rejected("en-tetes incoherents", function(req)
    deliver(target, req, 1920, 1080, #valid100, 1, 2, string.sub(valid100, 1, 50))
    deliver(target, req, 1920, 1080, #valid100, 2, 3, string.sub(valid100, 51, 100))
end)
rejected("taille annoncee incoherente", function(req)
    local raw60 = jpegPayload(60, "N")
    deliver(target, req, 1920, 1080, 100, 1, 2, string.sub(raw60, 1, 30))
    deliver(target, req, 1920, 1080, 100, 2, 2, string.sub(raw60, 31, 60))
end)
rejected("identifiant trop long", function(req)
    deliver(target, string.rep("x", 97), 1920, 1080, #valid100, 1, 1, valid100)
end)
rejected("lecture net en erreur", function(req)
    readThrows = true
    deliver(target, req, 1920, 1080, #valid100, 1, 1, valid100)
    readThrows = false
end)

-- Un morceau absent ou tronque est ignore sans detruire la demande en cours.
local nilChunkRequestId = observe(100)
readQueue = { nilChunkRequestId, 1920, 1080, #valid100, 1, 1, #valid100 }
receives["redcore_screen_res"](nil, target)
readThrows = false
assertNoUpload("morceau absent")
deliver(target, nilChunkRequestId, 1920, 1080, #valid100, 1, 1, valid100, #valid100 + 20)
assertNoUpload("longueur annoncee differente du morceau")
deliver(target, nilChunkRequestId, 1920, 1080, #valid100, 1, 1, valid100)
assert(#base64Calls == 1 and #postCalls == 1, "demande conservee apres morceau invalide")

-- Des dimensions hors bornes sont refusees sans detruire la demande.
local dimsRequestId = observe(100)
deliver(target, dimsRequestId, 0, 1080, #valid100, 1, 1, valid100)
deliver(target, dimsRequestId, 1920, 5000, #valid100, 1, 1, valid100)
assertNoUpload("dimensions hors limites")
deliver(target, dimsRequestId, 1920, 1080, #valid100, 1, 1, valid100)
assert(#base64Calls == 1 and #postCalls == 1, "demande conservee apres dimensions invalides")

-- Une somme de morceaux superieure a la taille annoncee annule la demande.
local overflowRequestId = observe(100)
local chunk40 = jpegPayload(40, "O")
deliver(target, overflowRequestId, 1920, 1080, 100, 1, 3, chunk40)
deliver(target, overflowRequestId, 1920, 1080, 100, 2, 3, chunk40)
deliver(target, overflowRequestId, 1920, 1080, 100, 3, 3, chunk40)
assertNoUpload("somme des morceaux superieure a la taille annoncee")
deliver(target, overflowRequestId, 1920, 1080, 100, 1, 1, jpegPayload(100, "O"))
assertNoUpload("demande annulee apres depassement de taille")

-- Un index hors limites est ignore sans detruire la demande en cours.
local indexRequestId = observe(100)
deliver(target, indexRequestId, 1920, 1080, #valid100, 2, 1, valid100)
assertNoUpload("index hors limites")
deliver(target, indexRequestId, 1920, 1080, #valid100, 1, 1, valid100)
assert(
    #base64Calls == 1 and base64Calls[1].raw == valid100 and #postCalls == 1,
    "index invalide ne detruit pas la demande en cours"
)

-- 4. Bornes acceptees, refus base64 et echec de lancement de l'upload.
local maxRequestId = observe(100)
local maxTotal = 580000
local maxRaw = jpegPayload(maxTotal, "M")
local offset = 0
for index = 1, 25 do
    local size = (index == 25) and (maxTotal - offset) or 24000
    local chunk = string.sub(maxRaw, offset + 1, offset + size)
    offset = offset + size
    deliver(target, maxRequestId, 1920, 1080, maxTotal, index, 25, chunk)
end
assert(offset == maxTotal, "borne maximale correctement decoupee")
assert(#base64Calls == 1 and base64Calls[1].raw == maxRaw, "image de 580000 octets acceptee")
assert(#postCalls == 1, "image de 580000 octets envoyee")

local base64RequestId = observe(100)
base64Result = string.rep("A", 800001)
deliver(target, base64RequestId, 1920, 1080, #valid100, 1, 1, valid100)
base64Result = nil
assert(#base64Calls == 1 and #postCalls == 0, "base64 trop grand refuse")
now = now + 0.9
tick()
assert(#sentNet == 2, "capture suivante possible apres refus base64")

local failedPostRequestId = observe(100)
postLaunch = false
deliver(target, failedPostRequestId, 1920, 1080, #valid100, 1, 1, valid100)
assert(#base64Calls == 1 and #postCalls == 1, "tentative d'envoi")
now = now + 0.9
tick()
assert(#sentNet == 2, "capture relancee apres echec de lancement de l'upload")

local base64ErrorRequestId = observe(100)
base64Throws = true
deliver(target, base64ErrorRequestId, 1920, 1080, #valid100, 1, 1, valid100)
base64Throws = false
assert(#base64Calls == 1 and #postCalls == 0, "erreur base64 absorbee")
now = now + 0.9
tick()
assert(#sentNet == 2, "capture relancee apres erreur base64")

local postThrowRequestId = observe(100)
postThrows = true
deliver(target, postThrowRequestId, 1920, 1080, #valid100, 1, 1, valid100)
postThrows = false
assert(#base64Calls == 1 and #postCalls == 1, "tentative d'envoi en erreur")
now = now + 0.9
tick()
assert(#sentNet == 2, "capture relancee apres erreur de RC.Post")

-- 4 bis. Deconnexion : demande annulee, reobservation notifiee a nouveau.
local disconnectRequestId = observe(100)
assert(#target.chats == 1 and #logs == 1, "notification initiale")
hooks.PlayerDisconnected.RedcoreScreenDisconnect(target)
deliver(target, disconnectRequestId, 1920, 1080, #valid100, 1, 1, valid100)
assertNoUpload("demande annulee a la deconnexion")
now = now + 1.1
tick()
assert(#getCalls == 2, "interrogation apres reconnexion")
getCalls[2].callback(200, "OBSERVED")
assert(#target.chats == 2, "le joueur reconnecte est prevenu a nouveau")
assert(#logs == 2, "nouvelle observation journalisee")
tick()
assert(#sentNet == 2, "capture relancee apres reconnexion")

-- 5. Echecs repetes de l'interrogation : l'observation survit a 3 echecs, s'arrete au 4e, puis reprend.
reset(100)
tick()
jsonMap["OBSERVED"] = { requests = { STEAM_ID } }
getCalls[1].callback(200, "OBSERVED")
tick()
assert(#sentNet == 1, "capture initiale")
for i = 1, 4 do
    now = now + 1.1
    tick()
    local call = getCalls[#getCalls]
    assert(call and call.path == "/screen-requests", "interrogation " .. i .. " attendue")
    call.callback(503, "unavailable")
    if i == 3 then
        assert(#sentNet == 2, "l'observation survit aux 3 premiers echecs")
        assert(#target.chats == 1, "aucun nouvel avertissement avant le 4e echec")
    end
end
local sentAfterFailures = #sentNet
now = now + 1.1
tick()
assert(#sentNet == sentAfterFailures, "aucune capture apres 4 echecs")
local resumeCall = getCalls[#getCalls]
assert(resumeCall and resumeCall.path == "/screen-requests", "interrogation de reprise")
resumeCall.callback(200, "OBSERVED")
assert(#target.chats == 2, "le joueur est de nouveau averti a la reprise")
tick()
assert(#sentNet == sentAfterFailures + 1, "capture relancee apres reprise")

-- 6. Cadence adaptative : un envoi lent espace les captures, un envoi rapide revient vers 0,5 s.
local slowRequestId = observe(100)
local validSlow = jpegPayload(100, "S")
deliver(target, slowRequestId, 1920, 1080, #validSlow, 1, 1, validSlow)
now = 100.9
postCalls[1].callback(200, '{"ok":true}')
tick()
assert(#sentNet == 1, "aucune capture immediate apres un envoi lent")
now = 101.3
tick()
assert(#sentNet == 1, "delai de refroidissement respecte")
now = 101.7
tick()
assert(#sentNet == 2, "capture suivante apres le delai adapte")

-- Envoi rapide (0,2 s) : le delai diminue progressivement sans repasser sous 0,5 s.
deliver(target, sentNet[2].message.values[1].value, 1920, 1080, #validSlow, 1, 1, validSlow)
now = 101.9
postCalls[2].callback(200, '{"ok":true}')
tick()
assert(#sentNet == 2, "capture suivante pas encore autorisee")
now = 102.3
tick()
assert(#sentNet == 3, "capture suivante apres un envoi rapide")

-- 7. Un echec HTTP augmente le delai et repart de la fin de la tentative.
local failRequestId = observe(100)
deliver(target, failRequestId, 1920, 1080, #valid100, 1, 1, valid100)
postCalls[1].callback(500, 'erreur')
tick()
assert(#sentNet == 1, "aucune capture immediate apres un echec HTTP")
now = now + 0.6
tick()
assert(#sentNet == 1, "delai augmente apres un echec HTTP")
now = now + 0.15
tick()
assert(#sentNet == 2, "capture relancee apres le delai d'echec")

-- 8. Signal de charge client : une capture lente espace les captures et bloque la reprise rapide.
local loadRequestId = observe(100)
readQueue = { 40 }
receives["redcore_screen_load"](nil, target)
local validLoad = jpegPayload(100, "T")
deliver(target, loadRequestId, 1920, 1080, #validLoad, 1, 1, validLoad)
postCalls[1].callback(200, '{"ok":true}')
tick()
assert(#sentNet == 1, "aucune capture immediate apres une capture lente")
now = 100.6
tick()
assert(#sentNet == 1, "delai adapte a la charge client respecte")
now = 100.8
tick()
assert(#sentNet == 2, "capture suivante apres une capture lente")

-- Un signal d'un joueur non observe ou sous le seuil est ignore.
readQueue = { 40 }
receives["redcore_screen_load"](nil, intruder)
readQueue = { 5 }
receives["redcore_screen_load"](nil, target)
assert(#sentNet == 2, "signaux de charge ignores sans effet")

print("SV_SCREEN_TESTS_OK")
