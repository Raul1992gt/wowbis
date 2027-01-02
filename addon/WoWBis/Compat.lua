-- WoWBis · Capa de compatibilidad con WoW Forever (1.60.x, Lua 5.1)
local _, W = ...

W.Compat = {}
local C = W.Compat

C.BUILD = { GetBuildInfo() }
C.INTERFACE = 16001

function C.Print(msg)
  DEFAULT_CHAT_FRAME:AddMessage("|cff00ccff[WoWBis]|r " .. tostring(msg))
end

function C.Now()
  return time()
end

function C.IsoNow(t)
  -- Conversión manual a UTC: os.date("!...") no se comporta igual en todos los
  -- clientes/embebidos Lua. Algoritmo civil_from_days (epoch Unix -> fecha).
  t = math.floor(tonumber(t) or time())
  local days = math.floor(t / 86400)
  local secs = t - days * 86400
  local hour = math.floor(secs / 3600)
  local minute = math.floor((secs % 3600) / 60)
  local second = secs % 60
  local z = days + 719468
  local era = math.floor(z / 146097)
  local doe = z - era * 146097
  local yoe = math.floor((doe - math.floor(doe / 1460) + math.floor(doe / 36524) - math.floor(doe / 146096)) / 365)
  local year = yoe + era * 400
  local doy = doe - (365 * yoe + math.floor(yoe / 4) - math.floor(yoe / 100))
  local mp = math.floor((5 * doy + 2) / 153)
  local day = doy - math.floor((153 * mp + 2) / 5) + 1
  local month = mp + (mp < 10 and 3 or -9)
  if month <= 2 then year = year + 1 end
  return string.format("%04d-%02d-%02dT%02d:%02d:%02dZ", year, month, day, hour, minute, second)
end

function C.PlayerName()
  local name = UnitName("player")
  if not name and UnitFullName then
    name = UnitFullName("player")
  end
  return name or "Desconocido"
end

function C.Locale()
  return (GetLocale and GetLocale()) or "enUS"
end

function C.After(seconds, fn)
  if C_Timer and C_Timer.After then
    C_Timer.After(seconds, fn)
  else
    local frame = CreateFrame("Frame")
    local elapsed = 0
    frame:SetScript("OnUpdate", function(self, dt)
      elapsed = elapsed + dt
      if elapsed >= seconds then
        self:SetScript("OnUpdate", nil)
        fn()
      end
    end)
  end
end

function C.Round(n, decimals)
  local mult = 10 ^ (decimals or 1)
  return math.floor((tonumber(n) or 0) * mult + 0.5) / mult
end

-- ---------------------------------------------------------------------------
-- Objetos
-- ---------------------------------------------------------------------------

local function itemInfoModern(itemId)
  if not itemId then return nil end
  if C_Item and C_Item.GetItemInfo then
    local ok, name, link, quality, _, _, _, _, _, _, texture = pcall(C_Item.GetItemInfo, itemId)
    if ok and name then return name, link, quality, texture end
  end
  return nil
end

function C.ItemName(itemId, fallback)
  local name = itemInfoModern(itemId)
  if name then return name end
  if itemId and GetItemInfo then
    local ok, n = pcall(GetItemInfo, itemId)
    if ok and n then return n end
  end
  return fallback or ("Objeto #" .. tostring(itemId))
end

function C.ItemLink(itemId, fallbackName)
  local name, link = itemInfoModern(itemId)
  if link then return link end
  if itemId and GetItemInfo then
    local ok, n, l = pcall(GetItemInfo, itemId)
    if ok and l then return l end
  end
  if itemId and C_Item and C_Item.GetItemLinkByID then
    local ok, l = pcall(C_Item.GetItemLinkByID, itemId)
    if ok and l then return l end
  end
  return fallbackName or ("Objeto #" .. tostring(itemId))
end

function C.ItemIcon(itemId)
  if not itemId then return 134400 end
  local _, _, _, texture = itemInfoModern(itemId)
  if texture then return texture end
  if C_Item and C_Item.GetItemIconByID then
    local ok, icon = pcall(C_Item.GetItemIconByID, itemId)
    if ok and icon then return icon end
  end
  if GetItemInfo then
    local ok, _, _, _, _, _, _, _, _, _, icon = pcall(GetItemInfo, itemId)
    if ok and icon then return icon end
  end
  if GetItemIcon then
    local ok, icon = pcall(GetItemIcon, itemId)
    if ok and icon then return icon end
  end
  return 134400
end

function C.ItemQualityColor(quality)
  local q = tonumber(quality) or 4
  local colors = {
    [0] = { 0.62, 0.62, 0.62 },
    [1] = { 1, 1, 1 },
    [2] = { 0.12, 1, 0 },
    [3] = { 0, 0.44, 0.87 },
    [4] = { 0.64, 0.21, 0.93 },
    [5] = { 1, 0.5, 0 },
  }
  local c = colors[q] or colors[4]
  return c[1], c[2], c[3]
