// Enlaces a tiendas externas. La app no lee sus precios: solo abre la página.
import type { CardDetail } from './tcgdex';

/**
 * Texto de búsqueda para una carta: nombre + número de colección, y «Japanese»
 * si es japonesa (SPEC). Las tiendas usan nombres en inglés, así que en las
 * japonesas se usa el nombre inglés del Pokémon cuando se conoce.
 */
export function searchText(card: CardDetail): string {
  const name = card.lang === 'ja' ? japaneseNameInEnglish(card) : card.name;
  return [name, card.localId, card.lang === 'ja' ? 'Japanese' : ''].filter(Boolean).join(' ');
}

/**
 * Nombre inglés de una carta japonesa. nameEn es solo el Pokémon («Charizard»),
 * así que se le añade el sufijo latino del nombre impreso («リザードンex» → «ex»,
 * también V, VMAX, GX…), que distingue versiones muy distintas en precio.
 */
function japaneseNameInEnglish(card: CardDetail): string {
  if (!card.nameEn) return card.name;
  const suffix = card.name.match(/[A-Za-z][A-Za-z\s-]*$/)?.[0].trim();
  return suffix ? `${card.nameEn} ${suffix}` : card.nameEn;
}

/**
 * Ficha del producto en Cardmarket. Con el idProduct que da TCGdex se abre la
 * carta exacta; si no lo hay, la búsqueda de Cardmarket.
 */
export function cardmarketUrl(card: CardDetail): string {
  if (card.cardmarketId) {
    return `https://www.cardmarket.com/en/Pokemon/Products?idProduct=${card.cardmarketId}`;
  }
  return `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(searchText(card))}`;
}

export type EbayDomain = 'ebay.com' | 'ebay.es';

/**
 * Búsqueda en eBay limitada a ventas completadas (precios a los que se ha vendido
 * de verdad). `extra` se añade a la búsqueda, p. ej. «PSA 8» para la gradeada.
 */
export function ebayUrl(card: CardDetail, domain: EbayDomain, extra = ''): string {
  const query = new URLSearchParams({
    _nkw: [searchText(card), extra].filter(Boolean).join(' '),
    LH_Sold: '1',
    LH_Complete: '1',
  });
  return `https://www.${domain}/sch/i.html?${query}`;
}

/**
 * Alt (alt.xyz): ventas y precios de gradeadas. `extra` se añade a la búsqueda
 * («PSA 10»), que así encuentra esa carta con esa nota.
 */
export function altUrl(card: CardDetail, extra = ''): string {
  const query = [searchText(card), extra].filter(Boolean).join(' ');
  return `https://alt.xyz/browse?${new URLSearchParams({ query })}`;
}

/** PriceCharting: precios por grado (PSA 10, PSA 9…). Solo tiene sentido en gradeadas. */
export function pricechartingUrl(card: CardDetail): string {
  return `https://www.pricecharting.com/search-products?${new URLSearchParams({ type: 'prices', q: searchText(card) })}`;
}
