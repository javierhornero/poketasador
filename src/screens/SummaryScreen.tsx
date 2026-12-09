import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import PercentSlider from '../components/PercentSlider';
import TopBar from '../components/TopBar';
import { useInitialPercent } from '../components/useInitialPercent';
import { amountToPay, batchTotals, saveBatchToHistory, setBatchPercent, useBatch, useBatchPercent } from '../lib/batch';
import { formatEuro, formatWholeEuro } from '../lib/format';
import { scanLink } from '../lib/scan';

// Resumen final del lote: valor de mercado y cantidad a pagar según el porcentaje.
// El porcentaje se guarda con el lote: al volver a la lista y regresar se mantiene.
export default function SummaryScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const items = useBatch();
  const chosen = useBatchPercent();
  const initial = useInitialPercent();
  const [saving, setSaving] = useState(false);

  if (!items || initial === undefined) {
    return (
      <main className="screen">
        <TopBar title="Resumen" />
        <p className="muted center">Cargando…</p>
      </main>
    );
  }

  const percent = chosen ?? initial;
  const totals = batchTotals(items);
  const amount = amountToPay(totals.total, percent);

  function backToList() {
    // Si se llegó desde la lista, volver atrás; si no (enlace directo), abrirla.
    if (location.key !== 'default') navigate(-1);
    else navigate('/lista', { replace: true });
  }

  async function save() {
    setSaving(true);
    const id = await saveBatchToHistory(percent);
    navigate(`/historial/${id}`, { replace: true, state: { justSaved: true } });
  }

  if (items.length === 0) {
    return (
      <main className="screen">
        <TopBar title="Resumen" />
        <p className="muted center">No hay ningún lote en curso.</p>
        <Link to={scanLink('lote')} className="primary-button">Empezar un lote</Link>
      </main>
    );
  }

  return (
    <main className="screen">
      <TopBar title="Resumen" />

      <section className="summary-box">
        <span className="muted">
          {totals.count} {totals.count === 1 ? 'carta' : 'cartas'} · valor de mercado
        </span>
        <strong className="summary-market">{formatEuro(totals.total)}</strong>
        {totals.withoutPrice > 0 && (
          <span className="muted summary-note">
            {totals.withoutPrice} {totals.withoutPrice === 1 ? 'carta no suma' : 'cartas no suman'} por no tener precio
          </span>
        )}
      </section>

      <section className="summary-box">
        <PercentSlider label="Porcentaje" value={percent} onChange={setBatchPercent} />
        <span className="muted">Cantidad a pagar</span>
        <strong className="summary-amount">{formatWholeEuro(amount)}</strong>
      </section>

      <div className="button-row">
        <button type="button" className="secondary-button" onClick={backToList}>
          Volver a la lista
        </button>
        <button type="button" className="primary-button" onClick={save} disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar lote'}
        </button>
      </div>
    </main>
  );
}
