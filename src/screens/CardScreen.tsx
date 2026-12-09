import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import CardImage from '../components/CardImage';
import TopBar from '../components/TopBar';
import { formatDate, formatEuro } from '../lib/format';
import { cardmarketUrl } from '../lib/links';
import { getCard, isLang, peekCard, type CardDetail, type VariantId } from '../lib/tcgdex';

type Loaded = { key: string; card?: CardDetail; error?: string };

export default function CardScreen() {
  const { lang: langParam = '', id = '' } = useParams();
  const lang = isLang(langParam) ? langParam : undefined;
  const key = `${langParam}|${id}`;

  const [loaded, setLoaded] = useState<Loaded>();

  // Al abrir una ficha, empezar arriba (si no, hereda el scroll de la lista).
  // Con llaves: un efecto solo puede devolver su función de limpieza, y en los
  // navegadores recientes scrollTo devuelve una Promise.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);

  useEffect(() => {
    if (!lang || peekCard(lang, id)) return;
    const controller = new AbortController();
    getCard(lang, id, controller.signal)
      .then((card) => setLoaded({ key, card }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded({ key, error: err instanceof Error ? err.message : 'Error desconocido' });
      });
    return () => controller.abort();
  }, [lang, id, key]);

  const card = (lang && peekCard(lang, id)) || (loaded?.key === key ? loaded.card : undefined);
  const error = !lang ? 'Enlace no válido.' : !card && loaded?.key === key ? loaded.error : undefined;

  return (
    <main className="screen">
      <TopBar title="Ficha" />
      {error && <p className="error-box">{error}</p>}
      {!card && !error && <p className="muted center">Cargando…</p>}
      {card && <CardView key={key} card={card} />}
    </main>
  );
}

function CardView({ card }: { card: CardDetail }) {
  // Versión elegida: por defecto la primera que tenga precio.
  const [variantId, setVariantId] = useState<VariantId>(
    () => (card.variants.find((v) => v.prices) ?? card.variants[0]).id,
  );
  const variant = card.variants.find((v) => v.id === variantId) ?? card.variants[0];
  const prices = variant.prices;

  return (
    <article className="card-detail">
      <CardImage key={card.image} image={card.image} quality="high" name={card.name} number={card.printedNumber} className="detail-image" />

      <header className="card-detail-header">
        <h2>{card.name}</h2>
        {card.nameHint && <p className="name-hint">{card.nameHint}</p>}
        <p className="muted">
          {card.setName} · {card.printedNumber}
          {card.rarity && <> · {card.rarity}</>}
        </p>
      </header>

      {card.variants.length > 1 && (
        <div className="segmented" role="radiogroup" aria-label="Versión de la carta">
          {card.variants.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={v.id === variant.id}
              className={v.id === variant.id ? 'active' : ''}
              onClick={() => setVariantId(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      <section className="price-box" aria-label="Precio">
        <div className="price-head">
          <span className="price-label">Precio orientativo</span>
          {/* target="_blank": se abre fuera de la app (en el iPhone, en Safari).
              rel="noopener noreferrer": la página abierta no puede tocar la nuestra. */}
          <a
            className="cm-button"
            href={cardmarketUrl(card)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={card.cardmarketId ? 'Ver la carta en Cardmarket' : 'Buscar la carta en Cardmarket'}
          >
            CM ↗
          </a>
        </div>
        <span className={`price-main ${prices?.trend ? '' : 'no-price'}`}>
          {prices?.trend ? formatEuro(prices.trend) : 'Sin precio'}
        </span>
        <dl className="price-rows">
          <div>
            <dt>Mínimo</dt>
            <dd>{formatEuro(prices?.low)}</dd>
          </div>
          <div>
            <dt>Media 30 días</dt>
            <dd>{formatEuro(prices?.avg30)}</dd>
          </div>
        </dl>
        <p className="price-note muted">
          Tendencia de Cardmarket{card.pricesUpdated && <>, actualizada el {formatDate(card.pricesUpdated)}</>}.
          Es el mismo precio para cualquier estado e idioma.
        </p>
      </section>
    </article>
  );
}
