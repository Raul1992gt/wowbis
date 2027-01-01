-- WoWBis · JSON mínimo para Lua 5.1 (decodificar payloads y codificar sesiones/estados)
local _, W = ...

local Json = {}
W.Json = Json

local ARRAY_MT = { __jsontype = "array" }
Json.ARRAY_MT = ARRAY_MT

function Json.Array(t)
  return setmetatable(t or {}, ARRAY_MT)
end

-- Decodificador ------------------------------------------------------------

local function decodeError(str, pos, msg)
  error(string.format("JSON inválido en posición %d: %s", pos, msg), 0)
end

local function skipWs(str, pos)
  local _, e = string.find(str, "^[ \t\r\n]*", pos)
  return (e or pos - 1) + 1
end

local function utf8FromCodePoint(cp)
  if cp < 0x80 then
    return string.char(cp)
  elseif cp < 0x800 then
    return string.char(0xC0 + math.floor(cp / 0x40), 0x80 + (cp % 0x40))
  elseif cp < 0x10000 then
    return string.char(
      0xE0 + math.floor(cp / 0x1000),
      0x80 + (math.floor(cp / 0x40) % 0x40),
      0x80 + (cp % 0x40)
    )
  else
    return string.char(
      0xF0 + math.floor(cp / 0x40000),
      0x80 + (math.floor(cp / 0x1000) % 0x40),
      0x80 + (math.floor(cp / 0x40) % 0x40),
      0x80 + (cp % 0x40)
    )
  end
end

local parseValue

