// Una carta ya confirmada tras escanearla: la carta de TCGdex más lo que elige
// el usuario (versión, estado, idioma, gradeada). En la fase 4 los lotes serán
// listas de estos objetos guardadas en IndexedDB.
import type { CardDetail, Lang, VariantId } from './tcgdex';

export const CONDITIONS = ['Mint', 'Near Mint', 'Excellent', 'Good', 'Light Played', 'Played', 'Poor'] as const;
export type Condition = (typeof CONDITIONS)[number];

export type ScanMode = 'carta' | 'lote';

export function isScanMode(value: unknown): value is ScanMode {
  return value === 'carta' || value === 'lote';
}

export interface ScannedCard {
  uid: string;
  /** Copia de la carta con los precios del día del escaneo (no se actualizan). */
  card: CardDetail;
  variant: VariantId;
  condition: Condition;
  /** Idioma de la carta física (informativo: no cambia el precio). */
  language: Lang;
  graded: boolean;
  /** Solo gradeadas: precio puesto a mano, o null si no se ha puesto. */
  manualPrice: number | null;
  scannedAt: string;
}

/** Precio que cuenta para el total: la tendencia de su versión, o el manual si es gradeada. */
export function itemPrice(item: ScannedCard): number | null {
  if (item.graded) return item.manualPrice;
  return item.card.variants.find((v) => v.id === item.variant)?.prices?.trend ?? null;
}

/** "12,5" o "12.50" → 12.5; vacío o no válido → null. */
export function parseEuros(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null;
}

/** Enlace a una carta: su ficha, o la confirmación si se está escaneando. */
export function cardLink(card: { lang: Lang; id: string }, modo?: ScanMode): string {
  const path = `${card.lang}/${encodeURIComponent(card.id)}`;
  return modo ? `/confirmar/${path}?modo=${modo}` : `/ficha/${path}`;
}
