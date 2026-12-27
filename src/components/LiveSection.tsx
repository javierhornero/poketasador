import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../lib/db';

export const GOOD_CARD_DEFAULT = 20;

/** Ajustes del modo en vivo: desde qué precio una carta sale en verde. */
export default function LiveSection() {
  const [value, setValue] = useState<string>();

  useEffect(() => {
    getSetting('goodCardFrom').then((v) => setValue(String(v ?? GOOD_CARD_DEFAULT)));
  }, []);

  function change(text: string) {
    setValue(text);
    const n = Number(text.replace(',', '.'));
    if (text.trim() && Number.isFinite(n) && n >= 0) setSetting('goodCardFrom', n);
  }

  return (
    <section className="settings-section">
      <h2>Modo en vivo</h2>
      <label className="field">
        <span>Carta buena desde (€): sale en verde</span>
        <input type="text" inputMode="decimal" value={value ?? ''} onChange={(e) => change(e.target.value)} />
      </label>
    </section>
  );
}
