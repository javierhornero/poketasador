// Piezas de la ficha de una carta que comparten la ficha de búsqueda, la
// confirmación tras escanear y el resultado del modo carta.
import { formatDate, formatEuro } from '../lib/format';
import { cardmarketUrl } from '../lib/links';
import type { CardDetail, PriceLine, VariantId } from '../lib/tcgdex';
import CardImage from './CardImage';

export function CardHeader({ card }: { card: CardDetail }) {
  return (
    <>
      <CardImage key={card.image} image={card.image} quality="high" name={card.name} number={card.printedNumber} className="detail-image" />
      <header className="card-detail-header">
        <h2>{card.name}</h2>
        {card.nameHint && <p className="name-hint">{card.nameHint}</p>}
        <p className="muted">
          {card.setName} · {card.printedNumber}
          {card.rarity && <> · {card.rarity}</>}
        </p>
      </header>
    </>
  );
}

/** Selector Normal/Holo/Reverse. No se pinta si la carta solo tiene una versión. */
export function VariantPicker({ card, value, onChange }: { card: CardDetail; value: VariantId; onChange: (v: VariantId) => void }) {
  if (card.variants.length < 2) return null;
  return (
    <div className="segmented" role="radiogroup" aria-label="Versión de la carta">
      {card.variants.map((v) => (
        <button
          key={v.id}
          type="button"
          role="radio"
          aria-checked={v.id === value}
          className={v.id === value ? 'active' : ''}
          onClick={() => onChange(v.id)}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

interface PriceBoxProps {
  card: CardDetail;
  /** Precio grande; null = «Sin precio». */
  main: number | null;
  label?: string;
  /** Precios de Cardmarket para el rango (mínimo, media 30 días). Si se omite, no se muestra. */
  range?: PriceLine | null;
  note?: string;
  /** Botón de Cardmarket en la cabecera (se quita donde ya hay fila de enlaces). */
  cmButton?: boolean;
}

export function PriceBox({ card, main, label = 'Precio orientativo', range, note, cmButton = true }: PriceBoxProps) {
  return (
    <section className="price-box" aria-label="Precio">
      <div className="price-head">
        <span className="price-label">{label}</span>
        {/* target="_blank": se abre fuera de la app (en el iPhone, en Safari).
            rel="noopener noreferrer": la página abierta no puede tocar la nuestra. */}
        {cmButton && (
          <a
            className="cm-button"
            href={cardmarketUrl(card)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={card.cardmarketId ? 'Ver la carta en Cardmarket' : 'Buscar la carta en Cardmarket'}
          >
            CM ↗
          </a>
        )}
      </div>
      <span className={`price-main ${main ? '' : 'no-price'}`}>{main ? formatEuro(main) : 'Sin precio'}</span>
      {range !== undefined && (
        <dl className="price-rows">
          <div>
            <dt>Mínimo</dt>
            <dd>{formatEuro(range?.low)}</dd>
          </div>
          <div>
            <dt>Media 30 días</dt>
            <dd>{formatEuro(range?.avg30)}</dd>
          </div>
        </dl>
      )}
      <p className="price-note muted">
        {note ?? (
          <>
            Tendencia de Cardmarket{card.pricesUpdated && <>, actualizada el {formatDate(card.pricesUpdated)}</>}. Es el
            mismo precio para cualquier estado e idioma.
          </>
        )}
      </p>
    </section>
  );
}
