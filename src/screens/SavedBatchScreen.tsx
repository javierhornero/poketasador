import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import BatchItemRow from '../components/BatchItemRow';
import TopBar from '../components/TopBar';
import { useEbayDomain } from '../components/useEbayDomain';
import { deleteSavedBatch, getSavedBatch, type SavedBatch } from '../lib/db';
import { batchTotals } from '../lib/batch';
import { formatDateTime, formatEuro, formatWholeEuro } from '../lib/format';

// Un lote del historial: su LISTA en modo lectura (con los enlaces activos).
// Los precios son los del día en que se escaneó; no se actualizan.
export default function SavedBatchScreen() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const justSaved = (useLocation().state as { justSaved?: boolean } | null)?.justSaved;
  const ebayDomain = useEbayDomain();
  const [batch, setBatch] = useState<SavedBatch | null>(); // null = no existe

  useEffect(() => {
    getSavedBatch(id).then((b) => setBatch(b ?? null));
  }, [id]);

  const count = batch ? batchTotals(batch.items).count : 0;

  async function remove() {
    if (!window.confirm('¿Borrar este lote del historial? No se puede deshacer.')) return;
    await deleteSavedBatch(id);
    navigate('/historial', { replace: true });
  }

  return (
    <main className="screen">
      {/* Recién guardado, «Volver» lleva al historial (el lote en curso ya está vacío). */}
      <TopBar title="Lote guardado" backTo={justSaved ? '/historial' : undefined} />
      {batch === undefined && <p className="muted center">Cargando…</p>}
      {batch === null && <p className="error-box">Este lote ya no está en el historial.</p>}
      {batch && (
        <>
          {justSaved && <p className="added-toast">✓ Lote guardado en el historial</p>}
          <section className="summary-box">
            <span className="muted">{formatDateTime(batch.savedAt)}</span>
            <span className="muted">
              {count} {count === 1 ? 'carta' : 'cartas'} · valor de mercado {formatEuro(batch.total)}
            </span>
            {batch.withoutPrice > 0 && (
              <span className="muted summary-note">
                {batch.withoutPrice} {batch.withoutPrice === 1 ? 'carta no sumaba' : 'cartas no sumaban'} por no tener precio
              </span>
            )}
            <span className="muted">Pagado al {batch.percent} %</span>
            <strong className="summary-amount">{formatWholeEuro(batch.amount)}</strong>
          </section>

          <ul className="batch-list">
            {batch.items.map((item) => (
              <BatchItemRow key={item.uid} item={item} ebayDomain={ebayDomain} />
            ))}
          </ul>

          <button type="button" className="text-button danger" onClick={remove}>
            Borrar del historial
          </button>
        </>
      )}
    </main>
  );
}
