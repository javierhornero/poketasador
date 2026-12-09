import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import BatchItemRow from '../components/BatchItemRow';
import TopBar from '../components/TopBar';
import { useEbayDomain } from '../components/useEbayDomain';
import { batchTotals, clearBatch, removeFromBatch, restoreToBatch, useBatch } from '../lib/batch';
import { formatEuro } from '../lib/format';
import { scanLink, type ScannedCard } from '../lib/scan';

const UNDO_MS = 6000;

// LISTA del lote en curso: se puede editar y quitar cartas; el total se
// recalcula solo porque todo sale de useBatch().
export default function ListScreen() {
  const items = useBatch();
  const ebayDomain = useEbayDomain();
  const [removed, setRemoved] = useState<{ item: ScannedCard; index: number }>();

  // El aviso de «Deshacer» desaparece a los pocos segundos.
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(undefined), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  async function remove(uid: string) {
    setRemoved(await removeFromBatch(uid));
  }

  async function undo() {
    if (!removed) return;
    setRemoved(undefined);
    await restoreToBatch(removed.item, removed.index);
  }

  async function clearAll() {
    if (!window.confirm('¿Vaciar el lote? Se quitarán todas las cartas y no se puede deshacer.')) return;
    setRemoved(undefined);
    await clearBatch();
  }

  const totals = batchTotals(items ?? []);

  return (
    <main className="screen">
      <TopBar title="Lista del lote" />

      {!items && <p className="muted center">Cargando…</p>}

      {items && (
        <>
          <section className="batch-summary" aria-label="Total del lote">
            <span className="muted">
              {totals.count} {totals.count === 1 ? 'carta' : 'cartas'}
            </span>
            <strong className="batch-summary-total">{formatEuro(totals.total)}</strong>
            {totals.withoutPrice > 0 && (
              <span className="muted">
                {totals.withoutPrice} {totals.withoutPrice === 1 ? 'carta no suma' : 'cartas no suman'} por no tener precio
              </span>
            )}
          </section>

          {items.length === 0 ? (
            <p className="muted center">El lote está vacío. Escanea cartas para añadirlas.</p>
          ) : (
            <ul className="batch-list">
              {items.map((item) => (
                <BatchItemRow key={item.uid} item={item} ebayDomain={ebayDomain} onRemove={remove} />
              ))}
            </ul>
          )}

          <div className="button-row">
            <Link to={scanLink('lote')} className="secondary-button">Seguir escaneando</Link>
            {/* El resumen final con la barra de porcentaje llega en la fase 5. */}
            {items.length ? (
              <Link to="/resumen" className="primary-button">Finalizar</Link>
            ) : (
              <button type="button" className="primary-button" disabled>Finalizar</button>
            )}
          </div>
          {items.length > 0 && (
            <button type="button" className="text-button danger" onClick={clearAll}>
              Vaciar lote
            </button>
          )}
        </>
      )}

      {removed && (
        <div className="update-toast" role="status">
          <span>Carta quitada</span>
          <button type="button" className="small-button" onClick={undo}>Deshacer</button>
        </div>
      )}
    </main>
  );
}
