// Capa de precios del modo en vivo. Es intercambiable: la pantalla solo conoce
// `precio(carta, idioma, estado)`.
//
// FASE 1 (provisional): TCGdex, que publica la guía de Cardmarket.
// - Japonesas: producto propio en Cardmarket, así que el precio es el suyo.
// - Español e inglés: comparten producto; el precio es de TODOS los idiomas y así se indica.
// La fase 2 lo cambiará por un precio para cada idioma.
import { getStoredPrices, putStoredPrice, type StoredPrice } from './db';
import { getCard, type Lang } from './tcgdex';

const CADUCA_MS = 12 * 60 * 60 * 1000;
const REINTENTO_MS = 20_000;

let guardados: Promise<Map<string, StoredPrice>> | undefined;
const memoria = new Map<string, StoredPrice>();
const enCurso = new Map<string, Promise<StoredPrice | null>>();
const fallos = new Map<string, number>();

/** Carga los precios guardados en el móvil. Se llama al abrir el modo en vivo. */
export function cargarPrecios(): Promise<unknown> {
  guardados ??= getStoredPrices().catch(() => new Map<string, StoredPrice>());
  return guardados.then((m) => m.forEach((v, k) => { if (!memoria.has(k)) memoria.set(k, v); }));
}

/** Precio ya conocido, aunque sea de otro día (la ficha enseña su fecha). */
export function precioGuardado(id: string, idioma: Lang): StoredPrice | undefined {
  return memoria.get(`${idioma}|${id}`);
}

/**
 * Precio de una carta en un idioma. En la fase 1 el estado no influye: ninguna de
 * las fuentes provisionales lo distingue.
 * null = no se ha podido consultar (sin conexión) y no hay nada guardado.
 */
export async function precio(id: string, idioma: Lang, _estado?: string): Promise<StoredPrice | null> {
  await cargarPrecios();
  const clave = `${idioma}|${id}`;
  const hay = memoria.get(clave);
  if (hay && Date.now() - hay.fetchedAt < CADUCA_MS) return hay;
  if (Date.now() - (fallos.get(clave) ?? 0) < REINTENTO_MS) return hay ?? null;
  let p = enCurso.get(clave);
  if (!p) {
    p = pedir(id, idioma)
      .then((v) => {
        memoria.set(clave, v);
        putStoredPrice(clave, v).catch(() => {});
        return v;
      })
      .catch(() => {
        fallos.set(clave, Date.now());
        return hay ?? null;
      })
      .finally(() => enCurso.delete(clave));
    enCurso.set(clave, p);
  }
  return p;
}

async function pedir(id: string, idioma: Lang): Promise<StoredPrice> {
  const carta = await getCard(idioma, id);
  const linea = carta.variants.find((v) => v.id !== 'reverse')?.prices ?? null;
  const reverse = carta.variants.find((v) => v.id === 'reverse')?.prices ?? null;
  const kind = linea?.avg30 != null || (!linea && reverse?.avg30 != null) ? 'avg30' : 'trend';
  return {
    main: linea?.[kind] ?? null,
    reverse: reverse?.[kind] ?? null,
    kind,
    allLanguages: idioma !== 'ja',
    updated: carta.pricesUpdated,
    fetchedAt: Date.now(),
  };
}

/** ¿Merece la pena enseñar también el precio de la reverse? Solo si cambia mucho. */
export function reverseDistinta(p: StoredPrice): boolean {
  if (p.main === null || p.reverse === null) return false;
  const [a, b] = [Math.min(p.main, p.reverse), Math.max(p.main, p.reverse)];
  return b - a >= 1 && b / a >= 2;
}
