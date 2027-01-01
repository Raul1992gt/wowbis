-- WoWBis · Sincronización entre oficiales (host autoritativo por mensajes de addon)
local _, W = ...

local Sync = {}
W.Sync = Sync

Sync.PREFIX = "WoWBis"
Sync.CHUNK = 185
Sync.SEND_INTERVAL = 0.14
local MAX_ADDON_MSG = 250

local sendQueue = {}
local sending = false
local broadcastPending = false
local broadcastTimer = false
local probeActive = false
local probeSession = nil
local chunks = {}

local function ourName()
  return W.Compat.PlayerName()
end

local function baseName(name)
  local text = tostring(name or "")
  return string.match(text, "^([^%-]+)") or text
end

function Sync.RegisterPrefix()
  W.Compat.RegisterPrefix(Sync.PREFIX)
end

-- ---------------------------------------------------------------------------
-- Cola de envío con throttle
-- ---------------------------------------------------------------------------

local function pumpQueue()
  if sending then return end
  local item = table.remove(sendQueue, 1)
  if not item then return end
  local channel = W.Compat.SyncChannel()
  if not channel then
    -- Sin canal ahora mismo: descartar cola para no acumular basura
    sendQueue = {}
    return
  end
  sending = true
  W.Compat.SendAddon(Sync.PREFIX, item, channel)
  W.Compat.After(Sync.SEND_INTERVAL, function()
    sending = false
    pumpQueue()
  end)
end

local function enqueue(msg)
  if type(msg) ~= "string" or #msg > MAX_ADDON_MSG then return false end
  sendQueue[#sendQueue + 1] = msg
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
-- Host: difusión del estado
-- ---------------------------------------------------------------------------

local function flushBroadcast()
  broadcastTimer = false
  if not broadcastPending then return end
  broadcastPending = false
  local session = W.Session.active
  if not session or not session.isHost then return end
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
  for i = 1, total do
    local part = string.sub(json, (i - 1) * Sync.CHUNK + 1, i * Sync.CHUNK)
    local msg = string.format("C|%s|%d|%d|%d|%d|%s", sid, epoch, seq, i, total, part)
    enqueue(msg)
  end
end

function Sync.BroadcastState()
  local session = W.Session.active
  if not session or not session.isHost then return end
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
  probeActive = true
  probeSession = session
  enqueue("H|" .. session.id)
  W.Compat.After(4.0, function()
    if not probeActive then return end
    if W.Session.active ~= probeSession then return end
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
  if #msg > MAX_ADDON_MSG then
    return false, "Operación demasiado grande para enviarla por chat de addon"
  end
  enqueue(msg)
  return true
end

-- ---------------------------------------------------------------------------
-- Recepción
-- ---------------------------------------------------------------------------

local function applyRemoteState(sender, state)
  local session = W.Session.active
  if not session or type(state) ~= "table" or state.sid ~= session.id then return end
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

function Sync.OnAddonMessage(prefix, msg, channel, sender)
  if prefix ~= Sync.PREFIX then return end
  if type(msg) ~= "string" or msg == "" then return end
  local session = W.Session.active
  if not session then return end
  local name = ourName()

  local kind = string.sub(msg, 1, 1)

  if kind == "H" then
    -- Petición de estado de un cliente que acaba de importar
    local sid = string.match(msg, "^H|([^|]+)$")
    if sid == session.id and session.isHost then
      Sync.BroadcastState()
    end
    return
  end

  if kind == "O" then
    local sid, body = string.match(msg, "^O|([^|]+)|(.+)$")
    if not sid or sid ~= session.id or not session.isHost then return end
    local ok, op = pcall(W.Json.Decode, body)
    if not ok or type(op) ~= "table" then return end
    if W.Session.ApplyStateOp(op) then
      W.Session.Save()
      Sync.BroadcastState()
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
  local channel = W.Compat.SyncChannel()
  if not channel then return "Local (sin raid/grupo)" end
  if session.isHost then
    return "Host: " .. tostring(session.host or ourName())
  end
  if session.host then
    return "Cliente de " .. tostring(session.host)
  end
  return "Buscando host…"
end
