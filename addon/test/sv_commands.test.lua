-- Tests de non-regression des commandes serveur (sv_commands.lua).
-- Execute avec le VM Lua du depot : npm run test:addon.

SERVER = true

local STEAM_ID = "76561198000000001"

function isstring(value) return type(value) == "string" end
function istable(value) return type(value) == "table" end
function isnumber(value) return type(value) == "number" end
function string.Left(value, length) return string.sub(value, 1, length) end
function string.Trim(value) return (string.gsub(value, "^%s*(.-)%s*$", "%1")) end

local vectorMeta = {}
function vectorMeta.__add(a, b)
    return Vector(a.x + b.x, a.y + b.y, a.z + b.z)
end
function vectorMeta.__mul(a, b)
    if type(a) == "number" then
        return Vector(a * b.x, a * b.y, a * b.z)
    end
    return Vector(a.x * b, a.y * b, a.z * b)
end
function Vector(x, y, z)
    return setmetatable({ x = x or 0, y = y or 0, z = z or 0 }, vectorMeta)
end
function Angle(pitch, yaw, roll)
    return { p = pitch or 0, y = yaw or 0, r = roll or 0 }
end

local consoleCommands = {}
local queuedConsole = {}
local logs = {}
local refreshed = 0
local denied = {}
local vehicleSpawnFails = false
local createdVehicle = nil

