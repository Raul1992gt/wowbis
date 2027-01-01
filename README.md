# WoWBis · Loot Council (WoW Forever EU)

App para ver de un vistazo a quién le interesa un objeto que acaba de caer:
- **BiS** marcado desde el JSON de WowSims (`/wse export`)
- **Equipo actual** desde la Armory de Blizzard (Forever EU) o pegado manualmente
- **Quién puede usarlo** (clase, tipo de armadura/arma, restricciones del objeto)
- **A quién le mejora** (puntuación por pesos de stats de la spec, editable)
- **Marcar recibido** y filtrar por rol/clase

Lectura pública; edición solo council mediante contraseña compartida.

## Stack
- Next.js 14 (App Router) + TypeScript + Tailwind
- Persistencia: **Upstash Redis** (`wowbis:roster`, `wowbis:config`, `wowbis:sessions:index` y `wowbis:session:<id>`); en local sin Redis usa `data/roster.local.json` / `data/config.local.json` / `data/sessions.local.json`
- Índice de objetos: `data/items.index.json` (7.885 items de `wowsims/forever` `assets/database/db.json`), generado por `npm run build:index`

## Puesta en marcha local

```bash
npm install
cp .env.example .env.local   # rellena EDIT_PASSWORD y SESSION_SECRET como mínimo
npm run dev
```
Abre http://localhost:3000. Sin credenciales de Blizzard/Redis la app funciona BiS + equipo actual manual.

## Variables de entorno

| Variable | Para qué |
| --- | --- |
| `EDIT_PASSWORD` | Contraseña para entrar como council (4 personas) |
| `SESSION_SECRET` | Secreto para firmar la cookie de sesión (cadena larga aleatoria) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Persistencia con **Vercel KV / Upstash Marketplace** (las inyecta automáticamente) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Alternativa si conectas Upstash directamente (o para desarrollo local) |
| `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET` | OAuth client-credentials para consultar la Armory Forever EU |

### Credenciales de Blizzard (Armory)
1. Crea una app en https://develop.battle.net/ (gratis).
2. Añade un cliente OAuth con *Client Credentials Flow*.
3. Copia Client ID y Client Secret a las env vars de Vercel.
4. Los nombres de personaje en Forever son `Nombre-Apellido` (sin reino, único en EU) y aparecen en la Armory a partir de nivel 10. La Armory se actualiza al hacer logout.

## Uso
1. **Acceso council** (arriba a la derecha) → contraseña.
2. **Roster** → añadir miembro: nombre, `Nombre-Apellido`, clase/spec y pegar el JSON de `/wse export` (BiS). Opcionalmente otro JSON como equipo actual manual.
3. **Refrescar Armory** por miembro para traer el equipo actual desde Blizzard.
4. **Buscador de loot** → escribe el nombre o ID del drop → tabla ordenada: BiS → Mejora → Igual → Baja → Ya lo lleva → No usable.
5. **Grupos 10** → el council crea equipos de raid de 10 (`Raid-Sisca`, `Raid-Manolo`…) y añade personajes del roster principal (máx. 10, un personaje solo puede estar en un grupo; se puede mover con confirmación). El buscador permite filtrar por grupo o evaluar todo el roster (20/40). «Recibidos» es global por personaje.
6. **Pesos** → ajustar los pesos de stats por spec si queréis afinar la heurística.

### Importar JSON en Roster
- Un **`/wse export` de WowSims** rellena el formulario de *Añadir miembro* (BiS + clase detectada) para completar nombre, personaje y spec antes de guardar.
- Un **JSON exportado desde WoWBis** (`{ members, groups }`) fusiona con el roster/grupos actuales sin borrar lo existente.
- Al pulsar los objetos del equipo sale un tooltip estilo Wowhead con stats y enlace a `wowhead.com/forever/item=<id>`.

## Addon de Loot Council (WoW Forever 1.60.x)

El addon vive en `addon/WoWBis/` y se comunica con la web **solo copiando/pegando códigos JSON** (sin HTTP ni automatismos de botín/comercio; el addon recomienda y registra, el oficial decide y comercia a mano).

