import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import TopBar from '../components/TopBar';
import { listHistory, type SavedBatch } from '../lib/db';
import { batchTotals } from '../lib/batch';
import { formatDateTime, formatEuro, formatWholeEuro } from '../lib/format';

// Historial: lotes guardados, del más reciente al más antiguo.
export default function HistoryScreen() {
  const [list, setList] = useState<SavedBatch[]>();

  useEffect(() => {
    listHistory().then(setList);
  }, []);

  return (
    <main className="screen">
      <TopBar title="Historial" />
      {!list && <p className="muted center">Cargando…</p>}
      {list?.length === 0 && <p className="muted center">Aún no has guardado ningún lote.</p>}
      {list && list.length > 0 && (
        <ul className="history-list">
          {list.map((b) => {
            const { count } = batchTotals(b.items);
            return (
            <li key={b.id}>
              <Link to={`/historial/${b.id}`} className="history-row">
                <span className="history-date">{formatDateTime(b.savedAt)}</span>
                <span className="muted">
                  {count} {count === 1 ? 'carta' : 'cartas'} · mercado {formatEuro(b.total)} · {b.percent} %
                </span>
                <strong className="history-amount">{formatWholeEuro(b.amount)}</strong>
              </Link>
            </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
