import { Link } from 'react-router';

// Pantalla provisional para las secciones que se construyen en fases posteriores.
export default function Placeholder({ title, phase }: { title: string; phase: string }) {
  return (
    <main className="screen">
      <header className="top-bar">
        <Link to="/" className="back-link" aria-label="Volver al inicio">‹ Inicio</Link>
        <h1>{title}</h1>
      </header>
      <p className="muted center">Esta pantalla llega en {phase}.</p>
    </main>
  );
}
