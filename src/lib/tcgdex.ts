// Cliente de la API de TCGdex (https://tcgdex.dev). Gratuita, sin clave y con CORS
// abierto, así que se llama directamente desde el navegador.
import { hasLatinLetters, speciesInJapaneseName, toJapaneseQuery, type JapaneseQuery } from './pokemonNames';
import { normalizeNumber, parseQuery } from './searchQuery';

const API = 'https://api.tcgdex.net/v2';

export type Lang = 'en' | 'es' | 'ja';

export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'Inglés' },
  { id: 'es', label: 'Español' },
  { id: 'ja', label: 'Japonés' },
];

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'es' || value === 'ja';
}

// ---------- Tipos que devuelve la API (solo los campos que usamos) ----------

interface ApiSetBrief {
  id: string;
  name: string;
  cardCount: { official: number; total: number };
}

interface ApiCardBrief {
  id: string;
  localId: string;
  name: string;
  image?: string;
}

interface ApiCard extends ApiCardBrief {
  rarity?: string;
  set: ApiSetBrief;
  variants?: { normal?: boolean; reverse?: boolean; holo?: boolean };
  pricing?: { cardmarket?: Record<string, number | string | null> | null } | null;
}

// ---------- Tipos de la app ----------

export interface CardSummary {
  id: string;
  lang: Lang;
  localId: string;
  name: string;
  /** Solo cartas japonesas: nombre en español del Pokémon ("Charizard"). */
  nameHint?: string;
  /** Solo cartas japonesas: nombre en inglés del Pokémon, para buscar en tiendas. */
  nameEn?: string;
  image?: string;
  setId: string;
  setName: string;
  /** Número tal como va impreso: "025/198". */
  printedNumber: string;
}

export interface PriceLine {
  trend: number | null;
  low: number | null;
  avg30: number | null;
}

export type VariantId = 'normal' | 'holo' | 'reverse';

export interface PriceVariant {
  id: VariantId;
  label: string;
  /** null si Cardmarket no tiene precio para esta versión. */
  prices: PriceLine | null;
}

export interface CardDetail extends CardSummary {
  rarity?: string;
  /** Siempre al menos una. La primera es la versión estándar de la carta. */
  variants: PriceVariant[];
  /** Identificador del producto en Cardmarket, para enlazar su ficha. */
  cardmarketId?: number;
  /** Fecha ISO de la última actualización de precios. */
  pricesUpdated?: string;
}

export class TcgdexError extends Error {
  readonly kind: 'offline' | 'notFound' | 'server';
  constructor(kind: TcgdexError['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

// ---------- Peticiones ----------

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { signal });
  } catch (err) {
    // Si la petición se canceló a propósito, propagamos el AbortError tal cual.
    if (signal?.aborted) throw err;
    throw new TcgdexError('offline', 'No se ha podido conectar con TCGdex. Comprueba la conexión.');
  }
  if (res.status === 404) throw new TcgdexError('notFound', 'No se ha encontrado la carta.');
  if (!res.ok) throw new TcgdexError('server', `TCGdex ha respondido con un error (${res.status}).`);
  return res.json() as Promise<T>;
}

// ---------- Índice de sets (uno por idioma, se descarga una vez por sesión) ----------

interface SetInfo {
  name: string;
  official: number;
  total: number;
  /** Posición por fecha de salida: 0 = el más reciente. */
  order: number;
}

interface SetIndex {
  sets: Map<string, SetInfo>;
  /** Sets de TCG Pocket (juego digital): no son cartas físicas, se excluyen. */
  excluded: Set<string>;
}

const setIndexCache = new Map<Lang, Promise<SetIndex>>();

function getSetIndex(lang: Lang): Promise<SetIndex> {
  let promise = setIndexCache.get(lang);
  if (!promise) {
    promise = loadSetIndex(lang);
    setIndexCache.set(lang, promise);
    // Si falla (p. ej. sin conexión), no dejamos el error guardado: se reintenta la próxima vez.
    promise.catch(() => setIndexCache.delete(lang));
  }
  return promise;
}

async function loadSetIndex(lang: Lang): Promise<SetIndex> {
  const [sets, pocket] = await Promise.all([
    getJson<ApiSetBrief[]>(`/${lang}/sets?sort:field=releaseDate&sort:order=DESC`),
    getJson<ApiSetBrief[]>(`/${lang}/sets?serie=tcgp`),
  ]);
  return {
    sets: new Map(
      sets.map((s, order) => [
        s.id,
        { name: s.name, official: s.cardCount.official, total: s.cardCount.total, order },
      ]),
    ),
    excluded: new Set(pocket.map((s) => s.id)),
  };
}

