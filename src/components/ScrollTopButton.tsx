import { useEffect, useState } from 'react';

/** A partir de cuánto desplazamiento (en pantallas) aparece el botón. */
const SHOW_AFTER_SCREENS = 1.5;

/**
 * Botón flotante «↑» que sube arriba del todo. Aparece solo cuando se ha bajado
 * bastante (listas largas: búsqueda, lote, historial). Sirve en todas las pantallas.
 */
export default function ScrollTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight * SHOW_AFTER_SCREENS);
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  if (!visible) return null;
  return (
    <button
      type="button"
      className="scroll-top-button"
      aria-label="Subir arriba del todo"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
    >
      ↑
    </button>
  );
}
