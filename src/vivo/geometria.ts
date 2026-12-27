// Enderezar cartas: homografía (perspectiva → rectángulo) y muestreo de píxeles.
import type { Cuadro, Punto } from './tipos';

export const ANCHO = 320;
export const ALTO = 448;

/** Homografía que lleva el rectángulo [0,w]×[0,h] a las cuatro esquinas dadas. */
export function homografia(q: Cuadro, w: number, h: number): Float64Array {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den;
  const k = (dx1 * sy - sx * dy1) / den;
  return Float64Array.of(
    (x1 - x0 + g * x1) / w, (x3 - x0 + k * x3) / h, x0,
    (y1 - y0 + g * y1) / w, (y3 - y0 + k * y3) / h, y0,
    g / w, k / h,
  );
}

export interface Imagen {
  datos: Uint8ClampedArray;
  ancho: number;
  alto: number;
}

/**
 * Recorta y endereza una carta a 320×448. Devuelve RGB 0..1 (3 planos).
 * Si la carta ocupa más píxeles que la salida, promedia varias muestras por
 * píxel para que el texto no se rompa.
 */
export function enderezar(img: Imagen, q: Cuadro): Float32Array {
  const out = new Float32Array(ANCHO * ALTO * 3);
  muestrear(img, homografia(q, ANCHO, ALTO), ANCHO, ALTO, Math.max(lado(q[0], q[1]), lado(q[3], q[2])) / ANCHO, out, 0);
  return out;
}

/** Recorte pequeño con margen para el refinador de esquinas (tools/refinador.py). */
export const REF_W = 128, REF_H = 176;
const REF_MARGEN = 0.14;
const REF_X = (REF_MARGEN / (1 + 2 * REF_MARGEN)) * REF_W, REF_Y = (REF_MARGEN / (1 + 2 * REF_MARGEN)) * REF_H;
const REF_CW = REF_W - 2 * REF_X, REF_CH = REF_H - 2 * REF_Y;

export function recortarConMargen(img: Imagen, q: Cuadro, out: Float32Array, desde: number): void {
  const m = homografia(q, REF_CW, REF_CH);
  // Mismo plano, pero con el origen en la esquina del recorte y no en la de la carta.
  const d = 1 - m[6] * REF_X - m[7] * REF_Y;
  const g = Float64Array.of(
    m[0] / d, m[1] / d, (m[2] - m[0] * REF_X - m[1] * REF_Y) / d,
    m[3] / d, m[4] / d, (m[5] - m[3] * REF_X - m[4] * REF_Y) / d,
    m[6] / d, m[7] / d,
  );
  muestrear(img, g, REF_W, REF_H, Math.max(lado(q[0], q[1]), lado(q[3], q[2])) / REF_CW, out, desde);
}

/** Aplica la corrección del refinador (en anchos de recorte) a un cuadro. */
export function corregirCuadro(q: Cuadro, ajuste: ArrayLike<number>, desde: number): Cuadro {
  const m = homografia(q, REF_CW, REF_CH);
  return ([[0, 0], [REF_CW, 0], [REF_CW, REF_CH], [0, REF_CH]] as Punto[]).map(([x, y], i) => {
    const u = x + ajuste[desde + 2 * i] * REF_W, v = y + ajuste[desde + 2 * i + 1] * REF_W;
    const d = m[6] * u + m[7] * v + 1;
    return [(m[0] * u + m[1] * v + m[2]) / d, (m[3] * u + m[4] * v + m[5]) / d];
  }) as Cuadro;
}

function muestrear(img: Imagen, m: Float64Array, W: number, H: number, escala: number, out: Float32Array, desde: number): void {
  const n = W * H;
  const { datos, ancho, alto } = img;
  const s = Math.min(5, Math.max(1, Math.ceil(escala / 1.3)));
  const peso = 1 / (s * s * 255);
  let i = desde;
  for (let v = 0; v < H; v++) {
    for (let u = 0; u < W; u++, i++) {
      let r = 0, g = 0, b = 0;
      for (let a = 0; a < s; a++) {
        const V = v + (a + 0.5) / s;
        for (let c = 0; c < s; c++) {
          const U = u + (c + 0.5) / s;
          const d = 1 / (m[6] * U + m[7] * V + 1);
          let x = (m[0] * U + m[1] * V + m[2]) * d - 0.5;
          let y = (m[3] * U + m[4] * V + m[5]) * d - 0.5;
          x = x < 0 ? 0 : x > ancho - 1.001 ? ancho - 1.001 : x;
          y = y < 0 ? 0 : y > alto - 1.001 ? alto - 1.001 : y;
          const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi;
          const p = (yi * ancho + xi) * 4, p2 = p + ancho * 4;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          r += datos[p] * w00 + datos[p + 4] * w10 + datos[p2] * w01 + datos[p2 + 4] * w11;
          g += datos[p + 1] * w00 + datos[p + 5] * w10 + datos[p2 + 1] * w01 + datos[p2 + 5] * w11;
          b += datos[p + 2] * w00 + datos[p + 6] * w10 + datos[p2 + 2] * w01 + datos[p2 + 6] * w11;
        }
      }
      out[i] = r * peso;
      out[n + i] = g * peso;
      out[2 * n + i] = b * peso;
    }
  }
}

