// Sigue cada carta de un fotograma a otro y acumula lo que se sabe de ella.
// Sin dependencias del navegador, para poder probarlo en el PC.
import type { Lang } from '../lib/tcgdex';
import { anchoDe, centro } from './geometria';
import type { Deteccion } from './detector';
import type { Cuadro, Estado, Pista } from './tipos';

// Umbrales de «seguro», medidos con tools/catalogo.py contra el catálogo entero. La similitud no
// es una probabilidad: en las pruebas simuladas el 99 % de las cartas pasan de 0,84, y con estos
// umbrales una carta que no está en el catálogo se confunde con otro dibujo el 0,6 % de las veces
// (1,6 % en japonesas).
export const REGLAS = {
  /** Parecido mínimo con la carta y distancia mínima a la segunda candidata. */
  parecido: 0.82,
  margen: 0.07,
  /** Foto peor pero sin rival cercano. */
  parecidoFlojo: 0.74,
  margenAmplio: 0.13,
  /** Con parecido y margen así de claros basta un fotograma. */
  parecidoClaro: 0.87,
  margenClaro: 0.15,
  /** Confianza mínima para dar un idioma por seguro. */
  idioma: 0.95,
  /** Dos cartas del catálogo así de parecidas llevan el mismo dibujo (reimpresiones). */
  gemela: 0.91,
  /** Distancia mínima entre reimpresiones para quedarse con una. */
  margenGemela: 0.03,
  /** Cartas más estrechas que esto (px de vídeo) no se intentan leer. */
  anchoMinimo: 70,
  /** Por debajo de este parecido con su carta, una pista ya segura se pone en duda. */
  parecidoRevision: 0.7,
  /**
   * Parecido de la miniatura de un fotograma al siguiente. Medido: otra carta no pasa de 0,54;
   * la misma casi siempre supera 0,85, pero si es pequeña a veces tiembla hasta 0,5.
   */
  miniaturaOtra: 0.55,
};

export interface Catalogo {
  dim: number;
  /** Huellas normalizadas, una fila por carta. */
  huellas: Float32Array;
  /** true = carta japonesa. */
  japonesa: boolean[];
}

export interface Evidencia {
  /** Suma de huellas leídas. */
  suma: Float32Array;
  /** Suma de los valores del clasificador de idioma (ES, EN, JA). */
  idiomas: [number, number, number];
  lecturas: number;
}

export interface Seguida {
  id: number;
  cuadro: Cuadro;
  vista: number;
  nacio: number;
  veces: number;
  perdida: number;
  ev: Evidencia;
  estado: Estado;
  carta: number | null;
  idioma: Lang | null;
  candidatas: number[];
  parecido: number;
  margen: number;
  confianzaIdioma: number;
  msHastaSegura: number | null;
  ultimaLectura: number;
  fallosRevision: number;
  /** Se ha movido mucho de golpe: conviene comprobar que sigue siendo la misma. */
  revisar: boolean;
  /** Lecturas hechas desde que se vio (las lecturas acumuladas en `ev` tienen tope). */
  intentos: number;
  mini?: Float32Array;
}

/** Cuántas candidatas se guardan al buscar (tiene que caber un grupo de reimpresiones). */
const CANDIDATAS = 12;

const nueva = (dim: number): Evidencia => ({ suma: new Float32Array(dim), idiomas: [0, 0, 0], lecturas: 0 });

export class Seguidor {
  pistas: Seguida[] = [];
  private siguiente = 1;
  private readonly cat: Catalogo;
  constructor(cat: Catalogo) {
    this.cat = cat;
  }

