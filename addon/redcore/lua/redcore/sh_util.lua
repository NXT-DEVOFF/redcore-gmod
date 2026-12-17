--[[ REDCORE — sh_util.lua : utilitaires partages ]]

local RC = REDCORE

function RC.Log(fmt, ...)
    local message = select("#", ...) > 0 and string.format(fmt, ...) or fmt
    MsgC(Color(225, 29, 46), "[REDCORE] ", Color(200, 200, 200), message, "\n")
    if SERVER and RC.QueueConsole then
        RC.QueueConsole(message, "AGENT")
    end
end

function RC.Debug(fmt, ...)
    if not SERVER then return end
    local config = RC.GetConfig()
    if not config.debug then return end
    local message = select("#", ...) > 0 and string.format(fmt, ...) or fmt
    MsgC(Color(109, 119, 137), "[REDCORE:debug] ", message, "\n")
end

--- Decode un JSON sans laisser une erreur remonter si la reponse est vide ou corrompue.
function RC.DecodeJson(raw)
    if not isstring(raw) or raw == "" then return nil end
    local ok, parsed = pcall(util.JSONToTable, raw)
    if ok and istable(parsed) then return parsed end
    return nil
end

--- Encode un tableau comme un vrai tableau JSON (evite la ambiguite {} / [] de util.TableToJSON).
function RC.JsonArray(list, encoder)
    local parts = {}
    for _, item in ipairs(list) do
        parts[#parts + 1] = util.TableToJSON(encoder(item), false)
    end
    return "[" .. table.concat(parts, ",") .. "]"
end

--- SteamID64 depuis un objet Player.
function RC.SteamID64(ply)
    if not IsValid(ply) then return nil end
    return ply:SteamID64()
end

--- Position arrondie et serialisable.
function RC.Position(ply)
    if not IsValid(ply) then return nil end
    local position = ply:GetPos()
    if not position then return nil end
    return {
        x = math.Round(position.x * 10) / 10,
        y = math.Round(position.y * 10) / 10,
        z = math.Round(position.z * 10) / 10,
    }
end

--- Acces DarkRP sans dependance dure : renvoie nil si DarkRP est absent.
function RC.GetJob(ply)
    if not IsValid(ply) then return nil end
    if DarkRP and ply.getJobTable then
        local ok, job = pcall(function() return ply:getJobTable() end)
        if ok and istable(job) then
            return job.name
        end
    end
    if team and team.GetName then
        local ok, name = pcall(function() return team.GetName(ply:Team()) end)
        if ok and isstring(name) then return name end
    end
    return nil
end

function RC.GetMoney(ply)
    if not IsValid(ply) then return nil end
    if DarkRP and ply.getDarkRPVar then
        local ok, money = pcall(function() return ply:getDarkRPVar("money") end)
        if ok and isnumber(money) then return math.Round(money) end
    end
    return nil
end

function RC.GetConnectedAt(ply)
    if not IsValid(ply) then return nil end
    return ply.RedcoreConnectedAt
end