/** Reduce el recorte RGB a la mitad (160×224) escribiendo en `destino` desde `desde`. */
export function mitad(rgb: Float32Array, destino: Float32Array, desde: number): void {
  const n = ANCHO * ALTO;
  let o = desde;
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < ALTO; y += 2) {
      let p = c * n + y * ANCHO;
      for (let x = 0; x < ANCHO; x += 2, p += 2) {
        destino[o++] = (rgb[p] + rgb[p + 1] + rgb[p + ANCHO] + rgb[p + ANCHO + 1]) / 4;
      }
    }
  }
}

/** Pasa el recorte RGB a gris (mismos pesos que en el entrenamiento). */
export function gris(rgb: Float32Array, destino: Float32Array, desde: number): void {
  const n = ANCHO * ALTO;
  for (let i = 0; i < n; i++) destino[desde + i] = rgb[i] * 0.299 + rgb[n + i] * 0.587 + rgb[2 * n + i] * 0.114;
}

export function lado(a: Punto, b: Punto): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function centro(q: Cuadro): Punto {
  return [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
}

export function anchoDe(q: Cuadro): number {
  return (lado(q[0], q[1]) + lado(q[3], q[2])) / 2;
}

/** La misma carta leída del revés (media vuelta). */
export function mediaVuelta(q: Cuadro): Cuadro {
  return [q[2], q[3], q[0], q[1]];
}

/** ¿Tiene forma de carta? Descarta cuadros cruzados, minúsculos o deformes. */
export function pareceCarta(q: Cuadro): boolean {
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (z === 0 || (signo !== 0 && Math.sign(z) !== signo)) return false;
    signo = Math.sign(z);
  }
  const w = anchoDe(q), h = (lado(q[0], q[3]) + lado(q[1], q[2])) / 2;
  const r = w / h;
  return signo > 0 && r > 0.4 && r < 1.15;
}

/** Reduce una imagen promediando bloques (para navegadores sin OffscreenCanvas). */
export function reducir(img: ImageData, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4), { data, width, height } = img;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w));
      let r = 0, g = 0, b = 0;
      for (let j = y0; j < y1; j++) for (let p = (j * width + x0) * 4, f = p + (x1 - x0) * 4; p < f; p += 4) { r += data[p]; g += data[p + 1]; b += data[p + 2]; }
      const n = (y1 - y0) * (x1 - x0), o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return out;
}

const MINI_W = 6, MINI_H = 8;

/** Miniatura de 6×8 en color de una carta, sin brillo ni contraste (media 0, norma 1). */
export function miniatura(img: Imagen, q: Cuadro): Float32Array {
  const m = homografia(q, MINI_W, MINI_H), out = new Float32Array(MINI_W * MINI_H * 3);
  const { datos, ancho, alto } = img;
  let o = 0, media = 0;
  for (let v = 0; v < MINI_H; v++) {
    for (let u = 0; u < MINI_W; u++, o += 3) {
      for (let k = 0; k < 9; k++) {
        const U = u + ((k % 3) + 0.5) / 3, V = v + (Math.floor(k / 3) + 0.5) / 3, d = m[6] * U + m[7] * V + 1;
        const x = Math.max(0, Math.min(ancho - 1, Math.floor((m[0] * U + m[1] * V + m[2]) / d)));
        const y = Math.max(0, Math.min(alto - 1, Math.floor((m[3] * U + m[4] * V + m[5]) / d)));
        for (let c = 0; c < 3; c++) out[o + c] += datos[(y * ancho + x) * 4 + c];
      }
      media += out[o] + out[o + 1] + out[o + 2];
    }
  }
  media /= out.length;
  let n = 0;
  for (let i = 0; i < out.length; i++) n += (out[i] -= media) ** 2;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= n;
  return out;
}
