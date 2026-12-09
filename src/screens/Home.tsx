import { Link } from 'react-router';

export default function Home() {
  return (
    <main className="screen home">
      <header className="home-header">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="home-logo" />
        <h1>PokéTasador</h1>
        <p className="muted">Aplicación creada por javierhornero, no a la venta</p>
      </header>

      <nav className="home-modes">
        <Link to="/escanear?modo=carta" className="big-button primary">
          <span className="big-button-title">Modo carta</span>
          <span className="big-button-sub">Tasa una carta suelta</span>
        </Link>
        <Link to="/lote" className="big-button secondary">
          <span className="big-button-title">Modo lote</span>
          <span className="big-button-sub">Escanea varias y suma el total</span>
        </Link>
      </nav>

      <nav className="home-footer">
        <Link to="/buscar" className="footer-link">Buscar</Link>
        <Link to="/historial" className="footer-link">Historial</Link>
        <Link to="/ajustes" className="footer-link">Ajustes</Link>
      </nav>
    </main>
  );
}
