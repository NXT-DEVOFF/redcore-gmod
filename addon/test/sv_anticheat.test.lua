-- Tests de non-regression du moteur anticheat (sv_anticheat.lua).
-- Execute avec le VM Lua du depot : npm run test:addon.

SERVER = true

local STEAM_ID = "76561198000000001"
local now = 100

function isstring(value) return type(value) == "string" end
function istable(value) return type(value) == "table" end
function isnumber(value) return type(value) == "number" end
function string.Left(value, length) return string.sub(value, 1, length) end
function string.Trim(value) return (string.gsub(value, "^%s*(.-)%s*$", "%1")) end
function string.Comma(value) return tostring(value) end
function math.Round(value) return math.floor(value + 0.5) end

MOVETYPE_NOCLIP = 1
MOVETYPE_FLY = 2
MOVETYPE_FLYGRAVITY = 3
OBS_MODE_NONE = 0
HITGROUP_HEAD = 1
FL_GODMODE = 1
MASK_SOLID_BRUSHONLY = 1

function SysTime() return now end
function IsValid(entity) return entity ~= nil and entity.valid ~= false end
function Vector(x, y, z) return { x = x or 0, y = y or 0, z = z or 0 } end

local consoleLogs = {}
local timers = {}
local hooks = {}
local posts = {}
local postBehavior = nil

game = { GetMap = function() return "rp_test" end }
util = { TraceLine = function() return { Hit = true } end }
hook = {
    Add = function(event, name, fn) hooks[name] = fn end,
}
timer = {
    Create = function(name, delay, repetitions, fn)
        timers[name] = { delay = delay, repetitions = repetitions, fn = fn }
    end,
    Remove = function(name) timers[name] = nil end,
}

local config = {
    anticheat = true,
    acSpeedMax = 850,
    acDamageMax = 300,
    acHeadshotRatio = 0.85,
    acMinHits = 15,
    acPropLimit = 25,
    acChatLimit = 8,
    acMoneyDelta = 250000,
}

REDCORE = {
    Version = "0.2.5",
    Prefix = "[REDCORE]",
    GetConfig = function() return config end,
    IsStaff = function() return false end,
    IsConfigured = function() return true end,
    QueueConsole = function(message) consoleLogs[#consoleLogs + 1] = message end,
    Log = function() end,
    Debug = function() end,
    JsonArray = function(list, encoder)
        local parts = {}
        for _, item in ipairs(list) do
            local encoded = encoder(item)
            if type(encoded) == "table" then
                local alpha = encoded.evidence and encoded.evidence.alpha
                encoded = tostring(encoded.ruleKey) .. ":" .. tostring(alpha or encoded.message or "")
            end
            parts[#parts + 1] = tostring(encoded)
        end
        return "[" .. table.concat(parts, ",") .. "]"
    end,
    Post = function(path, body, callback, silent)
        posts[#posts + 1] = { path = path, body = body, callback = callback, silent = silent }
        if postBehavior then return postBehavior(posts[#posts]) end
        if callback then callback(200, "{}") end
        return true
    end,
}

local ply = {
    valid = true,
    name = "Joueur AC",
    noDraw = false,
    alpha = 80,
}
function ply:IsBot() return false end
function ply:SteamID64() return STEAM_ID end
function ply:Nick() return self.name end
function ply:GetObserverMode() return OBS_MODE_NONE end
function ply:Alive() return true end
function ply:Health() return 100 end
function ply:Armor() return 100 end
function ply:GetMaxHealth() return 100 end
function ply:GetNoDraw() return self.noDraw end
function ply:GetColor() return 255, 0, 0, self.alpha end
function ply:GetPos() return { x = 0, y = 0, z = 0 } end
function ply:GetMoveType() return 0 end
function ply:InVehicle() return false end
function ply:IsOnGround() return true end
function ply:GetVelocity() return { x = 0, y = 0, z = 0 } end

player = { GetAll = function() return { ply } end }

dofile("addon/redcore/lua/redcore/sv_anticheat.lua")
local RC = REDCORE

assert(timers.RedcoreAnticheatTick ~= nil, "boucle anticheat creee")
assert(hooks.RedcoreAnticheatChat ~= nil, "hook chat anticheat enregistre")

-- 1. Alpha inferieur a 255 detecte correctement (4e retour de GetColor).
ply.noDraw = false
ply.alpha = 80
now = 100
RC.AnticheatTick()
local summary = RC.GetAnticheatSummary()
assert(summary.enabled == true and summary.detections == 1, "une detection d'invisibilite")
assert(summary.last and summary.last.ruleKey == "exploit.invisible", "regle invisible declenchee")
assert(summary.queued == 1, "detection en file")

posts = {}
postBehavior = nil
RC.FlushDetections()
assert(#posts == 1 and posts[1].path == "/detections", "envoi des detections")
assert(string.find(posts[1].body, "exploit.invisible", 1, true) ~= nil, "regle transmise")
assert(string.find(posts[1].body, "80", 1, true) ~= nil, "alpha reel transmis")
assert(RC.GetAnticheatSummary().queued == 0, "file videe apres succes")

-- Alpha 255 et no-draw false : aucune nouvelle detection.
ply.alpha = 255
now = 200
RC.AnticheatTick()
assert(RC.GetAnticheatSummary().detections == 1, "aucune detection avec alpha normal")

-- 2. Envoi en vol unique et remise en file apres echec.
ply.alpha = 50
now = 300
RC.AnticheatTick()
assert(RC.GetAnticheatSummary().queued == 1, "nouvelle detection en file")
posts = {}
postBehavior = function() return true end
RC.FlushDetections()
RC.FlushDetections()
assert(#posts == 1, "un seul envoi de detections en vol")
posts[1].callback(503, "indisponible")
assert(RC.GetAnticheatSummary().queued == 1, "detection remise en file apres echec")
posts = {}
postBehavior = nil
RC.FlushDetections()
assert(#posts == 1 and RC.GetAnticheatSummary().queued == 0, "detection renvoyee apres liberation")

-- 3. Refus de lancement remet aussi la file.
now = 400
ply.alpha = 60
RC.AnticheatTick()
posts = {}
postBehavior = function() return false end
RC.FlushDetections()
assert(#posts == 1 and RC.GetAnticheatSummary().queued == 1, "echec de lancement remet en file")
posts = {}
postBehavior = nil
RC.FlushDetections()
assert(#posts == 1 and RC.GetAnticheatSummary().queued == 0, "file renvoyee apres echec de lancement")

-- 4. Chat : commande reservee repetee remonte une detection.
local chatPlayer = {
    valid = true,
    name = "Joueur Chat",
    steamId = "76561198000000002",
    lastReport = {},
}
function chatPlayer:IsBot() return false end
function chatPlayer:SteamID64() return self.steamId end
function chatPlayer:Nick() return self.name end
function chatPlayer:GetObserverMode() return OBS_MODE_NONE end
function chatPlayer:Health() return 100 end
function chatPlayer:Armor() return 100 end
player.GetAll = function() return { chatPlayer } end
now = 500
for _ = 1, 3 do
    hooks.RedcoreAnticheatChat(chatPlayer, "/lua_run print(1)")
end
local chatSummary = RC.GetAnticheatSummary()
assert(chatSummary.last and chatSummary.last.ruleKey == "chat.command_abuse", "commande reservee repetee detectee")
assert(string.find(consoleLogs[#consoleLogs], "chat.command_abuse", 1, true) ~= nil, "detection journalisee")

print("SV_ANTICHEAT_TESTS_OK")
