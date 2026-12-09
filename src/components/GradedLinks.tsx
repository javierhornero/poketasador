import { altUrl, ebayUrl, pricechartingUrl, type EbayDomain } from '../lib/links';
import type { Grader } from '../lib/scan';
import type { CardDetail } from '../lib/tcgdex';

interface Props {
  card: CardDetail;
  company: Grader;
  /** Nota elegida, o null si aún no se ha elegido. */
  grade: number | null;
  ebayDomain: EbayDomain;
}

/**
 * Dónde mirar el precio de una gradeada (la app no lo lee: Cardmarket no lo da).
 * - PriceCharting: tabla con el precio de cada nota de esa carta.
 * - eBay: ventas completadas de esa carta con esa empresa y nota («PSA 8»).
 * - Alt: anuncios, ventas y su valor estimado de esa carta con esa nota.
 */
export default function GradedLinks({ card, company, grade, ebayDomain }: Props) {
  const label = grade === null ? company : `${company} ${grade}`;
  const external = { target: '_blank', rel: 'noopener noreferrer' } as const;
  return (
    <div className="graded-links">
      <a className="secondary-button" href={pricechartingUrl(card)} {...external}>
        PriceCharting ↗
      </a>
      <a className="secondary-button" href={ebayUrl(card, ebayDomain, label)} {...external}>
        eBay vendidas {label} ↗
      </a>
      <a className="secondary-button" href={altUrl(card, label)} {...external}>
        Alt {label} ↗
      </a>
    </div>
  );
}
