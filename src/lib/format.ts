const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const date = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

/** 0.14 → "0,14 €"; null → "—". */
export function formatEuro(value: number | null | undefined): string {
  return value == null ? '—' : euro.format(value);
}

export function formatDate(iso: string): string {
  return date.format(new Date(iso));
}
