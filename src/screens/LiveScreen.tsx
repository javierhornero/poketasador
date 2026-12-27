import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import CardImage from '../components/CardImage';
import { GOOD_CARD_DEFAULT } from '../components/LiveSection';
import { getSetting, setSetting, type StoredPrice } from '../lib/db';
import { formatEuro } from '../lib/format';
import { cargarPrecios, precio, precioGuardado, reverseDistinta } from '../lib/prices';
import type { Lang } from '../lib/tcgdex';
import { expansionDe, FichaViva, idiomaFicha, nombreDe, Panel, urlImagen } from '../vivo/FichaViva';
import { anchoDe, centro } from '../vivo/geometria';
import { Medidas, type Marca } from '../vivo/medidas';
import type { AlWorker, Cuadro, DelWorker, Indice, Motor, Pista } from '../vivo/tipos';
import { useCamara } from '../vivo/useCamara';

/** Posición suavizada de una carta, en píxeles del vídeo. */
interface Movil {
  ahora: Cuadro;
  meta: Cuadro;
  /** Velocidad en px/ms, para que la etiqueta no vaya por detrás de la carta. */
  vx: number;
  vy: number;
  t: number;
}

/** Lo que el usuario ha corregido a mano en una carta que está en pantalla. */
interface Correccion {
  carta?: number;
  idioma?: Lang;
  lecturas: number;
}

type Carga = { fase: 'cargando'; hecho: number; total: number } | { fase: 'lista'; motor: Motor } | { fase: 'error'; mensaje: string };

