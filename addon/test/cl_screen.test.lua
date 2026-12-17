-- Tests de non-regression du protocole client d'observation d'ecran (cl_screen.lua).
-- Execute avec le VM Lua du depot : npm run test:addon.

local nowReal = 200
local timers = {}
local hooks = {}
local receives = {}
local sent = {}
local currentNet = nil
local readQueue = {}
local surfaces = { rects = {}, texts = {} }
local captureCalls = {}
local captureImpl = nil
local screenWidth, screenHeight = 1920, 1080

function isstring(value) return type(value) == "string" end
function isnumber(value) return type(value) == "number" end
function RealTime() return nowReal end
function ScrW() return screenWidth end
function ScrH() return screenHeight end

net = {
    Receive = function(name, fn) receives[name] = fn end,
    Start = function(name)
        currentNet = { name = name, values = {}, data = {} }
    end,
    WriteString = function(value)
        currentNet.values[#currentNet.values + 1] = { kind = "string", value = value }
    end,
    WriteUInt = function(value, bits)
        -- Reproduit la troncature des entiers reseau GMod.
        local stored = value
        if bits == 16 then
            stored = value % 65536
        elseif bits == 32 then
            stored = value % 4294967296
        end
        currentNet.values[#currentNet.values + 1] = { kind = "uint", value = stored, bits = bits }
    end,
    WriteData = function(value, length)
        currentNet.data[#currentNet.data + 1] = { value = string.sub(value, 1, length), length = length }
    end,
    SendToServer = function() sent[#sent + 1] = currentNet end,
    ReadString = function() return table.remove(readQueue, 1) end,
}

timer = {
    Create = function(name, delay, repetitions, fn)
        timers[name] = { delay = delay, repetitions = repetitions, fn = fn }
    end,
    Remove = function(name) timers[name] = nil end,
    Exists = function(name) return timers[name] ~= nil end,
}

hook = {
    Add = function(event, name, fn) hooks[event .. ":" .. name] = fn end,
}

surface = {
    SetFont = function() end,
    GetTextSize = function() return 240, 18 end,
    SetDrawColor = function() end,
    DrawRect = function(x, y, w, h)
        surfaces.rects[#surfaces.rects + 1] = { x = x, y = y, w = w, h = h }
    end,
    SetTextColor = function() end,
    SetTextPos = function() end,
    DrawText = function(text) surfaces.texts[#surfaces.texts + 1] = text end,
}

local jpegData = "\255\216\255" .. string.rep("C", 48002)
render = {
    Capture = function(options)
        captureCalls[#captureCalls + 1] = options
        if captureImpl then return captureImpl(options) end
        return jpegData
    end,
}

dofile("addon/redcore/lua/redcore/cl_screen.lua")

assert(receives["redcore_screen_req"] ~= nil, "reception redcore_screen_req enregistree")
assert(receives["redcore_screen_stop"] ~= nil, "reception redcore_screen_stop enregistree")
assert(hooks["PostRender:RedcoreScreenCapture"] ~= nil, "hook PostRender enregistre")
assert(hooks["HUDPaint:RedcoreScreenNotice"] ~= nil, "hook HUDPaint enregistre")

local function request(id)
    readQueue = { id }
    receives["redcore_screen_req"]()
end

local function postRender()
    hooks["PostRender:RedcoreScreenCapture"]()
end

local function drainSend()
    local guard = 0
    while timers["RedcoreScreenSend"] do
        guard = guard + 1
        assert(guard < 100, "boucle d'envoi bloquee")
        timers["RedcoreScreenSend"].fn()
    end
end

-- 1. Capture dans PostRender et decoupage en morceaux.
assert(#sent == 0, "aucun envoi avant demande")
request("req-1")
assert(#sent == 0, "aucun envoi avant PostRender")
postRender()
assert(#captureCalls == 1, "capture declenchee dans PostRender")
local options = captureCalls[1]
assert(options.format == "jpeg" and options.quality == 44, "JPEG qualite 44 en 1080p")
assert(
    options.x == 0 and options.y == 0 and options.w == 1920 and options.h == 1080 and options.alpha == false,
    "options de capture"
)
assert(#sent == 1, "premier morceau envoye immediatement")
local first = sent[1]
assert(first.name == "redcore_screen_res", "message client attendu")
assert(first.values[1].value == "req-1", "identifiant conserve")
assert(first.values[2].value == 1920 and first.values[3].value == 1080, "dimensions transmises")
assert(first.values[2].bits == 16 and first.values[3].bits == 16, "dimensions sur 16 bits")
assert(first.values[4].value == #jpegData and first.values[4].bits == 32, "taille totale sur 32 bits")
assert(first.values[5].value == 1 and first.values[6].value == 3, "index et total morceaux")
assert(
    first.values[5].bits == 16 and first.values[6].bits == 16 and first.values[7].bits == 16,
    "index, total et longueur sur 16 bits"
)
assert(first.values[7].value == 24000, "taille premier morceau")
assert(
    #first.data[1].value == 24000 and first.data[1].value == string.sub(jpegData, 1, 24000),
    "donnees premier morceau"
)
assert(
    timers["RedcoreScreenSend"] ~= nil and timers["RedcoreScreenSend"].delay == 0.045,
    "timer d'envoi espace cree"
)

request("req-2")
postRender()
assert(#captureCalls == 1 and #sent == 1, "capture suivante bloquee pendant l'envoi")
drainSend()
assert(#sent == 3, "trois morceaux envoyes")
assert(sent[2].values[5].value == 2 and sent[2].values[7].value == 24000, "deuxieme morceau")
assert(sent[3].values[5].value == 3 and sent[3].values[7].value == 5, "dernier morceau de 5 octets")
assert(sent[3].data[1].value == string.sub(jpegData, 48001, 48005), "donnees dernier morceau")
assert(timers["RedcoreScreenSend"] == nil, "timer retire apres dernier morceau")

postRender()
assert(#captureCalls == 2 and #sent == 4, "demande en attente traitee apres le lot")
assert(sent[4].values[1].value == "req-2" and sent[4].values[5].value == 1, "nouveau lot pour la demande en attente")
drainSend()
assert(#sent == 6, "trois morceaux pour la seconde demande")

request("")
postRender()
request(string.rep("x", 97))
postRender()
assert(#captureCalls == 2 and #sent == 6, "identifiants vides ou trop longs ignores")

-- 2. Qualite 4K et refus des captures invalides.
screenWidth, screenHeight = 3840, 2160
local small = "\255\216\255" .. string.rep("D", 600)
captureImpl = function() return small end
local before4k = #sent
request("req-4k")
postRender()
assert(#captureCalls == 3, "capture 4K")
assert(
    captureCalls[3].quality == 34 and captureCalls[3].w == 3840 and captureCalls[3].h == 2160,
    "qualite 34 en 4K"
)
assert(#sent == before4k + 1 and timers["RedcoreScreenSend"] == nil, "unique morceau pour la capture 4K")
local message4k = sent[#sent]
assert(
    message4k.values[1].value == "req-4k"
        and message4k.values[2].value == 3840
        and message4k.values[3].value == 2160,
    "metadonnees 4K"
)
assert(
    message4k.values[4].value == #small and message4k.values[6].value == 1,
    "taille et unique morceau"
)

screenWidth, screenHeight = 1920, 1080
local beforeInvalid = #sent

captureImpl = function() error("capture impossible") end
request("req-error")
postRender()
assert(#sent == beforeInvalid and timers["RedcoreScreenSend"] == nil, "erreur de capture ignoree")

captureImpl = function() return nil end
request("req-nil")
postRender()
assert(#sent == beforeInvalid, "capture nulle ignoree")

captureImpl = function() return "" end
request("req-empty")
postRender()
assert(#sent == beforeInvalid, "capture vide ignoree")

captureImpl = function() return "\255\216\255" .. string.rep("E", 580001) end
request("req-heavy")
postRender()
assert(#sent == beforeInvalid, "capture trop lourde refusee")

captureImpl = nil
request("req-next")
postRender()
assert(
    #sent == beforeInvalid + 1 and sent[#sent].values[1].value == "req-next",
    "capture valide apres refus"
)
drainSend()
assert(#sent == beforeInvalid + 3, "lot complet apres refus")

-- 3. Grande capture : la taille totale depasse 65535 et exige 32 bits.
local bigData = "\255\216\255" .. string.rep("L", 90000)
captureImpl = function() return bigData end
local beforeBig = #sent
request("req-big")
postRender()
local bigMessage = sent[#sent]
assert(#sent == beforeBig + 1, "premier morceau de la grande capture")
assert(bigMessage.values[1].value == "req-big", "identifiant grande capture")
assert(
    bigMessage.values[4].value == #bigData and bigMessage.values[4].bits == 32,
    "taille totale > 65535 sur 32 bits"
)
assert(bigMessage.values[6].value == 4, "quatre morceaux pour la grande capture")
assert(
    bigMessage.values[7].value == 24000 and bigMessage.values[7].bits == 16,
    "longueur de morceau sur 16 bits"
)
drainSend()
assert(#sent == beforeBig + 4, "quatre morceaux envoyes pour la grande capture")
local rebuilt = {}
for index = beforeBig + 1, #sent do
    rebuilt[#rebuilt + 1] = sent[index].data[1].value
end
assert(table.concat(rebuilt) == bigData, "grande capture reassemblee cote client")
captureImpl = nil

-- 3 bis. Qualite adaptative : baisse sur image lourde, remonte sur image legere.
local beforeAdapt = #sent
captureImpl = function() return "\255\216\255" .. string.rep("H", 160000) end
request("req-heavy-adapt")
postRender()
local heavyQuality = captureCalls[#captureCalls].quality
assert(#sent == beforeAdapt + 1, "image lourde envoyee")
drainSend()
captureImpl = function() return small end
request("req-light-adapt")
postRender()
local nextQuality = math.max(24, heavyQuality - 6)
assert(captureCalls[#captureCalls].quality == nextQuality, "qualite reduite apres une image lourde")
drainSend()
request("req-light-boost")
postRender()
assert(
    captureCalls[#captureCalls].quality == math.min(44, nextQuality + 3),
    "qualite remonte apres une image legere"
)
drainSend()

-- 3 ter. Capture trop lourde : une seule nouvelle tentative immediate a qualite reduite.
local retryCalls = 0
captureImpl = function(options)
    retryCalls = retryCalls + 1
    if retryCalls == 1 then
        return "\255\216\255" .. string.rep("X", 580001)
    end
    return small
end
local beforeRetry = #sent
local callsBeforeRetry = #captureCalls
request("req-overflow-retry")
postRender()
assert(#captureCalls == callsBeforeRetry + 2, "capture trop lourde retentee une fois")
assert(
    captureCalls[callsBeforeRetry + 2].quality < captureCalls[callsBeforeRetry + 1].quality,
    "deuxieme tentative a qualite reduite"
)
assert(captureCalls[callsBeforeRetry + 2].quality >= 24, "qualite minimale respectee")
assert(#sent == beforeRetry + 1, "image retentee envoyee")
drainSend()
captureImpl = nil

-- 3 quater. Capture lente : un signal de charge est envoye au serveur.
local beforeSlowCapture = #sent
captureImpl = function()
    nowReal = nowReal + 0.04
    return small
end
request("req-slow-capture")
postRender()
local loadMessages = {}
for index = beforeSlowCapture + 1, #sent do
    if sent[index].name == "redcore_screen_load" then
        loadMessages[#loadMessages + 1] = sent[index]
    end
end
assert(#loadMessages == 1, "signal de charge envoye pour une capture lente")
assert(
    loadMessages[1].values[1].value == 40 and loadMessages[1].values[1].bits == 16,
    "duree de capture transmise sur 16 bits"
)
drainSend()
captureImpl = nil

-- 4. Bandeau HUD maintenu pendant l'observation, retire sur arret explicite.
nowReal = 300
request("req-hud")
surfaces.texts = {}
surfaces.rects = {}
hooks["HUDPaint:RedcoreScreenNotice"]()
assert(
    #surfaces.texts == 1 and surfaces.texts[1] == "Ecran observe par le staff REDCORE",
    "bandeau affiche pendant l'observation"
)
assert(#surfaces.rects == 2, "fond et barre du bandeau")
nowReal = nowReal + 15.9
surfaces.texts = {}
hooks["HUDPaint:RedcoreScreenNotice"]()
assert(#surfaces.texts == 1, "bandeau maintenu pendant une observation longue")
surfaces.texts = {}
nowReal = nowReal + 0.2
hooks["HUDPaint:RedcoreScreenNotice"]()
assert(#surfaces.texts == 0, "bandeau retire apres 16 s sans requete")

-- Arret explicite : le bandeau disparait et l'envoi en cours est annule.
nowReal = 400
request("req-stop")
postRender()
assert(timers["RedcoreScreenSend"] ~= nil, "envoi en cours avant arret")
receives["redcore_screen_stop"]()
surfaces.texts = {}
surfaces.rects = {}
hooks["HUDPaint:RedcoreScreenNotice"]()
assert(#surfaces.texts == 0, "bandeau retire immediatement sur arret")
assert(timers["RedcoreScreenSend"] == nil, "envoi annule sur arret")
request("req-stopped-pending")
receives["redcore_screen_stop"]()
local capturesBeforeStopped = #captureCalls
postRender()
assert(#captureCalls == capturesBeforeStopped, "aucune capture apres arret explicite")

print("CL_SCREEN_TESTS_OK")
