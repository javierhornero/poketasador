// Calculadora: la expresión se guarda como texto con los símbolos que se ven
// («12,5 + 3 × 2») y se evalúa con un analizador propio (nunca con eval).

export const OPERATORS = ['+', '−', '×', '÷'] as const;
export type Operator = (typeof OPERATORS)[number];

function isOperator(ch: string): ch is Operator {
  return (OPERATORS as readonly string[]).includes(ch);
}

/** Número que se está escribiendo al final de la expresión ('' si acaba en operador). */
function lastNumber(expr: string): string {
  const match = /[\d,]*$/.exec(expr);
  return match ? match[0] : '';
}

/** Añade una pulsación a la expresión, evitando expresiones mal formadas. */
export function press(expr: string, key: string): string {
  if (/^\d$/.test(key)) {
    const current = lastNumber(expr);
    if (current === '0') return expr.slice(0, -1) + key; // sin ceros a la izquierda
    return expr + key;
  }
  if (key === ',') {
    const current = lastNumber(expr);
    if (current.includes(',')) return expr;
    return expr + (current === '' ? '0,' : ',');
  }
  if (isOperator(key)) {
    if (expr === '') return key === '−' ? '−' : expr; // solo se puede empezar con un negativo
    const last = expr.at(-1)!;
    if (isOperator(last)) return expr.length === 1 ? expr : expr.slice(0, -1) + key; // cambia el operador
    if (last === ',') return expr.slice(0, -1) + key;
    return expr + key;
  }
  return expr;
}

export function backspace(expr: string): string {
  return expr.slice(0, -1);
}

/**
 * Resultado de la expresión; si acaba a medias (en operador o coma) se ignora
 * lo último. null si está vacía o no tiene resultado (división entre 0).
 */
export function evaluate(expr: string): number | null {
  const clean = expr.replace(/[+−×÷,]+$/, '');
  if (!clean || clean === '−') return null;

  // Tokens: números (con signo inicial opcional) y operadores.
  const tokens = clean.match(/^−?[\d,]+|[+−×÷]|[\d,]+/g);
  if (!tokens) return null;
  const numbers: number[] = [];
  const ops: Operator[] = [];
  for (const token of tokens) {
    if (isOperator(token)) ops.push(token);
    else numbers.push(Number(token.replace('−', '-').replace(',', '.')));
  }
  if (numbers.length !== ops.length + 1 || numbers.some((n) => !Number.isFinite(n))) return null;

  // Primero × y ÷, luego + y −.
  const terms = [numbers[0]];
  const addOps: Operator[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const n = numbers[i + 1];
    if (op === '×') terms[terms.length - 1] *= n;
    else if (op === '÷') {
      if (n === 0) return null;
      terms[terms.length - 1] /= n;
    } else {
      addOps.push(op);
      terms.push(n);
    }
  }
  let result = terms[0];
  addOps.forEach((op, i) => (result += op === '+' ? terms[i + 1] : -terms[i + 1]));
  return Math.round(result * 100) / 100; // dinero: céntimos
}

/** Resultado como expresión para seguir calculando con él («12,5»). */
export function toExpression(value: number): string {
  return String(value).replace('-', '−').replace('.', ',');
}

const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

/** 1234.5 → "1.234,5" */
export function formatNumber(value: number): string {
  return number.format(value);
}

export interface CalcState {
  expr: string;
  /** Tras «=»: el siguiente número empieza un cálculo nuevo; un operador sigue con el resultado. */
  done: boolean;
}

export const EMPTY_CALC: CalcState = { expr: '', done: false };

/** Una tecla de la calculadora: C, ⌫, =, cifras, coma u operadores. */
export function calcReducer(state: CalcState, key: string): CalcState {
  switch (key) {
    case 'C':
      return EMPTY_CALC;
    case '⌫':
      return { expr: state.done ? '' : backspace(state.expr), done: false };
    case '=': {
      const result = evaluate(state.expr);
      return result === null ? state : { expr: toExpression(result), done: true };
    }
    default: {
      const fresh = state.done && /^[\d,]$/.test(key);
      return { expr: press(fresh ? '' : state.expr, key), done: false };
    }
  }
}
