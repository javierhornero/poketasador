// Estado del lote en curso, compartido por todas las pantallas.
//
// Vive en memoria (para pintar al instante) y se copia a IndexedDB con cada
// cambio (para no perderlo si se cierra la app). Los componentes lo leen con
// useBatch(), basado en useSyncExternalStore: React vuelve a pintar todos los
// que lo usan cada vez que cambia.
import { useSyncExternalStore } from 'react';
import { getBatch, saveBatch } from './db';
import { itemPrice, type ScannedCard } from './scan';

let items: ScannedCard[] | undefined; // undefined = aún no se ha leído de IndexedDB
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
// Las escrituras se encadenan para que nunca se guarde una versión vieja encima de una nueva.
let saving: Promise<void> = Promise.resolve();

function emit() {
  listeners.forEach((listener) => listener());
}

function load(): Promise<void> {
  loading ??= getBatch().then((saved) => {
    items ??= saved;
    emit();
  });
  return loading;
}

async function commit(update: (current: ScannedCard[]) => ScannedCard[]): Promise<void> {
  await load();
  items = update(items!);
  emit();
  const snapshot = items;
  saving = saving.then(() => saveBatch(snapshot));
  await saving;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

/** Cartas del lote en curso; undefined mientras se lee de IndexedDB. */
export function useBatch(): ScannedCard[] | undefined {
  return useSyncExternalStore(subscribe, () => items);
}

export function addToBatch(item: ScannedCard): Promise<void> {
  return commit((current) => [...current, item]);
}

export function updateInBatch(item: ScannedCard): Promise<void> {
  return commit((current) => current.map((it) => (it.uid === item.uid ? item : it)));
}

/** Quita una carta y devuelve dónde estaba, para poder deshacerlo. */
export async function removeFromBatch(uid: string): Promise<{ item: ScannedCard; index: number } | undefined> {
  let removed: { item: ScannedCard; index: number } | undefined;
  await commit((current) => {
    const index = current.findIndex((it) => it.uid === uid);
    if (index < 0) return current;
    removed = { item: current[index], index };
    return current.filter((it) => it.uid !== uid);
  });
  return removed;
}

/** Deshacer «Quitar»: vuelve a poner la carta en su sitio. */
export function restoreToBatch(item: ScannedCard, index: number): Promise<void> {
  return commit((current) => [...current.slice(0, index), item, ...current.slice(index)]);
}

export function clearBatch(): Promise<void> {
  return commit(() => []);
}

export interface BatchTotals {
  count: number;
  total: number;
  /** Cartas que no suman al total por no tener precio. */
  withoutPrice: number;
}

/** Total del lote: suma de los precios que hay; las cartas sin precio se cuentan aparte. */
export function batchTotals(list: ScannedCard[]): BatchTotals {
  let total = 0;
  let withoutPrice = 0;
  for (const item of list) {
    const price = itemPrice(item);
    if (price === null) withoutPrice++;
    else total += price;
  }
  return { count: list.length, total: Math.round(total * 100) / 100, withoutPrice };
}
