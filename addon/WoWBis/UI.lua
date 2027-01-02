-- WoWBis · Interfaz (Lua 5.1 / API clásica + BackdropTemplate si existe)
local _, W = ...

local UI = {}
W.UI = UI

local main, tabs, panels
local dynamic = {} -- [panelKey] = lista de frames dinámicos
local state = {
  tab = "loot",
  selectedMemberId = nil,
  exportCode = "",
  importText = "",
  historyCode = nil,
  elixirPopup = nil,
  elixirPopupMemberId = nil,
  showImport = false,
  lastLootItemId = nil,
}

-- Declaraciones adelantadas: Lua 5.1 resuelve los locales en tiempo de compilación,
-- así que las funciones deben declararse antes de cualquier función que las use.
local buildLootPanel, buildPrepPanel, buildSessionPanel, buildHistoryPanel, buildSyncPanel
local currentItem, queueEntryFor

local CLASS_COLORS = {
  warrior = { 0.78, 0.61, 0.43 },
  paladin = { 0.96, 0.55, 0.73 },
  hunter = { 0.67, 0.83, 0.45 },
  rogue = { 1.00, 0.96, 0.41 },
  priest = { 1.00, 1.00, 1.00 },
  shaman = { 0.00, 0.44, 0.87 },
  mage = { 0.41, 0.80, 0.94 },
  warlock = { 0.58, 0.51, 0.79 },
  druid = { 1.00, 0.49, 0.04 },
}

local ROLE_LABELS = {
  tank = "Tanque",
  heal = "Sanador",
  melee = "Cuerpo a cuerpo",
  ranged = "Distancia",
}

local PUNCTUALITY_LABELS = {
  unknown = "—",
  on_time = "Puntual",
  late = "Tarde",
  absent = "Ausente",
}

local KIND_LABELS = {
  main = "Main",
  offspec = "Offspec",
  free = "Libre",
  de = "Desencantar",
  bank = "Banca",
  unassigned = "Sin asignar",
}

local function classColor(classKey)
  return CLASS_COLORS[classKey] or { 1, 1, 1 }
end

local function setBackdrop(frame)
  if frame.SetBackdrop then
    frame:SetBackdrop({
      bgFile = "Interface\\Tooltips\\UI-Tooltip-Background",
      edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
      tile = true,
      tileSize = 16,
      edgeSize = 12,
      insets = { left = 2, right = 2, top = 2, bottom = 2 },
    })
    frame:SetBackdropColor(0.04, 0.06, 0.09, 0.95)
    frame:SetBackdropBorderColor(0.22, 0.27, 0.35, 1)
  end
end

local function createPanel(parent, key)
  local f = CreateFrame("Frame", nil, parent, BackdropTemplateMixin and "BackdropTemplate")
  setBackdrop(f)
  f:SetPoint("TOPLEFT", parent, "TOPLEFT", 0, -2)
  f:SetPoint("BOTTOMRIGHT", parent, "BOTTOMRIGHT", 0, 0)
  f:Hide()
  panels[key] = f
  dynamic[key] = {}
  return f
end

local function font(parent, size, layer, color)
  local fs = parent:CreateFontString(nil, layer or "OVERLAY")
  if size then
    fs:SetFont(STANDARD_TEXT_FONT or "Fonts\\FRIZQT__.TTF", size, "OUTLINE")
  else
    fs:SetFontObject(GameFontNormalSmall)
  end
  if color then fs:SetTextColor(color[1], color[2], color[3]) end
  return fs
end

local function label(parent, text, size, color)
  local fs = font(parent, size or 12, "OVERLAY", color or { 0.85, 0.88, 0.92 })
  fs:SetText(text or "")
  fs:SetJustifyH("LEFT")
  return fs
end

local function button(parent, text, width, height, onClick)
  local b = CreateFrame("Button", nil, parent, "UIPanelButtonTemplate")
  b:SetSize(width or 80, height or 22)
  b:SetText(text or "")
  if b:GetFontString() then b:GetFontString():SetFont(STANDARD_TEXT_FONT or "Fonts\\FRIZQT__.TTF", 11, "OUTLINE") end
  b:SetScript("OnClick", onClick)
  return b
end

local function editBox(parent, width, height, multiline)
  local eb = CreateFrame("EditBox", nil, parent, BackdropTemplateMixin and "BackdropTemplate")
  setBackdrop(eb)
  eb:SetSize(width, height)
  eb:SetAutoFocus(false)
  eb:SetFont(STANDARD_TEXT_FONT or "Fonts\\FRIZQT__.TTF", 11, "")
  eb:SetTextColor(0.9, 0.92, 0.96)
  eb:SetTextInsets(6, 6, 6, 6)
  eb:EnableMouse(true)
  if multiline then
    eb:SetMultiLine(true)
    eb:SetMaxLetters(0)
  else
    eb:SetMaxLetters(60)
  end
  eb:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  return eb
end

