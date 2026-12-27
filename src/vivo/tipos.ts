// Tipos que comparten la pantalla «En vivo» y el Web Worker que reconoce las cartas.
import type { Lang } from '../lib/tcgdex';

export type Punto = [number, number];
/** Esquinas en orden: sup-izq, sup-der, inf-der, inf-izq (de la carta, no de la imagen). */
export type Cuadro = [Punto, Punto, Punto, Punto];

/** Datos mínimos de una carta del índice (public/reconocimiento/cartas-*.json). */
export interface CartaIndice {
  id: string;
  num: string;
  set: string;
  /** Ruta de la imagen en TCGdex sin el idioma: "sv/sv03.5/006". Falta si TCGdex no la tiene. */
  img?: string;
  /** Único idioma que tiene imagen, cuando no la tienen todos los de la carta. */
  imgL?: Lang;
  es?: string;
  en?: string;
  ja?: string;
}

export interface Indice {
  dim: number;
  sets: Record<string, Partial<Record<Lang, string>>>;
  cartas: CartaIndice[];
}

/**
 * Qué se sabe de una carta de la imagen.
 * - buscando: aún no hay fotogramas suficientes.
 * - segura: carta e idioma decididos.
 * - idioma: carta decidida, pero no si es ES o EN.
 * - reimpresion: dibujo reconocido, pero hay varias cartas iguales (`candidatas`).
 * - dudosa: no se sabe qué carta es (puede no estar en el índice).
 */
export type Estado = 'buscando' | 'segura' | 'idioma' | 'reimpresion' | 'dudosa';

export interface Pista {
  id: number;
  cuadro: Cuadro;
  estado: Estado;
  /** Posición en Indice.cartas (estados «segura» e «idioma»). */
  carta: number | null;
  idioma: Lang | null;
  /** Candidatas, de más a menos parecida (con «reimpresion», todas las del mismo dibujo). */
  candidatas: number[];
  /** Medidas para el modo de prueba. */
  parecido: number;
  margen: number;
  confianzaIdioma: number;
  anchoPx: number;
  lecturas: number;
  /** Milisegundos desde que se vio la carta hasta que quedó segura. */
  msHastaSegura: number | null;
}

export interface Tiempos {
  detectar: number;
  recortar: number;
  huella: number;
  idioma: number;
  /** Cartas analizadas en este ciclo. */
  cartas: number;
}

export type Motor = 'wasm' | 'webgpu';

export type AlWorker =
  | { tipo: 'iniciar'; base: string; motor: Motor }
  | { tipo: 'fotograma'; imagen: ImageBitmap | ImageData; t: number }
  | { tipo: 'reiniciar' };

export type DelWorker =
  | { tipo: 'progreso'; hecho: number; total: number }
  | { tipo: 'listo'; motor: Motor; indice: Indice; version: string; /** El worker no puede leer ImageBitmap. */ sinLienzo: boolean }
  | { tipo: 'error'; mensaje: string }
  /** Resultado de un fotograma. `libre`: el worker puede recibir otro. */
  | { tipo: 'pistas'; pistas: Pista[]; t: number; ancho: number; alto: number; tiempos: Tiempos | null; libre: boolean; /** Todo decidido: se puede ir más despacio. */ tranquilo: boolean };