local function parseString(str, pos)
  -- pos apunta a la comilla de apertura
  local out = {}
  local i = pos + 1
  while i <= #str do
    local c = string.sub(str, i, i)
    if c == '"' then
      return table.concat(out), i + 1
    elseif c == "\\" then
      local n = string.sub(str, i + 1, i + 1)
      if n == '"' or n == "\\" or n == "/" then
        out[#out + 1] = n
        i = i + 2
      elseif n == "b" then
        out[#out + 1] = "\b"; i = i + 2
      elseif n == "f" then
        out[#out + 1] = "\f"; i = i + 2
      elseif n == "n" then
        out[#out + 1] = "\n"; i = i + 2
      elseif n == "r" then
        out[#out + 1] = "\r"; i = i + 2
      elseif n == "t" then
        out[#out + 1] = "\t"; i = i + 2
      elseif n == "u" then
        local hex = string.sub(str, i + 2, i + 5)
        local cp = tonumber(hex, 16)
        if not cp then decodeError(str, i, "escape \\u inválido") end
        out[#out + 1] = utf8FromCodePoint(cp)
        i = i + 6
      else
        decodeError(str, i, "escape desconocido")
      end
    else
      out[#out + 1] = c
      i = i + 1
    end
  end
  decodeError(str, pos, "cadena sin cerrar")
end

local function parseNumber(str, pos)
  local s, e = string.find(str, "^-?%d+%.?%d*[eE]?[+-]?%d*", pos)
  if not s then decodeError(str, pos, "número inválido") end
  local text = string.sub(str, s, e)
  local n = tonumber(text)
  if not n then decodeError(str, pos, "número inválido") end
  return n, e + 1
end

local function parseArray(str, pos)
  local arr = {}
  local i = skipWs(str, pos + 1)
  if string.sub(str, i, i) == "]" then return arr, i + 1 end
  while true do
    local val
    val, i = parseValue(str, i)
    arr[#arr + 1] = val
    i = skipWs(str, i)
    local c = string.sub(str, i, i)
    if c == "]" then return arr, i + 1 end
    if c ~= "," then decodeError(str, i, "se esperaba ',' o ']'") end
    i = skipWs(str, i + 1)
  end
end

local function parseObject(str, pos)
  local obj = {}
  local i = skipWs(str, pos + 1)
  if string.sub(str, i, i) == "}" then return obj, i + 1 end
  while true do
    if string.sub(str, i, i) ~= '"' then decodeError(str, i, "se esperaba clave") end
    local key
    key, i = parseString(str, i)
    i = skipWs(str, i)
    if string.sub(str, i, i) ~= ":" then decodeError(str, i, "se esperaba ':'") end
    i = skipWs(str, i + 1)
    local val
    val, i = parseValue(str, i)
    obj[key] = val
    i = skipWs(str, i)
    local c = string.sub(str, i, i)
    if c == "}" then return obj, i + 1 end
    if c ~= "," then decodeError(str, i, "se esperaba ',' o '}'") end
    i = skipWs(str, i + 1)
  end
end

parseValue = function(str, pos)
  pos = skipWs(str, pos)
  local c = string.sub(str, pos, pos)
  if c == '"' then
    return parseString(str, pos)
  elseif c == "{" then
    return parseObject(str, pos)
  elseif c == "[" then
    return parseArray(str, pos)
  elseif c == "t" and string.sub(str, pos, pos + 3) == "true" then
    return true, pos + 4
  elseif c == "f" and string.sub(str, pos, pos + 4) == "false" then
    return false, pos + 5
  elseif c == "n" and string.sub(str, pos, pos + 3) == "null" then
    return nil, pos + 4
  elseif c == "-" or string.find(c, "%d") then
    return parseNumber(str, pos)
  end
  decodeError(str, pos, "carácter inesperado")
end

function Json.Decode(str)
  if type(str) ~= "string" then error("Json.Decode espera una cadena", 0) end
  local pos = skipWs(str, 1)
  local val
  val, pos = parseValue(str, pos)
  pos = skipWs(str, pos)
  if pos <= #str then decodeError(str, pos, "contenido sobrante") end
  return val
end

-- Codificador --------------------------------------------------------------

local function escapeString(s)
  s = tostring(s)
  s = string.gsub(s, "\\", "\\\\")
  s = string.gsub(s, '"', '\\"')
  s = string.gsub(s, "\n", "\\n")
  s = string.gsub(s, "\r", "\\r")
  s = string.gsub(s, "\t", "\\t")
  -- %z en lugar de \0: el motor de patrones de WoW no admite NUL literal en el patrón.
  s = string.gsub(s, "[%z\1-\8\11\12\14-\31]", function(c)
    return string.format("\\u%04x", string.byte(c))
  end)
  return '"' .. s .. '"'
end

local function isArray(t)
  local mt = getmetatable(t)
  if mt and mt.__jsontype == "array" then return true end
  local count = 0
  for k in pairs(t) do
    if type(k) ~= "number" then return false end
    count = count + 1
  end
  return count > 0 and count == #t
end

local function encodeValue(v, out)
  local tv = type(v)
  if v == nil then
    out[#out + 1] = "null"
  elseif tv == "boolean" then
    out[#out + 1] = v and "true" or "false"
  elseif tv == "number" then
    if v ~= v or v == math.huge or v == -math.huge then
      out[#out + 1] = "0"
    else
      out[#out + 1] = tostring(v)
    end
  elseif tv == "string" then
    out[#out + 1] = escapeString(v)
  elseif tv == "table" then
    if isArray(v) then
      out[#out + 1] = "["
      for i = 1, #v do
        if i > 1 then out[#out + 1] = "," end
        encodeValue(v[i], out)
      end
      out[#out + 1] = "]"
    else
      out[#out + 1] = "{"
      local first = true
      for k, val in pairs(v) do
        if val ~= nil and (type(k) == "string" or type(k) == "number") then
          if not first then out[#out + 1] = "," end
          first = false
          out[#out + 1] = escapeString(k)
          out[#out + 1] = ":"
          encodeValue(val, out)
        end
      end
      out[#out + 1] = "}"
    end
  else
    out[#out + 1] = escapeString(tostring(v))
  end
end

function Json.Encode(v)
  local out = {}
  encodeValue(v, out)
  return table.concat(out)
end
