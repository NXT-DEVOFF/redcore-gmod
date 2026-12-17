--[[
    REDCORE — cl_menu.lua
    Menu Derma du staff, aux couleurs du site (noir profond, anthracite, rouge).
    Toutes les actions sont renvoyees au serveur qui revalide les permissions.
]]

local RC = REDCORE
local C = RC.Colors

local frame
local menuData = {}

local function paintPanel(panel, color)
    panel.Paint = function(self, width, height)
        surface.SetDrawColor(color)
        surface.DrawRect(0, 0, width, height)
    end
end

local function styleButton(button)
    button:SetFont("Trebuchet18")
    button:SetTextColor(C.ink)
    button.Paint = function(self, width, height)
        surface.SetDrawColor(self:IsHovered() and Color(38, 44, 58) or C.raised)
        surface.DrawRect(0, 0, width, height)
        surface.SetDrawColor(C.line)
        surface.DrawOutlinedRect(0, 0, width, height)
    end
end

local function newLabel(parent, value, color)
    local label = vgui.Create("DLabel", parent)
    label:SetText(value)
    label:SetTextColor(color or C.muted)
    label:SetFont("Trebuchet18")
    return label
end

local function action(actionName, steamId, argument)
    net.Start("redcore_action")
    net.WriteString(actionName)
    net.WriteString(steamId or "")
    net.WriteString(argument or "")
    net.SendToServer()
end

local function buildSelfTab(sheet)
    local panel = vgui.Create("DPanel")
    paintPanel(panel, C.surface)

    local title = newLabel(panel, "Votre profil", C.ink)
    title:SetFont("Trebuchet24")
    title:Dock(TOP)
    title:DockMargin(16, 16, 16, 8)

    local localPlayer = LocalPlayer()
    local rows = {
        { "Pseudo", localPlayer:Nick() },
        { "SteamID64", localPlayer:SteamID64() },
        { "Groupe", localPlayer:GetUserGroup() },
        { "Metier", RC.GetJob(localPlayer) or "—" },
    }

    for _, row in ipairs(rows) do
        local line = vgui.Create("DLabel", panel)
        line:SetText(row[1] .. " : " .. tostring(row[2]))
        line:SetTextColor(C.muted)
        line:SetFont("Trebuchet18")
        line:Dock(TOP)
        line:DockMargin(16, 2, 16, 2)
        line:SetTall(22)
    end

    local hint = newLabel(panel, "Menu REDCORE " .. tostring(menuData.version or ""), C.faint)
    hint:Dock(BOTTOM)
    hint:DockMargin(16, 4, 16, 12)

    return panel
end

local function buildPlayersTab(sheet)
    local panel = vgui.Create("DPanel")
    paintPanel(panel, C.surface)

    local bar = vgui.Create("DPanel", panel)
    bar:Dock(BOTTOM)
    bar:SetTall(44)
    bar:DockMargin(12, 0, 12, 12)
    paintPanel(bar, C.surface)

    local list = vgui.Create("DListView", panel)
    list:Dock(FILL)
    list:DockMargin(12, 12, 12, 8)
    list:SetMultiSelect(false)
    list:AddColumn("Joueur")
    list:AddColumn("SteamID64")
    list:AddColumn("Metier")
    list:AddColumn("Ping")
    list:SetHeaderHeight(28)
    list:SetDataHeight(24)

    list.Paint = function(self, width, height)
        surface.SetDrawColor(C.base)
        surface.DrawRect(0, 0, width, height)
        surface.SetDrawColor(C.line)
        surface.DrawOutlinedRect(0, 0, width, height)
    end

    for _, entry in ipairs(menuData.players or {}) do
        list:AddLine(entry.name, entry.steamId, entry.job, tostring(entry.ping) .. " ms")
    end

    local selectedSteam = nil
    list.OnRowSelected = function(_, _, row)
        selectedSteam = row:GetValue(2)
    end

    local function addButton(label, actionName, needsText)
        local button = vgui.Create("DButton", bar)
        button:SetText(label)
        button:Dock(LEFT)
        button:SetWide(104)
        button:DockMargin(0, 6, 6, 6)
        styleButton(button)
        button.DoClick = function()
            if actionName == "refresh" then
                action("refresh", "", "")
                return
            end
            if not selectedSteam then
                chat.AddText(C.warning, "[REDCORE] ", C.ink, "Selectionnez un joueur.")
                return
            end
            if needsText then
                Derma_StringRequest("REDCORE", "Motif / message :", "", function(value)
                    action(actionName, selectedSteam, value)
                end)
            else
                action(actionName, selectedSteam, "")
            end
        end
    end

    addButton("Expulser", "kick", true)
    addButton("Slay", "slay", false)
    addButton("Freeze", "freeze", false)
    addButton("Liberer", "unfreeze", false)
    addButton("Aller a", "goto", false)
    addButton("Ramer", "bring", false)
    addButton("Message", "message", true)
    addButton("Actualiser", "refresh", false)

    return panel
