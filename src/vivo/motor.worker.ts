/// <reference lib="webworker" />
// Web Worker del modo en vivo: recibe fotogramas y devuelve las cartas que ve.
// Va en un hilo aparte para que la cámara y las etiquetas no se paren nunca.
// Todo ocurre en el móvil: aquí no se manda ninguna imagen a ningún sitio.
import type { InferenceSession, Tensor } from 'onnxruntime-web';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import wasmGpuUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { descargarIndice } from './descarga';
import { decodificar, tamanoEntrada } from './detector';
import { ALTO, ANCHO, corregirCuadro, reducir, enderezar, gris, mediaVuelta, miniatura, mitad, pareceCarta, recortarConMargen, REF_H, REF_W, type Imagen } from './geometria';
import { Seguidor, type Seguida } from './seguidor';
import type { AlWorker, Cuadro, DelWorker, Motor, Tiempos } from './tipos';

type Ort = typeof import('onnxruntime-web/wasm');

const enviar = (m: DelWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

/** Tiempo máximo leyendo cartas antes de volver a mirar dónde están. */
const PRESUPUESTO_MS = 130;

let ort: Ort;
let detector: InferenceSession, refinador: InferenceSession, huella: InferenceSession, idioma: InferenceSession;
let seguidor: Seguidor | undefined;
let crear: () => Seguidor;
let msPorCarta = 60;
const SIN_LIENZO = typeof OffscreenCanvas === 'undefined';
const crearCtx = () => (SIN_LIENZO ? undefined : new OffscreenCanvas(288, 512).getContext('2d', { willReadFrequently: true })) ?? undefined;
const ctxDet = crearCtx();
const ctx = crearCtx();

/** Píxeles de un fotograma a un tamaño dado. */
function pixeles(c: OffscreenCanvasRenderingContext2D | undefined, imagen: ImageBitmap | ImageData, w: number, h: number): Uint8ClampedArray {
  if (!('close' in imagen)) return w === imagen.width && h === imagen.height ? imagen.data : reducir(imagen, w, h);
  if (c!.canvas.width !== w || c!.canvas.height !== h) {
    c!.canvas.width = w;
    c!.canvas.height = h;
  }
  c!.imageSmoothingQuality = 'high';
  c!.drawImage(imagen, 0, 0, w, h);
  return c!.getImageData(0, 0, w, h).data;
}

async function iniciar(base: string, pedido: Motor): Promise<void> {
  let motor = pedido;
  if (motor === 'webgpu' && !(navigator as { gpu?: unknown }).gpu) motor = 'wasm';
  ort = motor === 'webgpu' ? ((await import('onnxruntime-web/webgpu')) as unknown as Ort) : await import('onnxruntime-web/wasm');
  // GitHub Pages no permite hilos de WASM (faltan cabeceras COOP/COEP): un solo hilo.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: motor === 'webgpu' ? wasmGpuUrl : wasmUrl };

  const { indice, huellas, modelos, version } = await descargarIndice(base, (hecho, total) => enviar({ tipo: 'progreso', hecho, total }));
  const opciones: InferenceSession.SessionOptions = { executionProviders: [motor], graphOptimizationLevel: 'all' };
  detector = await ort.InferenceSession.create(modelos.detector, opciones);
  refinador = await ort.InferenceSession.create(modelos.refinador, opciones);
  huella = await ort.InferenceSession.create(modelos.huella, opciones);
  idioma = await ort.InferenceSession.create(modelos.idioma, opciones);

  const dim = indice.dim;
  const filas = new Float32Array(huellas.length);
  for (let i = 0; i < filas.length; i += dim) {
    let s = 0;
    for (let k = 0; k < dim; k++) s += huellas[i + k] ** 2;
    s = Math.sqrt(s);
    for (let k = 0; k < dim; k++) filas[i + k] = huellas[i + k] / s;
  }
  const japonesa = indice.cartas.map((c) => c.ja !== undefined);
  crear = () => new Seguidor({ dim, huellas: filas, japonesa });
  seguidor = crear();
  enviar({ tipo: 'listo', motor, indice, version, sinLienzo: SIN_LIENZO });
}

async function detectar(imagen: ImageBitmap | ImageData): Promise<ReturnType<typeof decodificar>> {
  const [w, h] = tamanoEntrada(imagen.width, imagen.height);
  const px = pixeles(ctxDet, imagen, w, h);
  const n = w * h;
  const x = new Float32Array(n * 3);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    x[i] = px[p] / 255;
    x[n + i] = px[p + 1] / 255;
    x[2 * n + i] = px[p + 2] / 255;
  }
  const r = await detector.run({ x: new ort.Tensor('float32', x, [1, 3, h, w]) });
  const m = await valores(r.centro), e = await valores(r.esquinas);
  const ex = imagen.width / w, ey = imagen.height / h;
  const dets = decodificar(m, e, w / 8, h / 8, ex, ey);
  for (const d of dets) d.mini = miniatura({ datos: px, ancho: w, alto: h }, d.cuadro.map(([a, b]) => [a / ex, b / ey]) as Cuadro);
  return dets;
}

