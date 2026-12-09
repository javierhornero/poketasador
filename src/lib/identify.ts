// De los datos leídos en la foto (Recognition) a cartas concretas de TCGdex.
//
// Se prueban búsquedas de más exacta a más amplia y se queda la primera que da
// resultados. Así se cubren los errores típicos: el nombre impreso no coincide
// exactamente con el de TCGdex ("Pikachu V" / "Pikachu-V"), el número se lee mal,
// o la carta española no está en la base de datos española pero sí en la inglesa.
import type { Recognition } from './recognize';
import { normalizeNumber } from './searchQuery';
import { searchCards, type CardSummary, type Lang } from './tcgdex';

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
    return {
      lang: l,
      candidates: byTotal(results, rec.total).slice(0, MAX_CANDIDATES),
      confident: exact && results.length === 1 && rec.confidence !== 'low',
      manualQuery,
    };
  }
  return { lang, candidates: [], confident: false, manualQuery: searchName };
}

/**
 * Si el número se leyó mal pero el total no («999/165»), las cartas de una
 * colección con ese total van primero. sort() es estable: el resto del orden se mantiene.
 */
function byTotal(cards: CardSummary[], total: string): CardSummary[] {
  if (!total) return cards;
  const suffix = `/${normalizeNumber(total)}`;
  const matches = (c: CardSummary) => normalizeNumber(c.printedNumber).endsWith(suffix);
  return [...cards].sort((a, b) => Number(matches(b)) - Number(matches(a)));
}
