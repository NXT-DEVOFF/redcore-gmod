-- Tests de non-regression de l'agent serveur (sv_agent.lua).
-- Execute avec le VM Lua du depot : npm run test:addon.

SERVER = true

function isstring(value) return type(value) == "string" end
function istable(value) return type(value) == "table" end
function isnumber(value) return type(value) == "number" end
function string.Left(value, length) return string.sub(value, 1, length) end
function string.Trim(value) return (string.gsub(value, "^%s*(.-)%s*$", "%1")) end
function math.Round(value) return math.floor(value + 0.5) end

local now = 100
local timers = {}
local hooks = {}
local jsonBodies = {}
local logs = {}

function SysTime() return now end
function FrameTime() return 0.016 end
function IsValid(entity) return entity ~= nil and entity.valid ~= false end
function MsgC() end

util = {
    TableToJSON = function(value)
        if type(value) ~= "table" then return "" end
        if value.status ~= nil then
            return tostring(value.status) .. "|" .. tostring(value.output)
        end
        if value.stream ~= nil then
            return tostring(value.stream) .. "|" .. tostring(value.line)
        end
        if value.reason ~= nil then
            return tostring(value.kind) .. "|" .. tostring(value.reason)
        end
        return "{...}"
    end,
    JSONToTable = function(raw) return jsonBodies[raw] or {} end,
}

timer = {
    Create = function(name, delay, repetitions, fn)
        timers[name] = { delay = delay, repetitions = repetitions, fn = fn }
    end,
    Remove = function(name) timers[name] = nil end,
    Simple = function() end,
}
hook = {
    Add = function(event, name, fn)
        hooks[name] = { event = event, fn = fn }
    end,
}
player = { GetAll = function() return {} end }
game = {
    GetMap = function() return "rp_test" end,
    MaxPlayers = function() return 32 end,
}
engine = {
    ActiveGamemode = function() return "darkrp" end,
    GetAddons = function() return {} end,
}
RunConsoleCommand = function() end

local config = {
    apiUrl = "http://redcore.test",
    serverId = "server-test-12345",
    token = "rcag_test_token",
    heartbeat = 9999,
    players = 9999,
    debug = true,
}

local configMock = config
local executedCommands = {}

