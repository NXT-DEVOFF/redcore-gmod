--[[
    REDCORE — agent Garry's Mod
    sh_config.lua : configuration, ConVars et constantes partagees.

    Ces ConVars sont creees uniquement cote serveur (jamais repliquees vers
    les clients) : le jeton n'est JAMAIS envoye a un client. Seul le serveur
    de jeu le transmet au backend REDCORE dans les en-tetes HTTP.
]]

REDCORE = REDCORE or {}
local RC = REDCORE

RC.Version = "0.2.4"

if SERVER then
    CreateConVar("redcore_api_url", "", FCVAR_ARCHIVE, "URL de base de l'API REDCORE (ex. http://panel:4000)")
    CreateConVar("redcore_server_id", "", FCVAR_ARCHIVE, "Identifiant du serveur dans REDCORE")
    CreateConVar("redcore_token", "", FCVAR_ARCHIVE + FCVAR_PROTECTED, "Jeton agent REDCORE (a conserver secret)")
    CreateConVar("redcore_staff_groups", "superadmin,admin", FCVAR_ARCHIVE, "Groupes ULX/vanilla autorises a ouvrir le menu")
    CreateConVar("redcore_allow_console", "1", FCVAR_ARCHIVE, "Autorise l'execution de commandes console distantes")
    CreateConVar("redcore_allow_lua", "0", FCVAR_ARCHIVE, "Autorise l'execution des deploiements Lua approuves (0 par defaut)")
    CreateConVar("redcore_heartbeat_interval", "15", FCVAR_ARCHIVE, "Intervalle de heartbeat en secondes (minimum 5)")
    CreateConVar("redcore_players_interval", "10", FCVAR_ARCHIVE, "Intervalle d'envoi des joueurs en secondes (minimum 5)")
    CreateConVar("redcore_debug", "0", FCVAR_ARCHIVE, "Journalisation verbeuse cote serveur")

    -- Anticheat : observation par defaut, aucune sanction automatique cote Lua.
    CreateConVar("redcore_anticheat", "1", FCVAR_ARCHIVE, "Active les detecteurs anticheat (1/0)")
    CreateConVar("redcore_ac_speed_max", "850", FCVAR_ARCHIVE, "Vitesse horizontale maximale en unites/seconde")
    CreateConVar("redcore_ac_damage_max", "300", FCVAR_ARCHIVE, "Degats unitaires maximaux avant alerte")
    CreateConVar("redcore_ac_headshot_ratio", "0.85", FCVAR_ARCHIVE, "Ratio de tirs a la tete a partir duquel alerter")
    CreateConVar("redcore_ac_min_hits", "15", FCVAR_ARCHIVE, "Nombre minimum de tirs avant analyse du ratio")
    CreateConVar("redcore_ac_prop_limit", "25", FCVAR_ARCHIVE, "Props maximum par joueur sur 10 secondes")
    CreateConVar("redcore_ac_chat_limit", "8", FCVAR_ARCHIVE, "Messages maximum par joueur sur 10 secondes")
    CreateConVar("redcore_ac_money_delta", "250000", FCVAR_ARCHIVE, "Gain d'argent DarkRP maximal sans transaction")

    -- GMod execute server.cfg avant de charger les addons : nos ConVars n'existent
    -- pas encore et les lignes redcore_* sont ignorees. Lua ne peut pas relire
    -- server.cfg (file.Open le refuse) : on demande donc au moteur de re-executer
    -- le fichier de configuration serveur apres le chargement de l'addon.

    --- Nom du fichier de configuration serveur (ConVar servercfgfile).
    function RC.GetServerCfgFileName()
        local cfgVar = GetConVar("servercfgfile")
        if cfgVar then
            local configured = string.match(cfgVar:GetString() or "", "^%s*(.-)%s*$")
            if configured ~= "" then
                return configured
            end
        end
        return "server.cfg"
    end

    --- Vrai si une ConVar d'identification a deja une valeur (configuration
    --- deja chargee, par exemple apres un changement de carte).
    function RC.HasStoredConfig()
        for _, name in ipairs({ "redcore_api_url", "redcore_server_id", "redcore_token" }) do
            local cv = GetConVar(name)
            if cv and string.Trim(cv:GetString() or "") ~= "" then
                return true
            end
        end
        return false
    end

    --- Demande au moteur de re-executer server.cfg (ou servercfgfile).
    --- Retourne le nom du fichier transmis a la commande exec.
    function RC.ExecServerCfg()
        local fileName = RC.GetServerCfgFileName()
        RunConsoleCommand("exec", fileName)
        return fileName
    end

    --- Vrai si server.cfg doit etre re-execute au demarrage : une seule
    --- verification par etat Lua, et seulement si les ConVars ne sont pas deja
    --- renseignees apres le chargement Lua.
    function RC.NeedsServerCfgAutoLoad()
        -- Etat Lua uniquement : un rechargement Lua (changement de carte) reinitialise le drapeau.
        if RC.ServerCfgAutoLoadChecked then return false end
        RC.ServerCfgAutoLoadChecked = true
        return not RC.HasStoredConfig()
    end