// En vivo: la cámara a pantalla completa y el precio encima de todas las cartas.
// No se hace ninguna foto: cada fotograma se analiza en el móvil y se descarta.
export default function LiveScreen() {
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker>(undefined);
  const libre = useRef(false);
  const tamano = useRef<[number, number]>([1080, 1920]);
  const moviles = useRef(new Map<number, Movil>());
  const etiquetas = useRef(new Map<number, HTMLButtonElement>());
  const bordes = useRef(new Map<number, SVGPolygonElement>());
  const medidas = useRef(new Medidas());
  const enviado = useRef(0);
  /** No mandar otro fotograma antes de este momento. */
  const siguiente = useRef(0);
  const firma = useRef('');
  const ultimas = useRef<Pista[]>([]);
  const sinLienzo = useRef<HTMLCanvasElement>(undefined);

  const [intento, setIntento] = useState(0);
  const camara = useCamara(video, intento);
  const [carga, setCarga] = useState<Carga>({ fase: 'cargando', hecho: 0, total: 0 });
  const [indice, setIndice] = useState<Indice>();
  const [pistas, setPistas] = useState<Pista[]>([]);
  const [correcciones, setCorrecciones] = useState<Record<number, Correccion>>({});
  const [, repintar] = useState(0);
  const [umbral, setUmbral] = useState(GOOD_CARD_DEFAULT);
  const [prueba, setPrueba] = useState(false);
  const [motor, setMotor] = useState<Motor>();
  /** Copia de la carta tocada: el panel no cambia aunque la cámara se mueva. */
  const [abierta, setAbierta] = useState<{ pista: Pista; carta: number | null; idioma: Lang | null }>();
  const [panelPrueba, setPanelPrueba] = useState(false);
  const [aviso, setAviso] = useState('');
  useEffect(() => {
    if (!aviso) return;
    const id = setTimeout(() => setAviso(''), 1800);
    return () => clearTimeout(id);
  }, [aviso]);

  useEffect(() => {
    getSetting('goodCardFrom').then((v) => v !== undefined && setUmbral(v));
    getSetting('liveTest').then((v) => setPrueba(v ?? false));
    getSetting('liveEngine').then((v) => setMotor(v ?? 'wasm'));
    cargarPrecios().then(() => repintar((n) => n + 1));
  }, []);

  // ---------- Worker ----------
  useEffect(() => {
    if (!motor) return;
    const w = new Worker(new URL('../vivo/motor.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    libre.current = false;
    medidas.current = new Medidas();
    setCarga({ fase: 'cargando', hecho: 0, total: 0 });
    w.onmessage = ({ data }: MessageEvent<DelWorker>) => {
      if (data.tipo === 'progreso') setCarga({ fase: 'cargando', hecho: data.hecho, total: data.total });
      else if (data.tipo === 'listo') {
        setIndice(data.indice);
        sinLienzo.current = data.sinLienzo ? document.createElement('canvas') : undefined;
        setCarga({ fase: 'lista', motor: data.motor });
        libre.current = true;
      } else if (data.tipo === 'error') setCarga({ fase: 'error', mensaje: data.mensaje });
      else {
        tamano.current = [data.ancho, data.alto];
        mover(moviles.current, data.pistas, data.t);
        ultimas.current = data.pistas;
        // Solo se repinta si cambia lo que se enseña: mover las etiquetas no pasa por React.
        const f = data.pistas.map((p) => `${p.id}${p.estado}${p.carta}${p.idioma}${p.lecturas}${visible(p, tamano.current, caja.current)}`).join();
        if (f !== firma.current) {
          firma.current = f;
          setPistas(data.pistas);
        }
        medidas.current.pistas(data.pistas, performance.now());
        if (data.libre) {
          libre.current = true;
          // Con todo reconocido basta mirar unas 5 veces por segundo: gasta menos y no se calienta.
          siguiente.current = data.tranquilo ? enviado.current + 200 : 0;
          if (data.tiempos) medidas.current.ciclo(performance.now() - enviado.current, data.tiempos);
        }
      }
    };
    w.onerror = (e) => setCarga({ fase: 'error', mensaje: e.message || 'El reconocimiento no ha podido arrancar.' });
    const base = new URL(`${import.meta.env.BASE_URL}reconocimiento/`, window.location.href).href;
    w.postMessage({ tipo: 'iniciar', base, motor } satisfies AlWorker);
    return () => w.terminate();
  }, [motor]);

  // ---------- Bucle de la cámara: manda fotogramas y mueve las etiquetas ----------
  useEffect(() => {
    let id = 0, antes = 0, vivo = true;
    const paso = (ahora: number) => {
      if (!vivo) return;
      id = requestAnimationFrame(paso);
      if (antes) medidas.current.imagen(ahora - antes);
      antes = ahora;
      const v = video.current, c = caja.current;
      if (!v || !c) return;
      if (libre.current && ahora >= siguiente.current && v.readyState >= 2 && v.videoWidth && !document.hidden) {
        libre.current = false;
        const t = performance.now();
        enviado.current = t;
        if (sinLienzo.current) {
          // Safari antiguo: el worker no puede leer imágenes, se le pasan los píxeles.
          const k = (sinLienzo.current.width = v.videoWidth, sinLienzo.current.height = v.videoHeight, sinLienzo.current.getContext('2d', { willReadFrequently: true })!);
          k.drawImage(v, 0, 0);
          const pixeles = k.getImageData(0, 0, v.videoWidth, v.videoHeight);
          worker.current?.postMessage({ tipo: 'fotograma', imagen: pixeles, t } satisfies AlWorker, [pixeles.data.buffer]);
        } else createImageBitmap(v).then(
          (imagen) => (vivo ? worker.current?.postMessage({ tipo: 'fotograma', imagen, t } satisfies AlWorker, [imagen]) : imagen.close()),
          () => { libre.current = true; },
        );
      }
      const [an, al] = tamano.current, W = c.clientWidth, H = c.clientHeight;
      const z = Math.max(W / an, H / al), ox = (W - an * z) / 2, oy = (H - al * z) / 2; // object-fit: cover
      for (const [k, m] of moviles.current) {
        const dt = Math.min(160, performance.now() - m.t);
        for (let i = 0; i < 4; i++) {
          m.ahora[i][0] += (m.meta[i][0] + m.vx * dt - m.ahora[i][0]) * 0.4;
          m.ahora[i][1] += (m.meta[i][1] + m.vy * dt - m.ahora[i][1]) * 0.4;
        }
        const [x, y] = centro(m.ahora);
        const e = etiquetas.current.get(k);
        if (e) {
          // Las destacadas no se salen de la pantalla aunque la carta esté en el borde.
          const m2 = /good|maybe/.test(e.className) ? e.offsetWidth / 2 + 6 : 0;
          const ex = m2 && x * z + ox > 0 && x * z + ox < W ? Math.max(m2, Math.min(W - m2, x * z + ox)) : x * z + ox;
          e.style.transform = `translate(${ex}px, ${y * z + oy}px) translate(-50%, -50%)`;
          const f = `${Math.round(Math.max(11, Math.min(22, anchoDe(m.ahora) * z * 0.15)) * 2) / 2}px`;
          if (e.style.getPropertyValue('--f') !== f) e.style.setProperty('--f', f);
        }
        bordes.current.get(k)?.setAttribute('points', m.ahora.map(([a, b]) => `${a * z + ox},${b * z + oy}`).join(' '));
      }
    };
    id = requestAnimationFrame(paso);
    return () => { vivo = false; cancelAnimationFrame(id); };
  }, []);

  // La pantalla no se apaga mientras se escanea.
  useEffect(() => {
    let bloqueo: WakeLockSentinel | undefined, fuera = false;
    const pedir = () => {
      if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((b) => { if (fuera) b.release(); else bloqueo = b; }).catch(() => {});
    };
    pedir();
    document.addEventListener('visibilitychange', pedir);
    return () => { fuera = true; document.removeEventListener('visibilitychange', pedir); bloqueo?.release().catch(() => {}); };
  }, []);

  /** Carta e idioma que se enseñan: lo detectado, o lo corregido a mano. */
  const resolver = useCallback((p: Pista): { carta: number | null; idioma: Lang | null } => {
    const c = correcciones[p.id];
    // Si la pista ha empezado de cero (otra carta en su sitio), la corrección ya no vale.
    const vale = c && p.lecturas >= c.lecturas;
    // «buscando» = se está comprobando si sigue siendo la misma: mientras, no se enseña precio.
    if (p.estado === 'buscando' && !vale) return { carta: null, idioma: null };
    return { carta: (vale ? c.carta : undefined) ?? p.carta, idioma: (vale ? c.idioma : undefined) ?? p.idioma };
  }, [correcciones]);

  // ---------- Precios de lo que se ve (en segundo plano) ----------
  const claves = !indice ? '' : [...new Set(pistas.flatMap((p) => {
    const r = resolver(p);
    return posibles(p, r).map((i) => `${idiomaFicha(indice.cartas[i], r.idioma)}|${i}`);
  }))].sort().join(',');
  useEffect(() => {
    if (!indice || !claves) return;
    let vivo = true;
    const consultar = () => {
      for (const k of claves.split(',')) {
        const [idioma, n] = k.split('|') as [Lang, string];
        precio(indice.cartas[Number(n)].id, idioma).then(() => { if (vivo) repintar((x) => x + 1); });
      }
    };
    consultar();
    const id = setInterval(consultar, 21_000); // reintenta las que hayan fallado
    return () => { vivo = false; clearInterval(id); };
  }, [indice, claves]);

  const enPantalla = pistas.filter((p) => visible(p, tamano.current, caja.current));
  const chollos = enPantalla.filter((p) => /good|maybe/.test(etiqueta(p, resolver(p), indice, umbral).clase)).length;

  /** Un toque sube el precio mínimo; al llegar al último vuelve al primero. */
  function cambiarMinimo() {
    const v = MINIMOS.find((m) => m > umbral) ?? MINIMOS[0];
    setUmbral(v);
    setSetting('goodCardFrom', v);
  }

  function corregir(cambio: { carta?: number; idioma?: Lang }) {
    if (!abierta) return;
    const { pista } = abierta;
    setCorrecciones((c) => ({ ...c, [pista.id]: { ...c[pista.id], ...cambio, lecturas: pista.lecturas } }));
    setAbierta({ ...abierta, ...cambio });
  }

  function marcar(marca: Marca, real?: string) {
    if (!abierta || !indice) return;
    const p = abierta.pista;
    medidas.current.anotar({
      pista: p.id, marca, real, estado: p.estado, carta: claveNota(p, indice),
      idioma: p.idioma, parecido: p.parecido, margen: p.margen, confianzaIdioma: p.confianzaIdioma, anchoPx: p.anchoPx, ms: p.msHastaSegura,
    });
    setAbierta(undefined);
    setAviso(`Anotada. Llevas ${medidas.current.notas.length} ${medidas.current.notas.length === 1 ? 'carta' : 'cartas'}`);
  }

  const cartaAbierta = abierta && indice && abierta.carta !== null ? indice.cartas[abierta.carta] : undefined;

  return (
    <main className="live">
      <div className="live-view" ref={caja}>
        <video ref={video} playsInline muted autoPlay />
        <svg className="live-borders" aria-hidden="true">
          {enPantalla.map((p) => {
            const e = etiqueta(p, resolver(p), indice, umbral);
            return <polygon key={p.id} className={e.clase} ref={(n) => { if (n) bordes.current.set(p.id, n); else bordes.current.delete(p.id); }} />;
          })}
        </svg>
        {enPantalla.map((p) => {
          const r = resolver(p);
          const e = etiqueta(p, r, indice, umbral);
          return (
            <button
              key={p.id}
              type="button"
              className={`live-label ${e.clase}`}
              data-carta={r.carta !== null ? indice?.cartas[r.carta].id : undefined}
              data-idioma={r.idioma ?? undefined}
              data-estado={p.estado}
              data-posibles={indice && posibles(p, r).map((i) => indice.cartas[i].id).join(' ')}
              ref={(n) => { if (n) etiquetas.current.set(p.id, n); else etiquetas.current.delete(p.id); }}
              onClick={() => { setPanelPrueba(false); setAbierta({ pista: ultimas.current.find((x) => x.id === p.id) ?? p, ...r }); }}
            >
              {prueba && indice && <Marcada marca={medidas.current.notaDe(p, claveNota(p, indice))?.marca} />}
              {e.texto}
              {e.reverse && <small>Reverse {e.reverse}</small>}
            </button>
          );
        })}
      </div>

      <header className="live-top">
        <button type="button" className="live-chip" onClick={() => navigate('/')} aria-label="Volver">‹ Volver</button>
        <span className="live-chip">{enPantalla.length} {enPantalla.length === 1 ? 'carta' : 'cartas'}{chollos > 0 && <b>&nbsp;· {chollos} {chollos === 1 ? 'buena' : 'buenas'}</b>}</span>
        <button type="button" className={`live-chip ${prueba ? 'active' : ''}`} onClick={() => { setAbierta(undefined); setPanelPrueba((x) => !x); }}>Prueba</button>
      </header>

      {carga.fase === 'lista' && !abierta && !panelPrueba && (
        <button type="button" className="live-min" onClick={cambiarMinimo} aria-label={`Destacar cartas desde ${umbral} euros. Tocar para cambiar`}>
          Desde <strong>{umbral} €</strong>
        </button>
      )}

      {(camara === 'denegada' || camara === 'no-disponible') && (
        <div className="live-message">
          <h2>{camara === 'denegada' ? 'Falta el permiso de la cámara' : 'No se puede abrir la cámara'}</h2>
          {camara === 'denegada' ? (
            <>
              <p>En el iPhone: Ajustes → Apps → Safari → Cámara → «Permitir» (o «Preguntar»).</p>
              <p>Después cierra PokéTasador del todo, ábrela otra vez y acepta el permiso.</p>
            </>
          ) : (
            <p>Cierra otras apps que usen la cámara y vuelve a intentarlo.</p>
          )}
          <button type="button" className="primary-button" onClick={() => setIntento((n) => n + 1)}>Reintentar</button>
        </div>
      )}
      {camara !== 'denegada' && camara !== 'no-disponible' && carga.fase === 'cargando' && (
        <p className="live-status" role="status">
          {carga.total && carga.hecho < carga.total ? `Descargando huellas (solo la primera vez): ${Math.round((100 * carga.hecho) / carga.total)} %` : 'Preparando el reconocimiento…'}
        </p>
      )}
      {carga.fase === 'error' && (
        <div className="live-message">
          <h2>El reconocimiento no funciona</h2>
          <p>{carga.mensaje}</p>
          <button type="button" className="primary-button" onClick={() => window.location.reload()}>Reintentar</button>
        </div>
      )}
      {carga.fase === 'lista' && camara === 'lista' && enPantalla.length === 0 && !aviso && !abierta && !panelPrueba && (
        <p className="live-status">Apunta a tus cartas</p>
      )}

      {aviso && !abierta && !panelPrueba && <p className="live-status" role="status">{aviso}</p>}

      {abierta && indice && (
        <Panel titulo={cartaAbierta ? 'Ficha' : abierta.pista.estado === 'reimpresion' ? 'Mismo dibujo, varias ediciones' : '¿Cuál es?'} onCerrar={() => setAbierta(undefined)}>
          {prueba && <Marcar key={abierta.pista.id} indice={indice} pista={abierta.pista} previa={medidas.current.notaDe(abierta.pista, claveNota(abierta.pista, indice))?.marca} onMarcar={marcar} />}
          {cartaAbierta ? (
            <FichaViva indice={indice} carta={cartaAbierta} idioma={abierta.idioma} onIdioma={(idioma) => corregir({ idioma })} />
          ) : (
            <Candidatas indice={indice} ids={abierta.pista.candidatas} gemelas={abierta.pista.estado === 'reimpresion'} onElegir={(carta) => corregir({ carta, idioma: indice.cartas[carta].ja !== undefined ? 'ja' : undefined })} />
          )}
        </Panel>
      )}
      {panelPrueba && motor && (
        <PanelPrueba
          medidas={medidas.current}
          activo={prueba}
          motor={motor}
          real={carga.fase === 'lista' ? carga.motor : undefined}
          onActivo={(v) => { setPrueba(v); setSetting('liveTest', v); }}
          onMotor={(m) => { setMotor(m); setSetting('liveEngine', m); }}
          onCerrar={() => setPanelPrueba(false)}
        />
      )}
    </main>
  );
}

// ---------- Piezas ----------

function Candidatas({ indice, ids, gemelas, onElegir }: { indice: Indice; ids: number[]; gemelas: boolean; onElegir: (carta: number) => void }) {
  if (!ids.length) return <p className="muted">Todavía no se ha podido leer. Acércate un poco o evita los reflejos.</p>;
  return (
    <>
      <p className="muted">{gemelas ? 'Mira el número impreso abajo en tu carta y toca la que coincida.' : 'Toca la tuya. Si no está, acércate un poco o evita los reflejos.'}</p>
      <ul className="candidate-grid">
        {ids.map((i) => {
          const c = indice.cartas[i];
          return (
            <li key={i}>
              <button type="button" className="candidate" onClick={() => onElegir(i)}>
                <CardImage image={urlImagen(c)} quality="low" name={nombreDe(c)} number={c.num} />
                <strong>{nombreDe(c)}</strong>
                <span className="muted">{expansionDe(indice, c)} · {c.num}</span>
                <PrecioCandidata id={c.id} idioma={idiomaFicha(c)} />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function PrecioCandidata({ id, idioma }: { id: string; idioma: Lang }) {
  const [p, setP] = useState<StoredPrice | null | undefined>(() => precioGuardado(id, idioma));
  useEffect(() => {
    let vivo = true;
    precio(id, idioma).then((v) => { if (vivo) setP(v); });
    return () => { vivo = false; };
  }, [id, idioma]);
  return <span>{p === undefined ? '…' : p?.main ?? p?.reverse ? `${p.allLanguages ? '≈ ' : ''}${formatEuro(p.main ?? p.reverse)}` : 'Sin precio'}</span>;
}

const IDIOMAS: Record<Lang, string> = { es: 'Español', en: 'Inglés', ja: 'Japonés' };

/** Anota si la app ha acertado. Una marca por carta: repetirla sustituye la anterior. */
function Marcar({ indice, pista, previa, onMarcar }: { indice: Indice; pista: Pista; previa?: Marca; onMarcar: (m: Marca, real?: string) => void }) {
  const [paso, setPaso] = useState<'inicio' | 'carta' | 'idioma'>('inicio');
  const c = pista.carta !== null ? indice.cartas[pista.carta] : undefined;
  const otras = pista.candidatas.filter((i) => i !== pista.carta);

  if (!c) {
    return (
      <section className="live-mark">
        <strong>Prueba: ¿tu carta es una de estas?</strong>
        <div>
          <button type="button" className="ok" onClick={() => onMarcar('candidata')}>Sí, está</button>
          <button type="button" className="bad" onClick={() => onMarcar('sin-candidata')}>No está</button>
        </div>
      </section>
    );
  }
  if (paso === 'idioma') {
    return (
      <section className="live-mark">
        <strong>¿En qué idioma está tu carta?</strong>
        <div>
          {(['es', 'en', 'ja'] as const).filter((l) => l !== pista.idioma).map((l) => (
            <button key={l} type="button" className="bad" onClick={() => onMarcar('idioma-mal', l)}>{IDIOMAS[l]}</button>
          ))}
        </div>
      </section>
    );
  }
  if (paso === 'carta') {
    return (
      <section className="live-mark">
        <strong>¿Cuál es tu carta?</strong>
        {otras.map((i) => (
          <button key={i} type="button" className="bad" onClick={() => onMarcar('carta-mal', indice.cartas[i].id)}>
            {nombreDe(indice.cartas[i])} · {indice.cartas[i].num}
          </button>
        ))}
        <button type="button" className="bad" onClick={() => onMarcar('carta-mal', 'otra')}>Otra distinta</button>
      </section>
    );
  }
  return (
    <section className="live-mark">
      <strong>Prueba: ¿es tu carta?</strong>
      <p>{nombreDe(c, pista.idioma)} · {c.num}{pista.idioma && ` · ${IDIOMAS[pista.idioma]}`}</p>
      <div>
        <button type="button" className="ok" onClick={() => onMarcar('bien')}>{pista.idioma ? 'Todo bien' : 'Sí, es esta'}</button>
        <button type="button" className="bad" onClick={() => setPaso('carta')}>Es otra carta</button>
        {pista.idioma && <button type="button" className="bad" onClick={() => setPaso('idioma')}>Otro idioma</button>}
      </div>
      <small className="muted">{previa ? 'Ya la habías marcado: si pulsas otra vez, se cambia.' : 'El precio no cuenta: aquí solo se mira la carta y el idioma.'}</small>
    </section>
  );
}

function PanelPrueba({ medidas, activo, motor, real, onActivo, onMotor, onCerrar }: {
  medidas: Medidas; activo: boolean; motor: Motor; real?: Motor;
  onActivo: (v: boolean) => void; onMotor: (m: Motor) => void; onCerrar: () => void;
}) {
  const [, tic] = useState(0);
  const [copiado, setCopiado] = useState('');
  useEffect(() => {
    const id = setInterval(() => tic((n) => n + 1), 500);
    return () => clearInterval(id);
  }, []);
  const r = medidas.resumen();
  const n = (v: number, d = 0, u = '') => (Number.isFinite(v) ? `${v.toFixed(d).replace('.', ',')}${u}` : '—');
  const filas: [string, string][] = [
    ['Cartas marcadas', String(medidas.notas.length)],
    ['Cartas acertadas', r.carta],
    ['Idiomas acertados', r.idioma],
    ['En «?», la correcta entre las 4', r.dudas],
    ['Hasta dar el resultado', n(r.primera / 1000, 1, ' s')],
    ['Página de 9 o más, entera', n(r.pagina / 1000, 1, ' s')],
    ['Análisis por segundo', n(r.porSegundo, 1)],
    ['Buscar cartas / leer cada una', `${n(r.detectar)} / ${n(r.porCarta)} ms`],
    ['Buscar cartas, al empezar', n(r.detectarInicio, 0, ' ms')],
    ['Fluidez de la pantalla', n(r.fps, 0, ' fps')],
    ['Máximo a la vez / tiempo de uso', `${r.maximo} / ${n(r.minutos, 1)} min`],
  ];
  async function copiar() {
    try {
      await navigator.clipboard.writeText(medidas.informe(`motor ${real ?? motor}`));
      setCopiado('Copiado');
    } catch {
      setCopiado('No se ha podido copiar');
    }
  }
  return (
    <Panel titulo="Modo de prueba" onCerrar={onCerrar}>
      <label className="switch-field">
        <input type="checkbox" checked={activo} onChange={(e) => onActivo(e.target.checked)} />
        Marcar aciertos al tocar una etiqueta
      </label>
      <dl className="live-stats">
        {filas.map(([a, b]) => (<div key={a}><dt>{a}</dt><dd>{b}</dd></div>))}
      </dl>
      <div className="segmented" role="radiogroup" aria-label="Motor">
        {(['wasm', 'webgpu'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === motor} className={m === motor ? 'active' : ''} onClick={() => onMotor(m)}>
            {m === 'wasm' ? 'WASM' : 'WebGPU'}
          </button>
        ))}
      </div>
      <small className="muted">Al cambiar de motor se reinician las medidas. {real && real !== motor && 'Este móvil no admite WebGPU: se usa WASM.'}</small>
      <button type="button" className="primary-button" onClick={copiar}>{copiado || 'Copiar informe'}</button>
    </Panel>
  );
}

// ---------- Ayudas ----------

/** Con qué nombre se apunta una carta en el informe de prueba. */
function claveNota(p: Pista, indice: Indice): string {
  return p.carta !== null ? indice.cartas[p.carta].id : `?${p.candidatas.map((i) => indice.cartas[i].id).join('/')}`;
}

function Marcada({ marca }: { marca?: Marca }) {
  if (!marca) return null;
  return <span aria-label="Ya marcada">{marca === 'bien' || marca === 'candidata' ? '✓ ' : '✗ '}</span>;
}

/** Precios mínimos que se recorren tocando el botón de abajo. */
const MINIMOS = [5, 10, 20, 50, 100];

/** Cartas que puede ser: una si está decidida, o todas las del mismo dibujo. */
function posibles(p: Pista, r: { carta: number | null }): number[] {
  if (r.carta !== null) return [r.carta];
  return p.estado === 'reimpresion' ? p.candidatas : [];
}

/**
 * Qué se escribe encima de una carta. En verde («good») solo si carta y precio están claros;
 * «maybe» = puede valer la pena, pero hay que mirarla; «cheap» = por debajo del mínimo.
 */
function etiqueta(p: Pista, r: { carta: number | null; idioma: Lang | null }, indice: Indice | undefined, umbral: number): { texto: string; reverse?: string; clase: string } {
  if (!indice) return { texto: '…', clase: 'wait' };
  const ids = posibles(p, r);
  if (!ids.length) return p.estado === 'buscando' ? { texto: '…', clase: 'wait' } : { texto: '?', clase: 'doubt' };
  const L = r.idioma?.toUpperCase() ?? 'ES/EN';
  const precios = ids.map((i) => precioGuardado(indice.cartas[i].id, idiomaFicha(indice.cartas[i], r.idioma)));
  if (precios.some((v) => !v)) return { texto: `${L} …`, clase: 'price' };
  const vistos = precios.filter((v) => v !== undefined);
  const bases = vistos.map((v) => v.main ?? v.reverse).filter((v) => v !== null);
  if (!bases.length) return { texto: `${L} sin precio`, clase: 'cheap' };
  const min = Math.min(...bases), max = Math.max(...bases);
  // ≈ : precio de todos los idiomas juntos, no el de este idioma (provisional, fase 1).
  const aprox = vistos.some((v) => v.allLanguages) ? '≈ ' : '';
  if (ids.length > 1) {
    // Mismo dibujo en varias ediciones: el precio depende de cuál sea, así que se da el rango.
    const falta = bases.length < ids.length; // alguna sin precio: podría valer más
    const texto = max - min < 0.5 ? `${L} ${aprox}${formatEuro(max)}` : `${L} ${aprox}${formatEuro(min)} – ${formatEuro(max)}`;
    return { texto: falta ? `${texto} ?` : texto, clase: max >= umbral ? 'maybe' : falta ? 'doubt' : 'cheap' };
  }
  const v = vistos[0];
  const reverse = reverseDistinta(v) ? formatEuro(v.reverse) : undefined;
  const clase = max >= umbral ? (r.idioma ? 'good' : 'maybe') : (v.reverse ?? 0) >= umbral ? 'maybe' : 'cheap';
  return { texto: `${L} ${aprox}${formatEuro(max)}`, reverse, clase };
}

function visible(p: Pista, [an, al]: [number, number], c: HTMLDivElement | null): boolean {
  if (!c) return false;
  const W = c.clientWidth, H = c.clientHeight, z = Math.max(W / an, H / al);
  const [x, y] = centro(p.cuadro);
  const X = x * z + (W - an * z) / 2, Y = y * z + (H - al * z) / 2;
  return X > 0 && Y > 0 && X < W && Y < H;
}

/** Lleva cada etiqueta hacia la última posición detectada. */
function mover(m: Map<number, Movil>, pistas: Pista[], t: number): void {
  const vivas = new Set(pistas.map((p) => p.id));
  for (const k of m.keys()) if (!vivas.has(k)) m.delete(k);
  for (const p of pistas) {
    const q = p.cuadro.map((x) => [...x]) as Cuadro;
    const a = m.get(p.id);
    if (!a) {
      m.set(p.id, { ahora: q.map((x) => [...x]) as Cuadro, meta: q, vx: 0, vy: 0, t });
      continue;
    }
    if (t > a.t) {
      const [x0, y0] = centro(a.meta), [x1, y1] = centro(q), dt = t - a.t;
      const quieta = Math.hypot(x1 - x0, y1 - y0) < 0.03 * anchoDe(q);
      a.vx = quieta ? 0 : (0.7 * (x1 - x0)) / dt;
      a.vy = quieta ? 0 : (0.7 * (y1 - y0)) / dt;
      a.meta = q;
      a.t = t;
    }
  }
}
