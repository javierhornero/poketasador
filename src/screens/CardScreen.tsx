import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { CardHeader, PriceBox, VariantPicker } from '../components/CardParts';
import TopBar from '../components/TopBar';
import { useCard } from '../components/useCard';
import { defaultVariant, type CardDetail, type VariantId } from '../lib/tcgdex';

// Ficha de una carta abierta desde la búsqueda: solo consulta, sin guardar nada.
export default function CardScreen() {
  const { lang = '', id = '' } = useParams();
  const { card, error } = useCard(lang, id);

  // Al abrir una ficha, empezar arriba (si no, hereda el scroll de la lista).
  // Con llaves: un efecto solo puede devolver su función de limpieza, y en los
  // navegadores recientes scrollTo devuelve una Promise.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [lang, id]);

  return (
    <main className="screen">
      <TopBar title="Ficha" />
      {error && <p className="error-box">{error}</p>}
      {!card && !error && <p className="muted center">Cargando…</p>}
      {card && <CardView key={`${lang}|${id}`} card={card} />}
    </main>
  );
}

function CardView({ card }: { card: CardDetail }) {
  const [variantId, setVariantId] = useState<VariantId>(() => defaultVariant(card));
  const prices = card.variants.find((v) => v.id === variantId)?.prices ?? null;

  return (
    <article className="card-detail">
      <CardHeader card={card} />
      <VariantPicker card={card} value={variantId} onChange={setVariantId} />
      <PriceBox card={card} main={prices?.trend ?? null} range={prices} />
    </article>
  );
}
