-- Tests de non-regression des permissions et du menu serveur
-- (sv_permissions.lua + sv_menu_net.lua).
-- Execute avec le VM Lua du depot : npm run test:addon.

SERVER = true

local now = 50
local logs = {}
local hooks = {}
local commands = {}
local receives = {}
local sentNet = {}
local currentNet = nil
local readQueue = {}
local reports = {}
local actionCalls = {}

function isstring(value) return type(value) == "string" end
function istable(value) return type(value) == "table" end
function isnumber(value) return type(value) == "number" end
function string.Left(value, length) return string.sub(value, 1, length) end
function string.Trim(value) return (string.gsub(value, "^%s*(.-)%s*$", "%1")) end
function math.Round(value) return math.floor(value + 0.5) end
function IsValid(entity) return entity ~= nil and entity.valid ~= false end
function CurTime() return now end
function MsgC() end
function GetHostName() return "Serveur Test" end

game = {
    GetMap = function() return "rp_test" end,
    MaxPlayers = function() return 32 end,
}
engine = { ActiveGamemode = function() return "darkrp" end }

util = {
    AddNetworkString = function() end,
    TableToJSON = function(value) return "json" end,
}

net = {
    Start = function(name)
        currentNet = { name = name, values = {} }
    end,
    WriteString = function(value)
        currentNet.values[#currentNet.values + 1] = { kind = "string", value = value }
    end,
    WriteBool = function(value)
        currentNet.values[#currentNet.values + 1] = { kind = "bool", value = value }
    end,
    Send = function(ply)
        sentNet[#sentNet + 1] = { name = currentNet.name, values = currentNet.values, ply = ply }
    end,
    Receive = function(name, fn) receives[name] = fn end,
    ReadString = function() return table.remove(readQueue, 1) end,
    ReadBool = function() return table.remove(readQueue, 1) end,
}

hook = {
    Add = function(event, name, fn) hooks[name] = fn end,
}
concommand = {
    Add = function(name, fn) commands[name] = fn end,
}

local function makePlayer(name, group)
    local ply = {
        valid = true,
        name = name,
        group = group,
        superadmin = false,
        admin = false,
        steamId = "76561198000000001",
        chats = {},
    }
    function ply:IsBot() return false end
    function ply:GetUserGroup() return self.group end
    function ply:IsSuperAdmin() return self.superadmin end
    function ply:IsAdmin() return self.admin end
    function ply:Nick() return self.name end
    function ply:SteamID64() return self.steamId end
    function ply:ChatPrint(message) self.chats[#self.chats + 1] = message end
    return ply
end

local admin = makePlayer("Admin", "admin")
local moderator = makePlayer("Modo", "moderator")
local superadmin = makePlayer("Super", "superadmin")
superadmin.superadmin = true
local visitor = makePlayer("Joueur", "user")
player = { GetAll = function() return { admin, moderator, visitor } end }

REDCORE = {
    Version = "0.2.5",
    Prefix = "[REDCORE]",
    Colors = { accent = {}, ink = {}, warning = {} },
    GetConfig = function()
        return {
            apiUrl = "https://redcore.test",
            serverId = "server-test-12345",
            token = "rcag_test",
            staffGroups = { admin = true, moderator = true },
            allowConsole = true,
            allowLua = false,
        }
    end,
    IsConfigured = function() return true end,
    AgentOnline = function() return true end,
    GetAgentStatus = function()
        return {
            online = true,
            apiUrl = "https://redcore.test",
            serverId = "server-test-12345",
            tokenPrefix = "rcag_test",
            lastHttpStatus = 200,
        }
    end,
    GetAnticheatSummary = function() return { enabled = true, detections = 0, queued = 0 } end,
    GetJob = function() return "Citoyen" end,
    IsMuted = function() return false end,
    Log = function(message) logs[#logs + 1] = tostring(message) end,
    QueueConsole = function() end,
    ReportTicket = function(ply, message, callback)
        reports[#reports + 1] = { ply = ply, message = message, callback = callback }
        return true
    end,
    ExecuteMenuAction = function(ply, action, targetSteam, argument)
        actionCalls[#actionCalls + 1] = { ply = ply, action = action, targetSteam = targetSteam, argument = argument }
        if action == "boom" then error("panne interne") end
        return true, "Action OK"
    end,
    ReexecServerCfgAndStartAgent = function() end,
    TestAgent = function() end,
}

dofile("addon/redcore/lua/redcore/sv_permissions.lua")
dofile("addon/redcore/lua/redcore/sv_menu_net.lua")
local RC = REDCORE

assert(hooks.RedcoreChatCommands ~= nil, "hook chat du menu enregistre")
assert(commands.redcore_menu and commands.redcore_restart and commands.redcore_status and commands.redcore_test, "concommandes enregistrees")

-- 1. Permissions et limitation des refus.
assert(RC.IsStaff(admin) == true, "groupe admin autorise")
assert(RC.IsStaff(moderator) == true, "groupe moderator autorise")
assert(RC.IsStaff(visitor) == false, "groupe joueur refuse")
assert(RC.CanTarget(admin, superadmin) == false, "superadmin protege contre un admin")
assert(RC.CanTarget(superadmin, admin) == true, "superadmin peut cibler un admin")
assert(RC.CanTarget(admin, admin) == false, "auto-ciblage refuse")

now = 50
logs = {}
visitor.chats = {}
RC.Denied(visitor, "menu_action")
RC.Denied(visitor, "menu_action")
assert(#logs == 1 and #visitor.chats == 1, "refus identiques limites")
now = 54
RC.Denied(visitor, "menu_action")
assert(#logs == 2 and #visitor.chats == 2, "refus reautorise apres 3 s")

-- 2. Actions du menu : staff uniquement, cadence limitee, erreurs absorbees.
now = 100
readQueue = { "slay", "76561198000000001", "" }
sentNet = {}
receives["redcore_action"](nil, visitor)
assert(#actionCalls == 0, "action non staff refusee")
assert(#sentNet == 0, "aucune reponse au joueur non staff")

readQueue = { "slay", "76561198000000001", "" }
receives["redcore_action"](nil, moderator)
assert(#actionCalls == 1, "action staff executee")
assert(sentNet[1] and sentNet[1].name == "redcore_action_result", "resultat envoye au staff")
assert(sentNet[1].values[1].value == true and sentNet[1].values[2].value == "Action OK", "resultat conforme")

readQueue = { "refresh", "", "" }
receives["redcore_action"](nil, moderator)
assert(#actionCalls == 1, "action trop rapide ignoree")

now = 101
readQueue = { "boom", "76561198000000001", "test" }
receives["redcore_action"](nil, moderator)
assert(#actionCalls == 2, "action suivante executee apres delai")
local lastResult = sentNet[#sentNet - 1] or sentNet[#sentNet]
for _, message in ipairs(sentNet) do
    if message.name == "redcore_action_result" then lastResult = message end
end
assert(lastResult and lastResult.name == "redcore_action_result", "resultat d'erreur envoye")
assert(lastResult.values[1].value == false, "echec signale")
assert(string.find(lastResult.values[2].value, "erreur interne", 1, true) ~= nil, "message d'erreur generique")

-- 3. /report : confirmation seulement apres reponse de l'API, cooldown libere en cas d'echec.
now = 200
reports = {}
local reporter = makePlayer("Reporteur", "user")
local say = hooks.RedcoreChatCommands
local returned = say(reporter, "/RePoRt   besoin d'aide")
assert(returned == "", "commande report interceptee")
assert(#reports == 1 and reports[1].message == "besoin d'aide", "report transmis a l'agent")
assert(#reporter.chats == 0, "aucune confirmation avant la reponse de l'API")
reports[1].callback(false)
assert(#reporter.chats == 1 and string.find(reporter.chats[1], "Report non envoye", 1, true) ~= nil, "echec de report annonce")
assert(reporter.RedcoreLastReport == nil, "cooldown libere apres echec")

say(reporter, "/report deuxieme essai")
assert(#reports == 2, "nouvel essai autorise apres echec")
reports[2].callback(false)
assert(reporter.RedcoreLastReport == nil, "cooldown encore libere")

now = 300
say(reporter, "!REPORT aide")
assert(#reports == 3 and reports[3].message == "aide", "report insensible a la casse")
reports[3].callback(true)
assert(
    string.find(reporter.chats[#reporter.chats], "Report transmis au staff", 1, true) ~= nil,
    "confirmation affichee apres succes"
)
local chatCount = #reporter.chats
say(reporter, "/report trop rapide")
assert(#reports == 3, "report suivant bloque par le cooldown")
assert(
    string.find(reporter.chats[#reporter.chats], "Patientez", 1, true) ~= nil,
    "attente signalee au joueur"
)
assert(#reporter.chats == chatCount + 1, "un seul message de cooldown")

print("SV_MENU_NET_TESTS_OK")
