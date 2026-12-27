// Descarga las huellas y los modelos una vez y los guarda en el móvil (Cache Storage).
// version.json dice qué archivos tocan; cada archivo lleva su huella en el nombre,
// así que solo se baja lo que haya cambiado. Sin conexión se usa lo guardado.
import type { Indice } from './tipos';

const CACHE = 'reconocimiento';
const NOMBRES = ['cartas', 'huellas', 'detector', 'refinador', 'huella', 'idioma'] as const;
type Nombre = (typeof NOMBRES)[number];

interface Version {
  version: string;
  archivos: Record<Nombre, { archivo: string; bytes: number }>;
}

export interface Descargado {
  indice: Indice;
  huellas: Int8Array;
  modelos: Record<'detector' | 'refinador' | 'huella' | 'idioma', Uint8Array>;
  version: string;
}

async function leerVersion(base: string, cache: Cache): Promise<Version> {
  const url = `${base}version.json`;
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (r.ok) {
      const copia = r.clone();
      const v = (await r.json()) as Version;
      await cache.put(url, copia);
      return v;
    }
  } catch {
    // Sin conexión: se intenta con lo guardado.
  }
  const guardada = await cache.match(url);
  if (!guardada) throw new Error('La primera vez hace falta conexión para descargar las huellas de las cartas.');
  return guardada.json() as Promise<Version>;
}

async function bajar(url: string, cache: Cache, avance: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const guardado = await cache.match(url);
  if (guardado) {
    const b = new Uint8Array(await guardado.arrayBuffer());
    avance(b.length);
    return b;
  }
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`No se ha podido descargar ${url.split('/').pop()} (${r.status}).`);
  const trozos: Uint8Array[] = [];
  let n = 0;
  const lector = r.body.getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value);
    n += value.length;
    avance(value.length);
  }
  const b = new Uint8Array(n);
  let p = 0;
  for (const x of trozos) {
    b.set(x, p);
    p += x.length;
  }
  await cache.put(url, new Response(b, { headers: { 'Content-Type': 'application/octet-stream' } }));
  return b;
}

export async function descargarIndice(base: string, progreso: (hecho: number, total: number) => void): Promise<Descargado> {
  const cache = await caches.open(CACHE);
  const v = await leerVersion(base, cache);
  const total = NOMBRES.reduce((s, n) => s + v.archivos[n].bytes, 0);
  let hecho = 0;
  const urls = NOMBRES.map((n) => base + v.archivos[n].archivo);
  const datos = await Promise.all(
    urls.map((u) => bajar(u, cache, (n) => { hecho += n; progreso(hecho, total); })),
  );
  // Borra las versiones viejas para no ocupar espacio.
  const vigentes = new Set([...urls, `${base}version.json`]);
  for (const k of await cache.keys()) if (!vigentes.has(k.url)) await cache.delete(k);
  const [cartas, huellas, detector, refinador, huella, idioma] = datos;
  return {
    indice: JSON.parse(new TextDecoder().decode(cartas)) as Indice,
    huellas: new Int8Array(huellas.buffer),
    modelos: { detector, refinador, huella, idioma },
    version: v.version,
  };
}
