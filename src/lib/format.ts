const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const date = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

/** 0.14 → "0,14 €"; null → "—". */
export function formatEuro(value: number | null | undefined): string {
  return value == null ? '—' : euro.format(value);
}

export function formatDate(iso: string): string {
  return date.format(new Date(iso));
}

const wholeEuro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const dateTime = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

/** Cantidades ya redondeadas a euros: 124 → "124 €". */
export function formatWholeEuro(value: number): string {
  return wholeEuro.format(value);
}

/** "9 dic 2026, 12:17". */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}
