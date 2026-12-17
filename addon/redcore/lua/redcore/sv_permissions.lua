--[[ REDCORE — sv_permissions.lua : autorisation cote serveur du menu ]]

local RC = REDCORE

local function groupAllowed(ply)
    local config = RC.GetConfig()
    local group = string.lower(ply:GetUserGroup() or "")
    if config.staffGroups[group] then return true end

    -- ULX : si present, on interroge son systeme de groupes.
    if ULib and ULib.ucl and ULib.ucl.query then
        local ok, allowed = pcall(function()
            return ULib.ucl.query(ply, "redcore_use")
        end)
        if ok and allowed then return true end
    end

    return false
end

--- Verifie qu'un joueur peut ouvrir le menu et executer des actions.
--- Toujours appele cote serveur : l'interface n'est jamais la seule protection.
function RC.IsStaff(ply)
    if not IsValid(ply) then return false end
    if ply:IsSuperAdmin() or ply:IsAdmin() then return true end
    return groupAllowed(ply)
end

function RC.CanTarget(ply, target)
    if not IsValid(ply) or not IsValid(target) then return false end
    if ply == target then return false end
    if target:IsSuperAdmin() and not ply:IsSuperAdmin() then return false end
    return true
end

local DENIED_COOLDOWN = 3

function RC.Denied(ply, action)
    if IsValid(ply) then
        local now = CurTime()
        if ply.RedcoreLastDeniedAt and now - ply.RedcoreLastDeniedAt < DENIED_COOLDOWN then return end
        ply.RedcoreLastDeniedAt = now
    end
    RC.Log("%s a tente une action non autorisee (%s).", IsValid(ply) and ply:Nick() or "inconnu", tostring(action))
    if IsValid(ply) then
        ply:ChatPrint(RC.Prefix .. " Action refusee : permissions insuffisantes.")
    end
end
