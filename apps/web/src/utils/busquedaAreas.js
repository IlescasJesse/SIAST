// Búsqueda de áreas del edificio para los Autocomplete de "Ubicación".
// Antes se usaba el filtro por defecto de MUI (fragmento en cualquier parte del texto,
// con acentos): "re" o "dir" traían decenas de áreas sin relación.

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
const palabras = (s) => norm(s).split(/[^a-z0-9ñ]+/).filter(Boolean);
const VACIAS = new Set("de del la las el los en y o u a al con por para".split(" "));

/**
 * Cada palabra escrita debe coincidir con el INICIO de alguna palabra del nombre del área
 * (o de su adscripción SIRH). Ignora acentos y mayúsculas. Ordena: primero las que
 * empiezan igual que lo escrito, luego el resto en su orden original.
 */
export function filtrarAreas(options, { inputValue }) {
  const buscadas = palabras(inputValue).filter((p) => !VACIAS.has(p));
  if (buscadas.length === 0) return options;
  const q = norm(inputValue).trim();
  const res = [];
  for (const a of options) {
    const indice = palabras(`${a.label ?? ""} ${a.adscripcionNombre ?? ""}`);
    if (buscadas.every((b) => indice.some((w) => w.startsWith(b)))) {
      res.push({ a, empieza: norm(a.label).startsWith(q) ? 0 : 1 });
    }
  }
  return res.sort((x, y) => x.empieza - y.empieza).map((r) => r.a);
}

/** Igual, sin reordenar: para Autocomplete agrupados (groupBy) que necesitan su orden. */
export const filtrarAreasAgrupadas = (options, state) => {
  const ok = new Set(filtrarAreas(options, state));
  return options.filter((a) => ok.has(a));
};
