/** Convierte un nombre de personaje en un slug para URLs: "Kim Jongcura" -> "kim-jongcura". */
export function slugifyName(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
