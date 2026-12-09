import { useEffect, useState } from 'react';
import { getSetting } from '../lib/db';

export const DEFAULT_PERCENT = 50;

/** Porcentaje inicial de Ajustes; undefined mientras se lee. */
export function useInitialPercent(): number | undefined {
  const [value, setValue] = useState<number>();
  useEffect(() => {
    getSetting('initialPercent').then((saved) => setValue(saved ?? DEFAULT_PERCENT));
  }, []);
  return value;
}
