import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { CardHeader, PriceBox, VariantPicker } from '../components/CardParts';
import GradedLinks from '../components/GradedLinks';
import QuantityStepper from '../components/QuantityStepper';
import SimilarCards from '../components/SimilarCards';
import TopBar from '../components/TopBar';
import { useCard } from '../components/useCard';
import { useEbayDomain } from '../components/useEbayDomain';
import { addToBatch, updateInBatch, useBatch } from '../lib/batch';
import { formatEuro } from '../lib/format';
import {
  cardLink,
  CONDITIONS,
  GRADERS,
  GRADES,
  itemPrice,
  itemQuantity,
  parseEuros,
  scanBackLink,
  scanContextFrom,
  scanLink,
  scanParams,
  type Condition,
  type Grader,
  type ScanContext,
  type ScannedCard,
} from '../lib/scan';
import { defaultVariant, LANGS, type CardDetail, type Lang, type VariantId } from '../lib/tcgdex';

// Confirmar una carta: versión, estado, idioma y si está gradeada.
// - Modo carta: lleva al resultado.
// - Modo lote: la añade al lote y vuelve a la cámara.
// - Editando una carta del lote (?reemplazar=uid): parte de sus datos y la sustituye.
export default function ConfirmScreen() {
  const { lang = '', id = '' } = useParams();
  const [params] = useSearchParams();
  const ctx = scanContextFrom(params);
  const batch = useBatch();
  const editing = ctx?.reemplazar ? batch?.find((it) => it.uid === ctx.reemplazar) : undefined;
  // Si se edita sin cambiar de carta, se usa la copia guardada (con sus precios) sin pedirla otra vez.
  const sameCard = editing && editing.card.lang === lang && editing.card.id === id ? editing.card : undefined;
  const loaded = useCard(lang, id, !!sameCard);
  const card = sameCard ?? loaded.card;

  if (!ctx) return <Navigate to="/" replace />;
  // Editando: esperar a leer el lote; si la carta ya no está, volver a la lista.
  if (ctx.reemplazar && batch && !editing) return <Navigate to="/lista" replace />;
  const waiting = ctx.reemplazar && !batch;

  return (
    <main className="screen">
      <TopBar title={ctx.reemplazar ? 'Editar carta' : 'Confirmar carta'} backTo={scanBackLink(ctx)} />
      {loaded.error && !card && <p className="error-box">{loaded.error}</p>}
      {(!card || waiting) && !loaded.error && <p className="muted center">Cargando…</p>}
      {card && !waiting && <ConfirmForm key={`${lang}|${id}`} card={card} ctx={ctx} editing={editing} />}
    </main>
  );
}

interface FormProps {
  card: CardDetail;
  ctx: ScanContext;
  /** Carta del lote que se está editando (sus valores son los iniciales). */
  editing?: ScannedCard;
}

function ConfirmForm({ card, ctx, editing }: FormProps) {
  const navigate = useNavigate();
  const [variant, setVariant] = useState<VariantId>(() =>
    editing && card.variants.some((v) => v.id === editing.variant) ? editing.variant : defaultVariant(card),
  );
  const [condition, setCondition] = useState<Condition | ''>(editing?.condition ?? '');
  const [language, setLanguage] = useState<Lang>(editing?.language ?? ctx.idioma ?? card.lang);
  const [graded, setGraded] = useState(editing?.graded ?? false);
  const [company, setCompany] = useState<Grader>(editing?.grading?.company ?? 'PSA');
  const [grade, setGrade] = useState<number | ''>(editing?.grading?.grade ?? '');
  const [manualPrice, setManualPrice] = useState(editing?.manualPrice != null ? String(editing.manualPrice).replace('.', ',') : '');
  const [quantity, setQuantity] = useState(editing ? itemQuantity(editing) : 1);
  const [saving, setSaving] = useState(false);
  const ebayDomain = useEbayDomain();

  const prices = card.variants.find((v) => v.id === variant)?.prices ?? null;
  const priceValid = !graded || !manualPrice.trim() || parseEuros(manualPrice) !== null;
  // Gradeada: la nota es obligatoria (la empresa ya viene elegida).
  const canConfirm = !!condition && priceValid && (!graded || grade !== '');

  async function confirm() {
    if (!canConfirm || saving) return;
    const item: ScannedCard = {
      uid: editing?.uid ?? crypto.randomUUID(),
      card,
      variant,
      condition,
      language,
      graded,
      ...(graded && grade !== '' && { grading: { company, grade } }),
      manualPrice: graded ? parseEuros(manualPrice) : null,
      // Copias: solo en el lote (en modo carta se tasa una).
      ...(ctx.modo === 'lote' && quantity > 1 && { quantity }),
      scannedAt: editing?.scannedAt ?? new Date().toISOString(),
    };
    if (ctx.modo === 'carta') {
      navigate('/resultado', { replace: true, state: { item } });
      return;
    }
    setSaving(true);
    if (editing) {
      await updateInBatch(item);
      navigate('/lista', { replace: true });
    } else {
      await addToBatch(item);
      const price = itemPrice(item);
      navigate(scanLink('lote'), {
        replace: true,
        state: {
          added: `${quantity > 1 ? `${quantity} × ` : ''}${card.name}${price !== null ? ` · ${formatEuro(price * quantity)}` : ''}`,
        },
      });
    }
  }

  const otherCardSearch = `/buscar?${new URLSearchParams({ q: card.lang === 'ja' ? (card.nameEn ?? card.name) : card.name, lang: card.lang, ...scanParams(ctx) })}`;

  return (
    <article className="card-detail">
      <CardHeader card={card} />
      <VariantPicker card={card} value={variant} onChange={setVariant} />
      <SimilarCards card={card} linkTo={(c) => cardLink(c, ctx)} />
      {editing && (
        <Link to={otherCardSearch} replace className="secondary-button wide-link">
          Cambiar por otra carta
        </Link>
      )}
      <PriceBox card={card} main={prices?.trend ?? null} />

      <section className="confirm-fields">
        {ctx.modo === 'lote' && (
          <div className="field">
            <span>Copias iguales</span>
            <QuantityStepper value={quantity} onChange={setQuantity} />
          </div>
        )}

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
          <span>Gradeada (PSA o Beckett)</span>
        </label>

        {graded && (
          <>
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
                <span>Nota *</span>
                <select value={grade} onChange={(e) => setGrade(Number(e.target.value))} required>
                  <option value="" disabled>Elige</option>
                  {GRADES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </label>
            </div>

            <GradedLinks card={card} company={company} grade={grade === '' ? null : grade} ebayDomain={ebayDomain} />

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
                Mira el precio en PriceCharting, eBay o Alt y escríbelo aquí. Sin precio, la carta cuenta como «sin precio».
              </small>
            </label>
          </>
        )}
        {!priceValid && <p className="error-box">El precio no es un número válido.</p>}
      </section>

      <button
        type="button"
        className="primary-button wide"
        onClick={confirm}
        disabled={!canConfirm || saving}
      >
        {editing ? 'Guardar cambios' : ctx.modo === 'lote' ? 'Añadir al lote' : 'Confirmar'}
      </button>
    </article>
  );
}