REDCORE = {
    Version = "0.2.5",
    Prefix = "[REDCORE]",
    Colors = { accent = {}, ink = {}, warning = {} },
    IsConfigured = function() return true end,
    GetConfig = function() return configMock end,
    ValidateConfig = function() return true, {}, configMock end,
    Log = function(fmt, ...)
        logs[#logs + 1] = select("#", ...) > 0 and string.format(fmt, ...) or tostring(fmt)
    end,
    Debug = function() end,
    DecodeJson = function(raw) return jsonBodies[raw] end,
    JsonArray = function(list, encoder)
        local parts = {}
        for _, item in ipairs(list) do
            parts[#parts + 1] = util.TableToJSON(encoder(item), false)
        end
        return "[" .. table.concat(parts, ",") .. "]"
    end,
    SendAddons = function() end,
    FlushDetections = function() end,
    GetMoney = function() return 100 end,
    ExecuteCommand = function(command)
        executedCommands[#executedCommands + 1] = command
        if command.type == "boom" then error("erreur de commande") end
        if command.type == "refus" then return false, "refuse" end
        return true, "ok"
    end,
}

dofile("addon/redcore/lua/redcore/sv_agent.lua")
local RC = REDCORE

local posts = {}
local gets = {}
local postBehavior = nil
local getBehavior = nil

function RC.Post(path, body, callback, silent)
    local entry = { path = path, body = body, callback = callback, silent = silent }
    posts[#posts + 1] = entry
    if postBehavior then return postBehavior(entry) end
    if callback then callback(200, "{}") end
    return true
end

function RC.Get(path, callback, silent)
    local entry = { path = path, callback = callback, silent = silent }
    gets[#gets + 1] = entry
    if getBehavior then return getBehavior(entry) end
    return true
end

local function defaultPostSuccess(entry)
    if entry.callback then entry.callback(200, "{}") end
    return true
end

local function tickAt(time)
    now = time
    assert(timers.RedcoreAgentTick ~= nil, "boucle RedcoreAgentTick absente")
    timers.RedcoreAgentTick.fn()
end

local function countPosts(path)
    local count = 0
    for _, entry in ipairs(posts) do
        if entry.path == path then count = count + 1 end
    end
    return count
end

local function countGets(path)
    local count = 0
    for _, entry in ipairs(gets) do
        if entry.path == path then count = count + 1 end
    end
    return count
end

local function findPost(path)
    for _, entry in ipairs(posts) do
        if entry.path == path then return entry end
    end
    return nil
end

-- Demarrage : le heartbeat initial termine la sequence de boot.
RC.StartAgent()
for _, entry in ipairs(gets) do
    if entry.path == "/sanctions" and entry.callback then entry.callback(200, "") end
end
assert(timers.RedcoreAgentTick ~= nil, "timer agent cree au demarrage")
assert(hooks.RedcoreLuaError ~= nil, "hook OnLuaError enregistre")

-- 1. File console : echec HTTP et refus de lancement remettent les lignes en file.
posts = {}
gets = {}
postBehavior = function(entry)
    if entry.path == "/console" then
        entry.callback(503, "indisponible")
        return true
    end
    return defaultPostSuccess(entry)
end
RC.QueueConsole("ligne 1", "AGENT")
RC.QueueConsole("ligne 2", "COMMAND")
RC.FlushConsole()
assert(countPosts("/console") == 1, "envoi console tente")
local failedConsoleBody = findPost("/console").body
assert(
    string.find(failedConsoleBody, "AGENT|ligne 1", 1, true) ~= nil
        and string.find(failedConsoleBody, "COMMAND|ligne 2", 1, true) ~= nil,
    "lot console complet envoye"
)

posts = {}
postBehavior = defaultPostSuccess
RC.FlushConsole()
local retriedConsole = findPost("/console")
assert(retriedConsole ~= nil, "lot console renvoye apres echec HTTP")
assert(
    string.find(retriedConsole.body, "AGENT|ligne 1", 1, true) ~= nil
        and string.find(retriedConsole.body, "COMMAND|ligne 2", 1, true) ~= nil,
    "meme lot console renvoye dans l'ordre"
)

RC.QueueConsole("ligne 3", "AGENT")
posts = {}
postBehavior = function(entry)
    if entry.path == "/console" then return false end
    return defaultPostSuccess(entry)
end
RC.FlushConsole()
assert(countPosts("/console") == 1, "tentative d'envoi console")
posts = {}
postBehavior = defaultPostSuccess
RC.FlushConsole()
retriedConsole = findPost("/console")
assert(retriedConsole ~= nil and string.find(retriedConsole.body, "ligne 3", 1, true) ~= nil, "ligne renvoyee apres refus de lancement")

-- Un seul envoi console en vol a la fois ; le lot est conserve puis renvoye.
posts = {}
RC.QueueConsole("ligne verrou", "AGENT")
postBehavior = function(entry)
    if entry.path == "/console" then return true end
    return defaultPostSuccess(entry)
end
RC.FlushConsole()
assert(countPosts("/console") == 1, "premier envoi console en vol")
RC.QueueConsole("ligne suivante", "AGENT")
RC.FlushConsole()
assert(countPosts("/console") == 1, "aucun envoi console concurrent")
local lockedConsole = findPost("/console")
lockedConsole.callback(503, "indisponible")
posts = {}
postBehavior = defaultPostSuccess
RC.FlushConsole()
local unlockedConsole = findPost("/console")
assert(unlockedConsole ~= nil, "envoi console libere apres echec")
assert(
    string.find(unlockedConsole.body, "ligne verrou", 1, true) ~= nil
        and string.find(unlockedConsole.body, "ligne suivante", 1, true) ~= nil,
    "lignes en attente renvoyees dans l'ordre apres liberation"
)

-- 2. Sondage des commandes : pas de GET concurrent, identifiants valides,
-- resultats renvoyes et reessayes sans reexecuter la commande.
posts = {}
gets = {}
postBehavior = nil
getBehavior = nil
tickAt(100)
assert(countGets("/commands") == 1, "premier sondage /commands")
local firstCommandGet = gets[#gets]

-- Un second tick avant la reponse ne doit pas relancer de GET /commands.
tickAt(110)
assert(countGets("/commands") == 1, "aucun second sondage tant que le premier est en cours")

executedCommands = {}
posts = {}
postBehavior = defaultPostSuccess
jsonBodies["CMDS1"] = {
    commands = {
        { id = "valid_1", type = "announce", payload = { text = "bonjour" } },
        { id = "../injection", type = "announce" },
        { id = string.rep("a", 65), type = "announce" },
        { id = "boom_1", type = "boom" },
        "pas une table",
    },
}
firstCommandGet.callback(200, "CMDS1")
assert(#executedCommands == 2, "seules les commandes valides sont executees")
assert(executedCommands[1].id == "valid_1" and executedCommands[2].id == "boom_1", "commandes valides conservees")
local validResult = findPost("/commands/valid_1/result")
assert(validResult ~= nil and validResult.body == "DONE|ok", "resultat DONE envoye")
local boomResult = findPost("/commands/boom_1/result")
assert(
    boomResult ~= nil and string.sub(boomResult.body, 1, 7) == "FAILED|",
    "erreur interne convertie en resultat FAILED"
)
assert(countPosts("/commands/../injection/result") == 0, "identifiant invalide jamais utilise dans une URL")

-- Nouvelle commande dont le POST de resultat echoue : reessai sans reexecution.
tickAt(116)
assert(countGets("/commands") == 2, "nouveau sondage apres liberation du verrou")
local secondCommandGet = gets[#gets]
executedCommands = {}
posts = {}
postBehavior = function(entry)
    if string.find(entry.path, "/result", 1, true) then
        entry.callback(503, "indisponible")
        return true
    end
    return defaultPostSuccess(entry)
end
jsonBodies["CMDS2"] = { commands = { { id = "retry_1", type = "announce" } } }
secondCommandGet.callback(200, "CMDS2")
assert(#executedCommands == 1, "commande retry_1 executee une fois")
assert(countPosts("/commands/retry_1/result") == 1, "premier resultat en echec")

tickAt(122)
assert(countPosts("/commands/retry_1/result") == 2, "resultat reessaye")
assert(#executedCommands == 1, "commande non reexecutee lors du reessai")

posts = {}
postBehavior = defaultPostSuccess
tickAt(128)
assert(countPosts("/commands/retry_1/result") == 1, "resultat renvoye avec succes")
assert(#executedCommands == 1, "commande toujours non reexecutee")
posts = {}
tickAt(134)
assert(countPosts("/commands/retry_1/result") == 0, "aucun renvoi apres succes")

-- Redelivrance d'une commande deja executee : le resultat en cache est renvoye,
-- la commande n'est pas reexecutee.
local redeliveryGet = gets[#gets]
assert(redeliveryGet ~= nil and redeliveryGet.path == "/commands", "sondage en attente pour redelivrance")
local executionsBefore = #executedCommands
posts = {}
postBehavior = defaultPostSuccess
jsonBodies["CMDS3"] = { commands = { { id = "retry_1", type = "announce" } } }
redeliveryGet.callback(200, "CMDS3")
assert(#executedCommands == executionsBefore, "commande redelivree non reexecutee")
assert(countPosts("/commands/retry_1/result") == 1, "resultat en cache renvoye a la redelivrance")

-- Echec HTTP, JSON illisible et reponse vide liberent tous le verrou /commands.
posts = {}
gets = {}
postBehavior = defaultPostSuccess
getBehavior = function() return true end
tickAt(140)
assert(countGets("/commands") == 1, "sondage apres redelivrance")
gets[#gets].callback(500, "erreur")
tickAt(146)
assert(countGets("/commands") == 2, "verrou libere apres HTTP 500")
gets[#gets].callback(200, "BADJSON")
tickAt(152)
assert(countGets("/commands") == 3, "verrou libere apres reponse illisible")
gets[#gets].callback(200, "")
tickAt(158)
assert(countGets("/commands") == 4, "verrou libere apres reponse vide")

-- 2 bis. Economie et reports : un seul envoi en vol, echec signale.
local economyPlayer = { valid = true, steamId = "76561198000000001", name = "Joueur Eco" }
function economyPlayer:IsBot() return false end
function economyPlayer:SteamID64() return self.steamId end
function economyPlayer:Nick() return self.name end
RC.GetMoney = function() return 250 end

posts = {}
gets = {}
postBehavior = function(entry)
    if entry.path == "/economy" then return true end
    return defaultPostSuccess(entry)
end
RC.RecordEconomy(economyPlayer, 50, "TEST", "economie verrou")
tickAt(168)
assert(countPosts("/economy") == 1, "premier envoi economie en vol")
RC.RecordEconomy(economyPlayer, 10, "TEST", "economie suivante")
tickAt(178)
assert(countPosts("/economy") == 1, "aucun envoi economie concurrent")
local lockedEconomy = findPost("/economy")
lockedEconomy.callback(503, "indisponible")
posts = {}
postBehavior = defaultPostSuccess
tickAt(188)
local unlockedEconomy = findPost("/economy")
assert(unlockedEconomy ~= nil, "economie renvoyee apres echec")
assert(
    string.find(unlockedEconomy.body, "economie verrou", 1, true) ~= nil
        and string.find(unlockedEconomy.body, "economie suivante", 1, true) ~= nil,
    "transactions en attente renvoyees"
)

local reportResults = {}
posts = {}
postBehavior = function(entry)
    if entry.path == "/tickets" then
        entry.callback(503, "indisponible")
        return true
    end
    return defaultPostSuccess(entry)
end
RC.ReportTicket(economyPlayer, "signalement", function(ok) reportResults[#reportResults + 1] = ok end)
assert(reportResults[1] == false, "echec HTTP de report signale")
posts = {}
postBehavior = defaultPostSuccess
RC.ReportTicket(economyPlayer, "signalement", function(ok) reportResults[#reportResults + 1] = ok end)
assert(reportResults[2] == true, "succes de report signale")
posts = {}
postBehavior = function(entry)
    if entry.path == "/tickets" then return false end
    return defaultPostSuccess(entry)
end
RC.ReportTicket(economyPlayer, "signalement", function(ok) reportResults[#reportResults + 1] = ok end)
assert(reportResults[3] == false, "refus de lancement de report signale")

-- 3. Sanctions : un seul GET a la fois, verrou libere apres reponse.
posts = {}
gets = {}
postBehavior = defaultPostSuccess
getBehavior = function() return true end
RC.RefreshSanctions()
assert(countGets("/sanctions") == 1, "premier GET /sanctions")
RC.RefreshSanctions()
assert(countGets("/sanctions") == 1, "aucun GET /sanctions concurrent")
gets[#gets].callback(503, "indisponible")
RC.RefreshSanctions()
assert(countGets("/sanctions") == 2, "nouveau GET /sanctions apres echec")

-- 4. OnLuaError : recursion bloquee, erreurs absorbees, memes erreurs limitees.
local errorHook = hooks.RedcoreLuaError.fn
local queueCalls = 0
local nestedCalls = 0
local originalQueueConsole = RC.QueueConsole
local originalSendEvent = RC.SendEvent
RC.QueueConsole = function()
    queueCalls = queueCalls + 1
    nestedCalls = nestedCalls + 1
    if nestedCalls == 1 then
        errorHook("erreur imbriquee", nil, "imbrique")
    end
end
RC.SendEvent = function() error("envoi impossible") end
now = 600
local handled = pcall(errorHook, "erreur externe", "pile", "test")
assert(handled == true, "OnLuaError absorbe une erreur de son propre traitement")
assert(queueCalls == 1, "appel imbrique ignore par la garde anti-recursion")

local throttleQueue = 0
local throttleEvents = 0
RC.QueueConsole = function() throttleQueue = throttleQueue + 1 end
RC.SendEvent = function() throttleEvents = throttleEvents + 1 end
now = 700
errorHook("meme erreur", nil, "test")
errorHook("meme erreur", nil, "test")
assert(throttleQueue == 1 and throttleEvents == 1, "meme erreur Lua limitee")
now = 703
errorHook("meme erreur", nil, "test")
assert(throttleQueue == 2 and throttleEvents == 2, "meme erreur reautorisee apres delai")
RC.QueueConsole = originalQueueConsole
RC.SendEvent = originalSendEvent

print("SV_AGENT_TESTS_OK")