local target = {
    valid = true,
    name = "Joueur Test",
    steamId = STEAM_ID,
    chats = {},
    lastPos = nil,
    enterFails = false,
}
function target:IsBot() return false end
function target:SteamID64() return self.steamId end
function target:Nick() return self.name end
function target:ChatPrint(message) self.chats[#self.chats + 1] = message end
function target:GetPos() return Vector(0, 0, 0) end
function target:GetForward() return Vector(1, 0, 0) end
function target:EyeAngles() return { y = 0 } end
function target:SetPos(position) self.lastPos = position end
function target:EnterVehicle()
    if self.enterFails then return false end
    return true
end
function target:Give() return { valid = true } end
function target:Kick(reason) self.kicked = reason end
function target:Kill() self.killed = true end
function target:Freeze(state) self.frozen = state end

function IsValid(entity)
    return entity ~= nil and entity.valid ~= false
end
player = { GetAll = function() return { target } end }
game = {
    ConsoleCommand = function(line) consoleCommands[#consoleCommands + 1] = line end,
}
PrintMessage = function() end
HUD_PRINTTALK = 4
file = {
    Find = function() return {}, {} end,
    Size = function() return 0 end,
}
ents = {
    Create = function(class)
        createdVehicle = {
            valid = true,
            class = class,
            spawned = false,
            activated = false,
            removed = false,
        }
        function createdVehicle:SetPos(position) self.pos = position end
        function createdVehicle:SetAngles(angles) self.angles = angles end
        function createdVehicle:Spawn()
            if vehicleSpawnFails then error("spawn refuse") end
            self.spawned = true
        end
        function createdVehicle:Activate() self.activated = true end
        function createdVehicle:Remove()
            self.valid = false
            self.removed = true
        end
        return createdVehicle
    end,
}
scripted_ents = {
    GetStored = function(class)
        if class == "Jeep" then return {} end
        return nil
    end,
}
list = { Get = function() return {} end }

local config = {
    allowConsole = true,
    allowLua = false,
    staffGroups = { admin = true },
}

REDCORE = {
    Prefix = "[REDCORE]",
    GetConfig = function() return config end,
    QueueConsole = function(message, stream)
        queuedConsole[#queuedConsole + 1] = { message = message, stream = stream }
    end,
    Log = function(message) logs[#logs + 1] = message end,
    RefreshSanctions = function() refreshed = refreshed + 1 end,
    Denied = function(ply, action) denied[#denied + 1] = { ply = ply, action = action } end,
    IsStaff = function(ply) return IsValid(ply) and ply.isStaff ~= false end,
    CanTarget = function() return true end,
}

dofile("addon/redcore/lua/redcore/sv_commands.lua")

local RC = REDCORE

local function execute(commandType, payload)
    return RC.ExecuteCommand({ type = commandType, payload = payload })
end

local function assertRejected(label, commandType, payload)
    local ok, message = execute(commandType, payload)
    assert(ok == false, label .. " : commande refusee attendue")
    assert(isstring(message) and message ~= "", label .. " : message de refus attendu")
end

-- 1. Validation generale et console.
assertRejected("type absent", nil, {})
local ok, message = RC.ExecuteCommand("console")
assert(ok == false and isstring(message), "commande non table refusee")

config.allowConsole = false
assertRejected("console desactivee", "console", { command = "say bonjour" })
assert(#consoleCommands == 0, "aucune commande console quand desactivee")
config.allowConsole = true

local rejectedConsole = {
    { "retour ligne", "say bonjour\nquit" },
    { "retour chariot", "say bonjour\rquit" },
    { "point-virgule", "say bonjour; quit" },
    { "quit majuscules", "QUIT" },
    { "exit", "  exit  " },
    { "restart", "restart" },
    { "_restart", "_restart" },
    { "lua_run", "lua_run print(1)" },
    { "lua_run_cl", "lua_run_cl print(1)" },
    { "lua_openscript", "lua_openscript evil.lua" },
    { "lua_openscript_cl", "lua_openscript_cl evil.lua" },
    { "lua_openscript_dedicated", "lua_openscript_dedicated evil.lua" },
    { "rcon_password", "rcon_password secret" },
    { "redcore_allow_lua", "redcore_allow_lua 1" },
    { "redcore_token", "redcore_token nouveau" },
    { "redcore_api_url", "redcore_api_url http://exemple.test" },
    { "redcore_allow_console", "redcore_allow_console 0" },
    { "redcore_restart", "redcore_restart" },
    { "prefixe lua inconnu", "lua_test 1" },
    { "commande entre guillemets", '"quit"' },
    { "commande prefixee +", "+lua_run print(1)" },
    { "commande prefixee -", "-quit" },
    { "commande vide", "   " },
    { "commande absente", nil },
}
for _, case in ipairs(rejectedConsole) do
    assertRejected("console " .. case[1], "console", { command = case[2] })
end
assert(#consoleCommands == 0, "aucune commande bloquee transmise a la console")

local allowed = execute("console", { command = "say bonjour" })
assert(allowed == true, "commande console autorisee")
assert(#consoleCommands == 1 and consoleCommands[1] == "say bonjour\n", "commande console transmise avec saut de ligne")
assert(
    #queuedConsole == 1 and queuedConsole[1].stream == "COMMAND" and queuedConsole[1].message == "say bonjour",
    "commande console journalisee"
)
assert(#logs == 1, "commande console tracee")

-- 2. Teleportation : coordonnees finies, dans les bornes, et joueur valide.
local nan = 0 / 0
assertRejected("teleport NaN", "teleport", { steamId = STEAM_ID, x = nan, y = 0, z = 0 })
assertRejected("teleport infini", "teleport", { steamId = STEAM_ID, x = math.huge, y = 0, z = 0 })
assertRejected("teleport -infini", "teleport", { steamId = STEAM_ID, x = 0, y = -math.huge, z = 0 })
assertRejected("teleport hors limites", "teleport", { steamId = STEAM_ID, x = 40000, y = 0, z = 0 })
assertRejected("teleport texte", "teleport", { steamId = STEAM_ID, x = "10", y = 0, z = 0 })
assertRejected("teleport joueur inconnu", "teleport", { steamId = "76561198000000009", x = 1, y = 2, z = 3 })

local teleported, teleportMessage = execute("teleport", { steamId = STEAM_ID, x = 12.5, y = -7, z = 30 })
assert(teleported == true, "teleport valide accepte : " .. tostring(teleportMessage))
assert(target.lastPos.x == 12.5 and target.lastPos.y == -7 and target.lastPos.z == 30, "position appliquee")

-- 3. Vehicules : tout echec de spawn ou d'entree supprime l'entite creee.
vehicleSpawnFails = true
local spawnOk, spawnMessage = execute("give_vehicle", { steamId = STEAM_ID, itemClass = "Jeep", quantity = 1 })
assert(spawnOk == false and isstring(spawnMessage), "echec de spawn signale")
assert(createdVehicle ~= nil and createdVehicle.removed == true, "vehicule supprime apres echec de spawn")

vehicleSpawnFails = false
createdVehicle = nil
target.enterFails = true
local enterOk, enterMessage = execute("give_vehicle", { steamId = STEAM_ID, itemClass = "Jeep", quantity = 1 })
assert(enterOk == false and isstring(enterMessage), "echec d'entree signale")
assert(createdVehicle ~= nil and createdVehicle.removed == true, "vehicule supprime apres echec d'entree")

target.enterFails = false
createdVehicle = nil
local vehicleOk, vehicleMessage = execute("give_vehicle", { steamId = STEAM_ID, itemClass = "Jeep", quantity = 1 })
assert(vehicleOk == true, "vehicule remis : " .. tostring(vehicleMessage))
assert(
    createdVehicle ~= nil
        and createdVehicle.spawned == true
        and createdVehicle.activated == true
        and createdVehicle.removed == false,
    "vehicule conserve quand toutes les etapes reussissent"
)

-- 4. Menu : permission verifiee et action journalisee.
local staffActor = { valid = true, name = "Modo", chats = {} }
function staffActor:Nick() return self.name end
function staffActor:ChatPrint(message) self.chats[#self.chats + 1] = message end
function staffActor:IsBot() return false end
function staffActor:SteamID64() return "76561198000000002" end
local nonStaffActor = { valid = true, name = "Joueur", isStaff = false, chats = {} }
function nonStaffActor:Nick() return self.name end
function nonStaffActor:ChatPrint(message) self.chats[#self.chats + 1] = message end
function nonStaffActor:IsBot() return false end
function nonStaffActor:SteamID64() return "76561198000000003" end

target.kicked = nil
local menuOk, menuMessage = RC.ExecuteMenuAction(staffActor, "kick", STEAM_ID, "Motif test")
assert(menuOk == true, "action menu staff acceptee : " .. tostring(menuMessage))
assert(target.kicked == "REDCORE — Motif test", "kick applique par le menu")
assert(#denied == 0, "aucun refus pour le staff")
local menuDenied, menuDeniedMessage = RC.ExecuteMenuAction(nonStaffActor, "kick", STEAM_ID, "Motif test")
assert(menuDenied == false and isstring(menuDeniedMessage), "action menu non staff refusee")
assert(#denied == 1 and denied[1].action == "kick", "refus transmis a RC.Denied")

-- 5. Sync sanctions et type inconnu.
assert(execute("sync_sanctions", {}) == true and refreshed == 1, "synchronisation des sanctions demandee")
assertRejected("type inconnu", "inconnu", {})
assertRejected("joueur inconnu", "kick", { steamId = "76561198000000009", reason = "test" })

print("SV_COMMANDS_TESTS_OK")
