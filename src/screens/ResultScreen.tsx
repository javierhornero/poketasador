import { Link, Navigate, useLocation } from 'react-router';
import { CardHeader, PriceBox } from '../components/CardParts';
import LinkButtons from '../components/LinkButtons';
import TopBar from '../components/TopBar';
import { useEbayDomain } from '../components/useEbayDomain';
import { formatDate } from '../lib/format';
import { gradeLabel, itemPrice, type ScannedCard } from '../lib/scan';
import { LANGS } from '../lib/tcgdex';

// Resultado del modo carta. La carta llega en el «state» de la navegación (no
// en la URL): si se recarga la página sin él, se vuelve al inicio.
export default function ResultScreen() {
  const item = (useLocation().state as { item?: ScannedCard } | null)?.item;
  const ebayDomain = useEbayDomain();
  if (!item) return <Navigate to="/" replace />;

  const { card } = item;
  const variant = card.variants.find((v) => v.id === item.variant);
  const price = itemPrice(item);
  const language = LANGS.find((l) => l.id === item.language)?.label ?? item.language;

  return (
    <main className="screen">
      <TopBar title="Resultado" />
      <article className="card-detail">
        <CardHeader card={card} />
        <p className="item-tags">
          {[variant?.label, item.condition, language, gradeLabel(item)].filter(Boolean).join(' · ')}
        </p>
        <PriceBox
          card={card}
          label={item.graded ? 'Precio (a mano)' : 'Precio orientativo'}
          main={price}
          cmButton={false}
          range={item.graded ? undefined : (variant?.prices ?? null)}
          note={
            item.graded
              ? 'Carta gradeada: Cardmarket no da precio de gradeadas, se usa el precio puesto a mano.'
              : `Tendencia de Cardmarket${card.pricesUpdated ? `, actualizada el ${formatDate(card.pricesUpdated)}` : ''}. Es el mismo precio para cualquier estado e idioma.`
          }
        />
        <LinkButtons card={card} graded={item.graded} grading={item.grading} ebayDomain={ebayDomain} />
        <div className="button-row">
          <Link to="/escanear?modo=carta" replace className="primary-button">Escanear otra</Link>
          <Link to="/" className="secondary-button">Inicio</Link>
        </div>
      </article>
    </main>
  );
}