end

function RC.Trim(value)
    return (string.Trim(value or ""))
end

function RC.StripTrailingSlash(url)
    return (string.gsub(url or "", "/+$", ""))
end

--- L'addon ajoute /api/agent : une URL collee avec /api creerait /api/api/agent.
function RC.NormalizeApiUrl(url)
    local normalized = RC.StripTrailingSlash(RC.Trim(url or ""))
    if string.sub(normalized, -4) == "/api" then
        normalized = string.sub(normalized, 1, #normalized - 4)
    end
    return normalized
end

function RC.GetConfig()
    if not SERVER then
        return {
            apiUrl = "",
            serverId = "",
            token = "",
            staffGroups = {},
            allowConsole = false,
            allowLua = false,
            heartbeat = 15,
            players = 10,
            debug = false,
            anticheat = false,
            acSpeedMax = 850,
            acDamageMax = 300,
            acHeadshotRatio = 0.85,
            acMinHits = 15,
            acPropLimit = 25,
            acChatLimit = 8,
            acMoneyDelta = 250000,
        }
    end

    local rawApiUrl = RC.Trim(GetConVar("redcore_api_url"):GetString())
    local apiUrl = RC.NormalizeApiUrl(rawApiUrl)
    RC.ApiUrlNormalized = rawApiUrl ~= "" and rawApiUrl ~= apiUrl

    return {
        apiUrl = apiUrl,
        serverId = RC.Trim(GetConVar("redcore_server_id"):GetString()),
        token = RC.Trim(GetConVar("redcore_token"):GetString()),
        staffGroups = RC.ParseGroups(GetConVar("redcore_staff_groups"):GetString()),
        allowConsole = GetConVar("redcore_allow_console"):GetBool(),
        allowLua = GetConVar("redcore_allow_lua"):GetBool(),
        heartbeat = math.max(5, GetConVar("redcore_heartbeat_interval"):GetInt()),
        players = math.max(5, GetConVar("redcore_players_interval"):GetInt()),
        debug = GetConVar("redcore_debug"):GetBool(),
        anticheat = GetConVar("redcore_anticheat"):GetBool(),
        acSpeedMax = math.max(300, GetConVar("redcore_ac_speed_max"):GetInt()),
        acDamageMax = math.max(100, GetConVar("redcore_ac_damage_max"):GetInt()),
        acHeadshotRatio = math.Clamp(GetConVar("redcore_ac_headshot_ratio"):GetFloat(), 0.5, 1),
        acMinHits = math.max(5, GetConVar("redcore_ac_min_hits"):GetInt()),
        acPropLimit = math.max(5, GetConVar("redcore_ac_prop_limit"):GetInt()),
        acChatLimit = math.max(3, GetConVar("redcore_ac_chat_limit"):GetInt()),
        acMoneyDelta = math.max(1000, GetConVar("redcore_ac_money_delta"):GetInt()),
    }
end

function RC.ParseGroups(raw)
    local groups = {}
    for entry in string.gmatch(raw or "", "([^,%s]+)") do
        groups[string.lower(entry)] = true
    end
    return groups
end

function RC.ValidateConfig()
    local config = RC.GetConfig()
    local problems = {}

    if config.apiUrl == "" then
        problems[#problems + 1] = "redcore_api_url est vide."
    elseif not string.match(config.apiUrl, "^https?://") then
        problems[#problems + 1] = "redcore_api_url doit commencer par http:// ou https://."
    end

    if config.serverId == "" then
        problems[#problems + 1] = "redcore_server_id est vide."
    elseif #config.serverId < 8 then
        problems[#problems + 1] = "redcore_server_id semble trop court."
    end

    if config.token == "" then
        problems[#problems + 1] = "redcore_token est vide."
    elseif string.sub(config.token, 1, 5) ~= "rcag_" then
        problems[#problems + 1] = "redcore_token doit commencer par rcag_."
    end

    return #problems == 0, problems, config
end

function RC.IsConfigured()
    if not SERVER then return false end
    local ok = RC.ValidateConfig()
    return ok
end

-- Palette identique au site (noir profond, anthracite, rouge accent).
RC.Colors = {
    void = Color(6, 7, 10),
    base = Color(10, 11, 16),
    surface = Color(15, 17, 23),
    raised = Color(20, 24, 33),
    line = Color(35, 41, 54),
    ink = Color(243, 245, 249),
    muted = Color(155, 164, 180),
    faint = Color(109, 119, 137),
    accent = Color(225, 29, 46),
    accentBright = Color(255, 51, 71),
    success = Color(46, 204, 113),
    warning = Color(245, 165, 36),
    danger = Color(255, 77, 94),
}

RC.Prefix = "[REDCORE]"
