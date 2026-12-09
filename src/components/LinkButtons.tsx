import { altUrl, cardmarketUrl, ebayUrl, pricechartingUrl, type EbayDomain } from '../lib/links';
import type { Grading } from '../lib/scan';
import type { CardDetail } from '../lib/tcgdex';

interface Props {
  card: CardDetail;
  graded: boolean;
  /** Empresa y nota, si constan: se añaden a las búsquedas de eBay y Alt («PSA 8»). */
  grading?: Grading;
  ebayDomain: EbayDomain;
}

/**
 * Botones a tiendas externas: eBay (vendidos), Cardmarket y, solo en gradeadas,
 * PriceCharting y Alt. Se abren fuera de la app; si la app de eBay está
 * instalada, iOS puede abrir el enlace en ella.
 */
export default function LinkButtons({ card, graded, grading, ebayDomain }: Props) {
  const external = { target: '_blank', rel: 'noopener noreferrer' } as const;
  const grade = graded && grading ? `${grading.company} ${grading.grade}` : '';
  return (
    <div className="link-buttons">
      <a className="link-button ebay" href={ebayUrl(card, ebayDomain, grade)} {...external}>
        eBay ↗
      </a>
      <a className="link-button cm" href={cardmarketUrl(card)} {...external}>
        CM ↗
      </a>
      {graded && (
        <>
          <a className="link-button pc" href={pricechartingUrl(card)} {...external}>
            PriceCharting ↗
          </a>
          <a className="link-button alt" href={altUrl(card, grade)} {...external}>
            Alt ↗
          </a>
        </>
      )}
    </div>
  );
}