  /** Empareja las detecciones con las cartas que ya se seguían. */
  actualizar(dets: Deteccion[], t: number): void {
    const [dx, dy] = this.desplazamiento(dets);
    const pares: [number, number, number][] = [];
    this.pistas.forEach((p, i) => {
      const [cx, cy] = centro(p.cuadro), w = anchoDe(p.cuadro);
      dets.forEach((d, j) => {
        const [x, y] = centro(d.cuadro), wd = anchoDe(d.cuadro);
        const dist = Math.hypot(x - cx - dx, y - cy - dy) / w;
        if (dist < 0.5 && wd / w > 0.6 && wd / w < 1.65) pares.push([dist, i, j]);
      });
    });
    pares.sort((a, b) => a[0] - b[0]);
    const cambiadas: Seguida[] = [];
    const usadas = new Set<number>(), casadas = new Set<number>();
    for (const [, i, j] of pares) {
      if (casadas.has(i) || usadas.has(j)) continue;
      casadas.add(i);
      usadas.add(j);
      const p = this.pistas[i];
      const [ax, ay] = centro(p.cuadro), [bx, by] = centro(dets[j].cuadro);
      // Con movimientos bruscos en una carpeta se puede saltar de una casilla a la de al lado.
      if (Math.hypot(ax - bx, ay - by) > 0.35 * anchoDe(p.cuadro)) p.revisar = true;
      const mini = dets[j].mini;
      if (mini && p.mini) {
        const c = producto(mini, p.mini, 0, mini.length);
        if (c < REGLAS.miniaturaOtra) cambiadas.push(p);
      }
      p.mini = mini;
      p.cuadro = dets[j].cuadro;
      p.vista = t;
      p.veces++;
      p.perdida = 0;
    }
    // Si cambian casi todas a la vez es que se ha pasado la página: fuera los precios viejos ya.
    // Si cambia una suelta, primero se comprueba (puede ser un reflejo o un temblor).
    if (cambiadas.length && cambiadas.length >= casadas.size / 2) for (const p of this.pistas) this.olvidar(p, t);
    else for (const p of cambiadas) p.revisar = true;
    this.pistas.forEach((p, i) => {
      if (!casadas.has(i)) p.perdida++;
    });
    this.pistas = this.pistas.filter((p) => p.perdida === 0 || t - p.vista < 600);
    dets.forEach((d, j) => {
      if (usadas.has(j)) return;
      this.pistas.push({
        id: this.siguiente++, cuadro: d.cuadro, vista: t, nacio: t, veces: 1, perdida: 0, ev: nueva(this.cat.dim),
        estado: 'buscando', carta: null, idioma: null, candidatas: [], parecido: 0, margen: 0, confianzaIdioma: 0,
        msHastaSegura: null, ultimaLectura: -Infinity, fallosRevision: 0, revisar: false, intentos: 0, mini: d.mini,
      });
    });
  }

  /** En ese sitio hay ahora otra carta: se empieza de cero y se deja de enseñar su precio. */
  private olvidar(p: Seguida, t: number): void {
    Object.assign(p, {
      ev: nueva(this.cat.dim), estado: 'buscando', carta: null, idioma: null, candidatas: [], parecido: 0, margen: 0,
      nacio: t, msHastaSegura: null, fallosRevision: 0, revisar: false, intentos: 0,
    } satisfies Partial<Seguida>);
  }

  /**
   * Movimiento general de la cámara: el desplazamiento que más pistas hace casar.
   * Ante la duda gana el más corto (en una carpeta, moverse una casilla también casa).
   */
  private desplazamiento(dets: Deteccion[]): [number, number] {
    let mejor: [number, number] = [0, 0], puntos = -1;
    const vivas = this.pistas.filter((p) => p.perdida === 0);
    if (!vivas.length || !dets.length) return mejor;
    const cd = dets.map((d) => centro(d.cuadro)), cp = vivas.map((p) => centro(p.cuadro));
    const w = anchoDe(vivas[0].cuadro);
    const probar = (dx: number, dy: number) => {
      let s = 0;
      for (const [x, y] of cp) {
        let m = Infinity;
        for (const [a, b] of cd) m = Math.min(m, Math.hypot(a - x - dx, b - y - dy));
        s += Math.max(0, 1 - m / (0.25 * w));
      }
      s = s / cp.length - (0.35 * Math.hypot(dx, dy)) / w;
      if (s > puntos) { puntos = s; mejor = [dx, dy]; }
    };
    probar(0, 0);
    for (const [x, y] of cp.slice(0, 6)) {
      for (const [a, b] of cd) if (Math.hypot(a - x, b - y) < 1.2 * w) probar(a - x, b - y);
    }
    return mejor;
  }

