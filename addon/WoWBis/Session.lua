-- WoWBis · Estado de la sesión de raid (código de raid, preparación, drops y premios)
local _, W = ...

local S = {}
W.Session = S

local function Array(t) return W.Json.Array(t) end

S.active = nil
S.mode = "real"

local function newUid(prefix)
  S.uidCounter = (S.uidCounter or 0) + 1
  return string.format("%s-%d-%d-%d", prefix, time(), S.uidCounter, math.random(100, 999))
end
S.NewUid = newUid

function S.DeriveId(payload)
  local digits = string.gsub(tostring(payload.generatedAt or ""), "%D", "")
  if digits == "" then
    digits = tostring(time()) .. tostring(math.random(1000, 9999))
  end
  if payload.test then return "test-raid-" .. digits end
  return "raid-" .. digits
end

function S.DefaultPrep()
  return {
    present = nil,
    punctuality = "unknown",
    flask = nil,
    elixirs = {},
    attitude = 0,
    note = "",
  }
end

function S.NormalizePrep(prep)
  local p = prep or {}
  p.elixirs = p.elixirs or {}
  if p.punctuality == nil then p.punctuality = "unknown" end
  if p.attitude == nil then p.attitude = 0 end
  if p.note == nil then p.note = "" end
  return p
end

