import { useEffect, useReducer, useState } from 'react';
import PercentSlider from '../components/PercentSlider';
import TopBar from '../components/TopBar';
import { useInitialPercent } from '../components/useInitialPercent';
import { calcReducer, EMPTY_CALC, evaluate, formatNumber } from '../lib/calc';
import { formatEuro } from '../lib/format';

const KEYS = [
  ['C', '⌫', '÷', '×'],
  ['7', '8', '9', '−'],
  ['4', '5', '6', '+'],
  ['1', '2', '3', '='],
  ['0', ','],
];

// Teclado físico (PC) → teclas de la calculadora.
const KEYBOARD: Record<string, string> = {
  '+': '+', '-': '−', '*': '×', x: '×', '/': '÷', ',': ',', '.': ',',
  Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', Delete: 'C',
};

// Calculadora con la barra de porcentaje debajo: el resultado al porcentaje
// elegido se recalcula mientras se escribe o se mueve la barra.
export default function CalculatorScreen() {
  const initial = useInitialPercent();
  const [{ expr }, key] = useReducer(calcReducer, EMPTY_CALC);
  const [percentOn, setPercentOn] = useState(true);
  const [percent, setPercent] = useState<number>();

  const result = evaluate(expr);
  const pct = percent ?? initial;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      const k = /^\d$/.test(e.key) ? e.key : KEYBOARD[e.key];
      if (!k) return;
      e.preventDefault();
      key(k);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main className="screen calculator">
      <TopBar title="Calculadora" />

      <section className="calc-display" aria-live="polite">
        <span className="calc-expr">{expr || '0'}</span>
        <strong className="calc-result">{result === null ? (expr ? '—' : '0') : formatNumber(result)}</strong>
      </section>

      <div className="calc-keys">
        {KEYS.flat().map((k) => (
          <button
            key={k}
            type="button"
            className={`calc-key ${/^[\d,]$/.test(k) ? '' : 'op'} ${k === '=' ? 'equals' : ''} ${k === '0' ? 'zero' : ''} ${k === 'C' ? 'clear' : ''}`}
            onClick={() => key(k)}
            aria-label={{ C: 'Borrar todo', '⌫': 'Borrar', ',': 'Coma decimal' }[k]}
          >
            {k}
          </button>
        ))}
      </div>

      <section className="summary-box calc-percent">
        <label className="switch-field calc-switch">
          <input type="checkbox" checked={percentOn} onChange={(e) => setPercentOn(e.target.checked)} />
          <span>Porcentaje {percentOn ? 'activado' : 'desactivado'}</span>
        </label>
        {percentOn && pct !== undefined && (
          <>
            <PercentSlider label="Porcentaje" value={pct} onChange={setPercent} />
            <span className="muted">Al {pct} %</span>
            <strong className="summary-amount">{result === null ? '—' : formatEuro(Math.round(result * pct) / 100)}</strong>
          </>
        )}
      </section>
    </main>
  );
}