local function track(key, f)
  dynamic[key] = dynamic[key] or {}
  dynamic[key][#dynamic[key] + 1] = f
  return f
end

local function clearDynamic(key)
  for _, f in ipairs(dynamic[key] or {}) do
    f:Hide()
    f:SetParent(nil)
  end
  dynamic[key] = {}
end

local function createScroll(parent, width, height)
  local scroll = CreateFrame("ScrollFrame", nil, parent)
  scroll:SetSize(width, height)
  scroll:SetPoint("TOPLEFT", parent, "TOPLEFT", 0, 0)
  local content = CreateFrame("Frame", nil, scroll)
  content:SetSize(width - 18, height)
  scroll:SetScrollChild(content)
  local slider = CreateFrame("Slider", nil, parent)
  slider:SetOrientation("VERTICAL")
  slider:SetSize(14, height)
  slider:SetPoint("TOPLEFT", scroll, "TOPRIGHT", 2, 0)
  slider:SetThumbTexture("Interface\\Buttons\\UI-ScrollBar-Knob")
  slider:SetMinMaxValues(0, 0)
  slider:SetValue(0)
  slider:SetValueStep(28)
  slider:SetObeyStepOnDrag(true)

  slider:SetScript("OnValueChanged", function(self, value)
    if self.updating then return end
    scroll:SetVerticalScroll(math.floor(value + 0.5))
  end)
  scroll:EnableMouseWheel(true)
  scroll:SetScript("OnMouseWheel", function(self, delta)
    local maxScroll = self.maxScroll or 0
    local cur = math.max(0, math.min(maxScroll, self:GetVerticalScroll() - delta * 28))
    self:SetVerticalScroll(cur)
    slider.updating = true
    slider:SetValue(cur)
    slider.updating = false
  end)

  local function update(totalHeight)
    content:SetHeight(math.max(height, totalHeight))
    local maxScroll = math.max(0, totalHeight - height)
    scroll.maxScroll = maxScroll
    slider:SetMinMaxValues(0, maxScroll)
    if maxScroll == 0 then
      scroll:SetVerticalScroll(0)
      slider.updating = true
      slider:SetValue(0)
      slider.updating = false
    end
  end
  return scroll, content, slider, update
end

local function parseItemId(text)
  if type(text) ~= "string" then return nil end
  local id = string.match(text, "item:(%d+)")
  if not id then id = string.match(text, "^(%d+)$") end
  if not id then id = string.match(text, "(%d+)") end
  return tonumber(id)
end

-- ---------------------------------------------------------------------------
-- Ventana principal
-- ---------------------------------------------------------------------------

local function refreshTabs()
  for key, btn in pairs(tabs) do
    if key == state.tab then
      btn:SetText("[" .. btn.baseText .. "]")
      if btn.GetFontString and btn:GetFontString() then
        btn:GetFontString():SetTextColor(1, 0.82, 0.18)
      end
    else
      btn:SetText(btn.baseText)
      if btn.GetFontString and btn:GetFontString() then
        btn:GetFontString():SetTextColor(0.75, 0.8, 0.86)
      end
    end
  end
  for key, panel in pairs(panels) do
    if key == state.tab then panel:Show() else panel:Hide() end
  end
end

function UI.SelectTab(key)
  state.tab = key
  refreshTabs()
  UI.Refresh()
end

local function buildMain()
  main = CreateFrame("Frame", "WoWBisMainFrame", UIParent, BackdropTemplateMixin and "BackdropTemplate")
  setBackdrop(main)
  main:SetSize(880, 610)
  main:SetPoint("CENTER")
  main:SetFrameStrata("DIALOG")
  main:SetMovable(true)
  main:EnableMouse(true)
  main:RegisterForDrag("LeftButton")
  main:SetScript("OnDragStart", main.StartMoving)
  main:SetScript("OnDragStop", main.StopMovingOrSizing)
  main:Hide()

  local title = label(main, "WoWBis · Loot Council", 16, { 1, 0.82, 0.18 })
  title:SetPoint("TOPLEFT", 14, -10)
  local subtitle = label(main, "", 11, { 0.55, 0.62, 0.72 })
  subtitle:SetPoint("TOPLEFT", 14, -30)
  main.subtitle = subtitle

  local close = button(main, "X", 24, 22, function() UI.Close() end)
  close:SetPoint("TOPRIGHT", -10, -8)

  tabs = {}
  local tabDefs = {
    { key = "loot", label = "Botín" },
    { key = "prep", label = "Preparación" },
    { key = "session", label = "Sesión" },
    { key = "history", label = "Historial" },
    { key = "sync", label = "Sync" },
  }
  local tabX = 14
  for _, def in ipairs(tabDefs) do
    local b = button(main, def.label, 108, 24, function() UI.SelectTab(def.key) end)
    b:SetPoint("TOPLEFT", tabX, -50)
    b.baseText = def.label
    tabs[def.key] = b
    tabX = tabX + 112
  end

  local content = CreateFrame("Frame", nil, main)
  content:SetPoint("TOPLEFT", 12, -80)
  content:SetPoint("BOTTOMRIGHT", -12, 10)
  main.content = content
  panels = {}
  for _, def in ipairs(tabDefs) do
    createPanel(content, def.key)
  end

  buildLootPanel(panels.loot)
  buildPrepPanel(panels.prep)
  buildSessionPanel(panels.session)
  buildHistoryPanel(panels.history)
  buildSyncPanel(panels.sync)

  tinsert(UISpecialFrames, "WoWBisMainFrame")
end

function UI.Init()
  if not main then
    buildMain()
  end
  W.RefreshUI = function()
    if main and main:IsShown() then UI.Refresh() else UI.RefreshSubtitle() end
  end
end

function UI.Open()
  if not main then UI.Init() end
  if not W.Session.active then
    state.tab = "session"
  elseif state.tab == "session" and not W.Session.active then
    state.tab = "loot"
  end
  main:Show()
  refreshTabs()
  UI.Refresh()
end

function UI.Close()
  if state.elixirPopup then state.elixirPopup:Hide() end
  state.elixirPopupMemberId = nil
  -- Cerrar la ventana en modo test vuelve siempre a la sesión real.
  if W.Session.IsTest() then
    W.Session.UseMode("real")
    if W.Sync then W.Sync.Clear() end
    UI.OnModeChanged()
  end
  main:Hide()
end

function UI.OnModeChanged()
  state.selectedMemberId = nil
  state.lastLootItemId = nil
  state.exportCode = ""
  state.historyCode = nil
  state.showImport = false
  state.importText = ""
  if sessionUI and sessionUI.importBox then sessionUI.importBox:SetText("") end
  if not W.Session.active then state.tab = "session" end
end

function UI.RefreshSubtitle()
  if not main or not main.subtitle then return end
  local session = W.Session.active
  local isTest = W.Session.IsTest()
  if isTest then
    main.subtitle:SetTextColor(1, 0.55, 0.2)
  else
    main.subtitle:SetTextColor(0.55, 0.62, 0.72)
  end
  local prefix = isTest and "MODO TEST · " or ""
  if not session then
    main.subtitle:SetText(prefix .. "Sin sesión activa · importa un código de raid en la pestaña Sesión")
  else
    local p = session.payload
    main.subtitle:SetText(prefix .. string.format(
      "%s · %s · %s · %s",
      p.group and p.group.name or "—",
      p.zone and p.zone.name or "—",
      W.Sync and W.Sync.StatusText() or "Local",
      session.lootMode == "ml" and "Master Looter" or "Botín por grupo"
    ))
  end
end

-- ---------------------------------------------------------------------------
-- Pestaña Botín
-- ---------------------------------------------------------------------------

local lootPanel
local lootUI = {}

function buildLootPanel(panel)
  lootPanel = panel

  local queueLabel = label(panel, "Drops pendientes:", 11, { 0.6, 0.68, 0.78 })
  queueLabel:SetPoint("TOPLEFT", 4, -4)
  lootUI.queueRow = CreateFrame("Frame", nil, panel)
  lootUI.queueRow:SetPoint("TOPLEFT", 4, -22)
  lootUI.queueRow:SetSize(840, 22)

  local manual = editBox(panel, 250, 22, false)
  manual:SetPoint("TOPLEFT", 4, -48)
  manual:SetScript("OnEnterPressed", function(self)
    local id = parseItemId(self:GetText())
    self:ClearFocus()
    if id then
      local ok, err = W.Session.AddDrop(id, nil, "manual")
      if not ok and err then W.Compat.Print(err) end
    end
    self:SetText("")
    UI.Refresh()
  end)
  manual:SetScript("OnEscapePressed", function(self) self:ClearFocus() end)
  lootUI.manual = manual
  local manualLabel = label(panel, "Añadir objeto (link o ID):", 11, { 0.6, 0.68, 0.78 })
  manualLabel:SetPoint("TOPLEFT", 264, -51)
  local addBtn = button(panel, "Añadir", 64, 22, function()
    local id = parseItemId(manual:GetText())
    manual:ClearFocus()
    manual:SetText("")
    if id then
      local ok, err = W.Session.AddDrop(id, nil, "manual")
      if not ok and err then W.Compat.Print(err) end
    end
    UI.Refresh()
  end)
  addBtn:SetPoint("TOPLEFT", 520, -48)

  local simBtn = button(panel, "Simular drop (test)", 150, 22, function()
    local itemId, err = W.Session.SimulateTestDrop()
    if itemId then
      state.selectedMemberId = nil
      UI.SelectTab("loot")
    elseif err then
      W.Compat.Print(err)
    end
    UI.Refresh()
  end)
  simBtn:SetPoint("TOPLEFT", 590, -48)
  simBtn:Hide()
  lootUI.simBtn = simBtn

  local itemIcon = panel:CreateTexture(nil, "ARTWORK")
  itemIcon:SetSize(36, 36)
  itemIcon:SetPoint("TOPLEFT", 4, -78)
  itemIcon:SetTexture(134400)
  lootUI.itemIcon = itemIcon

  local itemName = label(panel, "", 14, { 1, 1, 1 })
  itemName:SetPoint("TOPLEFT", 48, -78)
  itemName:SetWidth(620)
  itemName:SetJustifyH("LEFT")
  lootUI.itemName = itemName
  local itemSub = label(panel, "", 11, { 0.6, 0.68, 0.78 })
  itemSub:SetPoint("TOPLEFT", 48, -97)
  itemSub:SetWidth(700)
  itemSub:SetJustifyH("LEFT")
  lootUI.itemSub = itemSub

  -- Cabecera de columnas
  local headers = {
    { "  #", 4, 26 },
    { "Miembro", 30, 130 },
    { "Estado", 162, 58 },
    { "Mejora", 222, 64 },
    { "Primaria", 288, 52 },
    { "Desemp.", 342, 48 },
    { "Preparación", 392, 110 },
    { "Sesión", 504, 58 },
  }
  for _, h in ipairs(headers) do
    local fs = label(panel, h[1], 10, { 0.5, 0.58, 0.68 })
    fs:SetPoint("TOPLEFT", h[2], -120)
  end

  local scroll, content, slider, update = createScroll(panel, 820, 220)
  scroll:SetPoint("TOPLEFT", 4, -136)
  lootUI.scroll = scroll
  lootUI.slider = slider
  lootUI.rowsContent = content
  lootUI.updateScroll = update

  local detail = CreateFrame("Frame", nil, panel, BackdropTemplateMixin and "BackdropTemplate")
  setBackdrop(detail)
  detail:SetPoint("TOPLEFT", 4, -364)
  detail:SetSize(840, 88)
  local detailText = label(detail, "", 11, { 0.82, 0.86, 0.92 })
  detailText:SetPoint("TOPLEFT", 8, -6)
  detailText:SetWidth(824)
  detailText:SetHeight(76)
  detailText:SetJustifyH("LEFT")
  detailText:SetJustifyV("TOP")
  detailText:SetWordWrap(true)
  lootUI.detailText = detailText

  local dispoLabel = label(panel, "Sin ganador:", 11, { 0.6, 0.68, 0.78 })
  dispoLabel:SetPoint("TOPLEFT", 6, -462)
  local dispoDefs = {
    { "Desencantar", "de", 92 },
    { "Banca", "bank", 64 },
    { "Libre", "free", 64 },
    { "Sin asignar", "unassigned", 86 },
  }
  local x = 80
  for _, d in ipairs(dispoDefs) do
    local b = button(panel, d[1], d[3], 22, function() lootUI.Dispose(d[2]) end)
    b:SetPoint("TOPLEFT", x, -458)
    x = x + d[3] + 4
  end
  local removeBtn = button(panel, "Quitar de la cola", 112, 22, function()
    local session = W.Session.active
    if not session or not session.currentItemId then return end
    for _, q in ipairs(session.queue or {}) do
      if tostring(q.itemId) == tostring(session.currentItemId) then
        W.Session.RemoveQueued(q.uid)
        break
      end
    end
    UI.Refresh()
  end)
  removeBtn:SetPoint("TOPLEFT", 640, -458)

  local hint = label(panel, "Clic en una fila para ver el desglose. Asignar registra la decisión (el trade lo haces tú).", 10, { 0.45, 0.52, 0.62 })
  hint:SetPoint("TOPLEFT", 6, -488)
end

function currentItem()
  local session = W.Session.active
  if not session then return nil end
  local itemId = session.currentItemId
  if not itemId and session.queue and session.queue[1] then itemId = session.queue[1].itemId end
  return itemId
end

function queueEntryFor(itemId)
  local session = W.Session.active
  for _, q in ipairs(session and session.queue or {}) do
    if tostring(q.itemId) == tostring(itemId) then return q end
  end
end

function lootUI.Dispose(kind)
  local session = W.Session.active
  if not session then return end
  local itemId = currentItem()
  if not itemId then return end
  local q = queueEntryFor(itemId)
  local bossKey = q and q.bossKey or (W.Session.ItemInfo(itemId) and W.Session.ItemInfo(itemId).b)
  local ok, err = W.Session.RecordAward(itemId, nil, kind, bossKey, q and q.uid)
  if not ok and err then W.Compat.Print(err) end
  UI.Refresh()
end

local function refreshLoot()
  clearDynamic("loot")
  if lootUI.simBtn then
    if W.Session.IsTest() then lootUI.simBtn:Show() else lootUI.simBtn:Hide() end
  end
  local session = W.Session.active
  if not session or not lootPanel then return end

  -- Cola de drops
  for _, child in ipairs({ lootUI.queueRow:GetChildren() }) do
    child:Hide()
    child:SetParent(nil)
  end
  local queue = session.queue or {}
  if #queue == 0 then
    local fs = label(lootUI.queueRow, "Ninguno. Los drops aparecen aquí o añádelos a mano.", 10, { 0.5, 0.56, 0.66 })
    fs:SetPoint("TOPLEFT", 0, -4)
    track("loot", fs)
  else
    local shown = math.min(#queue, 8)
    local bw = math.floor(832 / shown) - 4
    for i = 1, shown do
      local q = queue[i]
      local name = W.Session.ItemName(q.itemId)
      if #name > 20 then name = string.sub(name, 1, 18) .. "…" end
      local b = button(lootUI.queueRow, name, bw, 22, function()
        W.Session.SelectItem(q.itemId)
        state.selectedMemberId = nil
        UI.Refresh()
      end)
      b:SetPoint("TOPLEFT", (i - 1) * (bw + 4), 0)
      if state.tab == "loot" and tostring(currentItem()) == tostring(q.itemId) then
        b:SetNormalFontObject(GameFontNormal)
        if b.GetFontString and b:GetFontString() then b:GetFontString():SetTextColor(1, 0.82, 0.18) end
      end
      track("loot", b)
    end
    if #queue > shown then
      local fs = label(lootUI.queueRow, "+" .. (#queue - shown), 10, { 0.8, 0.8, 0.4 })
      fs:SetPoint("TOPLEFT", shown * (bw + 4), -4)
      track("loot", fs)
    end
  end

  local itemId = currentItem()
  if itemId ~= state.lastLootItemId then
    state.lastLootItemId = itemId
    state.selectedMemberId = nil
    lootUI.scroll:SetVerticalScroll(0)
    if lootUI.slider then
      lootUI.slider.updating = true
      lootUI.slider:SetValue(0)
      lootUI.slider.updating = false
    end
  end
  if not itemId then
    lootUI.itemIcon:SetTexture(134400)
    lootUI.itemName:SetText("Sin objeto seleccionado")
    lootUI.itemSub:SetText("Esperando drops o añade un objeto por link/ID.")
    lootUI.detailText:SetText("")
    lootUI.updateScroll(0)
    return
  end

  local info = W.Session.ItemInfo(itemId)
  lootUI.itemIcon:SetTexture(W.Compat.ItemIcon(itemId))
  local q = queueEntryFor(itemId)
  local bossKey = q and q.bossKey or (info and info.b)
  local qr, qg, qb = W.Compat.ItemQualityColor(info and info.q or 4)
  lootUI.itemName:SetText(W.Compat.ItemLink(itemId))
  lootUI.itemName:SetTextColor(qr, qg, qb)
  lootUI.itemSub:SetText(string.format(
    "iLvl %s · Jefe: %s%s",
    tostring(info and info.il or "?"),
    W.Session.BossName(bossKey) ~= "" and W.Session.BossName(bossKey) or "—",
    session.queue and #session.queue > 0 and (" · En cola: " .. #session.queue) or ""
  ))

  local active, excluded = W.Evaluation.Rank(session, itemId)
  if not state.selectedMemberId or not active[1] then
    state.selectedMemberId = active[1] and active[1].memberId or nil
  else
    local stillThere = false
    for _, r in ipairs(active) do
      if r.memberId == state.selectedMemberId then stillThere = true break end
    end
    if not stillThere then state.selectedMemberId = active[1] and active[1].memberId or nil end
  end

  local rowH = 28
  for i, r in ipairs(active) do
    local idx = i
    local row = CreateFrame("Button", nil, lootUI.rowsContent)
    row:SetSize(800, rowH - 2)
    row:SetPoint("TOPLEFT", 0, -((i - 1) * rowH))
    track("loot", row)
    local bg = row:CreateTexture(nil, "BACKGROUND")
    bg:SetAllPoints()
    local selected = r.memberId == state.selectedMemberId
    if selected then
      bg:SetColorTexture(0.16, 0.22, 0.32, 0.9)
    else
      bg:SetColorTexture(0.06, 0.09, 0.13, i % 2 == 0 and 0.8 or 0.45)
    end

    local rankFs = label(row, tostring(i), 11, { 0.6, 0.66, 0.76 })
    rankFs:SetPoint("TOPLEFT", 6, -7)

    local cr, cg, cb = classColor(r.member.cls)
    local nameFs = label(row, r.member.name or "?", 11, { cr, cg, cb })
    nameFs:SetPoint("TOPLEFT", 30, -7)
    nameFs:SetWidth(128)
    nameFs:SetJustifyH("LEFT")

    local statusColor = r.isBis and { 1, 0.82, 0.18 } or { 0.45, 0.9, 0.5 }
    local statusFs = label(row, W.Evaluation.StatusText(r.code), 11, statusColor)
    statusFs:SetPoint("TOPLEFT", 162, -7)

    local deltaText = string.format("%+.1f%%", r.deltaPct)
    local deltaFs = label(row, deltaText, 11, { 0.8, 0.85, 0.92 })
    deltaFs:SetPoint("TOPLEFT", 224, -7)

    local primFs = label(row, string.format("%.1f", r.primary), 11, { 0.85, 0.9, 0.98 })
    primFs:SetPoint("TOPLEFT", 288, -7)

    local tieFs = label(row, string.format("%+.1f", r.tie), 11, { 0.62, 0.78, 0.9 })
    tieFs:SetPoint("TOPLEFT", 344, -7)

    local prepParts = {}
    if r.flask == true then
      prepParts[#prepParts + 1] = "|cff40dd66F✓|r"
    elseif r.flask == false then
      prepParts[#prepParts + 1] = "|cffdd4040F✗|r"
    else
      prepParts[#prepParts + 1] = "|cff777777F?|r"
    end
    if r.elixirCount > 0 then
      prepParts[#prepParts + 1] = "|cff40dd66E✓|r"
    else
      prepParts[#prepParts + 1] = "|cff777777E−|r"
    end
    local prep = session.prep[r.memberId] or {}
    if prep.present == true then
      prepParts[#prepParts + 1] = "|cff40dd66P✓|r"
    end
    local prepFs = label(row, table.concat(prepParts, " "), 11, { 0.8, 0.85, 0.92 })
    prepFs:SetPoint("TOPLEFT", 394, -7)

    local sessionFs = label(row, r.sessionCount > 0 and (r.sessionCount .. " obj") or "0 obj", 11,
      r.sessionCount > 0 and { 0.95, 0.7, 0.4 } or { 0.55, 0.62, 0.72 })
    sessionFs:SetPoint("TOPLEFT", 506, -7)

    local give = button(row, "Asignar", 64, 20, function()
      if IsShiftKeyDown and IsShiftKeyDown() then
        -- Sin confirmación con Shift
      end
      local qe = queueEntryFor(itemId)
      local boss = qe and qe.bossKey or (info and info.b)
      local ok, err = W.Session.RecordAward(itemId, r.memberId, "main", boss, qe and qe.uid)
      if not ok and err then W.Compat.Print(err) end
      state.selectedMemberId = nil
      UI.Refresh()
    end)
    give:SetPoint("TOPLEFT", 572, -3)
    track("loot", give)

    local os = button(row, "OS", 32, 20, function()
      local qe = queueEntryFor(itemId)
      local boss = qe and qe.bossKey or (info and info.b)
      local ok, err = W.Session.RecordAward(itemId, r.memberId, "offspec", boss, qe and qe.uid)
      if not ok and err then W.Compat.Print(err) end
      state.selectedMemberId = nil
      UI.Refresh()
    end)
    os:SetPoint("TOPLEFT", 640, -3)
    track("loot", os)

    row:SetScript("OnClick", function()
      state.selectedMemberId = r.memberId
      UI.Refresh()
    end)
  end

  if #active == 0 then
    local fs = label(lootUI.rowsContent, "Sin candidatos elegibles." ..
      (#excluded > 0 and (" (" .. #excluded .. " descartados por ya tenerlo, recibido o sin frasco)") or ""),
      12, { 0.75, 0.65, 0.5 })
    fs:SetPoint("TOPLEFT", 8, -10)
    track("loot", fs)
  elseif #excluded > 0 then
    local fs = label(lootUI.rowsContent, string.format("%d descartados (ya lo tienen / recibido / sin frasco)", #excluded), 10, { 0.5, 0.56, 0.64 })
    fs:SetPoint("TOPLEFT", 0, -(#active * rowH + 4))
    track("loot", fs)
  end

  lootUI.updateScroll(#active * rowH + 26)

  -- Detalle del candidato seleccionado
  local sel
  for _, r in ipairs(active) do
    if r.memberId == state.selectedMemberId then sel = r break end
  end
  if sel then
    local p = sel.parts
    local prep = session.prep[sel.memberId] or {}
    local detectedFlask = prep.detectedFlask and W.Consumables.NameByKey(session, prep.detectedFlask) or "sin detectar"
    local lines = {}
    lines[#lines + 1] = string.format(
      "|cffffcc33%s|r (%s · %s) — |cffffffff%.1f|r primaria + |cff9fd0ff%+.1f|r desempate",
      sel.member.name, ROLE_LABELS[sel.member.role] or sel.member.role or "?", W.Evaluation.StatusText(sel.code),
      sel.primary, sel.tie
    )
    local wts = W.Evaluation.Weights(session)
    local receivedValue = 0
    if (wts.sessionValue or 0) > 0 then
      receivedValue = (p.sessionPenalty - sel.sessionCount * (wts.sessionPerItem or 0)) / wts.sessionValue
    end
    lines[#lines + 1] = string.format(
      "Primaria: BiS +%.1f · Mejora%% +%.1f · Progreso +%.1f · Sesión −%.1f (%d obj, valor %.2f)",
      p.bis, p.delta, p.progress, p.sessionPenalty, sel.sessionCount, receivedValue
    )
    lines[#lines + 1] = string.format(
      "Desempate: Frasco %+.1f · Elixir %+.1f · Presente %+.1f · Puntualidad %+.1f · Actitud %+.1f",
      p.flask, p.elixir, p.attendance, p.punctuality, p.attitude
    )
    lines[#lines + 1] = string.format(
      "Frasco: %s (detectado: %s) · Guía por rol: %s",
      prep.flask == true and "Sí" or (prep.flask == false and "|cffdd4040No|r" or "Sin datos"),
      detectedFlask,
      W.Consumables.ExpectedFlaskNames(session, sel.member)
    )
    local detectedDef = prep.detectedFlask and W.Consumables.DefByKey(session, prep.detectedFlask)
    if detectedDef and detectedDef.bonusZonesOnly then
      lines[#lines + 1] = "|cffffaa33Aviso: frasco natural; cuenta como frasco, pero solo da el bono principal en Hyjal/Barrow Deeps.|r"
    elseif prep.flask == false then
      lines[#lines + 1] = "|cffffaa33Aviso: sin frasco; recibe penalización en el desempate de preparación.|r"
    end
    lootUI.detailText:SetText(table.concat(lines, "\n"))
  else
    lootUI.detailText:SetText("")
  end
end

-- ---------------------------------------------------------------------------
-- Pestaña Preparación
-- ---------------------------------------------------------------------------

local prepPanel
local prepUI = {}

function buildPrepPanel(panel)
  prepPanel = panel
  local b1 = button(panel, "Marcar presentes (raid)", 150, 24, function()
    local ids, err = W.Consumables.PresentMemberIdsFromRaid(W.Session.active)
    if err or not ids then
      W.Compat.Print(err or "No estás en raid ni en grupo")
    else
      for _, id in ipairs(ids) do
        W.Session.SetPrep(id, "present", true)
      end
      W.Compat.Print("Presentes marcados: " .. #ids)
    end
    UI.Refresh()
  end)
  b1:SetPoint("TOPLEFT", 4, -4)

  local b2 = button(panel, "Escanear buffs (frasco/elixir)", 190, 24, function()
    local session = W.Session.active
    if not session then return end
    local policy = W.Evaluation.Policy(session)
    if policy.detectBuffs == false then
      W.Compat.Print("La detección automática de buffs está desactivada en la política web; usa los botones manuales.")
      return
    end
    local n, err, scannedIds = W.Consumables.ScanRaid(session)
    if err then W.Compat.Print(err) else W.Compat.Print("Miembros escaneados: " .. n) end
    if session.isHost then
      session.rev = (session.rev or 0) + 1
      W.Session.Save()
      if W.Sync then W.Sync.BroadcastState() end
    elseif scannedIds then
      for _, memberId in ipairs(scannedIds) do
        local prep = W.Evaluation.PrepFor(session, memberId)
        if prep.flaskManual ~= true then
          W.Session.SetPrep(memberId, "flask", prep.flask, true, prep.detectedFlask)
        end
        if prep.elixirManual ~= true then
          local list = {}
          for k, v in pairs(prep.elixirs or {}) do
            if v then list[#list + 1] = k end
          end
          table.sort(list)
          W.Session.SetPrep(memberId, "elixirs", list, true)
        end
      end
    end
    UI.Refresh()
  end)
  b2:SetPoint("TOPLEFT", 160, -4)

  local b3 = button(panel, "Todos presentes", 120, 24, function()
    for _, m in ipairs(W.Session.active.payload.members or {}) do
      W.Session.SetPrep(m.id, "present", true)
    end
    UI.Refresh()
  end)
  b3:SetPoint("TOPLEFT", 356, -4)

  local b4 = button(panel, "Todos sin frasco", 120, 24, function()
    for _, m in ipairs(W.Session.active.payload.members or {}) do
      W.Session.SetPrep(m.id, "flask", false)
    end
    UI.Refresh()
  end)
  b4:SetPoint("TOPLEFT", 482, -4)

  local hint = label(panel, "Clic para alternar. Sincronizado con el host.", 10, { 0.5, 0.57, 0.66 })
  hint:SetPoint("TOPLEFT", 612, -10)

  local cols = {
    { "Miembro", 4, 170 },
    { "Presente", 178, 60 },
    { "Puntualidad", 242, 92 },
    { "Frasco", 338, 62 },
    { "Elixir", 404, 58 },
    { "Actitud", 466, 56 },
    { "Nota", 526, 290 },
  }
  for _, c in ipairs(cols) do
    local fs = label(panel, c[1], 10, { 0.5, 0.58, 0.68 })
    fs:SetPoint("TOPLEFT", c[2], -34)
  end

  local scroll, content, slider, update = createScroll(panel, 820, 420)
  scroll:SetPoint("TOPLEFT", 4, -52)
  prepUI.scroll = scroll
  prepUI.rowsContent = content
  prepUI.updateScroll = update
end

local function closeElixirPopup()
  if state.elixirPopup then state.elixirPopup:Hide() end
  state.elixirPopupMemberId = nil
end

local function openElixirPopup(memberId)
  local session = W.Session.active
  if not session then return end
  if not state.elixirPopup then
    local pop = CreateFrame("Frame", nil, UIParent, BackdropTemplateMixin and "BackdropTemplate")
    setBackdrop(pop)
    pop:SetSize(260, 300)
    pop:SetPoint("CENTER")
    pop:SetFrameStrata("DIALOG")
    pop:SetClampedToScreen(true)
    local title = label(pop, "Elixires activos", 13, { 1, 0.82, 0.18 })
    title:SetPoint("TOPLEFT", 10, -8)
    local close = button(pop, "X", 22, 20, function() closeElixirPopup() end)
    close:SetPoint("TOPRIGHT", -6, -6)
    local scroll, content, slider, update = createScroll(pop, 236, 250)
    scroll:SetPoint("TOPLEFT", 8, -34)
    pop.rowsContent = content
    pop.updateScroll = update
    pop.rows = {}
    pop:Hide()
    state.elixirPopup = pop
  end
  state.elixirPopupMemberId = memberId
  local pop = state.elixirPopup
  for _, f in ipairs(pop.rows) do f:Hide(); f:SetParent(nil) end
  pop.rows = {}
  local prep = W.Evaluation.PrepFor(session, memberId)
  local y = 0
  local defs = session.payload.consumables or {}
  for _, def in ipairs(defs) do
    if def.kind == "elixir" then
      local key = def.key
      local cb = CreateFrame("CheckButton", nil, pop.rowsContent, "UICheckButtonTemplate")
      cb:SetSize(22, 22)
      cb:SetPoint("TOPLEFT", 0, -y)
      local checked = prep.elixirs and prep.elixirs[key] and true or false
      cb:SetChecked(checked)
      cb:SetScript("OnClick", function()
        local ok, err = W.Session.ToggleElixirManual(memberId, key)
        if not ok then
          if err then W.Compat.Print(err) end
          openElixirPopup(memberId)
        end
      end)
      local displayName = def.name or def.key
      if def.itemId then displayName = W.Compat.ItemName(def.itemId, displayName) end
      local fs = label(pop.rowsContent, displayName, 11, { 0.88, 0.9, 0.94 })
      fs:SetPoint("TOPLEFT", 26, -(y + 4))
      pop.rows[#pop.rows + 1] = cb
      pop.rows[#pop.rows + 1] = fs
      y = y + 24
    end
  end
  pop.updateScroll(y + 8)
  pop:Show()
end

local function refreshPrep()
  clearDynamic("prep")
  local session = W.Session.active
  if not session or not prepPanel then return end
  local members = session.payload.members or {}
  local rowH = 28
  for i, m in ipairs(members) do
    local prep = W.Evaluation.PrepFor(session, m.id)
    local row = CreateFrame("Frame", nil, prepUI.rowsContent)
    row:SetSize(800, rowH)
    row:SetPoint("TOPLEFT", 0, -((i - 1) * rowH))
    track("prep", row)
    local bg = row:CreateTexture(nil, "BACKGROUND")
    bg:SetAllPoints()
    bg:SetColorTexture(0.06, 0.09, 0.13, i % 2 == 0 and 0.75 or 0.4)

    local cr, cg, cb = classColor(m.cls)
    local nameFs = label(row, m.name or "?", 11, { cr, cg, cb })
    nameFs:SetPoint("TOPLEFT", 4, -8)
    nameFs:SetWidth(168)
    nameFs:SetJustifyH("LEFT")
    local roleFs = label(row, ROLE_LABELS[m.role] or m.role or "", 9, { 0.5, 0.57, 0.66 })
    roleFs:SetPoint("LEFT", nameFs, "RIGHT", 4, 0)

    local presentText = prep.present == true and "Sí" or (prep.present == false and "No" or "—")
    local presentColor = prep.present == true and { 0.4, 0.9, 0.5 } or (prep.present == false and { 0.9, 0.4, 0.4 } or { 0.6, 0.64, 0.7 })
    local bPresent = button(row, presentText, 48, 20, function()
      local nextVal
      if prep.present == nil then nextVal = true elseif prep.present == true then nextVal = false else nextVal = nil end
      W.Session.SetPrep(m.id, "present", nextVal)
      UI.Refresh()
    end)
    bPresent:SetPoint("TOPLEFT", 176, -4)
    if bPresent.GetFontString and bPresent:GetFontString() then bPresent:GetFontString():SetTextColor(presentColor[1], presentColor[2], presentColor[3]) end
    track("prep", bPresent)

    local punct = prep.punctuality or "unknown"
    local bPunct = button(row, PUNCTUALITY_LABELS[punct] or punct, 84, 20, function()
      local order = { "unknown", "on_time", "late", "absent" }
      local idx = 1
      for j, v in ipairs(order) do if v == punct then idx = j break end end
      idx = idx % #order + 1
      W.Session.SetPrep(m.id, "punctuality", order[idx])
      UI.Refresh()
    end)
    bPunct:SetPoint("TOPLEFT", 240, -4)
    track("prep", bPunct)

    local flaskText = prep.flask == true and "Sí" or (prep.flask == false and "No" or "?")
    local flaskColor = prep.flask == true and { 0.4, 0.9, 0.5 } or (prep.flask == false and { 0.9, 0.4, 0.4 } or { 0.65, 0.68, 0.74 })
    local bFlask = button(row, flaskText, 52, 20, function()
      local nextVal
      if prep.flask == nil then nextVal = true elseif prep.flask == true then nextVal = false else nextVal = nil end
      W.Session.SetPrep(m.id, "flask", nextVal)
      UI.Refresh()
    end)
    bFlask:SetPoint("TOPLEFT", 336, -4)
    if bFlask.GetFontString and bFlask:GetFontString() then bFlask:GetFontString():SetTextColor(flaskColor[1], flaskColor[2], flaskColor[3]) end
    track("prep", bFlask)

    local elixirCount = W.Evaluation.CountElixirs(prep)
    local bElixir = button(row, elixirCount > 0 and ("Sí (" .. elixirCount .. ")") or "—", 54, 20, function()
      openElixirPopup(m.id)
    end)
    bElixir:SetPoint("TOPLEFT", 402, -4)
    if elixirCount > 0 and bElixir.GetFontString and bElixir:GetFontString() then bElixir:GetFontString():SetTextColor(0.4, 0.9, 0.5) end
    track("prep", bElixir)

    local attitude = tonumber(prep.attitude) or 0
    local attitudeText = attitude > 0 and "+1" or (attitude < 0 and "−1" or "0")
    local bAtt = button(row, attitudeText, 44, 20, function()
      local nextVal = 0
      if attitude == 0 then nextVal = 1 elseif attitude == 1 then nextVal = -1 else nextVal = 0 end
      W.Session.SetPrep(m.id, "attitude", nextVal)
      UI.Refresh()
    end)
    bAtt:SetPoint("TOPLEFT", 464, -4)
    track("prep", bAtt)

    local note = editBox(row, 230, 20, false)
    note:SetPoint("TOPLEFT", 524, -4)
    note:SetText(prep.note or "")
    note:SetScript("OnEnterPressed", function(self)
      W.Session.SetPrep(m.id, "note", self:GetText())
      self:ClearFocus()
      UI.Refresh()
    end)
    note:SetScript("OnEscapePressed", function(self)
      self:SetText(prep.note or "")
      self:ClearFocus()
    end)
    track("prep", note)
  end
  prepUI.updateScroll(#members * rowH + 8)
end

-- ---------------------------------------------------------------------------
-- Pestaña Sesión
-- ---------------------------------------------------------------------------

local sessionPanel
local sessionUI = {}

function buildSessionPanel(panel)
  sessionPanel = panel
  -- Zona de importación (visible si no hay sesión)
  sessionUI.importFrame = CreateFrame("Frame", nil, panel)
  sessionUI.importFrame:SetAllPoints()
  local t = label(sessionUI.importFrame, "Importar código de raid", 15, { 1, 0.82, 0.18 })
  t:SetPoint("TOPLEFT", 6, -6)
  local desc = label(sessionUI.importFrame,
    "Pega aquí el código generado en la web (página Addon → Código de raid). Copia todo el texto JSON y pégalo con Ctrl+V.",
    11, { 0.72, 0.78, 0.86 })
  desc:SetPoint("TOPLEFT", 6, -30)
  desc:SetWidth(820)
  desc:SetJustifyH("LEFT")
  -- Un EditBox multilínea de WoW crece en altura con el texto: con un código de
  -- raid largo taparía los botones de debajo. Lo metemos en un ScrollFrame de
  -- altura fija para que el texto haga scroll dentro y los botones sigan visibles.
  local importScroll = CreateFrame("ScrollFrame", nil, sessionUI.importFrame)
  importScroll:SetPoint("TOPLEFT", 4, -62)
  importScroll:SetSize(840, 360)
  importScroll:EnableMouseWheel(true)
  local eb = editBox(importScroll, 840, 360, true)
  eb:SetPoint("TOPLEFT", 0, 0)
  eb:SetWidth(840)
  importScroll:SetScrollChild(eb)
  eb:EnableMouseWheel(true)
  local function scrollImport(delta)
    local maxScroll = importScroll.maxScroll or 0
    local cur = math.max(0, math.min(maxScroll, importScroll:GetVerticalScroll() - delta * 28))
    importScroll:SetVerticalScroll(cur)
  end
  importScroll:SetScript("OnMouseWheel", function(_, delta) scrollImport(delta) end)
  eb:SetScript("OnMouseWheel", function(_, delta) scrollImport(delta) end)
  eb:SetScript("OnTextChanged", function(self, userInput)
    local text = self:GetText() or ""
    if userInput then state.importText = text end
    -- Altura aproximada del contenido para poder hacer scroll con el texto pegado.
    local lines = math.max(1, math.ceil(#text / 120))
    local contentHeight = math.max(360, lines * 15 + 20)
    self:SetHeight(contentHeight)
    importScroll.maxScroll = math.max(0, contentHeight - 360)
  end)
  sessionUI.importBox = eb
  sessionUI.importScroll = importScroll
  local btn = button(sessionUI.importFrame, "Importar código de raid", 200, 26, function()
    local old = W.Session.active
    local text = sessionUI.importBox:GetText()
    local isTest = W.Session.IsTest()
    local session, err = W.Session.ImportCode(text, isTest)
    if not session then
      W.Compat.Print("Error: " .. tostring(err))
      if W.UI.Notify then W.UI.Notify("Error: " .. tostring(err)) end
      return
    end
    local same = old and old.id == session.id
    if same then
      -- Reimportar el mismo código de raid actualizado conserva el estado de la sesión.
      session.prep = old.prep or {}
      session.awards = old.awards or {}
      session.queue = old.queue or {}
      session.currentItemId = old.currentItemId
      session.lootMode = old.lootMode
      session.host = old.host
      session.isHost = old.isHost
      session.epoch = old.epoch
      session.rev = old.rev
      session.startedAt = old.startedAt
      session.createdAt = old.createdAt
      for _, m in ipairs(session.payload.members or {}) do
        if not session.prep[m.id] then session.prep[m.id] = W.Session.DefaultPrep() end
      end
    elseif old and #(old.awards or {}) > 0 then
      W.Compat.Print("Aviso: la sesión anterior se reemplazó. Expórtala antes si querías conservar sus premios.")
    end
    W.Session.SetActive(session)
    state.selectedMemberId = nil
    state.showImport = false
    state.exportCode = ""
    sessionUI.importBox:SetText("")
    state.importText = ""
    W.Compat.Print("Código de raid importado: " .. (session.payload.zone and session.payload.zone.name or "") ..
      " (" .. #(session.payload.members or {}) .. " miembros)")
    if same then
      if not session.host and W.Compat.SyncChannel() then
        W.Sync.StartHostProbe()
      else
        W.Session.Save()
      end
    elseif W.Compat.SyncChannel() then
      W.Sync.StartHostProbe()
    else
      session.isHost = true
      session.host = W.Compat.PlayerName()
      session.epoch = 1
      W.Session.Save()
    end
    UI.SelectTab("loot")
  end)
  btn:SetPoint("TOPLEFT", 4, -430)

  local backBtn = button(sessionUI.importFrame, "Volver a la sesión", 160, 26, function()
    state.showImport = false
    UI.Refresh()
  end)
  backBtn:SetPoint("TOPLEFT", 214, -430)
  backBtn:Hide()
  sessionUI.backBtn = backBtn

  -- Zona de sesión activa
  sessionUI.activeFrame = CreateFrame("Frame", nil, panel)
  sessionUI.activeFrame:SetAllPoints()
  sessionUI.activeFrame:Hide()

  local info = label(sessionUI.activeFrame, "", 11, { 0.8, 0.86, 0.92 })
  info:SetPoint("TOPLEFT", 4, -4)
  info:SetWidth(820)
  info:SetJustifyH("LEFT")
  sessionUI.info = info

  local modeBtn = button(sessionUI.activeFrame, "Modo botín: Master Looter", 210, 24, function()
    local s = W.Session.active
    if not s then return end
    W.Session.SetLootMode(s.lootMode == "ml" and "group" or "ml")
    UI.Refresh()
  end)
  modeBtn:SetPoint("TOPLEFT", 4, -46)
  sessionUI.modeBtn = modeBtn

  local hostBtn = button(sessionUI.activeFrame, "Tomar control (host)", 160, 24, function()
    W.Sync.TakeHost()
    UI.Refresh()
  end)
  hostBtn:SetPoint("TOPLEFT", 222, -46)
  sessionUI.hostBtn = hostBtn

  local reimportBtn = button(sessionUI.activeFrame, "Importar otro código", 160, 24, function()
    state.showImport = true
    sessionUI.importBox:SetText("")
    state.importText = ""
    UI.SelectTab("session")
  end)
  reimportBtn:SetPoint("TOPLEFT", 390, -46)

  local exportBtn = button(sessionUI.activeFrame, "Generar exportación", 160, 24, function()
    UI.ShowExport()
  end)
  exportBtn:SetPoint("TOPLEFT", 558, -46)

  local expBox = editBox(sessionUI.activeFrame, 840, 100, true)
  expBox:SetPoint("TOPLEFT", 4, -78)
  sessionUI.exportBox = expBox
  local selectBtn = button(sessionUI.activeFrame, "Seleccionar todo (Ctrl+C)", 180, 22, function()
    expBox:SetFocus()
    expBox:HighlightText()
  end)
  selectBtn:SetPoint("TOPLEFT", 4, -184)

  local awardsTitle = label(sessionUI.activeFrame, "Premios de la sesión (deshacer disponible):", 11, { 0.62, 0.7, 0.8 })
  awardsTitle:SetPoint("TOPLEFT", 4, -214)

  local scroll, content, slider, update = createScroll(sessionUI.activeFrame, 820, 250)
  scroll:SetPoint("TOPLEFT", 4, -236)
  sessionUI.awardsScroll = scroll
  sessionUI.awardsContent = content
  sessionUI.updateAwardsScroll = update
end

function UI.ShowExport()
  local session = W.Session.active
  if not session then return end
  local code, err = W.Session.ExportCode(true)
  if not code then W.Compat.Print(err or "No se pudo exportar") return end
  state.exportCode = code
  if sessionUI and sessionUI.exportBox then
    sessionUI.exportBox:SetText(code)
  end
  UI.SelectTab("session")
  W.Compat.Print("Exportación generada (" .. #code .. " caracteres). Pégala en la web → Addon → Importar sesión.")
end

local function refreshSession()
  clearDynamic("session")
  local session = W.Session.active
  if not session or state.showImport then
    sessionUI.importFrame:Show()
    sessionUI.activeFrame:Hide()
    if session and sessionUI.backBtn then
      sessionUI.backBtn:Show()
    elseif sessionUI.backBtn then
      sessionUI.backBtn:Hide()
    end
    if sessionUI.importBox:GetText() == "" and state.importText ~= "" then
      sessionUI.importBox:SetText(state.importText)
    end
    return
  end
  sessionUI.importFrame:Hide()
  sessionUI.activeFrame:Show()
  local p = session.payload
  sessionUI.info:SetText(string.format(
    "%sSesión %s · %s / %s · Host: %s · %d miembros · %d premios",
    session.isTest and "[TEST] " or "",
    session.id,
    p.group and p.group.name or "—",
    p.zone and p.zone.name or "—",
    W.Sync and W.Sync.StatusText() or (session.host or "local"),
    #(p.members or {}),
    #(session.awards or {})
  ))
  sessionUI.modeBtn:SetText("Modo botín: " .. (session.lootMode == "ml" and "Master Looter" or "Botín por grupo"))
  sessionUI.hostBtn:SetText(session.isHost and "Eres host ✓" or "Tomar control (host)")
  if session.isHost then
    sessionUI.hostBtn:Disable()
  else
    sessionUI.hostBtn:Enable()
  end
  if sessionUI.exportBox:GetText() ~= (state.exportCode or "") then
    sessionUI.exportBox:SetText(state.exportCode or "")
  end

  local awards = session.awards or {}
  local rowH = 26
  for i = #awards, 1, -1 do
    local a = awards[i]
    local row = CreateFrame("Frame", nil, sessionUI.awardsContent)
    row:SetSize(800, rowH)
    row:SetPoint("TOPLEFT", 0, -((#awards - i) * rowH))
    track("session", row)
    local bg = row:CreateTexture(nil, "BACKGROUND")
    bg:SetAllPoints()
    bg:SetColorTexture(0.06, 0.09, 0.13, (i % 2 == 0) and 0.75 or 0.4)
    local itemName = W.Session.ItemName(a.itemId)
    if #itemName > 34 then itemName = string.sub(itemName, 1, 32) .. "…" end
    local fs = label(row, string.format("#%d %s → %s · %s · %s",
      i, itemName,
      a.memberId and W.Session.MemberName(a.memberId) or "—",
      KIND_LABELS[a.kind] or a.kind or "?",
      a.by or ""), 11, { 0.85, 0.88, 0.94 })
    fs:SetPoint("TOPLEFT", 6, -6)
    fs:SetWidth(660)
    fs:SetJustifyH("LEFT")
    local undo = button(row, "Deshacer", 74, 20, function()
      W.Session.RemoveAward(a.id)
      UI.Refresh()
    end)
    undo:SetPoint("TOPLEFT", 712, -3)
    track("session", undo)
  end
  if #awards == 0 then
    local fs = label(sessionUI.awardsContent, "Todavía no se ha asignado ningún objeto.", 11, { 0.55, 0.6, 0.68 })
    fs:SetPoint("TOPLEFT", 6, -8)
    track("session", fs)
    sessionUI.updateAwardsScroll(0)
  else
    sessionUI.updateAwardsScroll(#awards * rowH + 6)
  end
end

-- ---------------------------------------------------------------------------
-- Pestaña Historial
-- ---------------------------------------------------------------------------

local historyPanel
local historyUI = {}

function buildHistoryPanel(panel)
  historyPanel = panel
  local title = label(panel, "Sesiones exportadas en este equipo (últimas 20):", 11, { 0.62, 0.7, 0.8 })
  title:SetPoint("TOPLEFT", 4, -4)
  local scroll, content, slider, update = createScroll(panel, 820, 300)
  scroll:SetPoint("TOPLEFT", 4, -24)
  historyUI.scroll = scroll
  historyUI.rowsContent = content
  historyUI.updateScroll = update
  local box = editBox(panel, 840, 150, true)
  box:SetPoint("TOPLEFT", 4, -340)
  box:SetScript("OnTextChanged", function(self, userInput)
    if userInput then state.historyCode = self:GetText() end
  end)
  historyUI.codeBox = box
  local selBtn = button(panel, "Seleccionar todo (Ctrl+C)", 180, 22, function()
    box:SetFocus()
    box:HighlightText()
  end)
  selBtn:SetPoint("TOPLEFT", 4, -496)
end

local function refreshHistory()
  clearDynamic("history")
  if not historyPanel then return end
  local history = W.Session.History()
  local rowH = 28
  for i, h in ipairs(history) do
    local row = CreateFrame("Frame", nil, historyUI.rowsContent)
    row:SetSize(800, rowH)
    row:SetPoint("TOPLEFT", 0, -((i - 1) * rowH))
    track("history", row)
    local fs = label(row, string.format("%s · %s / %s · %s premios",
      tostring(h.exportedAt or ""), tostring(h.zoneName or "—"), tostring(h.groupName or "—"), tostring(h.awardCount or 0)),
      11, { 0.85, 0.88, 0.94 })
    fs:SetPoint("TOPLEFT", 6, -6)
    local view = button(row, "Ver código", 90, 20, function()
      state.historyCode = h.code or ""
      historyUI.codeBox:SetText(state.historyCode)
    end)
    view:SetPoint("TOPLEFT", 690, -3)
    track("history", view)
  end
  if #history == 0 then
    local fs = label(historyUI.rowsContent, "Sin exportaciones todavía.", 11, { 0.55, 0.6, 0.68 })
    fs:SetPoint("TOPLEFT", 6, -8)
    track("history", fs)
    historyUI.updateScroll(0)
  else
    historyUI.updateScroll(#history * rowH + 6)
  end
  if historyUI.codeBox:GetText() ~= (state.historyCode or "") then
    historyUI.codeBox:SetText(state.historyCode or "")
  end
end

-- ---------------------------------------------------------------------------
-- Pestaña Sync (destinatarios configurados por el host)
-- ---------------------------------------------------------------------------

local syncPanel
local syncUI = {}

local function syncNameKey(name)
  local base = string.match(tostring(name or ""), "^([^%-]+)") or tostring(name or "")
  return string.lower(base)
end

function buildSyncPanel(panel)
  syncPanel = panel
  local title = label(panel, "Sincronización · destinatarios del host", 14, { 1, 0.82, 0.18 })
  title:SetPoint("TOPLEFT", 6, -6)
  local desc = label(panel,
    "El host elige cómo envía el estado: por canal de raid/party/guild, por whisper solo a los seleccionados o solo en local.",
    11, { 0.72, 0.78, 0.86 })
  desc:SetPoint("TOPLEFT", 6, -28)
  desc:SetWidth(820)
  desc:SetJustifyH("LEFT")

  syncUI.status = label(panel, "", 11, { 0.85, 0.9, 0.96 })
  syncUI.status:SetPoint("TOPLEFT", 6, -48)
  syncUI.status:SetWidth(820)
  syncUI.status:SetJustifyH("LEFT")

  local chBtn = button(panel, "Canal raid/party/guild", 170, 24, function()
    local t = W.Sync.GetTarget()
    local ok, err = W.Sync.SetTarget("channel", t.names)
    if not ok and err then W.Compat.Print(err) end
    UI.Refresh()
  end)
  chBtn:SetPoint("TOPLEFT", 6, -72)

  local whBtn = button(panel, "Whisper a seleccionados", 190, 24, function()
    local t = W.Sync.GetTarget()
    local ok, err = W.Sync.SetTarget("whisper", t.names)
    if not ok and err then W.Compat.Print(err) end
    UI.Refresh()
  end)
  whBtn:SetPoint("TOPLEFT", 182, -72)

  local loBtn = button(panel, "Solo yo (local)", 130, 24, function()
    local t = W.Sync.GetTarget()
    local ok, err = W.Sync.SetTarget("local", t.names)
    if not ok and err then W.Compat.Print(err) end
    UI.Refresh()
  end)
  loBtn:SetPoint("TOPLEFT", 378, -72)
  syncUI.chBtn, syncUI.whBtn, syncUI.loBtn = chBtn, whBtn, loBtn

  local manualBox = editBox(panel, 200, 22, false)
  manualBox:SetPoint("TOPLEFT", 6, -108)
  syncUI.manualBox = manualBox
  local addManual = button(panel, "Añadir nombre", 110, 22, function()
    local text = string.match(manualBox:GetText() or "", "^%s*(.-)%s*$")
    manualBox:SetText("")
    if text and text ~= "" then
      local t = W.Sync.GetTarget()
      local names = {}
      for _, n in ipairs(t.names) do names[#names + 1] = n end
      names[#names + 1] = text
      local ok, err = W.Sync.SetTarget(t.mode, names)
      if not ok and err then W.Compat.Print(err) end
    end
    UI.Refresh()
  end)
  addManual:SetPoint("TOPLEFT", 212, -108)

  local selAll = button(panel, "Seleccionar grupo/roster", 180, 22, function()
    local t = W.Sync.GetTarget()
    local names = {}
    for _, n in ipairs(t.names) do names[#names + 1] = n end
    local group = W.Compat.GetGroupNames()
    if group and #group > 1 then
      for _, n in ipairs(group) do names[#names + 1] = n end
    else
      for _, m in ipairs((W.Session.active and W.Session.active.payload.members) or {}) do
        if m.name then names[#names + 1] = m.name end
      end
    end
    local ok, err = W.Sync.SetTarget(t.mode, names)
    if not ok and err then W.Compat.Print(err) end
    UI.Refresh()
  end)
  selAll:SetPoint("TOPLEFT", 328, -108)

  local clearAll = button(panel, "Quitar todos", 110, 22, function()
    local t = W.Sync.GetTarget()
    local ok, err = W.Sync.SetTarget(t.mode, {})
    if not ok and err then W.Compat.Print(err) end
    UI.Refresh()
  end)
  clearAll:SetPoint("TOPLEFT", 512, -108)
  syncUI.selAll, syncUI.clearAll, syncUI.addManual = selAll, clearAll, addManual

  local hint = label(panel,
    "Solo el host puede cambiarlo. Marcados = reciben estado y pueden enviar operaciones. Con «Whisper» se intenta whisper de addon y, si el cliente no lo admite, se envía por el canal con destinatario explícito.",
    10, { 0.5, 0.57, 0.66 })
  hint:SetPoint("TOPLEFT", 6, -138)
  hint:SetWidth(820)
  hint:SetJustifyH("LEFT")

  local scroll, content, slider, update = createScroll(panel, 820, 320)
  scroll:SetPoint("TOPLEFT", 6, -172)
  syncUI.scroll = scroll
  syncUI.rowsContent = content
  syncUI.updateScroll = update
end

local function refreshSync()
  clearDynamic("sync")
  if not syncPanel then return end
  local session = W.Session.active
  local function setEnabled(b, enabled)
    if enabled then b:Enable() else b:Disable() end
  end
  if not session then
    syncUI.status:SetText("Sin sesión activa. Importa un código de raid (en modo test usa /wb test).")
    for _, b in ipairs({ syncUI.chBtn, syncUI.whBtn, syncUI.loBtn, syncUI.addManual, syncUI.selAll, syncUI.clearAll }) do
      setEnabled(b, false)
    end
    syncUI.updateScroll(0)
    return
  end

  local t = W.Sync.GetTarget(session)
  local isHost = session.isHost == true
  local modeLabel
  if t.mode == "channel" then
    modeLabel = "Canal " .. tostring(W.Compat.SyncChannel() or "sin canal")
  elseif t.mode == "whisper" then
    modeLabel = "Whisper a " .. tostring(#t.names) .. " destinatario(s)"
  else
    modeLabel = "Solo yo (local)"
  end
  syncUI.status:SetText((session.isTest and "[TEST] " or "") .. tostring(W.Sync.StatusText()) .. " · Envío: " .. modeLabel)
  setEnabled(syncUI.chBtn, isHost)
  setEnabled(syncUI.whBtn, isHost)
  setEnabled(syncUI.loBtn, isHost)
  setEnabled(syncUI.addManual, isHost)
  setEnabled(syncUI.selAll, isHost)
  setEnabled(syncUI.clearAll, isHost)

  local selectedSet = {}
  for _, n in ipairs(t.names) do selectedSet[syncNameKey(n)] = n end
  local me = syncNameKey(W.Compat.PlayerName())
  local candidates, seen = {}, {}
  local function addCandidate(name, pending)
    if type(name) ~= "string" or name == "" then return end
    local key = syncNameKey(name)
    if key == me then return end
    local c = seen[key]
    if not c then
      c = { name = name, selected = selectedSet[key] ~= nil, pending = false }
      seen[key] = c
      candidates[#candidates + 1] = c
    end
    if pending then c.pending = true end
  end
  for _, n in ipairs(t.names) do addCandidate(n, false) end
  for _, n in ipairs(W.Compat.GetGroupNames()) do addCandidate(n, false) end
  for _, m in ipairs(session.payload.members or {}) do
    if m.name then addCandidate(m.name, false) end
  end
  for _, n in ipairs(W.Sync.GetPending and W.Sync.GetPending() or {}) do addCandidate(n, true) end
  table.sort(candidates, function(a, b) return string.lower(a.name) < string.lower(b.name) end)

  local rowH = 24
  for i, c in ipairs(candidates) do
    local row = CreateFrame("Frame", nil, syncUI.rowsContent)
    row:SetSize(800, rowH)
    row:SetPoint("TOPLEFT", 0, -((i - 1) * rowH))
    track("sync", row)
    local text = (c.selected and "[x] " or "[ ] ") .. c.name
    if c.pending then text = text .. " · solicita acceso" end
    local b = button(row, text, 440, 21, function()
      if not isHost then return end
      local current = W.Sync.GetTarget()
      local names = {}
      local foundKey = syncNameKey(c.name)
      if c.selected then
        for _, n in ipairs(current.names) do
          if syncNameKey(n) ~= foundKey then names[#names + 1] = n end
        end
      else
        for _, n in ipairs(current.names) do names[#names + 1] = n end
        names[#names + 1] = c.name
      end
      local ok, err = W.Sync.SetTarget(current.mode, names)
      if not ok and err then W.Compat.Print(err) end
      UI.Refresh()
    end)
    b:SetPoint("TOPLEFT", 4, -1)
    if not isHost then b:Disable() end
    track("sync", b)
  end
  if #candidates == 0 then
    local fs = label(syncUI.rowsContent, "No hay miembros de grupo/roster. Añade nombres a mano arriba.", 11, { 0.55, 0.6, 0.68 })
    fs:SetPoint("TOPLEFT", 6, -8)
    track("sync", fs)
    syncUI.updateScroll(0)
  else
    syncUI.updateScroll(#candidates * rowH + 6)
  end
end

-- ---------------------------------------------------------------------------
-- Refresh global
-- ---------------------------------------------------------------------------

function UI.Notify(msg)
  W.Compat.Print(msg)
end

function UI.Refresh()
  if not main then return end
  UI.RefreshSubtitle()
  if not W.Session.active and state.tab ~= "session" and state.tab ~= "history" then
    state.tab = "session"
    refreshTabs()
  end
  if state.tab == "loot" then
    if W.Session.active then refreshLoot() end
  elseif state.tab == "prep" then
    if W.Session.active then refreshPrep() end
  elseif state.tab == "session" then
    refreshSession()
  elseif state.tab == "history" then
    refreshHistory()
  elseif state.tab == "sync" then
    refreshSync()
  end
  if state.elixirPopup and state.elixirPopup:IsShown() then
    if W.Session.active and state.tab == "prep" and state.elixirPopupMemberId then
      openElixirPopup(state.elixirPopupMemberId)
    else
      closeElixirPopup()
    end
  end
end
