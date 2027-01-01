-- WoWBis · Núcleo: SavedVariables, eventos, slash commands
local addonName, W = ...

WoWBisDB = WoWBisDB or { version = 1, history = {}, settings = {} }

local function initDB()
  WoWBisDB = WoWBisDB or {}
  WoWBisDB.version = WoWBisDB.version or 1
  WoWBisDB.history = WoWBisDB.history or {}
  WoWBisDB.settings = WoWBisDB.settings or {}
  W.Session.Load()
  if W.Sync and W.Sync.RegisterPrefix then W.Sync.RegisterPrefix() end
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("ADDON_LOADED")
frame:RegisterEvent("PLAYER_LOGIN")
frame:RegisterEvent("CHAT_MSG_ADDON")
frame:RegisterEvent("LOOT_OPENED")
frame:RegisterEvent("CHAT_MSG_LOOT")
frame:RegisterEvent("ENCOUNTER_END")

local initialized = false

local function extractItemId(text)
  if type(text) ~= "string" then return nil end
  local id = string.match(text, "item:(%d+)")
  if not id then id = string.match(text, "item%%3a(%d+)") end
  return tonumber(id)
end

local function handleLootLink(text, source)
  if not W.Session.active then return end
  local itemId = extractItemId(text)
  if not itemId then return end
  if not W.Session.ItemInfo(itemId) then return end
  if W.Session.QueueHasItem(itemId) or W.Session.RecentlyAwarded(itemId, 45) then return end
  local ok = W.Session.AddDrop(itemId, nil, source)
  if ok then
    W.Compat.Print("Drop detectado: " .. W.Session.ItemName(itemId))
    if W.RefreshUI then W.RefreshUI() end
  end
end

frame:SetScript("OnEvent", function(self, event, ...)
  if event == "ADDON_LOADED" then
    local name = ...
    if name == addonName and not initialized then
      initialized = true
      initDB()
    end
  elseif event == "PLAYER_LOGIN" then
    if not initialized then
      initialized = true
      initDB()
    end
    if W.UI and W.UI.Init then W.UI.Init() end
  elseif event == "CHAT_MSG_ADDON" then
    local prefix, msg, channel, sender = ...
    if W.Sync then W.Sync.OnAddonMessage(prefix, msg, channel, sender) end
  elseif event == "LOOT_OPENED" then
    if W.Session.active then
      for _, link in ipairs(W.Compat.LootLinks()) do
        handleLootLink(link, "loot")
      end
    end
  elseif event == "CHAT_MSG_LOOT" then
    local msg = ...
    handleLootLink(msg, "chat")
  elseif event == "ENCOUNTER_END" then
    local a1, a2 = ...
    local bossName = type(a1) == "string" and a1 or (type(a2) == "string" and a2 or nil)
    if bossName then
      W.lastBossName = bossName
      if W.Session.active then
        W.lastBossKey = W.Session.FindBossByName(bossName)
      end
    end
  end
end)

-- ---------------------------------------------------------------------------
-- Slash commands
-- ---------------------------------------------------------------------------

local function probe()
  local build = W.Compat.BUILD or {}
  W.Compat.Print(string.format(
    "Build: %s (%s) · interfaz %s · Lua %s · locale %s",
    tostring(build[1]), tostring(build[2]), tostring(build[4]), _VERSION, W.Compat.Locale()
  ))
  local buffs = W.Compat.GetBuffs("player")
  W.Compat.Print("Buffs activos de tu personaje (" .. #buffs .. "):")
  for _, b in ipairs(buffs) do
    W.Compat.Print(string.format("  - %s | spellId=%s", tostring(b.name), tostring(b.spellId)))
  end
  local session = W.Session.active
  if not session then
    W.Compat.Print("No hay sesión activa: los buffs se muestran igualmente para mapear auras en data/consumables.json.")
    return
  end
  local flaskKey, elixirs = W.Consumables.MatchBuffs(session, buffs)
  local flaskName = flaskKey and W.Consumables.NameByKey(session, flaskKey) or "ninguno"
  W.Compat.Print("Detección: frasco=" .. tostring(flaskName) .. " (" .. tostring(flaskKey or "—") .. ")" ..
    " · elixires=" .. (#elixirs > 0 and table.concat(elixirs, ", ") or "ninguno"))
  if flaskKey then
    local def = W.Consumables.DefByKey(session, flaskKey)
    if def and def.bonusZonesOnly then
      W.Compat.Print("Aviso: es un frasco natural; cuenta como frasco, pero solo da el bono principal en Hyjal/Barrow Deeps.")
    end
  end
end

SLASH_WOWBIS1 = "/wb"
SLASH_WOWBIS2 = "/wowbis"
SlashCmdList["WOWBIS"] = function(input)
  local cmd = string.lower(string.match(input or "", "^%s*(%S*)"))
  if cmd == "probe" then
    probe()
    return
  end
  if cmd == "help" then
    W.Compat.Print("/wb → abrir la ventana · /wb probe → mostrar build, locale y buffs (para mapear auras) · /wb host → tomar control de la sesión · /wb export → mostrar código de sesión")
    return
  end
  if cmd == "host" then
    if W.Session.active and W.Sync then W.Sync.TakeHost() end
    return
  end
  if cmd == "export" then
    if W.Session.active and W.UI and W.UI.ShowExport then
      W.UI.Open()
      W.UI.ShowExport()
    else
      W.Compat.Print("No hay sesión activa.")
    end
    return
  end
  if W.UI then W.UI.Open() end
end

W.Core = { Probe = probe }
