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
}

interface PokeTasadorDB extends DBSchema {
  settings: { key: keyof Settings; value: Settings[keyof Settings] };
  /** Lote en curso (una sola entrada, 'current'): se guarda con cada cambio. */
  batch: { key: 'current'; value: ScannedCard[] };
}

const DB_NAME = 'poketasador';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<PokeTasadorDB>> | undefined;

function db(): Promise<IDBPDatabase<PokeTasadorDB>> {
  dbPromise ??= openDB<PokeTasadorDB>(DB_NAME, DB_VERSION, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) database.createObjectStore('settings');
      if (oldVersion < 2) database.createObjectStore('batch');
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

export async function getBatch(): Promise<ScannedCard[]> {
  return (await (await db()).get('batch', 'current')) ?? [];
}

export async function saveBatch(items: ScannedCard[]): Promise<void> {
  await (await db()).put('batch', items, 'current');
  await requestPersistentStorage();
}
