import { Link } from 'react-router';
import { batchTotals, useBatch } from '../lib/batch';
import { formatEuro } from '../lib/format';

/** Barra del modo lote: cartas escaneadas, total acumulado y acceso a la lista. */
export default function BatchBar() {
  const items = useBatch();
  const totals = batchTotals(items ?? []);

  return (
    <div className="batch-bar" role="status" aria-live="polite">
      <div className="batch-bar-figures">
        <span className="batch-bar-count">
          {totals.count} {totals.count === 1 ? 'carta' : 'cartas'}
        </span>
        <strong className="batch-bar-total">{formatEuro(totals.total)}</strong>
        {totals.withoutPrice > 0 && <span className="muted batch-bar-missing">{totals.withoutPrice} sin precio</span>}
      </div>
      <Link to="/lista" className="secondary-button">Ver lista</Link>
    </div>
  );
}