  /** Cartas que conviene leer en este ciclo, de más a menos urgente. */
  porLeer(maximo: number, t: number): Seguida[] {
    const urgencia = (p: Seguida): number => {
      if (p.perdida > 0 || anchoDe(p.cuadro) < REGLAS.anchoMinimo) return -1;
      if (p.revisar) return 100;
      if (p.estado === 'segura') return t - p.ultimaLectura > 2000 ? 1 : -1; // repaso: ¿sigue siendo esta? (los cambios bruscos los ve la miniatura)
      if (p.ev.lecturas < 3) return 50 - p.ev.lecturas;
      // Tras muchos intentos se insiste con menos frecuencia, para no calentar el móvil.
      if (p.intentos >= 12 && t - p.ultimaLectura < 900) return -1;
      return Math.min(40, (t - p.ultimaLectura) / 100);
    };
    return this.pistas
      .map((p) => ({ p, u: urgencia(p) }))
      .filter(({ u }) => u > 0)
      .sort((a, b) => b.u - a.u)
      .slice(0, maximo)
      .map(({ p }) => p);
  }

  /** Parecido de una huella suelta con todo el catálogo: el mejor valor. */
  mejorParecido(h: Float32Array): number {
    let m = -1;
    const { huellas, dim } = this.cat;
    for (let i = 0; i < huellas.length; i += dim) m = Math.max(m, producto(h, huellas, i, dim));
    return m;
  }

  /** Suma una lectura (huella e idioma) a una pista y decide su estado. */
  leer(p: Seguida, huella: Float32Array, idioma: ArrayLike<number>, t: number): void {
    const { huellas, dim } = this.cat;
    p.ultimaLectura = t;
    p.intentos++;
    if ((p.estado === 'segura' || p.fallosRevision > 0) && p.carta !== null) {
      // Ya decidida: solo se comprueba que siga siendo la misma carta.
      if (producto(huella, huellas, p.carta * dim, dim) >= REGLAS.parecidoRevision) {
        p.fallosRevision = 0;
        p.revisar = false;
        p.estado = 'segura';
        return;
      }
      if (++p.fallosRevision < 2) {
        // No se parece: se deja de enseñar su precio ya, y se repasan todas por si se ha pasado la página.
        p.estado = 'buscando';
        for (const x of this.pistas) if (x.ultimaLectura < t) x.revisar = true;
        p.revisar = true;
        return;
      }
    }
    if (p.fallosRevision >= 2 || (p.revisar && p.ev.lecturas > 0 && producto(huella, p.ev.suma, 0, dim) / norma(p.ev.suma) < REGLAS.parecidoRevision)) {
      // Es otra carta (se ha pasado la página o se ha movido la cámara): se empieza de cero.
      this.olvidar(p, t);
    }
    p.revisar = false;
    const ev = p.ev;
    if (ev.lecturas >= 8) {
      // Las lecturas viejas pesan cada vez menos, por si las primeras salieron borrosas.
      for (let i = 0; i < dim; i++) ev.suma[i] *= 0.8;
      for (let i = 0; i < 3; i++) ev.idiomas[i] *= 0.8;
      ev.lecturas = 7;
    }
    for (let i = 0; i < dim; i++) ev.suma[i] += huella[i];
    for (let i = 0; i < 3; i++) ev.idiomas[i] += idioma[i];
    ev.lecturas++;
    this.decidir(p, t);
  }

