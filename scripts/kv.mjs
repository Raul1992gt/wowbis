// Consulta la BD Redis de Vercel KV / Upstash por REST (sin conexión TCP ni DBeaver).
// Uso:
//   npm run kv -- keys
//   npm run kv -- get wowbis:roster
//   npm run kv -- get wowbis:roster roster-backup.json
//   npm run kv -- set wowbis:roster roster-backup.json
//   npm run kv -- del wowbis:roster
//
// Las credenciales se leen de .env.local o de las variables de entorno
// (KV_REST_API_URL / KV_REST_API_TOKEN o UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).

import fs from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";

function loadEnv() {
  const file = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

loadEnv();

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

if (!url || !token) {
  console.error(
    "No hay credenciales de Redis. Añade a .env.local las variables KV_REST_API_URL y KV_REST_API_TOKEN " +
      "(o UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN) copiadas de Vercel → Storage → tu Redis."
  );
  process.exit(1);
}

const redis = new Redis({ url, token });
const [cmd, key, arg] = process.argv.slice(2);

async function main() {
  switch (cmd) {
    case "keys": {
      const keys = await redis.keys(key || "*");
      console.log(keys.length ? keys.join("\n") : "(sin claves)");
      break;
    }
    case "get": {
      if (!key) throw new Error("Uso: npm run kv -- get <clave> [fichero-salida]");
      const value = await redis.get(key);
      const text = JSON.stringify(value, null, 2);
      if (arg) {
        fs.writeFileSync(arg, text + "\n", "utf8");
        console.log(`Guardado en ${arg}`);
      } else {
        console.log(text ?? "(clave inexistente)");
      }
      break;
    }
    case "set": {
      if (!key || !arg) throw new Error("Uso: npm run kv -- set <clave> <fichero.json>");
      const value = JSON.parse(fs.readFileSync(arg, "utf8"));
      await redis.set(key, value);
      console.log(`Escrita ${key} desde ${arg}`);
      break;
    }
    case "del": {
      if (!key) throw new Error("Uso: npm run kv -- del <clave>");
      const n = await redis.del(key);
      console.log(`Borradas ${n} claves`);
      break;
    }
    default:
      console.log("Comandos: keys [patrón] | get <clave> [fichero] | set <clave> <fichero.json> | del <clave>");
  }
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
