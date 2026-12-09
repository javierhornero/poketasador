// Traducción de nombres de Pokémon entre español/inglés y japonés, para poder
// buscar cartas japonesas sin saber japonés. La tabla (src/data/pokemon-names.json)
// la genera scripts/build-pokemon-names.mjs a partir de PokéAPI.
//
// Solo cubre Pokémon: entrenadores, objetos y energías se buscan por número.

type Row = [dex: number, en: string, es: string, ja: string];

export interface NameIndex {
  /** Nombre latino normalizado ("mrmime", "flabebe") → filas que lo tienen. */
  byLatin: Map<string, Row[]>;
  /** Filas en orden de Pokédex con sus nombres latinos normalizados (para buscar por prefijo). */
  byDex: { row: Row; latin: string[] }[];
  /** Todas las filas, de nombre japonés más largo a más corto. */
  byJaLength: Row[];
}

let indexPromise: Promise<NameIndex> | undefined;

/**
 * Carga la tabla la primera vez que se necesita. import() dinámico: Vite la pone en
 * un archivo aparte, así no pesa en el arranque de la app (y el service worker la
 * precachea igualmente, porque es un .js más).
 */
export function loadPokemonNames(): Promise<NameIndex> {
  indexPromise ??= import('../data/pokemon-names.json').then(({ default: data }) => {
    const rows = data as Row[];
    const byLatin = new Map<string, Row[]>();
    const byDex = rows.map((row) => {
      const latin = [...new Set([normalizeLatin(row[1]), normalizeLatin(row[2])])];
      for (const name of latin) byLatin.set(name, [...(byLatin.get(name) ?? []), row]);
      return { row, latin };
    });
    const byJaLength = [...rows].sort((a, b) => b[3].length - a[3].length);
    return { byLatin, byDex, byJaLength };
  });
  // Si falla la carga (sin conexión y sin caché), se permite reintentar la próxima vez.
  indexPromise.catch(() => (indexPromise = undefined));
  return indexPromise;
}