end

-- ---------------------------------------------------------------------------
-- Auras / buffs
-- ---------------------------------------------------------------------------

local function buffsModern(unit)
  local out = {}
  if C_UnitAuras and C_UnitAuras.GetAuraDataByIndex then
    for i = 1, 64 do
      local ok, aura = pcall(C_UnitAuras.GetAuraDataByIndex, unit, i, "HELPFUL")
      if not ok or not aura then break end
      out[#out + 1] = { name = aura.name, spellId = aura.spellId }
    end
    return out
  end
  return nil
end

local function buffsLegacy(unit)
  local out = {}
  for i = 1, 64 do
    local t = { UnitBuff(unit, i) }
    if not t[1] then break end
    local spellId = nil
    for idx = 10, #t do
      local v = t[idx]
      if type(v) == "number" and v > 0 and v < 100000000 then
        spellId = v
        break
      end
    end
    out[#out + 1] = { name = t[1], spellId = spellId }
  end
  return out
end

function C.GetBuffs(unit)
  local modern = buffsModern(unit)
  if modern then return modern end
  return buffsLegacy(unit)
end

function C.UnitInRange(unit)
  if unit == "player" then return true end
  if UnitInRange then
    local ok, inRange = pcall(UnitInRange, unit)
    if ok then return inRange end
  end
  if UnitIsUnit then
    local ok, same = pcall(UnitIsUnit, unit, "player")
    if ok and same then return true end
  end
  return true
end

-- ---------------------------------------------------------------------------
-- Carga / botín
-- ---------------------------------------------------------------------------

function C.LootLinks()
  local links = {}
  if C_Loot and C_Loot.GetLootSlotLink then
    for i = 1, 40 do
      local ok, link = pcall(C_Loot.GetLootSlotLink, i)
      if ok and link then links[#links + 1] = link end
    end
    return links
  end
  if GetNumLootItems and GetLootSlotLink then
    for i = 1, GetNumLootItems() do
      local link = GetLootSlotLink(i)
      if link then links[#links + 1] = link end
    end
  end
  return links
end

-- ---------------------------------------------------------------------------
-- Mensajes de addon
-- ---------------------------------------------------------------------------

function C.SyncChannel()
  if IsInRaid and IsInRaid() then return "RAID" end
  if IsInGroup and IsInGroup() then return "PARTY" end
  if IsInGuild and IsInGuild() then return "GUILD" end
  return nil
end

function C.RegisterPrefix(prefix)
  if C_ChatInfo and C_ChatInfo.RegisterAddonMessagePrefix then
    pcall(C_ChatInfo.RegisterAddonMessagePrefix, prefix)
  elseif RegisterAddonMessagePrefix then
    pcall(RegisterAddonMessagePrefix, prefix)
  end
end

function C.SendAddon(prefix, msg, channel, target)
  if not channel then return false end
  if C_ChatInfo and C_ChatInfo.SendAddonMessage then
    local ok, res = pcall(C_ChatInfo.SendAddonMessage, prefix, msg, channel, target)
    if not ok or res == false then return false end
    -- En clientes modernos devuelve un enum: 0 = Success.
    if type(res) == "number" and res ~= 0 then return false end
    return true
  end
  if SendAddonMessage then
    -- La API clásica de 1.x no admite whispers de addon: devolvemos false para
    -- que el llamante use el canal de grupo con destinatario explícito.
    if channel == "WHISPER" then return false end
    local ok, res = pcall(SendAddonMessage, prefix, msg, channel, target)
    return ok and res ~= false
  end
  return false
end

-- Nombres de los miembros del grupo/raid actual (incluido el jugador).
function C.GetGroupNames()
  local names, seen = {}, {}
  local function add(name)
    if type(name) ~= "string" or name == "" then return end
    local key = string.lower(name)
    if seen[key] then return end
    seen[key] = true
    names[#names + 1] = name
  end
  add(UnitName("player"))
  if IsInRaid and IsInRaid() then
    local total = (GetNumGroupMembers and GetNumGroupMembers()) or 40
    for i = 1, total do
      local name
      if GetRaidRosterInfo then
        local ok, n = pcall(GetRaidRosterInfo, i)
        if ok then name = n end
      end
      if not name and UnitName then name = UnitName("raid" .. i) end
      add(name)
    end
  elseif IsInGroup and IsInGroup() then
    if UnitName then
      for i = 1, 4 do add(UnitName("party" .. i)) end
    end
    add(UnitName("player"))
  end
  return names
end
