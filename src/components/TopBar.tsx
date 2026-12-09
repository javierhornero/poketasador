import { useLocation, useNavigate } from 'react-router';

// Barra superior con botón «atrás». Si se llegó a la pantalla desde dentro de la app,
// vuelve a la anterior (conservando, por ejemplo, la búsqueda); si se abrió
// directamente (location.key === 'default'), va al inicio.
export default function TopBar({ title }: { title: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const cameFromApp = location.key !== 'default';

  return (
    <header className="top-bar">
      <button
        type="button"
        className="back-link"
        aria-label="Volver"
        onClick={() => (cameFromApp ? navigate(-1) : navigate('/'))}
      >
        ‹ Volver
      </button>
      <h1>{title}</h1>
    </header>
  );
}
