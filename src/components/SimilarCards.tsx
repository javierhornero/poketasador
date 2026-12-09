import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { peekSearch, searchCards, type CardDetail, type CardSummary } from '../lib/tcgdex';
import CardImage from './CardImage';

interface Props {
  card: CardDetail;
  /** Enlace al elegir una de las similares. */
  linkTo: (card: CardSummary) => string;
}

/** Texto con el que se buscan las similares: en japonesas, el nombre inglés (la búsqueda lo traduce). */
function queryFor(card: CardDetail): string {
  return card.lang === 'ja' ? (card.nameEn ?? card.name) : card.name;
}

/**
 * Las demás cartas con exactamente el mismo nombre (otras colecciones,
 * reimpresiones, ediciones especiales como la del 30 aniversario…), para poder
 * cambiar a mano si el reconocimiento ha elegido una versión que no es.
 */
export default function SimilarCards({ card, linkTo }: Props) {
  const query = queryFor(card);
  const [loaded, setLoaded] = useState<{ query: string; results: CardSummary[] }>();

  useEffect(() => {
    if (peekSearch(card.lang, query)) return;
    const controller = new AbortController();
    searchCards(card.lang, query, controller.signal)
      .then((results) => setLoaded({ query, results }))
      // Es una ayuda opcional: si falla, simplemente no se muestra.
      .catch(() => {});
    return () => controller.abort();
  }, [card.lang, query]);

  const results = peekSearch(card.lang, query) ?? (loaded?.query === query ? loaded.results : undefined);
  // La búsqueda por nombre es «contiene» («Pikachu» trae también «Pikachu V»):
  // aquí solo interesan las que se llaman exactamente igual.
  const similar = results?.filter((c) => c.id !== card.id && c.name === card.name);

  if (!similar) return <p className="muted similar-status">Buscando cartas similares…</p>;
  if (similar.length === 0) return null;

  return (
    <section className="similar" aria-label="Cartas similares">
      <h3>
        Cartas similares <span className="muted">({similar.length})</span>
      </h3>
      <p className="muted similar-hint">¿No es esta versión? Toca la correcta.</p>
      <ul className="similar-strip">
        {similar.map((c) => (
          <li key={c.id}>
            <Link to={linkTo(c)} replace className="similar-card">
              <CardImage key={c.image} image={c.image} quality="low" name={c.name} number={c.printedNumber} className="thumb" />
              <span className="similar-set">{c.setName}</span>
              <span className="muted">{c.printedNumber}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
