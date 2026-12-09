interface Props {
  value: number;
  onChange: (value: number) => void;
  label: string;
}

/** Barra de porcentaje de 0 a 100 en pasos de 1. */
export default function PercentSlider({ value, onChange, label }: Props) {
  return (
    <label className="percent-slider">
      <span className="percent-slider-head">
        <span>{label}</span>
        <strong>{value} %</strong>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        // Pinta la parte recorrida de la barra (Safari no tiene ::-moz-range-progress).
        style={{ '--fill': `${value}%` } as React.CSSProperties}
      />
    </label>
  );
}
