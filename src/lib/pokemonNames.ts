// Traducción de nombres de Pokémon entre español/inglés y japonés, para poder
// buscar cartas japonesas sin saber japonés. La tabla (src/data/pokemon-names.json)
// la genera scripts/build-pokemon-names.mjs a partir de PokéAPI.
//
// Solo cubre Pokémon: entrenadores, objetos y energías se buscan por número.

type Row = [dex: number, en: string, es: string, ja: string];

interface NameIndex {
  /** Nombre latino normalizado ("mrmime", "flabebe") → filas que lo tienen. */
  byLatin: Map<string, Row[]>;
  /** Todas las filas, de nombre japonés más largo a más corto. */
  byJaLength: Row[];
}

let indexPromise: Promise<NameIndex> | undefined;

/**
 * Carga la tabla la primera vez que se necesita. import() dinámico: Vite la pone en
 * un archivo aparte, así no pesa en el arranque de la app (y el service worker la
 * precachea igualmente, porque es un .js más).
 */
function loadIndex(): Promise<NameIndex> {
  indexPromise ??= import('../data/pokemon-names.json').then(({ default: data }) => {
    const rows = data as Row[];
    const byLatin = new Map<string, Row[]>();
    for (const row of rows) {
      for (const name of new Set([normalizeLatin(row[1]), normalizeLatin(row[2])])) {
        byLatin.set(name, [...(byLatin.get(name) ?? []), row]);
      }
    }
    const byJaLength = [...rows].sort((a, b) => b[3].length - a[3].length);
    return { byLatin, byJaLength };
  });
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
  const { byLatin } = await loadIndex();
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
    const rows: Row[] = [];
    for (const [latin, list] of byLatin) {
      if (latin.startsWith(prefix)) rows.push(...list);
    }
    const unique = [...new Map(rows.map((r) => [r[0], r])).values()].slice(0, 6);
    if (unique.length === 0) return null;
    groups.push(unique);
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
}

/**
 * Qué Pokémon nombra una carta japonesa. Se buscan primero los nombres más largos
 * y se «tachan» al encontrarlos, para que en "ミュウツー" (Mewtwo) no se cuente
 * también "ミュウ" (Mew), pero en "ミュウツー&ミュウGX" sí salgan los dos.
 */
export async function speciesInJapaneseName(cardName: string): Promise<SpeciesInCard | null> {
  const { byJaLength } = await loadIndex();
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
  return { dex: found.map((f) => f.row[0]), label: found.map((f) => f.row[2]).join(' & ') };
}
