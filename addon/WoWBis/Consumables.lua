-- WoWBis · Detección de frascos y elixires por buffs (IDs primero, nombres como respaldo)
local _, W = ...

local C = {}
W.Consumables = C

local function normalize(s)
  if not s then return "" end
  s = string.lower(tostring(s))
  s = string.gsub(s, "^%s+", "")
  s = string.gsub(s, "%s+$", "")
  return s
end

local function consumableDefs(session)
  return (session and session.payload and session.payload.consumables) or {}
end

function C.FindByAura(session, buff)
  if not buff then return nil end
  local defs = consumableDefs(session)
  local buffName = normalize(buff.name)
  local spellId = tonumber(buff.spellId)
  -- Primero por ID de hechizo
  if spellId then
    for _, def in ipairs(defs) do
      for _, id in ipairs(def.auraIds or {}) do
        if tonumber(id) == spellId then return def end
      end
    end
  end
  -- Respaldo por nombre en cualquier idioma de la lista
  if buffName ~= "" then
    for _, def in ipairs(defs) do
      for _, n in ipairs(def.auraNames or {}) do
        if normalize(n) == buffName then return def end
      end
    end
  end
  return nil
end

-- Devuelve flaskKey, lista de claves de elixires, y lista de buffs desconocidos
function C.MatchBuffs(session, buffs)
  local flaskKey, elixirs, unknown = nil, {}, {}
  local seenElixir = {}
  for _, buff in ipairs(buffs or {}) do
    local def = C.FindByAura(session, buff)
    if def then
      if def.kind == "flask" then
        if not flaskKey then flaskKey = def.key end
      elseif def.kind == "elixir" then
        if not seenElixir[def.key] then
          seenElixir[def.key] = true
          elixirs[#elixirs + 1] = def.key
        end
      end
    else
      unknown[#unknown + 1] = { name = buff.name, spellId = buff.spellId }
    end
  end
  return flaskKey, elixirs, unknown
end

function C.DefByKey(session, key)
  for _, def in ipairs(consumableDefs(session)) do
    if def.key == key then return def end
  end
end

function C.NameByKey(session, key)
  local def = C.DefByKey(session, key)
  if def then
    local fallback = def.name
    if not fallback and def.auraNames and def.auraNames[1] then fallback = def.auraNames[1] end
    if def.itemId then
      return W.Compat.ItemName(def.itemId, fallback or def.key)
    end
    return fallback or def.key
  end
  return key
end

function C.ExpectedFlasks(session, member)
  local role = member and member.role or "melee"
  local out = {}
  for _, def in ipairs(consumableDefs(session)) do
    if def.kind == "flask" then
      local ok = false
      for _, r in ipairs(def.roles or {}) do
        if r == role then ok = true break end
      end
      if ok then out[#out + 1] = def.key end
    end
  end
  return out
end

function C.ExpectedFlaskNames(session, member)
  local names = {}
  for _, key in ipairs(C.ExpectedFlasks(session, member)) do
    names[#names + 1] = C.NameByKey(session, key)
  end
  if #names == 0 then return "(cualquiera)" end
  return table.concat(names, " / ")
end

-- Escanea buffs de los miembros de la raid actuales. Devuelve cuántos actualizados.
function C.ScanRaid(session)
  if not (IsInRaid and IsInRaid()) and not (IsInGroup and IsInGroup()) then
    return 0, "No estás en raid ni en grupo"
  end
  local units = {}
  if IsInRaid and IsInRaid() then
    for i = 1, 40 do units[#units + 1] = "raid" .. i end
  elseif IsInGroup and IsInGroup() then
    for i = 1, 4 do units[#units + 1] = "party" .. i end
    units[#units + 1] = "player"
  end

  local updated = 0
  local scannedIds = {}
  local members = session.payload.members or {}
  for _, unit in ipairs(units) do
    local name = UnitName(unit)
    if name then
      local matched = nil
      local unitNorm = normalize(name)
      for _, m in ipairs(members) do
        local charNorm = normalize(m.char)
        local nameNorm = normalize(m.name)
        if unitNorm == charNorm or unitNorm == nameNorm then
          matched = m
          break
        end
      end
      -- Algunos clientes muestran solo el primer nombre: comparar también el token antes del guion
      if not matched and string.find(unitNorm, "%-") then
        local first = string.match(unitNorm, "^([^%-]+)")
        for _, m in ipairs(members) do
          if first and (normalize(m.char) == first or normalize(m.name) == first) then
            matched = m
            break
          end
        end
      end
      if matched then
        local prep = W.Evaluation.PrepFor(session, matched.id)
        if W.Compat.UnitInRange(unit) then
          local buffs = W.Compat.GetBuffs(unit)
          local flaskKey, elixirKeys = C.MatchBuffs(session, buffs)
          if not (prep.flaskManual == true) then
            prep.flask = flaskKey ~= nil
            prep.detectedFlask = flaskKey
          end
          if not (prep.elixirManual == true) then
            prep.elixirs = {}
            for _, k in ipairs(elixirKeys) do prep.elixirs[k] = true end
            prep.detectedElixirs = elixirKeys
          end
          updated = updated + 1
          scannedIds[#scannedIds + 1] = matched.id
        end
      end
    end
  end
  return updated, nil, scannedIds
end

-- Devuelve los IDs de miembros presentes en la raid/grupo actual (sin mutar el estado;
-- la UI aplica los cambios con Session.SetPrep para que se sincronicen con el host).
function C.PresentMemberIdsFromRaid(session)
  if not (IsInRaid and IsInRaid()) and not (IsInGroup and IsInGroup()) then
    return nil, "No estás en raid ni en grupo"
  end
  local units = {}
  if IsInRaid and IsInRaid() then
    for i = 1, 40 do units[#units + 1] = "raid" .. i end
  else
    for i = 1, 4 do units[#units + 1] = "party" .. i end
    units[#units + 1] = "player"
  end
  local presentNames = {}
  for _, unit in ipairs(units) do
    local name = UnitName(unit)
    if name then presentNames[normalize(name)] = true end
  end
  local ids = {}
  for _, m in ipairs(session.payload.members or {}) do
    if presentNames[normalize(m.char)] or presentNames[normalize(m.name)] then
      ids[#ids + 1] = m.id
    end
  end
  return ids
end
