import { MAX_QUANTITY } from '../lib/scan';

interface Props {
  value: number;
  onChange: (value: number) => void;
  /** Botones más pequeños (en las filas de la lista). */
  compact?: boolean;
}

/** − 4 + : copias de una carta. El número también se puede escribir directamente. */
export default function QuantityStepper({ value, onChange, compact }: Props) {
  const set = (n: number) => onChange(Math.min(MAX_QUANTITY, Math.max(1, Math.round(n))));
  return (
    <div className={`quantity-stepper ${compact ? 'compact' : ''}`}>
      <button type="button" onClick={() => set(value - 1)} disabled={value <= 1} aria-label="Una copia menos">
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_QUANTITY}
        value={value}
        aria-label="Copias"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value && Number.isFinite(n)) set(n);
        }}
      />
      <button type="button" onClick={() => set(value + 1)} disabled={value >= MAX_QUANTITY} aria-label="Una copia más">
        +
      </button>
    </div>
  );
}