function S.CreateFromPayload(payload)
  local now = W.Compat.IsoNow()
  local session = {
    id = S.DeriveId(payload),
    payload = payload,
    createdAt = now,
    startedAt = now,
    host = nil,
    isHost = false,
    epoch = 0,
    rev = 0,
    lootMode = "ml",
    prep = {},
    awards = {},
    queue = {},
    currentItemId = nil,
    archived = false,
    isTest = payload.test == true or nil,
    testDropCursor = 0,
    pendingAccess = {},
  }
  -- Prellenar los destinatarios con la última configuración guardada.
  local saved = WoWBisDB and WoWBisDB.settings and WoWBisDB.settings.syncTarget
  if type(saved) == "table" then
    local names = {}
    for _, n in ipairs(saved.names or {}) do
      if type(n) == "string" and n ~= "" then names[#names + 1] = n end
    end
    session.syncTarget = { mode = saved.mode or "channel", names = names }
  end
  -- La preparación se crea de forma perezosa (PrepFor) para que el estado inicial
  -- sincronizado sea pequeño y no envíe docenas de entradas vacías.
  return session
end

local function normalizeSessionState(active)
  if not (active and active.payload) then return nil end
  active.prep = active.prep or {}
  for memberId, prep in pairs(active.prep) do
    active.prep[memberId] = S.NormalizePrep(prep)
  end
  active.awards = active.awards or {}
  active.queue = active.queue or {}
  active.pendingAccess = {}
  return active
end

function S.IsTest()
  return S.mode == "test"
end

function S.Save()
  WoWBisDB = WoWBisDB or {}
  if S.active then
    for memberId, prep in pairs(S.active.prep or {}) do
      S.active.prep[memberId] = S.NormalizePrep(prep)
    end
  end
  if S.mode == "test" then
    WoWBisDB.test = WoWBisDB.test or { history = {} }
    WoWBisDB.test.history = WoWBisDB.test.history or {}
    WoWBisDB.test.active = S.active
  else
    WoWBisDB.active = S.active
  end
  WoWBisDB.version = 1
end

function S.SetActive(session)
  S.active = session
  if S.mode == "test" and session then session.isTest = true end
  S.Save()
end

function S.UseMode(mode)
  mode = (mode == "test") and "test" or "real"
  if S.mode == mode then return S.active end
  S.Save()
  S.mode = mode
  if S.mode == "test" then
    S.active = normalizeSessionState(WoWBisDB.test and WoWBisDB.test.active)
  else
    S.active = normalizeSessionState(WoWBisDB.active)
  end
  return S.active
end

function S.History()
  if S.mode == "test" then
    WoWBisDB = WoWBisDB or {}
    WoWBisDB.test = WoWBisDB.test or { history = {} }
    WoWBisDB.test.history = WoWBisDB.test.history or {}
    return WoWBisDB.test.history
  end
  WoWBisDB = WoWBisDB or {}
  WoWBisDB.history = WoWBisDB.history or {}
  return WoWBisDB.history
end

function S.ResetTest()
  WoWBisDB = WoWBisDB or {}
  WoWBisDB.test = { history = {}, active = nil }
  if S.mode == "test" then S.active = nil end
end

function S.Load()
  WoWBisDB = WoWBisDB or { version = 1, history = {} }
  WoWBisDB.history = WoWBisDB.history or {}
  WoWBisDB.test = WoWBisDB.test or { history = {} }
  WoWBisDB.test.history = WoWBisDB.test.history or {}
  WoWBisDB.test.active = normalizeSessionState(WoWBisDB.test.active)
  S.mode = "real"
  S.active = normalizeSessionState(WoWBisDB.active)
  return S.active
end

function S.ImportCode(code, testMode)
  if type(code) ~= "string" or code == "" then
    return nil, "Código vacío"
  end
  local text = string.gsub(code, "^%s+", "")
  text = string.gsub(text, "%s+$", "")
  local ok, payload = pcall(W.Json.Decode, text)
  if not ok then
    return nil, "El código no es válido: " .. tostring(payload)
  end
  if type(payload) ~= "table" then
    return nil, "El código no contiene datos de raid"
  end
  if tonumber(payload.v or 0) > 1 then
    return nil, "Código generado por una versión más nueva de la web"
  end
  if payload.kind ~= "raid" or type(payload.members) ~= "table" or type(payload.items) ~= "table" then
    return nil, "El texto pegado no es un código de raid de WoWBis"
  end
  if payload.test and not testMode then
    return nil, "Este código es de prueba; ábrelo con /wb test"
  end
  if testMode then payload.test = true end
  payload.rankings = payload.rankings or {}
  payload.bosses = payload.bosses or {}
  payload.consumables = payload.consumables or {}
  return S.CreateFromPayload(payload)
end

-- ---------------------------------------------------------------------------
-- Consultas
-- ---------------------------------------------------------------------------

function S.Member(memberId)
  if not S.active then return nil end
  return W.Evaluation.Member(S.active, memberId)
end

function S.MemberName(memberId)
  local m = S.Member(memberId)
  return m and m.name or tostring(memberId)
end

function S.ItemInfo(itemId)
  local items = S.active and S.active.payload.items or {}
  return items[tostring(itemId)]
end

function S.ItemName(itemId)
  local info = S.ItemInfo(itemId)
  return W.Compat.ItemName(itemId, info and info.n or nil)
end

function S.BossName(bossKey)
  if not bossKey then return "" end
  for _, b in ipairs(S.active and S.active.payload.bosses or {}) do
    if b.key == bossKey then return b.name end
  end
  return tostring(bossKey)
end

function S.FindBossByName(name)
  if not name or not S.active then return nil end
  local target = string.lower(name)
  for _, b in ipairs(S.active.payload.bosses or {}) do
    if string.lower(b.name or "") == target then return b.key end
  end
  return nil
end

function S.QueueHasItem(itemId)
  if not S.active then return false end
  for _, q in ipairs(S.active.queue or {}) do
    if tostring(q.itemId) == tostring(itemId) then return true end
  end
  return false
end

function S.RecentlyAwarded(itemId, seconds)
  if not S.active then return false end
  local cutoff = time() - (seconds or 45)
  for _, a in ipairs(S.active.awards or {}) do
    if tostring(a.itemId) == tostring(itemId) and (tonumber(a.ts) or 0) >= cutoff then
      return true
    end
  end
  return false
end

function S.QueueItem(uid)
  for _, q in ipairs(S.active and S.active.queue or {}) do
    if q.uid == uid then return q end
  end
end

-- ---------------------------------------------------------------------------
-- Aplicación local de operaciones (solo host)
-- ---------------------------------------------------------------------------

function S.ApplyStateOp(op)
  local session = S.active
  if not session or not op or not op.type then return false end
  session.rev = (session.rev or 0) + 1

  if op.type == "prep" then
    if not op.memberId then return false end
    local prep = W.Evaluation.PrepFor(session, op.memberId)
    local f, v = op.field, op.value
    if f == "present" or f == "punctuality" or f == "flask" or f == "attitude" or f == "note" then
      prep[f] = v
      if f == "flask" then
        if op.auto then
          if op.detectedFlask ~= nil then
            prep.detectedFlask = (op.detectedFlask ~= "") and op.detectedFlask or nil
          end
        else
          prep.flaskManual = true
          prep.detectedFlask = nil
        end
      end
    elseif f == "elixirs" then
      local list = type(v) == "table" and v or {}
      prep.elixirs = {}
      for _, key in ipairs(list) do prep.elixirs[key] = true end
      if not op.auto then prep.elixirManual = true end
    end
    return true
  elseif op.type == "award_add" then
    local a = op.award
    if not a or not a.id or not a.itemId then return false end
    for _, existing in ipairs(session.awards) do
      if existing.id == a.id then return false end
    end
    session.awards[#session.awards + 1] = a
    -- Quitar de la cola: por uid concreto o el primero con el mismo item
    local removed = false
    if a.queueUid then
      for i, q in ipairs(session.queue) do
        if q.uid == a.queueUid then
          table.remove(session.queue, i)
          removed = true
          break
        end
      end
    end
    if not removed and (a.kind == "main" or a.kind == "offspec" or a.kind == "de" or a.kind == "bank" or a.kind == "free" or a.kind == "unassigned") then
      for i, q in ipairs(session.queue) do
        if tostring(q.itemId) == tostring(a.itemId) then
          table.remove(session.queue, i)
          break
        end
      end
    end
    if session.currentItemId and tostring(session.currentItemId) == tostring(a.itemId) then
      session.currentItemId = session.queue[1] and session.queue[1].itemId or nil
    end
    return true
  elseif op.type == "award_remove" then
    for i, a in ipairs(session.awards) do
      if a.id == op.id then
        table.remove(session.awards, i)
        return true
      end
    end
    return false
  elseif op.type == "queue_add" then
    local q = op.queueItem
    if not q or not q.uid or not q.itemId then return false end
    for _, existing in ipairs(session.queue) do
      if existing.uid == q.uid or tostring(existing.itemId) == tostring(q.itemId) then return false end
    end
    session.queue[#session.queue + 1] = q
    return true
  elseif op.type == "queue_remove" then
    for i, q in ipairs(session.queue) do
      if q.uid == op.uid then
        table.remove(session.queue, i)
        if session.currentItemId and tostring(session.currentItemId) == tostring(q.itemId) then
          session.currentItemId = session.queue[1] and session.queue[1].itemId or nil
        end
        return true
      end
    end
    return false
  elseif op.type == "current" then
    session.currentItemId = op.itemId
    return true
  elseif op.type == "lootMode" then
    if op.value == "ml" or op.value == "group" then
      session.lootMode = op.value
      return true
    end
    return false
  end
  return false
end

-- Punto de entrada de la UI: aplica si somos host, si no envía la operación al host.
function S.Act(op)
  local session = S.active
  if not session then return false, "No hay sesión activa" end
  if session.isHost then
    local ok = S.ApplyStateOp(op)
    if ok then
      S.Save()
      if W.Sync then W.Sync.BroadcastState() end
      if W.RefreshUI then W.RefreshUI() end
    end
    return ok
  else
    if W.Sync then
      return W.Sync.SendOp(op)
    end
    return false, "No eres el host de la sesión"
  end
end

-- ---------------------------------------------------------------------------
-- Acciones de alto nivel
-- ---------------------------------------------------------------------------

function S.AddDrop(itemId, bossKey, source)
  local session = S.active
  if not session then return false, "No hay sesión activa" end
  itemId = tonumber(itemId)
  if not itemId then return false, "ID de objeto inválido" end
  local info = session.payload.items[tostring(itemId)]
  if not info then
    return false, "El objeto #" .. itemId .. " no está en este código de raid"
  end
  if S.QueueHasItem(itemId) then
    S.Act({ type = "current", itemId = itemId })
    return true
  end
  if S.RecentlyAwarded(itemId, 45) then
    return false, "Este objeto se acaba de repartir"
  end
  local q = {
    uid = newUid("d"),
    itemId = itemId,
    bossKey = bossKey or info.b,
    at = W.Compat.IsoNow(),
    by = W.Compat.PlayerName(),
    source = source or "manual",
  }
  local ok = S.Act({ type = "queue_add", queueItem = q })
  if ok then S.Act({ type = "current", itemId = itemId }) end
  return ok
end

function S.RemoveQueued(uid)
  return S.Act({ type = "queue_remove", uid = uid })
end

function S.SelectItem(itemId)
  return S.Act({ type = "current", itemId = itemId })
end

function S.SetLootMode(mode)
  return S.Act({ type = "lootMode", value = mode })
end

function S.RecordAward(itemId, memberId, kind, bossKey, queueUid, note)
  local session = S.active
  if not session then return false, "No hay sesión activa" end
  local award = {
    id = newUid("a"),
    itemId = tonumber(itemId),
    memberId = memberId,
    bossKey = bossKey,
    kind = kind or "main",
    at = W.Compat.IsoNow(),
    ts = time(),
    by = W.Compat.PlayerName(),
  }
  if note and note ~= "" then award.note = note end
  if queueUid then award.queueUid = queueUid end
  if memberId and (award.kind == "main" or award.kind == "offspec") then
    award.value = W.Evaluation.AwardValue(session, itemId, memberId)
  end
  return S.Act({ type = "award_add", award = award })
end

function S.RemoveAward(id)
  return S.Act({ type = "award_remove", id = id })
end

function S.SetPrep(memberId, field, value, auto, detectedFlask)
  local op = {
    type = "prep",
    memberId = memberId,
    field = field,
    value = value,
    auto = auto and true or nil,
  }
  if auto and field == "flask" then
    -- Cadena vacía = sin frasco detectado (JSON no puede enviar nil).
    op.detectedFlask = detectedFlask or ""
  end
  return S.Act(op)
end

function S.ToggleElixirManual(memberId, key)
  local prep = W.Evaluation.PrepFor(S.active, memberId)
  local list = {}
  local has = prep.elixirs and prep.elixirs[key]
  for k, v in pairs(prep.elixirs or {}) do
    if v and k ~= key then list[#list + 1] = k end
  end
  if not has then list[#list + 1] = key end
  table.sort(list)
  return S.SetPrep(memberId, "elixirs", list)
end

-- ---------------------------------------------------------------------------
-- Serialización del estado (para sincronizar entre oficiales y guardar)
-- ---------------------------------------------------------------------------

function S.GetSyncState()
  local session = S.active
  if not session then return nil end
  local prepOut = {}
  for memberId, p in pairs(session.prep or {}) do
    local elixirs = Array({})
    if p.elixirs then
      for k, v in pairs(p.elixirs) do
        if v then elixirs[#elixirs + 1] = k end
      end
    end
    prepOut[memberId] = {
      present = p.present,
      punctuality = p.punctuality,
      flask = p.flask,
      elixirs = elixirs,
      attitude = p.attitude,
      note = p.note,
      flaskManual = p.flaskManual,
      elixirManual = p.elixirManual,
      detectedFlask = p.detectedFlask,
    }
  end
  local awardsOut = Array({})
  for _, a in ipairs(session.awards or {}) do
    awardsOut[#awardsOut + 1] = {
      id = a.id,
      itemId = a.itemId,
      memberId = a.memberId,
      bossKey = a.bossKey,
      kind = a.kind,
      value = a.value,
      at = a.at,
      by = a.by,
      note = a.note,
      queueUid = a.queueUid,
    }
  end
  local queueOut = Array({})
  for _, q in ipairs(session.queue or {}) do
    queueOut[#queueOut + 1] = {
      uid = q.uid,
      itemId = q.itemId,
      bossKey = q.bossKey,
      at = q.at,
      by = q.by,
      source = q.source,
    }
  end
  local syncTargetOut = nil
  if type(session.syncTarget) == "table" then
    local namesOut = Array({})
    for _, n in ipairs(session.syncTarget.names or {}) do
      namesOut[#namesOut + 1] = n
    end
    syncTargetOut = { mode = session.syncTarget.mode or "channel", names = namesOut }
  end
  return {
    sid = session.id,
    test = session.isTest == true or nil,
    host = session.host,
    epoch = session.epoch,
    rev = session.rev,
    lootMode = session.lootMode,
    currentItemId = session.currentItemId,
    syncTarget = syncTargetOut,
    prep = prepOut,
    awards = awardsOut,
    queue = queueOut,
  }
end

function S.ApplySyncState(state)
  local session = S.active
  if not session or not state or state.sid ~= session.id then return false end
  if (state.test == true) ~= (session.isTest == true) then return false end
  if state.host and session.host and state.host ~= session.host
    and (tonumber(state.epoch) or 0) == (tonumber(session.epoch) or 0) then
    -- Otro host con la misma época: ignorar si es una transmisión más antigua.
    if (tonumber(state.rev) or 0) < (tonumber(session.rev) or 0) then return false end
  end
  session.host = state.host
  session.epoch = state.epoch or session.epoch
  session.rev = state.rev or session.rev
  session.lootMode = state.lootMode or "ml"
  session.currentItemId = state.currentItemId
  if type(state.syncTarget) == "table" then
    local names = {}
    for _, n in ipairs(state.syncTarget.names or {}) do
      if type(n) == "string" and n ~= "" then names[#names + 1] = n end
    end
    session.syncTarget = { mode = state.syncTarget.mode or "channel", names = names }
  end
  session.denied = nil
  -- Las claves de objeto JSON vuelven como cadenas; resolver contra los IDs reales
  -- del payload (que normalmente ya son cadenas, pero pueden ser numéricos).
  local keyToMemberId = {}
  for _, m in ipairs(session.payload.members or {}) do
    keyToMemberId[tostring(m.id)] = m.id
  end
  session.prep = {}
  for rawKey, p in pairs(state.prep or {}) do
    local memberId = keyToMemberId[tostring(rawKey)] or rawKey
    local elixirs = {}
    for _, k in ipairs(p.elixirs or {}) do elixirs[k] = true end
    session.prep[memberId] = {
      present = p.present,
      punctuality = p.punctuality,
      flask = p.flask,
      elixirs = elixirs,
      attitude = p.attitude,
      note = p.note,
      flaskManual = p.flaskManual,
      elixirManual = p.elixirManual,
      detectedFlask = p.detectedFlask,
    }
  end
  session.awards = {}
  for _, a in ipairs(state.awards or {}) do
    session.awards[#session.awards + 1] = a
  end
  session.queue = {}
  for _, q in ipairs(state.queue or {}) do
    session.queue[#session.queue + 1] = q
  end
  S.Save()
  if W.RefreshUI then W.RefreshUI() end
  return true
end

-- ---------------------------------------------------------------------------
-- Exportación a la web
-- ---------------------------------------------------------------------------

function S.SimulateTestDrop()
  local session = S.active
  if not session then return nil, "No hay sesión activa" end
  if not (session.isTest or S.mode == "test") then
    return nil, "Simular drops solo está disponible en modo test (/wb test)"
  end
  local ids = {}
  for rawId in pairs(session.payload.items or {}) do
    local ranking = (session.payload.rankings or {})[tostring(rawId)]
    if ranking and #ranking > 0 then
      ids[#ids + 1] = tonumber(rawId) or rawId
    end
  end
  table.sort(ids, function(a, b) return tostring(a) < tostring(b) end)
  if #ids == 0 then return nil, "El código de raid no tiene objetos con candidatos" end
  local start = tonumber(session.testDropCursor) or 0
  for step = 1, #ids do
    local idx = ((start + step - 1) % #ids) + 1
    local itemId = ids[idx]
    if not S.RecentlyAwarded(itemId, 45) and not S.QueueHasItem(itemId) then
      session.testDropCursor = idx
      local ok, err = S.AddDrop(itemId, nil, "test")
      if ok then return itemId end
      return nil, err
    end
  end
  return nil, "Todos los objetos de prueba están en cola o recién repartidos"
end

function S.BuildExport()
  local session = S.active
  if not session then return nil end
  local participants = Array({})
  for _, m in ipairs(session.payload.members or {}) do
    local p = W.Evaluation.PrepFor(session, m.id)
    local elixirs = Array({})
    for k, v in pairs(p.elixirs or {}) do
      if v then elixirs[#elixirs + 1] = k end
    end
    table.sort(elixirs)
    local entry = {
      memberId = m.id,
      punctuality = p.punctuality or "unknown",
      flask = p.flask,
      elixirs = elixirs,
      attitude = tonumber(p.attitude) or 0,
    }
    if p.present ~= nil then entry.present = p.present end
    if p.note and p.note ~= "" then entry.note = p.note end
    participants[#participants + 1] = entry
  end
  local awards = Array({})
  for _, a in ipairs(session.awards or {}) do
    local entry = {
      id = a.id,
      itemId = a.itemId,
      bossKey = a.bossKey,
      kind = a.kind,
      value = a.value,
      at = a.at,
      by = a.by,
    }
    if a.memberId then entry.memberId = a.memberId end
    if a.note then entry.note = a.note end
    awards[#awards + 1] = entry
  end
  local payload = session.payload
  local exportData = {
    v = 1,
    type = "session",
    id = session.id,
    createdAt = session.createdAt,
    startedAt = session.startedAt,
    endedAt = session.endedAt or W.Compat.IsoNow(),
    exportedAt = W.Compat.IsoNow(),
    host = session.host or W.Compat.PlayerName(),
    lootMode = session.lootMode,
    source = {
      zoneId = payload.zone and payload.zone.id,
      zoneName = payload.zone and payload.zone.name,
      groupId = payload.group and payload.group.id,
      groupName = payload.group and payload.group.name,
    },
    participants = participants,
    awards = awards,
  }
  if session.isTest then exportData.test = true end
  return exportData
end

function S.ExportCode(archive)
  local data = S.BuildExport()
  if not data then return nil, "No hay sesión activa" end
  local code = W.Json.Encode(data)
  if archive and S.active then
    S.active.endedAt = data.endedAt
    S.active.archived = true
    S.Save()
    local summary = {
      id = data.id,
      exportedAt = data.exportedAt,
      zoneName = data.source and data.source.zoneName or "",
      groupName = data.source and data.source.groupName or "",
      host = data.host,
      awardCount = #data.awards,
      participantCount = #data.participants,
      code = code,
      test = S.active.isTest == true or nil,
    }
    local target = S.History()
    local history = { summary }
    for _, h in ipairs(target) do
      if h.id ~= summary.id then history[#history + 1] = h end
    end
    while #history > 20 do table.remove(history) end
    if S.mode == "test" then
      WoWBisDB.test.history = history
    else
      WoWBisDB.history = history
    end
  end
  return code
end
