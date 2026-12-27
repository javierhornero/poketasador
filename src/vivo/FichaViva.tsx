// Ficha que se abre al tocar una etiqueta, encima del vídeo (la cámara sigue).
import { useEffect, useState, type ReactNode } from 'react';
import CardImage from '../components/CardImage';
import LinkButtons from '../components/LinkButtons';
import { useCard } from '../components/useCard';
import { useEbayDomain } from '../components/useEbayDomain';
import type { StoredPrice } from '../lib/db';
import { formatDate, formatEuro } from '../lib/format';
import { precio } from '../lib/prices';
import { LANGS, type Lang } from '../lib/tcgdex';
import type { CartaIndice, Indice } from './tipos';

/**
 * Idioma con el que TCGdex conoce la carta. Hay cartas españolas que solo tiene en inglés:
 * comparten producto (y precio) en Cardmarket, así que se consulta la ficha inglesa.
 */
export function idiomaFicha(c: CartaIndice, idioma?: Lang | null): Lang {
  if (c.ja !== undefined) return 'ja';
  if (idioma && c[idioma] !== undefined) return idioma;
  return c.es !== undefined ? 'es' : 'en';
}

export function urlImagen(c: CartaIndice, idioma?: Lang | null): string | undefined {
  return c.img && `https://assets.tcgdex.net/${c.imgL ?? idiomaFicha(c, idioma)}/${c.img}`;
}

export function nombreDe(c: CartaIndice, idioma?: Lang | null): string {
  return (idioma && c[idioma]) || c.es || c.en || c.ja || c.id;
}

export function expansionDe(ind: Indice, c: CartaIndice, idioma?: Lang | null): string {
  const s = ind.sets[c.set] ?? {};
  return (idioma && s[idioma]) || s.es || s.en || s.ja || c.set;
}

export function Panel({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  return (
    <div className="live-sheet" role="dialog" aria-label={titulo}>
      <header>
        <h2>{titulo}</h2>
        <button type="button" className="secondary-button" onClick={onCerrar}>Cerrar</button>
      </header>
      {children}
    </div>
  );
}

function usePrecio(id: string, idioma: Lang | null): StoredPrice | null | undefined {
  const [r, setR] = useState<{ k: string; p: StoredPrice | null }>();
  const k = `${idioma}|${id}`;
  useEffect(() => {
    if (!idioma) return;
    let vivo = true;
    precio(id, idioma).then((p) => { if (vivo) setR({ k, p }); });
    return () => { vivo = false; };
  }, [id, idioma, k]);
  return r?.k === k ? r.p : undefined;
}

interface Props {
  indice: Indice;
  carta: CartaIndice;
  idioma: Lang | null;
  onIdioma: (l: Lang) => void;
}

export function FichaViva({ indice, carta, idioma, onIdioma }: Props) {
  const enFicha = idiomaFicha(carta, idioma);
  const p = usePrecio(carta.id, enFicha);
  const { card } = useCard(enFicha, carta.id);
  const ebayDomain = useEbayDomain();
  // Las occidentales existen en los dos idiomas aunque TCGdex solo tenga uno.
  const opciones = LANGS.filter((l) => (l.id === 'ja') === (carta.ja !== undefined));

  return (
    <article className="live-card">
      <div className="live-card-top">
        <CardImage key={`${carta.id}${idioma}`} image={urlImagen(carta, idioma)} quality="low" name={nombreDe(carta, idioma)} number={carta.num} className="live-card-image" />
        <div>
          <h3>{nombreDe(carta, idioma)}</h3>
          {card?.nameHint && <p className="name-hint">{card.nameHint}</p>}
          <p className="muted">{expansionDe(indice, carta, idioma)} · {carta.num}</p>
          {opciones.length > 1 ? (
            <div className="segmented" role="radiogroup" aria-label="Idioma de la carta">
              {opciones.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={l.id === idioma} className={l.id === idioma ? 'active' : ''} onClick={() => onIdioma(l.id)}>
                  {l.label}
                </button>
              ))}
            </div>
          ) : (
            <p>{opciones[0]?.label}</p>
          )}
        </div>
      </div>
      {!idioma && <p className="live-warning">No está claro si es española o inglesa. Elige el idioma.</p>}
      <Precio p={p} />
      {card && <LinkButtons card={card} graded={false} ebayDomain={ebayDomain} />}
    </article>
  );
}

function Precio({ p }: { p: StoredPrice | null | undefined }) {
  if (p === undefined) return <p className="muted">Consultando el precio…</p>;
  if (p === null) return <p className="live-warning">No se ha podido consultar el precio. Comprueba la conexión.</p>;
  const dato = p.kind === 'avg30' ? 'Media de 30 días de Cardmarket' : 'Tendencia de Cardmarket';
  return (
    <section className="price-box" aria-label="Precio">
      <span className={`price-main ${p.main ?? p.reverse ? '' : 'no-price'}`}>{p.main ?? p.reverse ? formatEuro(p.main ?? p.reverse) : 'Sin precio'}</span>
      {p.main !== null && p.reverse !== null && <p>Versión reverse: <strong>{formatEuro(p.reverse)}</strong></p>}
      <p className="price-note muted">
        {dato}{p.updated && <>, {formatDate(p.updated)}</>}.{' '}
        {p.allLanguages
          ? 'Provisional: es el precio de TODOS los idiomas juntos, no el de este idioma.'
          : 'Es el precio de la carta japonesa.'}
      </p>
    </section>
  );
}