end

local function buildAnticheatTab(sheet)
    local panel = vgui.Create("DPanel")
    paintPanel(panel, C.surface)

    local antichat = menuData.anticheat or {}

    local title = newLabel(panel, "Anticheat REDCORE", C.ink)
    title:SetFont("Trebuchet24")
    title:Dock(TOP)
    title:DockMargin(16, 16, 16, 8)

    local rows = {
        { "Etat des detecteurs", antichat.enabled and "actifs" or "desactives" },
        { "Detections cette session", tostring(antichat.detections or 0) },
        { "En attente d'envoi", tostring(antichat.queued or 0) },
    }

    if istable(antichat.last) then
        rows[#rows + 1] = { "Derniere detection", tostring(antichat.last.ruleKey or "?") }
        rows[#rows + 1] = { "Joueur concerne", tostring(antichat.last.playerName or "?") }
        rows[#rows + 1] = { "Gravite", tostring(antichat.last.severity or "?") }
    end

    for _, row in ipairs(rows) do
        local line = newLabel(panel, row[1] .. " : " .. row[2], C.muted)
        line:Dock(TOP)
        line:DockMargin(16, 2, 16, 2)
        line:SetTall(22)
    end

    local note = newLabel(
        panel,
        "Les detections sont envoyees au backend pour validation humaine.\n"
            .. "Aucune sanction automatique n'est appliquee par l'addon.\n\n"
            .. "Seuils configurables : redcore_ac_speed_max, redcore_ac_damage_max,\n"
            .. "redcore_ac_headshot_ratio, redcore_ac_prop_limit, redcore_ac_chat_limit,\n"
            .. "redcore_ac_money_delta. Desactivez avec redcore_anticheat 0.",
        C.faint
    )
    note:Dock(BOTTOM)
    note:DockMargin(16, 8, 16, 12)
    note:SetWrap(true)
    note:SetAutoStretchVertical(true)

    return panel
end

local function buildReportsTab(sheet)
    local panel = vgui.Create("DPanel")
    paintPanel(panel, C.surface)

    local title = newLabel(panel, "Tickets et signalements", C.ink)
    title:SetFont("Trebuchet24")
    title:Dock(TOP)
    title:DockMargin(16, 16, 16, 8)

    local body = newLabel(
        panel,
        "Les reports sont envoyes avec /report depuis le chat.\n"
            .. "Ils arrivent dans REDCORE > Tickets, avec leur historique et leur suivi.\n"
            .. "Aucun ticket simule n'est cree cote jeu.",
        C.muted
    )
    body:Dock(TOP)
    body:DockMargin(16, 4, 16, 8)
    body:SetWrap(true)
    body:SetAutoStretchVertical(true)

    return panel
end

local function buildServerTab(sheet)
    local panel = vgui.Create("DPanel")
    paintPanel(panel, C.surface)

    local title = newLabel(panel, tostring(menuData.serverName or "Serveur"), C.ink)
    title:SetFont("Trebuchet24")
    title:Dock(TOP)
    title:DockMargin(16, 16, 16, 10)
    title:SetWrap(true)

    local rows = {
        { "Carte", tostring(menuData.map or "?") },
        { "Gamemode", tostring(menuData.gamemode or "?") },
        { "Joueurs", tostring(menuData.playerCount or 0) .. " / " .. tostring(menuData.maxPlayers or 0) },
        { "Agent configure", menuData.agentConfigured and "oui" or "non" },
        { "Agent connecte", menuData.agentOnline and "oui" or "non" },
        { "Dernier heartbeat", menuData.agentStatus and menuData.agentStatus.lastHeartbeatSec
            and (tostring(menuData.agentStatus.lastHeartbeatSec) .. " s") or "jamais" },
        { "Prefixe du jeton", menuData.agentStatus and tostring(menuData.agentStatus.tokenPrefix or "aucun") or "aucun" },
        { "API", tostring(menuData.apiUrl or "non renseignee") },
    }

    if menuData.agentStatus and menuData.agentStatus.lastError then
        rows[#rows + 1] = { "Derniere erreur", tostring(menuData.agentStatus.lastError) }
    end
    if menuData.agentStatus and menuData.agentStatus.problemText then
        rows[#rows + 1] = { "Configuration", tostring(menuData.agentStatus.problemText) }
    end

    for _, row in ipairs(rows) do
        local line = newLabel(panel, row[1] .. " : " .. row[2], C.muted)
        line:Dock(TOP)
        line:DockMargin(16, 2, 16, 2)
        line:SetTall(22)
    end

    return panel
end

local function buildSettingsTab(sheet)
    local panel = vgui.Create("DPanel")
    paintPanel(panel, C.surface)

    local title = newLabel(panel, "Configuration de l'agent", C.ink)
    title:SetFont("Trebuchet24")
    title:Dock(TOP)
    title:DockMargin(16, 16, 16, 8)

    local body = newLabel(
        panel,
        "Les ConVars se configurent dans server.cfg :\n"
            .. "redcore_api_url, redcore_server_id, redcore_token,\n"
            .. "redcore_staff_groups, redcore_allow_console.\n\n"
            .. "Diagnostic en console serveur : redcore_status (etat et configuration)\n"
            .. "et redcore_test (heartbeat immediat).\n\n"
            .. "Aucune modification n'est appliquee depuis ce menu : le serveur\n"
            .. "reste la source de verite de sa configuration.",
        C.muted
    )
    body:Dock(TOP)
    body:DockMargin(16, 4, 16, 8)
    body:SetWrap(true)
    body:SetAutoStretchVertical(true)

    return panel
end

local function buildToolsTab(sheet)
    local panel = vgui.Create("DPanel")
    paintPanel(panel, C.surface)

    local function addTool(label, callback)
        local button = vgui.Create("DButton", panel)
        button:SetText(label)
        button:Dock(TOP)
        button:SetTall(34)
        button:DockMargin(16, 8, 16, 0)
        styleButton(button)
        button.DoClick = callback
    end

    addTool("Copier mon SteamID64", function()
        SetClipboardText(LocalPlayer():SteamID64())
        chat.AddText(C.success, "[REDCORE] ", C.ink, "SteamID64 copie.")
    end)

    addTool("Ouvrir le panneau REDCORE", function()
        if isstring(menuData.apiUrl) and string.match(menuData.apiUrl, "^https?://") then
            gui.OpenURL(menuData.apiUrl)
        else
            chat.AddText(C.warning, "[REDCORE] ", C.ink, "URL de l'API non configuree.")
        end
    end)

    addTool("Rafraichir les donnees", function()
        action("refresh", "", "")
    end)

    addTool("Fermer le menu", function()
        if IsValid(frame) then frame:Close() end
    end)

    return panel
end

local function buildFrame()
    if IsValid(frame) then
        frame:Remove()
    end

    frame = vgui.Create("DFrame")
    frame:SetSize(math.min(980, ScrW() - 80), math.min(620, ScrH() - 80))
    frame:Center()
    frame:SetTitle("")
    frame:MakePopup()
    frame:SetDraggable(true)
    frame:ShowCloseButton(false)
    frame.Paint = function(self, width, height)
        surface.SetDrawColor(C.base)
        surface.DrawRect(0, 0, width, height)
        surface.SetDrawColor(C.line)
        surface.DrawOutlinedRect(0, 0, width, height)
        surface.SetDrawColor(C.accent)
        surface.DrawRect(0, 0, 4, height)
        draw.SimpleText("REDCORE", "Trebuchet24", 20, 18, C.accentBright)
        draw.SimpleText("Centre de commandement", "Trebuchet18", 20, 44, C.faint)
    end

    local close = vgui.Create("DButton", frame)
    close:SetText("X")
    close:SetSize(28, 24)
    close:SetPos(frame:GetWide() - 38, 12)
    close:SetTextColor(C.muted)
    close.Paint = function(self, width, height)
        surface.SetDrawColor(self:IsHovered() and C.danger or C.raised)
        surface.DrawRect(0, 0, width, height)
    end
    close.DoClick = function()
        frame:Close()
    end

    local sheet = vgui.Create("DPropertySheet", frame)
    sheet:Dock(FILL)
    sheet:DockMargin(12, 64, 12, 12)
    sheet.Paint = function(self, width, height)
        surface.SetDrawColor(C.surface)
        surface.DrawRect(0, 0, width, height)
    end

    sheet:AddSheet("SELF", buildSelfTab(sheet), "icon16/user.png")
    sheet:AddSheet("PLAYERS", buildPlayersTab(sheet), "icon16/group.png")
    sheet:AddSheet("ANTICHEAT", buildAnticheatTab(sheet), "icon16/shield.png")
    sheet:AddSheet("REPORTS", buildReportsTab(sheet), "icon16/comments.png")
    sheet:AddSheet("SERVER", buildServerTab(sheet), "icon16/server.png")
    sheet:AddSheet("SETTINGS", buildSettingsTab(sheet), "icon16/wrench.png")
    sheet:AddSheet("TOOLS", buildToolsTab(sheet), "icon16/bricks.png")
end

net.Receive("redcore_menu_data", function()
    local raw = net.ReadString() or ""
    local parsed = RC.DecodeJson(raw)
    if istable(parsed) then
        menuData = parsed
        if IsValid(frame) then buildFrame() end
    end
end)

net.Receive("redcore_open_menu", function()
    buildFrame()
end)

net.Receive("redcore_action_result", function()
    local ok = net.ReadBool()
    local message = net.ReadString()
    chat.AddText(ok and C.success or C.danger, "[REDCORE] ", C.ink, message)
end)