/** "Flabébé" → "flabebe", "Mr. Mime" → "mrmime", "Farfetch'd" → "farfetchd". */
function normalizeLatin(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // quita tildes y diéresis
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Pokémon cuyo nombre en inglés o español empieza por `prefix`, en orden de Pokédex. */
function rowsByPrefix(index: NameIndex, prefix: string, limit: number): Row[] {
  const found: Row[] = [];
  for (const { row, latin } of index.byDex) {
    if (latin.some((name) => name.startsWith(prefix))) found.push(row);
    if (found.length === limit) break;
  }
  return found;
}

export interface NameSuggestion {
  dex: number;
  /** Nombre a mostrar en la lista, en el idioma de búsqueda. */
  label: string;
  /** Otros nombres útiles: el inglés si difiere del español, el japonés en modo Japonés. */
  secondary: string[];
  /** Texto completo que queda en el buscador al elegir la sugerencia. */
  text: string;
}

/**
 * Sugerencias de autocompletado para lo que se está escribiendo.
 * Se completa la última palabra ("mega chari" → "mega Charizard") o, si la
 * frase entera es el comienzo de un nombre de varias palabras, toda ella
 * ("tapu ko" → "Tapu Koko").
 */
export function suggestNames(index: NameIndex, text: string, lang: 'en' | 'es' | 'ja', limit = 6): NameSuggestion[] {
  if (!/[a-z]$/i.test(text.trimEnd()) || text !== text.trimStart()) return [];
  const lastSpace = text.lastIndexOf(' ');
  const candidates: { start: number; prefix: string }[] = [{ start: 0, prefix: normalizeLatin(text) }];
  if (lastSpace !== -1) {
    // Solo se completa la última palabra si lo anterior no es ya un Pokémon:
    // "mega chari" → sí; "charizard ex" → no (si no, "ex" sugeriría Exeggcute).
    const before = text.slice(0, lastSpace);
    const namesBefore = [before, ...before.split(/\s+/)].some((w) => index.byLatin.has(normalizeLatin(w)));
    if (!namesBefore) candidates.push({ start: lastSpace + 1, prefix: normalizeLatin(text.slice(lastSpace + 1)) });
  }

  for (const { start, prefix } of candidates) {
    if (prefix.length < 2) continue;
    const rows = rowsByPrefix(index, prefix, limit);
    if (rows.length === 0) continue;
    return rows
      .map(([dex, en, es, ja]): NameSuggestion => {
        // Se escribe el nombre que entiende la API de ese idioma; en japonés vale
        // el español porque luego se traduce.
        const insert = lang === 'en' ? en : es;
        const other = lang === 'en' ? es : en;
        return {
          dex,
          label: insert,
          secondary: [...(other !== insert ? [other] : []), ...(lang === 'ja' ? [ja] : [])],
          text: text.slice(0, start) + insert,
        };
      })
      // Si ya está escrito entero, no hace falta sugerirlo.
      .filter((s) => normalizeLatin(s.text) !== normalizeLatin(text) || rows.length > 1);
  }
  return [];
}

export function hasLatinLetters(value: string): boolean {
  return /[a-z]/i.test(value);
}

// Palabras que en las cartas japonesas van en japonés delante del nombre.
const MODIFIERS: Record<string, string> = {
  mega: 'メガ',
  alola: 'アローラ',
  alolan: 'アローラ',
  galar: 'ガラル',
  galarian: 'ガラル',
  hisui: 'ヒスイ',
  hisuian: 'ヒスイ',
  paldea: 'パルデア',
  paldean: 'パルデア',
};
// Palabras de enlace que no aportan nada ("mewtwo & mew", "vulpix de alola").
const IGNORED = new Set(['', 'de', 'of', 'y', 'and']);

export interface JapaneseQuery {
  /**
   * Pokémon que nombra la búsqueda, por grupos: cada grupo son las especies que
   * encajan con un nombre escrito. "mewtwo & mew" → [[Mewtwo], [Mew]].
   * La carta tiene que incluir al menos una especie de cada grupo.
   */
  groups: { dex: number; ja: string }[][];
  /** Fragmentos que el nombre de la carta debe contener además ("ex", "メガ", "V"...). */
  mustContain: string[];
}

/**
 * Traduce lo que el usuario escribe ("charizard ex", "mega gengar", "pika",
 * "mewtwo & mew") a una búsqueda japonesa. Devuelve null si no reconoce ningún Pokémon.
 */
export async function toJapaneseQuery(name: string): Promise<JapaneseQuery | null> {
  const index = await loadPokemonNames();
  const { byLatin } = index;
  const words = name.trim().split(/\s+/);
  const groups: Row[][] = [];
  const mustContain: string[] = [];
  const unknown: string[] = [];

  // Se recorren las palabras de izquierda a derecha. En cada posición se busca la
  // secuencia más larga que sea exactamente un nombre ("tapu koko" son dos palabras).
  for (let i = 0; i < words.length; ) {
    let matched = 0;
    for (let n = words.length - i; n > 0; n--) {
      const rows = byLatin.get(normalizeLatin(words.slice(i, i + n).join('')));
      if (rows) {
        groups.push(rows);
        matched = n;
        break;
      }
    }
    if (matched) {
      i += matched;
      continue;
    }
    const word = normalizeLatin(words[i]);
    if (MODIFIERS[word]) mustContain.push(MODIFIERS[word]);
    else if (!IGNORED.has(word)) unknown.push(words[i]);
    i++;
  }

  if (groups.length === 0) {
    // Ningún nombre completo: se toma la primera palabra desconocida como comienzo
    // de nombre ("pika" → Pikachu). Como mucho 6 especies, para no lanzar demasiadas peticiones.
    const prefix = normalizeLatin(unknown.shift() ?? '');
    if (prefix.length < 3) return null;
    const rows = rowsByPrefix(index, prefix, 6);
    if (rows.length === 0) return null;
    groups.push(rows);
  }

  // Lo que no es un Pokémon ni un modificador se busca tal cual en el nombre ("ex", "V", "GX").
  return {
    groups: groups.map((rows) => rows.map((row) => ({ dex: row[0], ja: row[3] }))),
    mustContain: [...mustContain, ...unknown],
  };
}

export interface SpeciesInCard {
  dex: number[];
  /** Nombre en español para mostrar: "Charizard", "Mewtwo & Mew". */
  label: string;
  /** Nombre en inglés, para buscar en tiendas (Cardmarket, eBay usan nombres ingleses). */
  labelEn: string;
}

/**
 * Qué Pokémon nombra una carta japonesa. Se buscan primero los nombres más largos
 * y se «tachan» al encontrarlos, para que en "ミュウツー" (Mewtwo) no se cuente
 * también "ミュウ" (Mew), pero en "ミュウツー&ミュウGX" sí salgan los dos.
 */
export async function speciesInJapaneseName(cardName: string): Promise<SpeciesInCard | null> {
  const { byJaLength } = await loadPokemonNames();
  let rest = cardName;
  const found: { at: number; row: Row }[] = [];
  for (const row of byJaLength) {
    const at = rest.indexOf(row[3]);
    if (at === -1) continue;
    found.push({ at, row });
    rest = rest.slice(0, at) + '□'.repeat(row[3].length) + rest.slice(at + row[3].length);
  }
  if (found.length === 0) return null;
  found.sort((a, b) => a.at - b.at); // en el orden en que aparecen en la carta
  return {
    dex: found.map((f) => f.row[0]),
    label: found.map((f) => f.row[2]).join(' & '),
    labelEn: found.map((f) => f.row[1]).join(' & '),
  };
}
