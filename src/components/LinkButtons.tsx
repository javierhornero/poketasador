import { cardmarketUrl, ebayUrl, pricechartingUrl, type EbayDomain } from '../lib/links';
import type { CardDetail } from '../lib/tcgdex';

interface Props {
  card: CardDetail;
  graded: boolean;
  ebayDomain: EbayDomain;
}

/**
 * Botones a tiendas externas: eBay (vendidos), Cardmarket y, solo en gradeadas,
 * PriceCharting. Se abren fuera de la app; si la app de eBay está instalada, iOS
 * puede abrir el enlace en ella.
 */
export default function LinkButtons({ card, graded, ebayDomain }: Props) {
  const external = { target: '_blank', rel: 'noopener noreferrer' } as const;
  return (
    <div className="link-buttons">
      <a className="link-button ebay" href={ebayUrl(card, ebayDomain)} {...external}>
        eBay ↗
      </a>
      <a className="link-button cm" href={cardmarketUrl(card)} {...external}>
        CM ↗
      </a>
      {graded && (
        <a className="link-button pc" href={pricechartingUrl(card)} {...external}>
          PriceCharting ↗
        </a>
      )}
    </div>
  );
}
