// Estado del lote en curso, compartido por todas las pantallas.
//
// Vive en memoria (para pintar al instante) y se copia a IndexedDB con cada
// cambio (para no perderlo si se cierra la app). Los componentes lo leen con
// useBatch(), basado en useSyncExternalStore: React vuelve a pintar todos los
// que lo usan cada vez que cambia.
import { useSyncExternalStore } from 'react';
import { getBatch, moveBatchToHistory, saveBatch, saveBatchPercent, type SavedBatch } from './db';
import { itemPrice, itemQuantity, type ScannedCard } from './scan';

let items: ScannedCard[] | undefined; // undefined = aún no se ha leído de IndexedDB
/** Porcentaje elegido en el resumen; null = aún no se ha elegido (se usa el inicial). */
let percent: number | null = null;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
// Las escrituras se encadenan para que nunca se guarde una versión vieja encima de una nueva.
let saving: Promise<void> = Promise.resolve();

function emit() {
  listeners.forEach((listener) => listener());
}

function load(): Promise<void> {
  loading ??= getBatch().then((saved) => {
    if (items === undefined) {
      items = saved.items;
      percent = saved.percent;
    }
    emit();
  });
  return loading;
}

async function commit(update: (current: ScannedCard[]) => ScannedCard[], nextPercent = percent): Promise<void> {
  await load();
  items = update(items!);
  percent = nextPercent;
  emit();
  const [snapshot, snapshotPercent] = [items, percent];
  saving = saving.then(() => saveBatch(snapshot, snapshotPercent));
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

/** Porcentaje elegido en el resumen del lote en curso (null si aún no se ha tocado). */
export function useBatchPercent(): number | null {
  return useSyncExternalStore(subscribe, () => percent);
}

export async function setBatchPercent(value: number): Promise<void> {
  await load();
  percent = value;
  emit();
  saving = saving.then(() => saveBatchPercent(value));
  await saving;
}

export function addToBatch(item: ScannedCard): Promise<void> {
  return commit((current) => [...current, item]);
}

export function updateInBatch(item: ScannedCard): Promise<void> {
  return commit((current) => current.map((it) => (it.uid === item.uid ? item : it)));
}

/** Cambia cuántas copias hay de una carta del lote. */
export function setQuantityInBatch(uid: string, quantity: number): Promise<void> {
  return commit((current) => current.map((it) => (it.uid === uid ? { ...it, quantity } : it)));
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
  return commit(() => [], null);
}

/** Cantidad a pagar: total × porcentaje, redondeada a euros. */
export function amountToPay(total: number, pct: number): number {
  return Math.round((total * pct) / 100);
}

/** Guarda el lote en curso en el historial y empieza uno nuevo vacío. Devuelve el id guardado. */
export async function saveBatchToHistory(pct: number): Promise<string> {
  await load();
  await saving; // que no quede ninguna escritura pendiente del lote
  const list = items!;
  const totals = batchTotals(list);
  const entry: SavedBatch = {
    id: crypto.randomUUID(),
    savedAt: new Date().toISOString(),
    items: list,
    total: totals.total,
    withoutPrice: totals.withoutPrice,
    percent: pct,
    amount: amountToPay(totals.total, pct),
  };
  await moveBatchToHistory(entry);
  items = [];
  percent = null;
  emit();
  return entry.id;
}

export interface BatchTotals {
  count: number;
  total: number;
  /** Cartas que no suman al total por no tener precio. */
  withoutPrice: number;
}

/**
 * Total del lote: suma de los precios que hay (× copias); las cartas sin precio
 * se cuentan aparte. Los recuentos son de copias, no de filas.
 */
export function batchTotals(list: ScannedCard[]): BatchTotals {
  let count = 0;
  let total = 0;
  let withoutPrice = 0;
  for (const item of list) {
    const quantity = itemQuantity(item);
    const price = itemPrice(item);
    count += quantity;
    if (price === null) withoutPrice += quantity;
    else total += price * quantity;
  }
  return { count, total: Math.round(total * 100) / 100, withoutPrice };
}
