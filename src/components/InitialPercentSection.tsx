import { useEffect, useRef, useState } from 'react';
import { setSetting } from '../lib/db';
import PercentSlider from './PercentSlider';
import { useInitialPercent } from './useInitialPercent';

/** Ajuste: porcentaje con el que empieza la barra del resumen en cada lote nuevo. */
export default function InitialPercentSection() {
  const saved = useInitialPercent();
  const [value, setValue] = useState<number>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Al mover la barra se guarda cuando se deja de mover (no en cada paso).
  function change(next: number) {
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSetting('initialPercent', next), 300);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  const current = value ?? saved;
  return (
    <section className="settings-section">
      <h2>Porcentaje inicial del resumen</h2>
      <p className="muted">Con el que empieza la barra en cada lote nuevo.</p>
      {current !== undefined && <PercentSlider label="Porcentaje" value={current} onChange={change} />}
    </section>
  );
}
