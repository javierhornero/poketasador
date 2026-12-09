import { Link } from 'react-router';
import { formatEuro } from '../lib/format';
import type { EbayDomain } from '../lib/links';
import { cardLink, gradeLabel, itemPrice, type ScannedCard } from '../lib/scan';
import { LANGS } from '../lib/tcgdex';
import CardImage from './CardImage';
import LinkButtons from './LinkButtons';

interface Props {
  item: ScannedCard;
  ebayDomain: EbayDomain;
  /** Sin esta función no hay editar ni quitar (lotes del historial, solo lectura). */
  onRemove?: (uid: string) => void;
}

/** Una fila de la LISTA: la carta, lo elegido al confirmarla, su precio y sus acciones. */
export default function BatchItemRow({ item, ebayDomain, onRemove }: Props) {
  const { card } = item;
  const price = itemPrice(item);
  const variant = card.variants.find((v) => v.id === item.variant);
  const language = LANGS.find((l) => l.id === item.language)?.label ?? item.language;

  return (
    <li className="batch-row">
      <div className="batch-row-main">
        <CardImage key={card.image} image={card.image} quality="low" name={card.name} number={card.printedNumber} className="thumb" />
        <div className="batch-row-info">
          <span className="batch-row-name">{card.name}</span>
          {card.nameHint && <span className="name-hint">{card.nameHint}</span>}
          <span className="muted">
            {card.setName} · {card.printedNumber}
          </span>
          <span className="batch-row-tags">
            {card.variants.length > 1 && variant && <span>{variant.label}</span>}
            <span>{item.condition}</span>
            <span>{language}</span>
            {item.graded && <span className="tag-graded">{gradeLabel(item)}</span>}
          </span>
        </div>
        <span className={`batch-row-price ${price === null ? 'no-price' : ''}`}>
          {price === null ? 'Sin precio' : formatEuro(price)}
        </span>
      </div>

      <div className="batch-row-actions">
        <LinkButtons card={card} graded={item.graded} ebayDomain={ebayDomain} />
        {onRemove && (
          <div className="batch-row-edit">
            <Link to={cardLink(card, { modo: 'lote', reemplazar: item.uid })} replace className="small-button ghost">
              Editar
            </Link>
            <button type="button" className="small-button ghost danger" onClick={() => onRemove(item.uid)}>
              Quitar
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