  private decidir(p: Seguida, t: number): void {
    const { huellas, dim, japonesa } = this.cat;
    const n = p.ev.lecturas;
    // Varias lecturas de la misma carta no son independientes: la media se refuerza solo un poco.
    const f = Math.min(1.6, 1 + 0.2 * (n - 1)) / n;
    const [es, en, ja] = softmax(p.ev.idiomas.map((v) => v * f));
    // El idioma decide en qué catálogo se busca; si no está claro, en los dos.
    const soloJa = ja > REGLAS.idioma, soloOcc = ja < 1 - REGLAS.idioma;
    const z = norma(p.ev.suma);
    const orden: { i: number; s: number }[] = [];
    for (let i = 0; i < japonesa.length; i++) {
      if ((soloJa && !japonesa[i]) || (soloOcc && japonesa[i])) continue;
      const s = producto(p.ev.suma, huellas, i * dim, dim) / z;
      if (orden.length < CANDIDATAS || s > orden[CANDIDATAS - 1].s) {
        orden.push({ i, s });
        orden.sort((a, b) => b.s - a.s);
        if (orden.length > CANDIDATAS) orden.pop();
      }
    }
    // Las reimpresiones comparten dibujo: no compiten con la primera al decidir QUÉ dibujo es.
    const fila = orden[0].i * dim, primera = huellas.subarray(fila, fila + dim);
    const gemelas = orden.filter((o, k) => k === 0 || producto(primera, huellas, o.i * dim, dim) > REGLAS.gemela);
    const rival = orden.find((o) => !gemelas.includes(o)) ?? orden[orden.length - 1];
    p.candidatas = orden.slice(0, 4).map((o) => o.i);
    p.parecido = orden[0].s;
    p.margen = p.parecido - rival.s;

    const claro = p.parecido >= REGLAS.parecidoClaro && p.margen >= REGLAS.margenClaro;
    const bien = n >= 2 && ((p.parecido >= REGLAS.parecido && p.margen >= REGLAS.margen) || (p.parecido >= REGLAS.parecidoFlojo && p.margen >= REGLAS.margenAmplio));
    if ((!claro && !bien) || (!soloJa && !soloOcc)) {
      p.confianzaIdioma = Math.max(es, en, ja);
      p.carta = null;
      p.idioma = null;
      p.estado = n >= 3 ? 'dudosa' : 'buscando';
      return;
    }
    if (gemelas.length > 1 && gemelas[0].s - gemelas[1].s < REGLAS.margenGemela) {
      // Se sabe el dibujo, pero no de qué edición: se ofrecen todas sin elegir ninguna.
      p.candidatas = gemelas.map((o) => o.i);
      p.carta = null;
      p.idioma = soloJa ? 'ja' : null;
      p.confianzaIdioma = Math.max(es, en, ja);
      p.estado = n >= 2 ? 'reimpresion' : 'buscando';
      return;
    }
    p.carta = orden[0].i;
    if (soloJa) {
      p.idioma = 'ja';
      p.confianzaIdioma = ja;
    } else {
      const c = es / (es + en);
      p.confianzaIdioma = Math.max(c, 1 - c);
      p.idioma = p.confianzaIdioma >= REGLAS.idioma ? (c > 0.5 ? 'es' : 'en') : null;
    }
    if (p.idioma) {
      p.estado = 'segura';
      p.msHastaSegura ??= t - p.nacio;
    } else {
      p.estado = n >= 2 ? 'idioma' : 'buscando';
    }
  }

  /** ¿Queda alguna carta por decidir o comprobar? Si no, el móvil puede descansar. */
  hayPendientes(): boolean {
    return this.pistas.some((p) => p.revisar || p.fallosRevision > 0 || (p.estado !== 'segura' && p.intentos < 12));
  }

  /** Lo que se enseña: cartas vistas al menos dos veces (evita parpadeos). */
  visibles(): Pista[] {
    return this.pistas
      .filter((p) => p.veces >= 2 && p.perdida <= 2)
      .map((p) => ({
        id: p.id, cuadro: p.cuadro, estado: p.estado, carta: p.carta, idioma: p.idioma, candidatas: p.candidatas,
        parecido: p.parecido, margen: p.margen, confianzaIdioma: p.confianzaIdioma, anchoPx: anchoDe(p.cuadro),
        lecturas: p.ev.lecturas, msHastaSegura: p.msHastaSegura,
      }));
  }
}

function producto(a: Float32Array, b: Float32Array, desde: number, dim: number): number {
  let s = 0;
  for (let i = 0; i < dim; i++) s += a[i] * b[desde + i];
  return s;
}

function norma(a: Float32Array): number {
  return Math.sqrt(producto(a, a, 0, a.length)) || 1e-9;
}

function softmax(v: number[]): number[] {
  const m = Math.max(...v);
  const e = v.map((x) => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}
