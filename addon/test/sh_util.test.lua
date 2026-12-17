-- Tests de non-regression du decodeur JSON partage (sh_util.lua).
-- Execute avec le VM Lua du depot : npm run test:addon.

SERVER = true

function isstring(value) return type(value) == "string" end
function istable(value) return type(value) == "table" end

local parsedBodies = {
    GOOD = { ok = true },
}

util = {
    JSONToTable = function(raw)
        if raw == "THROW" then error("JSON invalide") end
        return parsedBodies[raw]
    end,
}
function MsgC() end
function Color(r, g, b, a) return { r = r, g = g, b = b, a = a } end
function IsValid(entity) return entity ~= nil end

REDCORE = {}
dofile("addon/redcore/lua/redcore/sh_util.lua")
local RC = REDCORE

assert(RC.DecodeJson(nil) == nil, "valeur nil refusee")
assert(RC.DecodeJson("") == nil, "chaine vide refusee")
assert(RC.DecodeJson(42) == nil, "valeur non texte refusee")
assert(RC.DecodeJson("UNKNOWN") == nil, "reponse non table refusee")
local ok, result = pcall(RC.DecodeJson, "THROW")
assert(ok == true and result == nil, "erreur de decodage absorbee")
local good = RC.DecodeJson("GOOD")
assert(istable(good) and good.ok == true, "JSON valide decode")

print("SH_UTIL_TESTS_OK")