async function valores(t: Tensor): Promise<Float32Array> {
  const d = (await t.getData()) as Float32Array;
  return d;
}

async function leer(img: Imagen, pistas: Seguida[], t: number, tiempos: Tiempos): Promise<void> {
  const s = seguidor!;
  const k = pistas.length, px = ANCHO * ALTO;
  const a = performance.now();
  const xh = new Float32Array(k * (px / 4) * 3), xi = new Float32Array(k * px);
  // Primero se afinan las esquinas mirando cada carta de cerca.
  const tam = REF_W * REF_H * 3, xr = new Float32Array(k * tam);
  pistas.forEach((p, i) => recortarConMargen(img, p.cuadro, xr, i * tam));
  const rr = await refinador.run({ x: new ort.Tensor('float32', xr, [k, 3, REF_H, REF_W]) });
  const ajustes = await valores(rr.ajuste);
  const cuadros = pistas.map((p, i) => {
    const q = corregirCuadro(p.cuadro, ajustes, i * 8);
    return pareceCarta(q) ? q : p.cuadro;
  });
  const vueltas = pistas.map((p) => p.ev.lecturas % 3 === 2 && p.parecido < 0.75);
  cuadros.forEach((_, i) => {
    // Si no se parece a nada, se prueba también leyéndola del revés.
    const rgb = enderezar(img, vueltas[i] ? mediaVuelta(cuadros[i]) : cuadros[i]);
    mitad(rgb, xh, i * (px / 4) * 3);
    gris(rgb, xi, i * px);
  });
  const b = performance.now();
  const rh = await huella.run({ x: new ort.Tensor('float32', xh, [k, 3, ALTO / 2, ANCHO / 2]) });
  const vh = await valores(rh.huella);
  const c = performance.now();
  const ri = await idioma.run({ x: new ort.Tensor('float32', xi, [k, 1, ALTO, ANCHO]) });
  const vi = await valores(ri.idioma);
  const d = performance.now();
  const dim = vh.length / k;
  pistas.forEach((p, i) => {
    const h = vh.slice(i * dim, (i + 1) * dim);
    if (vueltas[i]) {
      if (s.mejorParecido(h) < p.parecido + 0.05) { p.ev.lecturas++; p.intentos++; p.ultimaLectura = t; return; }
      p.ev = { suma: new Float32Array(dim), idiomas: [0, 0, 0], lecturas: 0 };
    }
    s.leer(p, h, vi.subarray(i * 3, i * 3 + 3), t);
  });
  tiempos.recortar += b - a;
  tiempos.huella += c - b;
  tiempos.idioma += d - c;
  tiempos.cartas += k;
}

const soltar = (i: ImageBitmap | ImageData) => { if ('close' in i) i.close(); };

async function fotograma(imagen: ImageBitmap | ImageData, t: number): Promise<void> {
  const s = seguidor;
  if (!s) return soltar(imagen);
  const { width: ancho, height: alto } = imagen;
  const ini = performance.now();
  s.actualizar(await detectar(imagen), t);
  const tiempos: Tiempos = { detectar: performance.now() - ini, recortar: 0, huella: 0, idioma: 0, cartas: 0 };
  const lote = Math.max(1, Math.min(6, Math.floor(PRESUPUESTO_MS / msPorCarta)));
  const pistas = s.porLeer(lote, t);
  // Las posiciones salen ya; el reconocimiento llega después, sin retrasar las etiquetas.
  enviar({ tipo: 'pistas', pistas: s.visibles(), t, ancho, alto, tiempos: null, libre: false, tranquilo: false });
  if (pistas.length) {
    const a = performance.now();
    const datos = pixeles(ctx, imagen, ancho, alto);
    soltar(imagen);
    await leer({ datos, ancho, alto }, pistas, t, tiempos);
    msPorCarta = 0.7 * msPorCarta + 0.3 * ((performance.now() - a) / pistas.length);
  } else {
    soltar(imagen);
  }
  enviar({ tipo: 'pistas', pistas: s.visibles(), t, ancho, alto, tiempos, libre: true, tranquilo: !s.hayPendientes() });
}

self.onmessage = async ({ data }: MessageEvent<AlWorker>) => {
  try {
    if (data.tipo === 'iniciar') await iniciar(data.base, data.motor);
    else if (data.tipo === 'reiniciar') seguidor = crear?.();
    else await fotograma(data.imagen, data.t);
  } catch (err) {
    enviar({ tipo: 'error', mensaje: err instanceof Error ? err.message : String(err) });
  }
};
