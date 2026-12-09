// Enlaces a tiendas externas. La app no lee sus precios: solo abre la página.
import type { CardDetail } from './tcgdex';

/**
 * Texto de búsqueda para una carta: nombre + número de colección, y «Japanese»
 * si es japonesa (SPEC). Las tiendas usan nombres en inglés, así que en las
 * japonesas se usa el nombre inglés del Pokémon cuando se conoce.
 */
export function searchText(card: CardDetail): string {
  const name = card.lang === 'ja' ? (card.nameEn ?? card.name) : card.name;
  return [name, card.localId, card.lang === 'ja' ? 'Japanese' : ''].filter(Boolean).join(' ');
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
