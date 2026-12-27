import { Link } from 'react-router';
import { batchTotals, useBatch } from '../lib/batch';
import { scanLink } from '../lib/scan';

export default function Home() {
  const batch = useBatch();
  const inProgress = batchTotals(batch ?? []).count; // copias, no filas
  return (
    <main className="screen home">
      <header className="home-header">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="home-logo" />
        <h1>PokéTasador</h1>
        <p className="muted">Aplicación creada por javierhornero, no a la venta</p>
      </header>

      <nav className="home-modes">
        <Link to="/en-vivo" className="big-button go-live">
          <span className="big-button-title">En vivo</span>
          <span className="big-button-sub">Apunta y ve el precio de todas las cartas</span>
        </Link>
        <Link to={scanLink('carta')} className="big-button primary">
          <span className="big-button-title">Modo carta</span>
          <span className="big-button-sub">Tasa una carta suelta</span>
        </Link>
        <Link to={scanLink('lote')} className="big-button secondary">
          <span className="big-button-title">Modo lote</span>
          <span className="big-button-sub">
            {inProgress
              ? `Lote en curso: ${inProgress} ${inProgress === 1 ? 'carta' : 'cartas'}`
              : 'Escanea varias y suma el total'}
          </span>
        </Link>
        {inProgress > 0 && (
          <Link to="/lista" className="footer-link center">
            Ver la lista del lote
          </Link>
        )}
      </nav>

      <nav className="home-footer">
        <Link to="/buscar" className="footer-link">Buscar</Link>
        <Link to="/calculadora" className="footer-link">Calculadora</Link>
        <Link to="/historial" className="footer-link">Historial</Link>
        <Link to="/ajustes" className="footer-link">Ajustes</Link>
      </nav>
    </main>
  );
}
