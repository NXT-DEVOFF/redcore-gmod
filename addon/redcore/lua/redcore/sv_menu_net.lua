--[[ REDCORE — sv_menu_net.lua : commande /redcore et synchronisation du menu ]]

local RC = REDCORE

util.AddNetworkString("redcore_open_menu")
util.AddNetworkString("redcore_menu_data")
util.AddNetworkString("redcore_action")
util.AddNetworkString("redcore_action_result")

local function sendMenuData(ply)
    if not IsValid(ply) then return end

    local config = RC.GetConfig()
    local players = {}
    for _, target in ipairs(player.GetAll()) do
        if IsValid(target) and not target:IsBot() then
            players[#players + 1] = {
                name = target:Nick(),
                steamId = target:SteamID64(),
                job = RC.GetJob(target) or "—",
                ping = math.Round(target:Ping() or 0),
                staff = RC.IsStaff(target),
            }
        end
    end

    net.Start("redcore_menu_data")
    net.WriteString(util.TableToJSON({
        serverName = GetHostName(),
        map = game.GetMap(),
        gamemode = engine.ActiveGamemode(),
        playerCount = #player.GetAll(),
        maxPlayers = game.MaxPlayers(),
        agentConfigured = RC.IsConfigured(),
        agentOnline = RC.AgentOnline(),
        agentStatus = RC.GetAgentStatus(),
        apiUrl = config.apiUrl,
        version = RC.Version,
        anticheat = RC.GetAnticheatSummary and RC.GetAnticheatSummary() or nil,
        players = players,
    }, false))
    net.Send(ply)
end

function RC.OpenMenu(ply)
    if not IsValid(ply) then return end
    if not RC.IsStaff(ply) then
        RC.Denied(ply, "open_menu")
        return
    end
    sendMenuData(ply)
    net.Start("redcore_open_menu")
    net.Send(ply)
end

hook.Add("PlayerSay", "RedcoreChatCommands", function(ply, message)
    local normalized = string.lower(string.Trim(message or ""))
    if normalized == "/redcore" or normalized == "!redcore" then
        RC.OpenMenu(ply)
        return ""
    end

    local reportMessage = string.match(message or "", "^[/!]%s*[Rr][Ee][Pp][Oo][Rr][Tt]%s+(.+)$")
    if reportMessage and string.Trim(reportMessage) ~= "" then
        if RC.IsMuted(ply) then
            ply:ChatPrint(RC.Prefix .. " Vous etes mute : le report est ignore.")
            return ""
        end
        local now = CurTime()
        if ply.RedcoreLastReport and now - ply.RedcoreLastReport < 60 then
            ply:ChatPrint(RC.Prefix .. " Patientez avant d'envoyer un nouveau report.")
            return ""
        end
        ply.RedcoreLastReport = now
        RC.ReportTicket(ply, string.Trim(reportMessage), function(ok)
            if not IsValid(ply) then return end
            if ok then
                ply:ChatPrint(RC.Prefix .. " Report transmis au staff.")
            else
                ply.RedcoreLastReport = nil
                ply:ChatPrint(RC.Prefix .. " Report non envoye : reessayez dans quelques instants.")
            end
        end)
        return ""
    end

    if RC.IsMuted(ply) then
        ply:ChatPrint(RC.Prefix .. " Vous etes mute sur ce serveur.")
        return ""
    end
end)

concommand.Add("redcore_menu", function(ply)
    if IsValid(ply) then
        RC.OpenMenu(ply)
    else
        MsgC(RC.Colors.accent, RC.Prefix, RC.Colors.ink, " Commande reservee aux joueurs (utilisez /redcore).\n")
    end
end)

--- Redemarre l'agent sans redemarrer le serveur. Le moteur re-execute server.cfg
--- (ou servercfgfile) pour recharger les ConVars, puis l'agent demarre.
concommand.Add("redcore_restart", function(ply)
    if IsValid(ply) and not RC.IsStaff(ply) then
        RC.Denied(ply, "redcore_restart")
        return
    end
    RC.ReexecServerCfgAndStartAgent("RedcoreAgentRestart")
end)

local function printAgentLine(ply, message)
    if IsValid(ply) then
        ply:ChatPrint(message)
    else
        MsgC(RC.Colors.ink, message, "\n")
    end
end

--- Diagnostic lisible en console serveur ou par un staff : aucune valeur
--- secrete complete n'est affichee.
concommand.Add("redcore_status", function(ply)
    if IsValid(ply) and not RC.IsStaff(ply) then
        RC.Denied(ply, "redcore_status")
        return
    end

    local status = RC.GetAgentStatus()
    local lines = {
        string.format("%s Agent : %s", RC.Prefix, status.online and "connecte" or "hors ligne"),
        string.format("%s API : %s", RC.Prefix, status.apiUrl ~= "" and status.apiUrl or "non renseignee"),
        string.format("%s Serveur : %s", RC.Prefix, status.serverId ~= "" and status.serverId or "non renseigne"),
        string.format("%s Jeton : %s", RC.Prefix, status.tokenPrefix ~= "" and (status.tokenPrefix .. "...") or "absent"),
        string.format("%s Dernier heartbeat : %s", RC.Prefix, status.lastHeartbeatSec and (tostring(status.lastHeartbeatSec) .. " s") or "jamais"),
        string.format("%s Dernier HTTP : %s", RC.Prefix, tostring(status.lastHttpStatus or 0)),
        string.format("%s Derniere erreur : %s", RC.Prefix, status.lastError or "aucune"),
        string.format("%s Configuration : %s", RC.Prefix, status.problemText or "ok"),
    }
    for _, line in ipairs(lines) do
        printAgentLine(ply, line)
    end
end)

concommand.Add("redcore_test", function(ply)
    if IsValid(ply) and not RC.IsStaff(ply) then
        RC.Denied(ply, "redcore_test")
        return
    end
    printAgentLine(ply, RC.Prefix .. " Test heartbeat envoye...")
    RC.TestAgent()
end)

local ACTION_COOLDOWN = 0.25

net.Receive("redcore_action", function(_, ply)
    if not IsValid(ply) then return end
    if not RC.IsStaff(ply) then
        RC.Denied(ply, "menu_action")
        return
    end
    local now = CurTime()
    if ply.RedcoreLastActionAt and now - ply.RedcoreLastActionAt < ACTION_COOLDOWN then return end
    ply.RedcoreLastActionAt = now

    local action = net.ReadString()
    local targetSteam = net.ReadString()
    local argument = net.ReadString()

    local called, ok, message = pcall(RC.ExecuteMenuAction, ply, action, targetSteam, argument)
    if not called then
        ok = false
        message = "Action refusee : erreur interne de l'agent."
    end

    net.Start("redcore_action_result")
    net.WriteBool(ok == true)
    net.WriteString(tostring(message or ""))
    net.Send(ply)

    pcall(sendMenuData, ply)
end)
