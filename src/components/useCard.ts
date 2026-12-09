import { useEffect, useState } from 'react';
import { getCard, isLang, peekCard, type CardDetail } from '../lib/tcgdex';

type Loaded = { key: string; card?: CardDetail; error?: string };

/**
 * Carga una carta de TCGdex por idioma e id (los parámetros de la ruta).
 * Si ya está en memoria se devuelve al instante, sin pintar «Cargando…».
 * Con `skip` no se pide nada (quien llama ya tiene la carta).
 */
export function useCard(langParam: string, id: string, skip = false): { card?: CardDetail; error?: string } {
  const lang = isLang(langParam) ? langParam : undefined;
  const key = `${langParam}|${id}`;
  const [loaded, setLoaded] = useState<Loaded>();

  useEffect(() => {
    if (skip || !lang || peekCard(lang, id)) return;
    const controller = new AbortController();
    getCard(lang, id, controller.signal)
      .then((card) => setLoaded({ key, card }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded({ key, error: err instanceof Error ? err.message : 'Error desconocido' });
      });
    return () => controller.abort();
  }, [lang, id, key, skip]);

  if (!lang) return { error: 'Enlace no válido.' };
  const card = peekCard(lang, id) ?? (loaded?.key === key ? loaded.card : undefined);
  return { card, error: !card && loaded?.key === key ? loaded.error : undefined };
}
