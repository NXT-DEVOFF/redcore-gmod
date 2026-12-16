--[[
    REDCORE — autorun de chargement.
    Le dossier addon/redcore se depose tel quel dans garrysmod/addons/.
]]

AddCSLuaFile("redcore/sh_config.lua")
AddCSLuaFile("redcore/sh_util.lua")
AddCSLuaFile("redcore/cl_menu.lua")
AddCSLuaFile("redcore/cl_screen.lua")

include("redcore/sh_config.lua")
include("redcore/sh_util.lua")

if SERVER then
    include("redcore/sv_permissions.lua")
    include("redcore/sv_commands.lua")
    include("redcore/sv_anticheat.lua")
    include("redcore/sv_screen.lua")
    include("redcore/sv_agent.lua")
    include("redcore/sv_menu_net.lua")
else
    include("redcore/cl_menu.lua")
    include("redcore/cl_screen.lua")
end
