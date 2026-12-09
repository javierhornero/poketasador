import { useLocation, useNavigate } from 'react-router';

// Barra superior con botón «atrás». Si se llegó a la pantalla desde dentro de la app,
// vuelve a la anterior (conservando, por ejemplo, la búsqueda); si se abrió
// directamente (location.key === 'default'), va al inicio.
// Con `backTo` va siempre a esa ruta, sustituyendo la actual en el historial
// (se usa en el recorrido del escaneo, que no apila pantallas).
export default function TopBar({ title, backTo }: { title: string; backTo?: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const cameFromApp = location.key !== 'default';

  return (
    <header className="top-bar">
      <button
        type="button"
        className="back-link"
        aria-label="Volver"
        onClick={() => {
          if (backTo) navigate(backTo, { replace: true });
          else if (cameFromApp) navigate(-1);
          else navigate('/');
        }}
      >
        ‹ Volver
      </button>
      <h1>{title}</h1>
    </header>
  );
}
