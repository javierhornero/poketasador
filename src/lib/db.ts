// Base de datos local del iPhone (IndexedDB), con la librería `idb`.
//
// IndexedDB es la base de datos que trae el navegador: guarda objetos JS (no solo
// texto como localStorage), aguanta mucho más volumen y su API es asíncrona, así
// que no bloquea la interfaz. Su API original funciona con eventos y es incómoda;
// `idb` (≈1 KB) la envuelve en Promises para poder usar async/await.
//
// Versiones: cada vez que cambie la estructura (p. ej. añadir el almacén de lotes
// en la fase 4) se sube DB_VERSION y se añade un paso en upgrade(). El navegador
// ejecuta solo los pasos que le falten a la base de datos que ya tiene el móvil.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ScannedCard } from './scan';

// Las claves solo viven aquí, nunca en el código ni en el repo.
export interface Settings {
  /** Proveedor de reconocimiento elegido. Sin guardar = Claude. */
  provider: 'claude' | 'deepseek';
  /** Clave de la API de Anthropic (Claude). */
  apiKey: string;
  /** Clave de la API de DeepSeek. */
  deepseekKey: string;
  /** Dominio de eBay para las búsquedas de vendidos. */
  ebayDomain: 'ebay.com' | 'ebay.es';
  /** Porcentaje con el que empieza la barra del resumen (0–100). */
  initialPercent: number;
  /** Desde cuántos euros una carta sale en verde en el modo en vivo. */
  goodCardFrom: number;
  /** Modo de prueba del modo en vivo: marcar aciertos y ver medidas. */
  liveTest: boolean;
  /** Con qué se ejecuta el reconocimiento en vivo. */
  liveEngine: 'wasm' | 'webgpu';
}

/** Último precio conocido de una carta, para enseñarlo al instante y sin conexión. */
export interface StoredPrice {
  /** Precio de la versión estándar y de la reverse (null = sin precio). */
  main: number | null;
  reverse: number | null;
  /** Qué dato es: la media de 30 días o, si falta, la tendencia. */
  kind: 'avg30' | 'trend';
  /** true = el precio no distingue idioma (español e inglés comparten producto en Cardmarket). */
  allLanguages: boolean;
  /** Fecha ISO del precio en Cardmarket. */
  updated?: string;
  /** Cuándo se descargó (ms). */
  fetchedAt: number;
}

/** Un lote guardado en el historial. Los precios son los del día en que se escaneó. */
export interface SavedBatch {
  id: string;
  savedAt: string;
  items: ScannedCard[];
  /** Valor de mercado: suma de los precios que había. */
  total: number;
  /** Cartas que no sumaban por no tener precio. */
  withoutPrice: number;
  percent: number;
  /** Cantidad a pagar: total × porcentaje, redondeada a euros. */
  amount: number;
}

interface PokeTasadorDB extends DBSchema {
  settings: { key: keyof Settings; value: Settings[keyof Settings] };
  /**
   * Lote en curso, guardado con cada cambio: 'current' son las cartas y
   * 'percent' el porcentaje elegido en el resumen (si ya se ha abierto).
   */
  batch: { key: 'current' | 'percent'; value: ScannedCard[] | number };
  /** Lotes guardados, con índice por fecha para listarlos en orden. */
  history: { key: string; value: SavedBatch; indexes: { savedAt: string } };
  /** Precios del modo en vivo. Clave: "idioma|id". */
  prices: { key: string; value: StoredPrice };
}

const DB_NAME = 'poketasador';
const DB_VERSION = 4;

let dbPromise: Promise<IDBPDatabase<PokeTasadorDB>> | undefined;

function db(): Promise<IDBPDatabase<PokeTasadorDB>> {
  dbPromise ??= openDB<PokeTasadorDB>(DB_NAME, DB_VERSION, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) database.createObjectStore('settings');
      if (oldVersion < 2) database.createObjectStore('batch');
      if (oldVersion < 3) database.createObjectStore('history', { keyPath: 'id' }).createIndex('savedAt', 'savedAt');
      if (oldVersion < 4) database.createObjectStore('prices');
    },
    // Si otra pestaña con una versión más nueva de la app necesita actualizar la
    // base de datos, se cierra la conexión de esta para no bloquearla.
    blocking() {
      dbPromise?.then((database) => database.close());
      dbPromise = undefined;
    },
  });
  return dbPromise;
}

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K] | undefined> {
  return (await (await db()).get('settings', key)) as Settings[K] | undefined;
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  await (await db()).put('settings', value, key);
  await requestPersistentStorage();
}

export async function deleteSetting(key: keyof Settings): Promise<void> {
  await (await db()).delete('settings', key);
}

/**
 * Pide al navegador que no borre nuestros datos para liberar espacio. Safari puede
 * borrar los datos de webs que no se usan en un tiempo; las PWA instaladas están
 * más protegidas, pero pedirlo explícitamente no cuesta nada.
 */
async function requestPersistentStorage(): Promise<void> {
  if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
    await navigator.storage.persist();
  }
}

export async function getBatch(): Promise<{ items: ScannedCard[]; percent: number | null }> {
  const database = await db();
  const [items, percent] = await Promise.all([database.get('batch', 'current'), database.get('batch', 'percent')]);
  return {
    items: Array.isArray(items) ? items : [],
    percent: typeof percent === 'number' ? percent : null,
  };
}

export async function saveBatch(items: ScannedCard[], percent: number | null): Promise<void> {
  const tx = (await db()).transaction('batch', 'readwrite');
  await Promise.all([
    tx.store.put(items, 'current'),
    percent === null ? tx.store.delete('percent') : tx.store.put(percent, 'percent'),
    tx.done,
  ]);
  await requestPersistentStorage();
}

/** Solo el porcentaje (al mover la barra no hace falta reescribir todas las cartas). */
export async function saveBatchPercent(percent: number): Promise<void> {
  await (await db()).put('batch', percent, 'percent');
}

/**
 * Guarda el lote en el historial y vacía el lote en curso, en una sola
 * transacción: o pasan las dos cosas o ninguna (nunca se pierde ni se duplica).
 */
export async function moveBatchToHistory(entry: SavedBatch): Promise<void> {
  const tx = (await db()).transaction(['history', 'batch'], 'readwrite');
  await Promise.all([
    tx.objectStore('history').add(entry),
    tx.objectStore('batch').clear(),
    tx.done,
  ]);
  await requestPersistentStorage();
}

/** Lotes guardados, del más reciente al más antiguo. */
export async function listHistory(): Promise<SavedBatch[]> {
  return (await (await db()).getAllFromIndex('history', 'savedAt')).reverse();
}

export async function getSavedBatch(id: string): Promise<SavedBatch | undefined> {
  return (await db()).get('history', id);
}

export async function deleteSavedBatch(id: string): Promise<void> {
  await (await db()).delete('history', id);
}

export async function getStoredPrices(): Promise<Map<string, StoredPrice>> {
  const tx = (await db()).transaction('prices');
  const [keys, values] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()]);
  return new Map(keys.map((k, i) => [k, values[i]]));
}

export async function putStoredPrice(key: string, value: StoredPrice): Promise<void> {
  await (await db()).put('prices', value, key);
}