### Instalar / actualizar
```bash
npm run addon:deploy
```
Copia el addon a `C:\Program Files (x86)\World of Warcraft\_forever_\Interface\AddOns\WoWBis\` (o a la ruta que pases: `npm run addon:deploy -- "D:\...\AddOns\WoWBis"`). En el juego: `/reload` o reinicia el cliente. Abre con `/wb`.

### Flujo de raid
1. **Web → Addon** (página `/addon`, solo council): elige zona y grupo, pulsa **Generar código** y copia el código de raid.
2. En el juego: `/wb` → pestaña **Sesión** → pega el código → **Importar código de raid**. Todos los oficiales importan el mismo código; el host se elige automáticamente por mensajes de addon (o se fuerza con `/wb host`).
3. Pestaña **Botín**: los drops aparecen por `CHAT_MSG_LOOT`/`LOOT_OPENED` o se añaden a mano pegando un link/ID. La tabla ordena por prioridad primaria (BiS, mejora %, progreso y equidad de la sesión) y usa la preparación **solo como desempate** dentro del margen `tieEpsilon`. Los botones `Asignar`/`OS`/`Desencantar`/`Banca`/`Libre`/`Sin asignar` registran la decisión (con **Deshacer**).
4. Pestaña **Preparación**: marca presencia, puntualidad, frasco, elixires y actitud. `Marcar presentes (raid)` usa el roster real; `Escanear buffs` detecta frascos/elixires (IDs de aura primero, nombres localizados después). Los checkboxes manuales siempre prevalecen.
5. **Addon → Web**: pestaña **Sesión** → **Generar exportación** → copia el código y pégalo en `/addon` → **Importar sesión**. Se actualizan los objetos recibidos y queda el historial (reimportar el mismo código actualiza la sesión). Borrar una sesión del historial no revierte «Recibidos».

### Auras de frascos/elixires
Para mapear los `spellId` reales de tu cliente, bebe un frasco/elixir y ejecuta `/wb probe` (funciona con o sin sesión activa); pega la salida y añade esos IDs a `auraIds` en `data/consumables.json`. Mientras tanto se detectan por nombre (`auraNames`) y siempre queda el marcado manual. Los frascos naturales cuentan como frasco válido en cualquier zona, avisando de que su bono principal solo aplica en Hyjal/Barrow Deeps.

Los pesos y la política (`requireFlask`, detección de buffs) se editan en `/addon` → **Política de prioridad**; el addon los recibe dentro del código de raid. La sincronización entre oficiales usa mensajes de addon por `RAID`/`PARTY`/`GUILD` con el host autoritativo.

## Deploy en Vercel
1. Subir el repo a GitHub e importarlo en Vercel (sin cambiar el comando de build: `npm run build`).
2. En Vercel → **Storage / Marketplace → Upstash Redis (Vercel KV)** → *Create & Connect* (inyecta `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_REST_API_READ_ONLY_TOKEN`, etc.; la app usa la URL y el token de lectura/escritura `KV_REST_API_TOKEN`).
3. Añadir en Settings → Environment Variables: `EDIT_PASSWORD`, `SESSION_SECRET`, `BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET`.
4. Deploy. El plan free de Vercel + Upstash cubre de sobra este uso.

## Inspeccionar la BD gratis (sin DBeaver)
El plan free de Vercel KV / Upstash solo ofrece **REST (HTTPS)**; DBeaver y `redis-cli` usan TCP, que requiere plan de pago. Para ver o editar las dos claves (`wowbis:roster`, `wowbis:config`) sin pagar:

- **Consola web**: Vercel → Storage → tu Redis → *Open in Upstash Console* → pestaña **Data Browser**.
- **Desde este PC**: copia `KV_REST_API_URL` y `KV_REST_API_TOKEN` (de Vercel → Settings → Environment Variables, o del Upstash Console → REST API) a `.env.local` y usa:
  ```bash
  npm run kv -- keys
  npm run kv -- get wowbis:roster
  npm run kv -- get wowbis:roster roster-backup.json
  npm run kv -- set wowbis:roster roster-backup.json
  ```
- O también `curl "$KV_REST_API_URL/get/wowbis:roster" -H "Authorization: Bearer $KV_REST_API_TOKEN"`.

## Notas
- `data/items.index.json` está incluido en el repo para que el build no necesite descargar nada; `data/db.json` (fuente completa de WowSims) está en `.gitignore`. Para regenerar el índice tras un parche: descargar `assets/database/db.json` del repo `wowsims/forever` a `data/db.json` y ejecutar `npm run build:index`.
- La puntuación de mejora es una heurística configurable, no una simulación DPS. El BiS marcado por WowSims tiene prioridad máxima.
- Los nombres de objeto vienen en inglés (base de datos de WowSims Forever); la búsqueda admite nombre parcial o ID numérico. El addon muestra el nombre localizado del cliente si lo tiene cacheado y, si no, el nombre en inglés del payload.
- Los datos de sesión (asistencia, actitud, premios) están solo en la API de council; no se exponen públicamente.
