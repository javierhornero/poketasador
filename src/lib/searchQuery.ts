// Interpreta lo que el usuario escribe en el buscador:
//   "pikachu"            → nombre
//   "charizard 4/102"    → nombre + número + total del set
//   "025/198"            → solo número + total
//   "TG05", "SWSH050"    → números con prefijo de letras
//   "001/S-P"            → promos japonesas (el «total» no es un número)

export interface ParsedQuery {
  name: string;
  number?: string;
  total?: string;
}

// Un token es «número de carta» si tiene como mucho 5 letras delante de las cifras.
// Así "Porygon2" (7 letras) se queda como nombre y "TG05" o "SWSH050" son números.
const NUMBER_TOKEN = /^#?([A-Z]{0,5}-?\d{1,4}[A-Z]?)(?:\/([A-Z0-9-]{1,8}))?$/i;

export function parseQuery(raw: string): ParsedQuery {
  const nameParts: string[] = [];
  let number: string | undefined;
  let total: string | undefined;

  for (const token of raw.trim().split(/\s+/)) {
    if (!token) continue;
    const match = number === undefined ? NUMBER_TOKEN.exec(token) : null;
    if (match) {
      number = match[1];
      total = match[2];
    } else {
      nameParts.push(token);
    }
  }
  return { name: nameParts.join(' '), number, total };
}

/**
 * Forma canónica de un número de carta para compararlo: mayúsculas y sin ceros
 * a la izquierda en cada grupo de cifras ("025" → "25", "TG05" → "TG5").
 * TCGdex guarda unos sets con ceros y otros sin ellos.
 */
export function normalizeNumber(value: string): string {
  return value.trim().toUpperCase().replace(/(^|\D)0+(?=\d)/g, '$1');
}
