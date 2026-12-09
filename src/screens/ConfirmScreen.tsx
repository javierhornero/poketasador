import { useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { CardHeader, PriceBox, VariantPicker } from '../components/CardParts';
import SimilarCards from '../components/SimilarCards';
import TopBar from '../components/TopBar';
import { useCard } from '../components/useCard';
import { cardLink, CONDITIONS, isScanMode, parseEuros, type Condition, type ScanMode, type ScannedCard } from '../lib/scan';
import { defaultVariant, LANGS, type CardDetail, type Lang, type VariantId } from '../lib/tcgdex';

// Confirmar la carta escaneada: versión, estado, idioma y si está gradeada.
export default function ConfirmScreen() {
  const { lang = '', id = '' } = useParams();
  const [params] = useSearchParams();
  const modo = params.get('modo');
  const { card, error } = useCard(lang, id);

  if (!isScanMode(modo)) return <Navigate to="/" replace />;
  return (
    <main className="screen">
      <TopBar title="Confirmar carta" />
      {error && <p className="error-box">{error}</p>}
      {!card && !error && <p className="muted center">Cargando…</p>}
      {card && <ConfirmForm key={`${lang}|${id}`} card={card} modo={modo} />}
    </main>
  );
}

function ConfirmForm({ card, modo }: { card: CardDetail; modo: ScanMode }) {
  const navigate = useNavigate();
  const [variant, setVariant] = useState<VariantId>(() => defaultVariant(card));
  const [condition, setCondition] = useState<Condition | ''>('');
  const [language, setLanguage] = useState<Lang>(card.lang);
  const [graded, setGraded] = useState(false);
  const [manualPrice, setManualPrice] = useState('');

  const prices = card.variants.find((v) => v.id === variant)?.prices ?? null;
  const priceValid = !graded || !manualPrice.trim() || parseEuros(manualPrice) !== null;

  function confirm() {
    if (!condition || !priceValid) return;
    const item: ScannedCard = {
      uid: crypto.randomUUID(),
      card,
      variant,
      condition,
      language,
      graded,
      manualPrice: graded ? parseEuros(manualPrice) : null,
      scannedAt: new Date().toISOString(),
    };
    // El modo lote (fase 4) añadirá aquí la carta a la lista.
    if (modo === 'carta') navigate('/resultado', { state: { item } });
  }

  return (
    <article className="card-detail">
      <CardHeader card={card} />
      <VariantPicker card={card} value={variant} onChange={setVariant} />
      <SimilarCards card={card} linkTo={(c) => cardLink(c, modo)} />
      <PriceBox card={card} main={prices?.trend ?? null} />

      <section className="confirm-fields">
        <label className="field">
          <span>Estado *</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)} required>
            <option value="" disabled>Elige el estado</option>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Idioma de la carta</span>
          <select value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>
        </label>

        <label className="switch-field">
          <input type="checkbox" checked={graded} onChange={(e) => setGraded(e.target.checked)} />
          <span>Gradeada (PSA, CGC…)</span>
        </label>

        {graded && (
          <label className="field">
            <span>Precio a mano (€, opcional)</span>
            <input
              type="text"
              inputMode="decimal"
              className="text-input"
              placeholder="Ej.: 120"
              value={manualPrice}
              onChange={(e) => setManualPrice(e.target.value)}
            />
            <small className="muted">
              Cardmarket no tiene precios de gradeadas. Sin precio a mano, la carta cuenta como «sin precio».
            </small>
          </label>
        )}
        {!priceValid && <p className="error-box">El precio no es un número válido.</p>}
      </section>

      <button type="button" className="primary-button wide" onClick={confirm} disabled={!condition || !priceValid}>
        Confirmar
      </button>
    </article>
  );
}
