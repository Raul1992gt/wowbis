-- WoWBis · Sincronización entre oficiales (host autoritativo por mensajes de addon)
local _, W = ...

local Sync = {}
W.Sync = Sync

Sync.PREFIX = "WoWBis"
Sync.CHUNK = 170
Sync.SEND_INTERVAL = 0.14
local MAX_ADDON_MSG = 250

local sendQueue = {}
local sending = false
local broadcastPending = false
local broadcastTimer = false
local probeActive = false
local probeSession = nil
local chunks = {}
local enqueue

local function ourName()
  return W.Compat.PlayerName()
end

local function baseName(name)
  local text = tostring(name or "")
  return string.match(text, "^([^%-]+)") or text
end

local function listContains(names, who)
  local target = string.lower(baseName(who))
  for _, n in ipairs(names or {}) do
    if string.lower(baseName(n)) == target then return true end
  end
  return false
end

function Sync.RegisterPrefix()
  W.Compat.RegisterPrefix(Sync.PREFIX)
end

-- ---------------------------------------------------------------------------
-- Destinatarios (configurados por el host)
-- ---------------------------------------------------------------------------

local function sanitizeNames(list)
  local out, seen = {}, {}
  local me = string.lower(baseName(ourName()))
  for _, n in ipairs(list or {}) do
    if type(n) == "string" then
      local clean = string.match(n, "^%s*(.-)%s*$")
      if clean and clean ~= "" then
        local key = string.lower(baseName(clean))
        if key ~= me and not seen[key] then
          seen[key] = true
          out[#out + 1] = clean
        end
      end
    end
  end
  return out
end

function Sync.GetTarget(session)
  session = session or W.Session.active
  local t = session and session.syncTarget
  if type(t) ~= "table" then
    t = WoWBisDB and WoWBisDB.settings and WoWBisDB.settings.syncTarget
  end
  if type(t) ~= "table" then return { mode = "channel", names = {} } end
  local mode = t.mode
  if mode ~= "channel" and mode ~= "local" and mode ~= "whisper" then mode = "channel" end
  return { mode = mode, names = sanitizeNames(t.names) }
end

function Sync.SetTarget(mode, names)
  local session = W.Session.active
  if not session then return false, "No hay sesión activa" end
  if not session.isHost then return false, "Solo el host puede cambiar los destinatarios" end
  if mode ~= "channel" and mode ~= "local" and mode ~= "whisper" then
    return false, "Modo de envío inválido"
  end
  local old = Sync.GetTarget(session)
  local newNames = sanitizeNames(names)
  local newSet = {}
  for _, n in ipairs(newNames) do newSet[string.lower(baseName(n))] = true end

  session.syncTarget = { mode = mode, names = newNames }
  WoWBisDB = WoWBisDB or {}
  WoWBisDB.settings = WoWBisDB.settings or {}
  WoWBisDB.settings.syncTarget = { mode = mode, names = newNames }

  if type(session.pendingAccess) == "table" then
    for key in pairs(session.pendingAccess) do
      if newSet[key] then session.pendingAccess[key] = nil end
    end
  end

  -- Revocar acceso a quienes estaban por whisper y ya no están en la lista.
  if old.mode == "whisper" then
    local me = string.lower(baseName(ourName()))
    for _, n in ipairs(old.names) do
      local key = string.lower(baseName(n))
      if not newSet[key] and key ~= me then
        enqueue("R|" .. session.id, n)
      end
    end
  end

  W.Session.Save()
  if mode ~= "local" then Sync.BroadcastState() end
  if W.RefreshUI then W.RefreshUI() end
  return true
end

function Sync.GetPending()
  local session = W.Session.active
  local out = {}
  for _, name in pairs(session and session.pendingAccess or {}) do
    out[#out + 1] = name
  end
  table.sort(out)
  return out
end

local function allowedSender(session, sender)
  local t = Sync.GetTarget(session)
  if t.mode == "local" then return false end
  if t.mode == "channel" then return true end
  if not sender then return false end
  if string.lower(baseName(sender)) == string.lower(baseName(ourName())) then return true end
  return listContains(t.names, sender)
end

-- ---------------------------------------------------------------------------
-- Cola de envío con throttle
-- ---------------------------------------------------------------------------

local function pumpQueue()
  if sending then return end
  local item = table.remove(sendQueue, 1)
  if not item then return end
  if item.target then
    local wrapped = ">" .. item.target .. "|" .. item.msg
    if #wrapped <= MAX_ADDON_MSG then
      -- Preferimos whisper de addon; si el cliente no lo soporta, canal de
      -- grupo con destinatario explícito (el resto de clientes lo ignora).
      local sent = W.Compat.SendAddon(Sync.PREFIX, wrapped, "WHISPER", item.target)
      if not sent then
        local channel = W.Compat.SyncChannel()
        if channel then W.Compat.SendAddon(Sync.PREFIX, wrapped, channel) end
      end
    end
  else
    local channel = W.Compat.SyncChannel()
    if channel then
      W.Compat.SendAddon(Sync.PREFIX, item.msg, channel)
    end
  end
  sending = true
  W.Compat.After(Sync.SEND_INTERVAL, function()
    sending = false
    pumpQueue()
  end)
end

enqueue = function(msg, target)
  if type(msg) ~= "string" then return false end
  local size = #msg + (target and (#target + 2) or 0)
  if size > MAX_ADDON_MSG then return false end
  sendQueue[#sendQueue + 1] = { msg = msg, target = target }
  pumpQueue()
  return true
end


function Sync.Clear()
  sendQueue = {}
  chunks = {}
  probeActive = false
  probeSession = nil
  broadcastPending = false
end

-- ---------------------------------------------------------------------------
-- Host: difusión del estado (canal, whisper a seleccionados o local)
-- ---------------------------------------------------------------------------

local function flushBroadcast()
  broadcastTimer = false
  if not broadcastPending then return end
  broadcastPending = false
  local session = W.Session.active
  if not session or not session.isHost then return end
  local target = Sync.GetTarget(session)
  if target.mode == "local" then return end

  local state = W.Session.GetSyncState()
  if not state then return end
  local ok, json = pcall(W.Json.Encode, state)
  if not ok then
    W.Compat.Print("Error serializando el estado de sesión: " .. tostring(json))
    return
  end
  local sid = session.id
  local epoch = session.epoch or 0
  local seq = session.rev or 0
  local total = math.max(1, math.ceil(#json / Sync.CHUNK))

  local recipients = nil
  if target.mode == "whisper" then
    recipients = target.names
    if #recipients == 0 then return end
  end

  for i = 1, total do
    local part = string.sub(json, (i - 1) * Sync.CHUNK + 1, i * Sync.CHUNK)
    local msg = string.format("C|%s|%d|%d|%d|%d|%s", sid, epoch, seq, i, total, part)
    if recipients then
      for _, name in ipairs(recipients) do
        enqueue(msg, name)
      end
    else
      enqueue(msg)
    end
  end
end

function Sync.BroadcastState()
  local session = W.Session.active
  if not session or not session.isHost then return end
  if Sync.GetTarget(session).mode == "local" then return end
  broadcastPending = true
  if not broadcastTimer then
    broadcastTimer = true
    W.Compat.After(0.35, flushBroadcast)
  end
end

-- ---------------------------------------------------------------------------
-- Cliente: petición de estado al importar (elección de host)
-- ---------------------------------------------------------------------------

function Sync.StartHostProbe()
  local session = W.Session.active
  if not session then return end
  Sync.Clear()
  session.isHost = false
  session.host = nil
  session.denied = nil
  probeActive = true
  probeSession = session
  enqueue("H|" .. session.id)
  W.Compat.After(4.0, function()
    if not probeActive then return end
    if W.Session.active ~= probeSession then return end
    if probeSession.denied then return end
    if probeActive and not probeSession.isHost then
      probeActive = false
      probeSession.isHost = true
      probeSession.host = ourName()
      probeSession.epoch = (probeSession.epoch or 0) + 1
      W.Session.Save()
      Sync.BroadcastState()
      W.Compat.Print("Eres el host de esta sesión de raid.")
      if W.RefreshUI then W.RefreshUI() end
    end
  end)
end

function Sync.TakeHost()
  local session = W.Session.active
  if not session then return end
  probeActive = false
  session.denied = nil
  session.isHost = true
  session.host = ourName()
  session.epoch = (session.epoch or 0) + 1
  W.Session.Save()
  Sync.BroadcastState()
  W.Compat.Print("Has tomado el control de la sesión (host).")
  if W.RefreshUI then W.RefreshUI() end
end

function Sync.IsHost()
  return W.Session.active and W.Session.active.isHost == true
end

-- ---------------------------------------------------------------------------
-- Envío de operaciones (cliente -> host)
-- ---------------------------------------------------------------------------

function Sync.SendOp(op)
  local session = W.Session.active
  if not session then return false, "No hay sesión activa" end
  local channel = W.Compat.SyncChannel()
  if not channel then return false, "Sin raid/grupo: no se puede enviar al host" end
  local ok, json = pcall(W.Json.Encode, op)
  if not ok then return false, "Operación inválida" end
  local msg = "O|" .. session.id .. "|" .. json
  local target = nil
  if session.host and baseName(session.host) ~= baseName(ourName()) then
    target = baseName(session.host)
  end
  local size = #msg + (target and (#target + 2) or 0)
  if size > MAX_ADDON_MSG then
    return false, "Operación demasiado grande para enviarla por chat de addon"
  end
  enqueue(msg, target)
  return true
end

-- ---------------------------------------------------------------------------
-- Recepción
-- ---------------------------------------------------------------------------

local function applyRemoteState(sender, state)
  local session = W.Session.active
  if not session or type(state) ~= "table" or state.sid ~= session.id then return end
  if (state.test == true) ~= (session.isTest == true) then return end
  if not state.host then return end
  if sender and baseName(sender) ~= baseName(state.host) then return end

  if session.isHost then
    local remoteEpoch = tonumber(state.epoch) or 0
    local localEpoch = tonumber(session.epoch) or 0
    local shouldStepDown = false
    if remoteEpoch > localEpoch then
      shouldStepDown = true
    elseif remoteEpoch == localEpoch and state.host ~= session.host then
      if tostring(state.host) < tostring(session.host or ourName()) then
        shouldStepDown = true
      end
    end
    if not shouldStepDown then return end
    session.isHost = false
    Sync.Clear()
    W.Compat.Print("El host de la sesión es ahora " .. tostring(state.host) .. ".")
  else
    probeActive = false
  end
  W.Session.ApplySyncState(state)
end

local function denyAccess(session, sender)
  if not sender or baseName(sender) == "" then return end
  enqueue("R|" .. session.id, baseName(sender))
end

function Sync.OnAddonMessage(prefix, msg, channel, sender)
  if prefix ~= Sync.PREFIX then return end
  if type(msg) ~= "string" or msg == "" then return end
  local session = W.Session.active
  if not session then return end
  local name = ourName()

  -- Mensaje dirigido a un personaje concreto: ">Nombre|mensaje".
  if string.sub(msg, 1, 1) == ">" then
    local target, inner = string.match(msg, "^>([^|]+)|(.+)$")
    if not target or not inner then return end
    if baseName(target) ~= baseName(name) then return end
    msg = inner
  end

  local kind = string.sub(msg, 1, 1)

  if kind == "H" then
    -- Petición de estado de un cliente que acaba de importar.
    local sid = string.match(msg, "^H|([^|]+)$")
    if sid == session.id and session.isHost then
      local target = Sync.GetTarget(session)
      if target.mode == "channel" then
        Sync.BroadcastState()
      elseif target.mode == "whisper" then
        if allowedSender(session, sender) then
          Sync.BroadcastState()
        else
          local who = baseName(sender)
          session.pendingAccess = session.pendingAccess or {}
          session.pendingAccess[string.lower(who)] = who
          denyAccess(session, sender)
          W.Compat.Print(tostring(who) .. " solicita acceso a la sesión (añádelo en la pestaña Sync).")
          if W.RefreshUI then W.RefreshUI() end
        end
      else -- local: no compartimos estado
        denyAccess(session, sender)
      end
    end
    return
  end

  if kind == "O" then
    local sid, body = string.match(msg, "^O|([^|]+)|(.+)$")
    if not sid or sid ~= session.id or not session.isHost then return end
    if not allowedSender(session, sender) then
      denyAccess(session, sender)
      return
    end
    local ok, op = pcall(W.Json.Decode, body)
    if not ok or type(op) ~= "table" then return end
    if W.Session.ApplyStateOp(op) then
      W.Session.Save()
      Sync.BroadcastState()
      if W.RefreshUI then W.RefreshUI() end
    end
    return
  end

  if kind == "R" then
    local sid = string.match(msg, "^R|([^|]+)$")
    if not sid or sid ~= session.id then return end
    probeActive = false
    if not session.isHost then
      local wasDenied = session.denied
      session.denied = true
      if sender and baseName(sender) ~= baseName(name) then
        session.host = baseName(sender)
      end
      W.Session.Save()
      if not wasDenied then
        W.Compat.Print("El host no te ha incluido como destinatario. Pídele que te añada en la pestaña Sync.")
      end
      if W.RefreshUI then W.RefreshUI() end
    end
    return
  end

  if kind == "C" then
    local sid, epoch, seq, part, total, data =
      string.match(msg, "^C|([^|]+)|([^|]+)|([^|]+)|([^|]+)|([^|]+)|(.*)$")
    if not sid or not data then return end
    if sid ~= session.id then return end
    -- Si llega cualquier trozo de estado de otro oficial, ya hay host: cancelar
    -- la elección para no autoproclamarnos host mientras se ensambla el estado.
    if probeActive and sender and baseName(sender) ~= baseName(name) then
      probeActive = false
      if not session.host then
        session.host = baseName(sender)
        W.Session.Save()
        if W.RefreshUI then W.RefreshUI() end
      end
    end
    local key = tostring(sender) .. "|" .. sid .. "|" .. epoch .. "|" .. seq
    local entry = chunks[key]
    if not entry then
      entry = { parts = {}, total = tonumber(total) or 0, at = time() }
      chunks[key] = entry
    end
    entry.parts[tonumber(part) or 0] = data
    entry.at = time()

    -- Limpiar ensamblajes viejos
    for k, e in pairs(chunks) do
      if time() - e.at > 30 then chunks[k] = nil end
    end

    local complete = entry.total > 0
    if complete then
      for i = 1, entry.total do
        if not entry.parts[i] then complete = false break end
      end
    end
    if complete then
      chunks[key] = nil
      local json = table.concat(entry.parts, "", 1, entry.total)
      local ok, state = pcall(W.Json.Decode, json)
      if ok and type(state) == "table" then
        if sender ~= name then
          applyRemoteState(sender, state)
        end
      end
    end
    return
  end
end

function Sync.StatusText()
  local session = W.Session.active
  if not session then return "Sin sesión" end
  local target = Sync.GetTarget(session)
  if session.isHost then
    local modeText
    if target.mode == "local" then
      modeText = "solo yo"
    elseif target.mode == "whisper" then
      modeText = "whisper · " .. #target.names .. " destinatarios"
    else
      modeText = W.Compat.SyncChannel() or "sin canal"
    end
    return "Host: " .. tostring(session.host or ourName()) .. " (" .. modeText .. ")"
  end
  if session.denied then
    return "Sin acceso (host: " .. tostring(session.host or "?") .. ")"
  end
  if session.host then
    return "Cliente de " .. tostring(session.host)
  end
  if not W.Compat.SyncChannel() then return "Local (sin raid/grupo)" end
  return "Buscando host…"
end
