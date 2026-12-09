import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { CardHeader, PriceBox, VariantPicker } from '../components/CardParts';
import GradedLinks from '../components/GradedLinks';
import TopBar from '../components/TopBar';
import { useCard } from '../components/useCard';
import { useEbayDomain } from '../components/useEbayDomain';
import { GRADERS, GRADES, type Grader } from '../lib/scan';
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
      <GradedSection card={card} />
    </article>
  );
}

/** Consultar la versión gradeada de la carta: empresa, nota y dónde mirar el precio. */
function GradedSection({ card }: { card: CardDetail }) {
  const ebayDomain = useEbayDomain();
  const [company, setCompany] = useState<Grader>('PSA');
  const [grade, setGrade] = useState<number | null>(null);

  return (
    <section className="graded-section">
      <h2>Versión gradeada</h2>
      <div className="field-row">
        <label className="field">
          <span>Empresa</span>
          <select value={company} onChange={(e) => setCompany(e.target.value as Grader)}>
            {GRADERS.map((g) => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Nota</span>
          <select value={grade ?? ''} onChange={(e) => setGrade(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Todas</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </label>
      </div>
      <GradedLinks card={card} company={company} grade={grade} ebayDomain={ebayDomain} />
      <small className="muted">Cardmarket no tiene precios de gradeadas: míralo en PriceCharting, en ventas de eBay o en Alt.</small>
    </section>
  );
}