/** El id de una carta es "{idDelSet}-{número}"; el id del set puede llevar guiones ("SV-P"). */
function setIdOf(card: ApiCardBrief): string {
  return card.id.slice(0, card.id.length - card.localId.length - 1);
}

function printedNumber(localId: string, official: number | undefined): string {
  return official ? `${localId}/${official}` : localId;
}

// ---------- Datos de un set (para reconocer la expansión) ----------

export interface SetCodeInfo {
  /**
   * Código impreso en las cartas: la abreviatura oficial en inglés/español
   * ("PAL", "MEW") o, en japonés, el propio id del set ("SV2a").
   */
  code?: string;
  releaseYear?: number;
}

interface ApiSetDetail {
  id: string;
  releaseDate?: string;
  abbreviation?: { official?: string };
}

const setCodeCache = new Map<string, Promise<SetCodeInfo>>();

/** Código y año de un set. Si no se puede leer, datos vacíos (no rompe la búsqueda). */
export function getSetCodeInfo(lang: Lang, setId: string, signal?: AbortSignal): Promise<SetCodeInfo> {
  const key = `${lang}|${setId}`;
  let promise = setCodeCache.get(key);
  if (!promise) {
    promise = getJson<ApiSetDetail>(`/${lang}/sets/${encodeURIComponent(setId)}`, signal).then((set) => ({
      code: set.abbreviation?.official ?? (lang === 'ja' ? set.id : undefined),
      releaseYear: set.releaseDate ? Number(set.releaseDate.slice(0, 4)) : undefined,
    }));
    setCodeCache.set(key, promise);
    promise.catch(() => setCodeCache.delete(key));
  }
  return promise.catch(() => ({}));
}

// ---------- Búsqueda ----------

const searchCache = new Map<string, CardSummary[]>();
const searchKey = (lang: Lang, query: string) => `${lang}|${query.trim().toLowerCase()}`;

/** Resultado ya descargado de una búsqueda, si lo hay (para pintar al instante al volver atrás). */
export function peekSearch(lang: Lang, query: string): CardSummary[] | undefined {
  return searchCache.get(searchKey(lang, query));
}

export async function searchCards(lang: Lang, query: string, signal?: AbortSignal): Promise<CardSummary[]> {
  const cached = peekSearch(lang, query);
  if (cached) return cached;

  const { name, number, total } = parseQuery(query);
  if (!name && !number) return [];

  // Cartas japonesas buscadas con el nombre en español o inglés ("charizard ex"):
  // se traduce a los nombres japoneses de los Pokémon que encajan.
  let japanese: JapaneseQuery | null = null;
  if (lang === 'ja' && name && hasLatinLetters(name)) {
    japanese = await toJapaneseQuery(name);
    if (!japanese) return [];
  }
  // A la API se le pide el primer Pokémon; el resto de condiciones se filtran aquí.
  const apiNames: (string | undefined)[] = japanese
    ? japanese.groups[0].map((s) => s.ja)
    : [name || undefined];

  // Los filtros de TCGdex buscan «contiene»: name=pika encuentra «Pikachu V».
  // El número se manda sin ceros a la izquierda ("025" → "25") para que encuentre
  // tanto "025" como "25", y luego se compara exacto aquí.
  const localId = number && (/^\d+$/.test(number) ? String(Number(number)) : number);
  const requests = apiNames.map((apiName) => {
    const params = new URLSearchParams();
    if (apiName) params.set('name', apiName);
    if (localId) params.set('localId', localId);
    return getJson<ApiCardBrief[]>(`/${lang}/cards?${params}`, signal);
  });

  const [index, ...lists] = await Promise.all([getSetIndex(lang), ...requests]);
  // Con varios nombres pedidos, una carta puede venir repetida ("リザードン&テールナーGX").
  const cards = [...new Map(lists.flat().map((c) => [c.id, c])).values()];

  let results = await Promise.all(
    cards
      .map((card) => ({ card, setId: setIdOf(card) }))
      .filter(({ setId }) => !index.excluded.has(setId))
      .map(async (r) => ({ ...r, species: lang === 'ja' ? await speciesInJapaneseName(r.card.name) : null })),
  );

  if (japanese) {
    // Solo las cartas de esos Pokémon: "mew" no debe traer a Mewtwo (ミュウツー contiene ミュウ),
    // y "mewtwo & mew" exige los dos.
    const groups = japanese.groups.map((g) => new Set(g.map((s) => s.dex)));
    const extras = japanese.mustContain.map(compact);
    results = results.filter(
      ({ card, species }) =>
        groups.every((g) => species?.dex.some((d) => g.has(d))) &&
        extras.every((x) => compact(card.name).includes(x)),
    );
  }

  if (number) {
    const wanted = normalizeNumber(number);
    results = results.filter(({ card }) => normalizeNumber(card.localId) === wanted);
  }

  // El total impreso ("/198") identifica el set. Si no coincide con ninguno
  // (total mal leído o set con recuento raro) mejor enseñar todas que ninguna.
  if (total && /^\d+$/.test(total)) {
    const t = Number(total);
    const bySet = results.filter(({ setId }) => {
      const set = index.sets.get(setId);
      return set && (set.official === t || set.total === t);
    });
    if (bySet.length > 0) results = bySet;
  }

  const summaries = results
    .sort((a, b) => {
      const orderA = index.sets.get(a.setId)?.order ?? Infinity;
      const orderB = index.sets.get(b.setId)?.order ?? Infinity;
      return orderA - orderB || a.card.localId.localeCompare(b.card.localId, undefined, { numeric: true });
    })
    .map(({ card, setId, species }): CardSummary => {
      const set = index.sets.get(setId);
      return {
        id: card.id,
        lang,
        localId: card.localId,
        name: card.name,
        nameHint: species?.label,
        nameEn: species?.labelEn,
        image: card.image,
        setId,
        setName: set?.name ?? setId,
        printedNumber: printedNumber(card.localId, set?.official),
      };
    });

  searchCache.set(searchKey(lang, query), summaries);
  return summaries;
}

