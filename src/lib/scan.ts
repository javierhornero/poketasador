// Una carta ya confirmada tras escanearla: la carta de TCGdex más lo que elige
// el usuario (versión, estado, idioma, gradeada). Un lote es una lista de
// estos objetos (ver batch.ts).
import { isLang, type CardDetail, type Lang, type VariantId } from './tcgdex';

export const CONDITIONS = ['Mint', 'Near Mint', 'Excellent', 'Good', 'Light Played', 'Played', 'Poor'] as const;
export type Condition = (typeof CONDITIONS)[number];

/** Empresas de gradeo que se ofrecen. */
export const GRADERS = [
  { id: 'PSA', label: 'PSA' },
  { id: 'BGS', label: 'Beckett (BGS)' },
] as const;
export type Grader = (typeof GRADERS)[number]['id'];

/** Notas de 1 a 10, de mayor a menor (las altas son las más habituales). */
export const GRADES = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;

export interface Grading {
  company: Grader;
  grade: number;
}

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
  /** Empresa y nota de una gradeada. Falta en cartas guardadas antes de existir este dato. */
  grading?: Grading;
  /** Copias iguales de esta carta en el lote. Falta (= 1) en cartas guardadas antes de existir. */
  quantity?: number;
  /** Solo gradeadas: precio puesto a mano, o null si no se ha puesto. */
  manualPrice: number | null;
  scannedAt: string;
}

/** «PSA 8», o «Gradeada» si no consta la nota; null si no es gradeada. */
export function gradeLabel(item: Pick<ScannedCard, 'graded' | 'grading'>): string | null {
  if (!item.graded) return null;
  return item.grading ? `${item.grading.company} ${item.grading.grade}` : 'Gradeada';
}

export const MAX_QUANTITY = 99;

export function itemQuantity(item: Pick<ScannedCard, 'quantity'>): number {
  return item.quantity ?? 1;
}

/** Precio de UNA copia que cuenta para el total: la tendencia de su versión, o el manual si es gradeada. */
export function itemPrice(item: ScannedCard): number | null {
  if (item.graded) return item.manualPrice;
  return item.card.variants.find((v) => v.id === item.variant)?.prices?.trend ?? null;
}

/** "12,5" o "12.50" → 12.5; vacío o no válido → null. */
export function parseEuros(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null;
}

/**
 * Contexto de un escaneo en curso, que viaja en la URL entre escaneo, búsqueda
 * manual y confirmación (?modo=lote&idioma=es&reemplazar=…).
 */
export interface ScanContext {
  modo: ScanMode;
  /** Idioma que se leyó en la foto: se preselecciona al confirmar. */
  idioma?: Lang;
  /** Editando una carta del lote: uid de la que se sustituye al confirmar. */
  reemplazar?: string;
}

export function scanContextFrom(params: URLSearchParams): ScanContext | undefined {
  const modo = params.get('modo');
  if (!isScanMode(modo)) return undefined;
  const idioma = params.get('idioma');
  const reemplazar = params.get('reemplazar');
  return {
    modo,
    ...(isLang(idioma) && { idioma }),
    ...(reemplazar && { reemplazar }),
  };
}

export function scanParams(ctx: ScanContext): Record<string, string> {
  return { ...ctx };
}

/** Enlace a una carta: su ficha, o la confirmación si se está escaneando. */
export function cardLink(card: { lang: Lang; id: string }, ctx?: ScanContext): string {
  const path = `${card.lang}/${encodeURIComponent(card.id)}`;
  return ctx ? `/confirmar/${path}?${new URLSearchParams(scanParams(ctx))}` : `/ficha/${path}`;
}

/** Pantalla de escaneo del modo indicado. */
export function scanLink(modo: ScanMode): string {
  return `/escanear?modo=${modo}`;
}

/** Adónde lleva «Volver» dentro del escaneo: a la lista si se edita, si no a la cámara. */
export function scanBackLink(ctx: ScanContext): string {
  return ctx.reemplazar ? '/lista' : scanLink(ctx.modo);
}
