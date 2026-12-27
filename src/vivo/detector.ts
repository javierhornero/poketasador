// Convierte la salida del detector en cartas. Debe coincidir con tools/detector.py.
import { centro, lado, pareceCarta } from './geometria';
import type { Cuadro } from './tipos';

const PASO = 8;
const ESC = 64;
const UMBRAL = 0.35;

/** Tamaño de entrada: lado largo de 512, múltiplos de 32, con la proporción del vídeo. */
export function tamanoEntrada(ancho: number, alto: number): [number, number] {
  const corto = Math.max(256, Math.min(512, Math.round((512 * Math.min(ancho, alto)) / Math.max(ancho, alto) / 32) * 32));
  return ancho > alto ? [512, corto] : [corto, 512];
}

export interface Deteccion {
  cuadro: Cuadro;
  confianza: number;
  /** Miniatura de la carta (color, normalizada) para notar si cambia de golpe. */
  mini?: Float32Array;
}

/** `ex` y `ey` pasan de píxeles de la entrada a píxeles del vídeo. */
export function decodificar(m: Float32Array, e: Float32Array, w: number, h: number, ex: number, ey: number): Deteccion[] {
  const n = w * h;
  const picos: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = m[i];
      if (v <= UMBRAL) continue;
      let max = true;
      for (let dy = -1; dy <= 1 && max; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X] > v) { max = false; break; }
        }
      }
      if (max) picos.push(i);
    }
  }
  picos.sort((a, b) => m[b] - m[a]);
  const salida: Deteccion[] = [];
  for (const i of picos) {
    const cx = (i % w) * PASO + PASO / 2, cy = Math.floor(i / w) * PASO + PASO / 2;
    const cuadro = [0, 1, 2, 3].map((k) => [
      (e[2 * k * n + i] * ESC + cx) * ex,
      (e[(2 * k + 1) * n + i] * ESC + cy) * ey,
    ]) as Cuadro;
    if (!pareceCarta(cuadro)) continue;
    const c = centro(cuadro), l = lado(cuadro[0], cuadro[1]);
    if (salida.some((d) => lado(centro(d.cuadro), c) < 0.45 * l)) continue;
    salida.push({ cuadro, confianza: m[i] });
    if (salida.length >= 40) break;
  }
  return salida;
}
