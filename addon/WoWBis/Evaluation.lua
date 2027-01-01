-- WoWBis · Motor de prioridad: necesidad primaria + desempate de preparación
local _, W = ...

local E = {}
W.Evaluation = E

E.DEFAULT_WEIGHTS = {
  bis = 100,
  deltaPct = 1,
  deltaPctCap = 30,
  progress = 10,
  sessionPerItem = 8,
  sessionValue = 6,
  tieEpsilon = 1,
  flaskBonus = 2,
  flaskMissingPenalty = 2,
  elixirBonus = 1,
  attendanceBonus = 0.5,
  punctualityBonus = 0.5,
  attitudeBonus = 0.5,
}

E.STATUS_LABEL = {
  b = "BiS",
  u = "Mejora",
  e = "Igual",
  w = "Baja",
  o = "Ya lo tiene",
  q = "Ya equipado",
}

function E.Policy(session)
  local p = session and session.payload and session.payload.policy
  return p or { weights = E.DEFAULT_WEIGHTS, requireFlask = false }
end

function E.Weights(session)
  local p = E.Policy(session)
  local w = {}
  for k, v in pairs(E.DEFAULT_WEIGHTS) do w[k] = v end
  if p.weights then
    for k, v in pairs(p.weights) do
      if type(v) == "number" then w[k] = v end
    end
  end
  return w
end

function E.MemberIndex(session)
  local idx = {}
  local members = session.payload.members or {}
  for i, m in ipairs(members) do
    idx[m.id] = m
    idx[i] = m
  end
  return idx
end

function E.Member(session, memberId)
  local members = session.payload.members or {}
  for _, m in ipairs(members) do
    if m.id == memberId then return m end
  end
end

local function prepFor(session, memberId)
  session.prep = session.prep or {}
  local p = session.prep[memberId]
  if not p then
    p = { present = nil, punctuality = "unknown", flask = nil, elixirs = {}, attitude = 0, note = "" }
    session.prep[memberId] = p
  end
  return p
end
E.PrepFor = prepFor

function E.CountElixirs(prep)
  if not prep or not prep.elixirs then return 0 end
  local n = 0
  for _, v in pairs(prep.elixirs) do
    if v then n = n + 1 end
  end
  return n
end

function E.SessionUsage(session)
  local counts, values, receivedItems = {}, {}, {}
  for _, a in ipairs(session.awards or {}) do
    if a.memberId and (a.kind == "main" or a.kind == "offspec") then
      counts[a.memberId] = (counts[a.memberId] or 0) + 1
      values[a.memberId] = (values[a.memberId] or 0) + (tonumber(a.value) or 0)
      receivedItems[a.memberId] = receivedItems[a.memberId] or {}
      receivedItems[a.memberId][tostring(a.itemId)] = true
    end
  end
  return counts, values, receivedItems
end

function E.SessionAwardCount(session, memberId)
  local counts = E.SessionUsage(session)
  return counts[memberId] or 0
end

function E.IsItemInSession(session, itemId)
  for _, a in ipairs(session.awards or {}) do
    if tostring(a.itemId) == tostring(itemId) and (a.kind == "main" or a.kind == "offspec") then
      return true
    end
  end
  return false
end

function E.AwardValue(session, itemId, memberId)
  local w = E.Weights(session)
  local cap = math.max(1, w.deltaPctCap or 30)
  local ranking = (session.payload.rankings or {})[tostring(itemId)] or {}
  for _, c in ipairs(ranking) do
    local m = (session.payload.members or {})[c.m]
    if m and m.id == memberId then
      if c.s == "b" then return 1 end
      local v = (tonumber(c.p) or 0) / cap
      if v < 0.05 then v = 0.05 end
      if v > 1 then v = 1 end
      return W.Compat.Round(v, 2)
    end
  end
  return 0.05
end

