// Modo de prueba: aciertos marcados a mano y velocidad medida en el propio móvil.
import type { Lang } from '../lib/tcgdex';
import type { Pista, Tiempos } from './tipos';

export type Marca = 'bien' | 'carta-mal' | 'idioma-mal' | 'candidata' | 'sin-candidata';

export interface Nota {
  /** Carta seguida en pantalla: volver a marcarla sustituye la marca anterior. */
  pista: number;
  marca: Marca;
  estado: Pista['estado'];
  carta: string;
  idioma: Lang | null;
  /** Idioma o carta correctos, si se indicaron. */
  real?: string;
  parecido: number;
  margen: number;
  confianzaIdioma: number;
  anchoPx: number;
  ms: number | null;
}

export class Medidas {
  notas: Nota[] = [];
  private inicio = performance.now();
  private ciclos: number[] = [];
  private detectar: number[] = [];
  /** Primeras medidas de la sesión, para ver si el móvil se va frenando. */
  private detectarInicio: number[] = [];
  private porCarta: number[] = [];
  private pantalla: number[] = [];
  private seguras = new Map<number, number>();
  private maximo = 0;
  private paginas: number[] = [];
  private paginaDesde: number | null = null;
  private paginaMedida = false;

  ciclo(ms: number, t: Tiempos): void {
    guardar(this.ciclos, ms);
    guardar(this.detectar, t.detectar);
    if (this.detectarInicio.length < 100) this.detectarInicio.push(t.detectar);
    if (t.cartas) guardar(this.porCarta, (t.recortar + t.huella + t.idioma) / t.cartas);
  }

  /** Marca de una carta que está en pantalla, si ya se ha marcado. */
  notaDe(p: Pista, carta: string): Nota | undefined {
    return this.notas.find((n) => n.pista === p.id && n.carta === carta);
  }

  anotar(n: Nota): void {
    this.notas = this.notas.filter((x) => x.pista !== n.pista || x.carta !== n.carta);
    this.notas.push(n);
  }

  imagen(ms: number): void {
    guardar(this.pantalla, ms);
  }

  pistas(p: Pista[], ahora: number): void {
    this.maximo = Math.max(this.maximo, p.length);
    for (const x of p) if (x.msHastaSegura !== null && !this.seguras.has(x.id)) this.seguras.set(x.id, x.msHastaSegura);
    // Página de 9 o más: desde que se ven hasta que todas tienen resultado seguro.
    if (p.length < 9) {
      if (p.length < 5) { this.paginaDesde = null; this.paginaMedida = false; }
      return;
    }
    this.paginaDesde ??= ahora;
    if (!this.paginaMedida && p.every((x) => x.estado === 'segura')) {
      this.paginas.push(ahora - this.paginaDesde);
      this.paginaMedida = true;
    }
  }

  resumen() {
    const seguras = this.notas.filter((n) => n.estado === 'segura');
    const conCarta = this.notas.filter((n) => n.estado === 'segura' || n.estado === 'idioma');
    const dudosas = this.notas.filter((n) => n.estado === 'dudosa' || n.estado === 'buscando');
    return {
      porSegundo: 1000 / mediana(this.ciclos),
      fps: 1000 / mediana(this.pantalla),
      detectar: mediana(this.detectar),
      detectarInicio: mediana(this.detectarInicio),
      porCarta: mediana(this.porCarta),
      primera: mediana([...this.seguras.values()]),
      pagina: mediana(this.paginas),
      maximo: this.maximo,
      minutos: (performance.now() - this.inicio) / 60000,
      carta: razon(conCarta.filter((n) => n.marca !== 'carta-mal').length, conCarta.length),
      idioma: razon(seguras.filter((n) => n.marca !== 'idioma-mal' && n.marca !== 'carta-mal').length, seguras.filter((n) => n.marca !== 'carta-mal').length),
      dudas: razon(dudosas.filter((n) => n.marca === 'candidata').length, dudosas.length),
    };
  }

  informe(extra: string): string {
    const r = this.resumen();
    const f = (n: number, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : '—');
    return [
      `PokéTasador en vivo · ${extra}`,
      `iPhone/navegador: ${navigator.userAgent}`,
      `Análisis: ${f(r.porSegundo, 1)}/s · pantalla ${f(r.fps)} fps · detectar ${f(r.detectar)} ms (al empezar ${f(r.detectarInicio)}) · leer ${f(r.porCarta)} ms/carta`,
      `Hasta quedar segura (mediana): ${f(r.primera)} ms · página de 9+ entera: ${f(r.pagina)} ms`,
      `Máximo de cartas a la vez: ${r.maximo} · ${f(r.minutos, 1)} min de uso`,
      `Cartas marcadas: ${this.notas.length} · Carta correcta: ${r.carta} · Idioma correcto: ${r.idioma} · Correcta entre las 4 de «?»: ${r.dudas}`,
      ...this.notas.map((n) => [n.marca, n.estado, n.carta, n.idioma ?? '-', n.real ?? '', `s=${n.parecido.toFixed(2)}`, `m=${n.margen.toFixed(2)}`, `i=${n.confianzaIdioma.toFixed(3)}`, `${Math.round(n.anchoPx)}px`, `${n.ms === null ? '-' : Math.round(n.ms)}ms`].join(' ')),
    ].join('\n');
  }
}

function guardar(l: number[], v: number): void {
  l.push(v);
  if (l.length > 240) l.shift();
}

function mediana(l: number[]): number {
  if (!l.length) return NaN;
  const o = [...l].sort((a, b) => a - b);
  return o[o.length >> 1];
}

function razon(a: number, b: number): string {
  return b ? `${a}/${b} (${((100 * a) / b).toFixed(1)} %)` : 'sin marcar';
}