/** Para comparar fragmentos de nombre: sin espacios y en minúsculas ("ガラル バリヤード"). */
function compact(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

// ---------- Ficha de una carta ----------

const cardCache = new Map<string, CardDetail>();

export function peekCard(lang: Lang, id: string): CardDetail | undefined {
  return cardCache.get(`${lang}|${id}`);
}

export async function getCard(lang: Lang, id: string, signal?: AbortSignal): Promise<CardDetail> {
  const cached = peekCard(lang, id);
  if (cached) return cached;
  const card = await getJson<ApiCard>(`/${lang}/cards/${encodeURIComponent(id)}`, signal);
  const detail = toCardDetail(lang, card);
  if (lang === 'ja') {
    const species = await speciesInJapaneseName(card.name);
    detail.nameHint = species?.label;
    detail.nameEn = species?.labelEn;
  }
  cardCache.set(`${lang}|${id}`, detail);
  return detail;
}

/** Un precio de 0 o ausente significa «sin datos», nunca 0 €. */
function price(value: unknown): number | null {
  return typeof value === 'number' && value > 0 ? value : null;
}

function priceLine(cm: Record<string, unknown> | null | undefined, suffix: '' | '-holo'): PriceLine | null {
  if (!cm) return null;
  const line = {
    trend: price(cm[`trend${suffix}`]),
    low: price(cm[`low${suffix}`]),
    avg30: price(cm[`avg30${suffix}`]),
  };
  const hasAny = line.trend !== null || line.low !== null || line.avg30 !== null;
  return hasAny ? line : null;
}

function toCardDetail(lang: Lang, card: ApiCard): CardDetail {
  const cm = card.pricing?.cardmarket ?? null;
  const v = card.variants ?? {};
  const variants: PriceVariant[] = [];

  // Campos sin sufijo = versión estándar de la carta (normal u holo, según la carta).
  // Es holo si solo existe en holo o si su rareza lo dice: en sets antiguos TCGdex
  // marca algunas «Holo Rare» también como normal (p. ej. ex1-13, Swampert).
  if (v.normal || v.holo || !v.reverse) {
    const isHolo = (v.holo && !v.normal) || /holo/i.test(card.rarity ?? '');
    variants.push({ id: isHolo ? 'holo' : 'normal', label: isHolo ? 'Holo' : 'Normal', prices: priceLine(cm, '') });
  }
  // Campos "-holo" = versión reverse. Solo tienen sentido si la carta tiene reverse.
  if (v.reverse) {
    variants.push({ id: 'reverse', label: 'Reverse', prices: priceLine(cm, '-holo') });
  }

  const idProduct = cm?.idProduct;
  return {
    id: card.id,
    lang,
    localId: card.localId,
    name: card.name,
    image: card.image,
    setId: card.set.id,
    setName: card.set.name,
    printedNumber: printedNumber(card.localId, card.set.cardCount?.official),
    rarity: card.rarity,
    variants,
    cardmarketId: typeof idProduct === 'number' ? idProduct : undefined,
    pricesUpdated: typeof cm?.updated === 'string' ? cm.updated : undefined,
  };
}

/** Versión que se elige por defecto: la primera con precio (si no, la primera). */
export function defaultVariant(card: CardDetail): VariantId {
  return (card.variants.find((v) => v.prices) ?? card.variants[0]).id;
}

/** URL de la imagen. TCGdex da la base y se le añade calidad y formato. */
export function imageUrl(base: string, quality: 'low' | 'high'): string {
  return `${base}/${quality}.webp`;
}