-- Devuelve (activos ordenados, descartados)
function E.Rank(session, itemId)
  local w = E.Weights(session)
  local policy = E.Policy(session)
  local members = session.payload.members or {}
  local ranking = (session.payload.rankings or {})[tostring(itemId)] or {}
  local counts, values, receivedItems = E.SessionUsage(session)
  local epsilon = w.tieEpsilon or 1
  local cap = math.max(1, w.deltaPctCap or 30)

  local active, excluded = {}, {}

  for _, c in ipairs(ranking) do
    local m = members[c.m]
    if m then
      local prep = prepFor(session, m.id)
      local reason = nil
      if c.s == "o" or c.s == "q" then
        reason = c.s == "q" and "Ya lo lleva equipado" or "Ya lo tiene (BiS recibido)"
      elseif c.r == 1 then
        reason = "Ya lo ha recibido"
      elseif receivedItems[m.id] and receivedItems[m.id][tostring(itemId)] then
        reason = "Recibido esta sesión"
      elseif policy.requireFlask and prep.flask == false then
        reason = "Sin frasco confirmado"
      end

      if reason then
        excluded[#excluded + 1] = { member = m, memberId = m.id, code = c.s, delta = c.d or 0, deltaPct = c.p or 0, reason = reason }
      else
        local isBis = c.s == "b"
        local primaryBis = isBis and w.bis or 0
        local capped = math.min(math.max(c.p or 0, 0), cap)
        local primaryDelta = capped * w.deltaPct
        local progressVal = 1 - (tonumber(m.progress) or 0)
        if progressVal < 0 then progressVal = 0 end
        local primaryProgress = progressVal * w.progress
        local sessionPenalty =
          (counts[m.id] or 0) * w.sessionPerItem + (values[m.id] or 0) * w.sessionValue
        local primary = primaryBis + primaryDelta + primaryProgress - sessionPenalty

        local tieFlask = 0
        if prep.flask == true then
          tieFlask = w.flaskBonus
        elseif prep.flask == false then
          tieFlask = -w.flaskMissingPenalty
        end
        local tieElixir = E.CountElixirs(prep) > 0 and w.elixirBonus or 0
        local tieAttendance = prep.present == true and w.attendanceBonus or 0
        local tiePunctuality = 0
        if prep.punctuality == "on_time" then
          tiePunctuality = w.punctualityBonus
        elseif prep.punctuality == "late" then
          tiePunctuality = w.punctualityBonus * 0.4
        end
        local tieAttitude = (tonumber(prep.attitude) or 0) * w.attitudeBonus
        local tie = tieFlask + tieElixir + tieAttendance + tiePunctuality + tieAttitude

        active[#active + 1] = {
          member = m,
          memberId = m.id,
          code = c.s,
          isBis = isBis,
          delta = tonumber(c.d) or 0,
          deltaPct = tonumber(c.p) or 0,
          primary = primary,
          tie = tie,
          total = primary + tie,
          parts = {
            bis = primaryBis,
            delta = primaryDelta,
            progress = primaryProgress,
            sessionPenalty = sessionPenalty,
            flask = tieFlask,
            elixir = tieElixir,
            attendance = tieAttendance,
            punctuality = tiePunctuality,
            attitude = tieAttitude,
          },
          flask = prep.flask,
          elixirCount = E.CountElixirs(prep),
          sessionCount = counts[m.id] or 0,
        }
      end
    end
  end

  -- 1) Orden estricto por prioridad primaria.
  table.sort(active, function(a, b)
    if math.abs(a.primary - b.primary) > 0.0001 then
      return a.primary > b.primary
    end
    return tostring(a.member.name) < tostring(b.member.name)
  end)

  -- 2) Solo los candidatos cuya prioridad primaria está dentro de tieEpsilon
  --    compiten por desempate. Agrupamos vecinos para mantener un orden
  --    transitivo y estable (table.sort exige un comparador estricto).
  local i = 1
  while i < #active do
    local j = i
    while j < #active and (active[i].primary - active[j + 1].primary) <= epsilon do
      j = j + 1
    end
    if j > i then
      local group = {}
      for k = i, j do group[#group + 1] = active[k] end
      table.sort(group, function(a, b)
        if math.abs(a.tie - b.tie) > 0.0001 then
          return a.tie > b.tie
        end
        if math.abs(a.primary - b.primary) > 0.0001 then
          return a.primary > b.primary
        end
        return tostring(a.member.name) < tostring(b.member.name)
      end)
      for k = i, j do active[k] = group[k - i + 1] end
    end
    i = j + 1
  end

  for idx, r in ipairs(active) do r.rank = idx end
  return active, excluded
end

function E.StatusText(c)
  return E.STATUS_LABEL[c] or tostring(c)
end
