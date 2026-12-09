// De los datos leídos en la foto (Recognition) a cartas concretas de TCGdex.
//
// Se prueban búsquedas de más exacta a más amplia y se queda la primera que da
// resultados. Así se cubren los errores típicos: el nombre impreso no coincide
// exactamente con el de TCGdex ("Pikachu V" / "Pikachu-V"), el número se lee mal,
// o la carta española no está en la base de datos española pero sí en la inglesa.
//
// Las candidatas se ordenan por las pistas de la expansión leídas en la foto
// (código impreso, total y año del copyright): así una reimpresión (p. ej. la
// del 30 aniversario) no se confunde con la original.
import type { Recognition } from './recognize';
import { normalizeNumber } from './searchQuery';
import { getSetCodeInfo, searchCards, type CardSummary, type Lang } from './tcgdex';

export interface Identification {
  lang: Lang;
  /** Candidatas, la más probable primero. Vacío si no se ha encontrado nada. */
  candidates: CardSummary[];
  /** true si hay una sola candidata que encaja en nombre y número, leída con claridad. */
  confident: boolean;
  /** Texto para precargar la búsqueda manual si ninguna es correcta. */
  manualQuery: string;
}

const MAX_CANDIDATES = 4;

export async function identify(rec: Recognition, signal?: AbortSignal): Promise<Identification> {
  const lang: Lang = rec.language === 'es' || rec.language === 'ja' ? rec.language : 'en';
  const number = rec.number ? (rec.total ? `${rec.number}/${rec.total}` : rec.number) : '';
  const searchName = lang === 'ja' ? rec.nameEn || rec.name : rec.name;

  // [idioma, búsqueda, ¿cuenta como coincidencia exacta?]
  const attempts: [Lang, string, boolean][] = [];
  const add = (l: Lang, name: string, num: string, exact: boolean) => {
    const query = [name, num].filter(Boolean).join(' ').trim();
    if (query && !attempts.some(([al, aq]) => al === l && aq === query)) attempts.push([l, query, exact]);
  };

  add(lang, rec.name, number, !!(rec.name && number)); // 1. nombre + número
  // 1b. japonesa: con el nombre inglés, que la búsqueda traduce al japonés.
  if (lang === 'ja') add(lang, rec.nameEn, number, !!(rec.nameEn && number));
  // 2. solo número (el nombre se pudo leer distinto). Solo con el total ("25/198"):
  //    "25" a secas encaja con cientos de cartas y no sirve como candidata.
  if (rec.total) add(lang, '', number, false);
  add(lang, rec.name, '', false); // 3. solo nombre (el número se pudo leer mal)
  if (lang === 'es') {
    // 4. la carta española puede faltar en la base de datos española: probar en inglés.
    add('en', rec.nameEn, number, false);
    add('en', rec.nameEn, '', false);
  }

  for (const [l, query, exact] of attempts) {
    const results = await searchCards(l, query, signal);
    if (results.length === 0) continue;
    // Búsqueda manual precargada: con número si nombre + número encontró algo,
    // si no, el número seguramente está mal leído y solo estorba.
    const name = l === lang ? searchName : rec.nameEn || rec.name;
    const manualQuery = exact ? [name, number].filter(Boolean).join(' ') : name;
    const { cards, codeMatches } = await rankBySet(l, results, rec, signal);
    // Segura: nombre + número coinciden y, o solo hay una carta, o el código de
    // expansión leído señala exactamente a una de ellas.
    const unique = results.length === 1 || codeMatches === 1;
    return {
      lang: l,
      candidates: cards.slice(0, MAX_CANDIDATES),
      confident: exact && unique && rec.confidence !== 'low',
      manualQuery,
    };
  }
  return { lang, candidates: [], confident: false, manualQuery: searchName };
}

/** Sets que se consultan como mucho para ordenar (cada uno es una petición, luego en caché). */
const MAX_SETS_TO_CHECK = 12;

/** "PAL EN" → ["PAL", "EN"]; para comparar sin mayúsculas ni signos. */
function codeTokens(value: string): string[] {
  return value.toUpperCase().split(/[\s/]+/).map((t) => t.replace(/[^A-Z0-9.-]/g, '')).filter(Boolean);
}

/**
 * Ordena las candidatas por lo que encaja con la expansión leída:
 * código impreso (+4), total tras la barra (+2) y año del copyright (+1).
 * sort() es estable: a igualdad, se mantiene el orden de la búsqueda.
 * Devuelve también cuántas encajan con el código.
 */
async function rankBySet(
  lang: Lang,
  cards: CardSummary[],
  rec: Recognition,
  signal?: AbortSignal,
): Promise<{ cards: CardSummary[]; codeMatches: number }> {
  const code = codeTokens(rec.setCode);
  const year = /^\d{4}$/.test(rec.year) ? Number(rec.year) : null;
  const total = rec.total ? `/${normalizeNumber(rec.total)}` : null;
  if (code.length === 0 && year === null && total === null) return { cards, codeMatches: 0 };

  const setIds = [...new Set(cards.map((c) => c.setId))].slice(0, MAX_SETS_TO_CHECK);
  const infos = new Map(
    await Promise.all(setIds.map(async (id) => [id, await getSetCodeInfo(lang, id, signal)] as const)),
  );

  const codeMatch = (c: CardSummary) => {
    const setCode = infos.get(c.setId)?.code;
    return !!setCode && code.includes(setCode.toUpperCase());
  };
  const score = (c: CardSummary) => {
    const released = infos.get(c.setId)?.releaseYear;
    return (
      (codeMatch(c) ? 4 : 0) +
      (total && normalizeNumber(c.printedNumber).endsWith(total) ? 2 : 0) +
      // El copyright suele ser del año de salida o del anterior.
      (year !== null && released !== undefined && released >= year && released <= year + 1 ? 1 : 0)
    );
  };
  const scores = new Map(cards.map((c) => [c.id, score(c)]));
  return {
    cards: [...cards].sort((a, b) => scores.get(b.id)! - scores.get(a.id)!),
    codeMatches: cards.filter(codeMatch).length,
  };
}
