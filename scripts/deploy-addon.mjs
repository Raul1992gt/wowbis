import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "addon", "WoWBis");
const defaultTarget =
  process.env.WOW_ADDONS_DIR ||
  "C:\\Program Files (x86)\\World of Warcraft\\_forever_\\Interface\\AddOns\\WoWBis";
const target = process.argv[2] ? path.resolve(process.argv[2]) : defaultTarget;

if (!fs.existsSync(source)) {
  console.error(`No existe la carpeta fuente: ${source}`);
  process.exit(1);
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDir(from, to);
    } else {
      fs.copyFileSync(from, to);
      count++;
    }
  }
  return count;
}

try {
  const files = copyDir(source, target);
  console.log(`Addon WoWBis copiado (${files} archivos):`);
  console.log(`  ${source}`);
  console.log(`  → ${target}`);
  console.log("En el juego: /reload o reinicia el cliente para cargarlo.");
} catch (err) {
  console.error(`No se pudo copiar el addon a ${target}`);
  console.error(err instanceof Error ? err.message : err);
  console.error("Cierra el juego o ejecuta la terminal como administrador, o indica otra carpeta: npm run addon:deploy -- \"RUTA\"");
  process.exit(1);
}
