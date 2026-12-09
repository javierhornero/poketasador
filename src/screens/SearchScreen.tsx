import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import CardImage from '../components/CardImage';
import TopBar from '../components/TopBar';
import { isLang, LANGS, peekSearch, searchCards, type CardSummary, type Lang } from '../lib/tcgdex';

const HINTS: Record<Lang, string> = {
  en: 'Ej.: pikachu · charizard 4/102 · 025/198',
  es: 'Ej.: pikachu · charizard 4/102 · 025/198',
  ja: 'Escribe el Pokémon en español o inglés. Ej.: pikachu · charizard ex · mega gengar · 025/165',
};

const NO_RESULTS: Record<Lang, string> = {
  en: 'No hay cartas que coincidan. Prueba con otro nombre, otro idioma o solo el número.',
  es: 'No hay cartas que coincidan. Prueba con otro nombre, otro idioma o solo el número.',
  ja: 'No hay cartas que coincidan. Los nombres que se traducen son solo de Pokémon: entrenadores, objetos y energías búscalos por número (025/165).',
};

type Loaded = { key: string; results?: CardSummary[]; error?: string };

// La búsqueda vive en la URL (#/buscar?q=pikachu&lang=es): al volver atrás desde
// una ficha, la pantalla se reconstruye con la misma búsqueda y resultados.
export default function SearchScreen() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const langParam = params.get('lang');
  const lang: Lang = isLang(langParam) ? langParam : 'en';
  const key = `${lang}|${query}`;

  const [text, setText] = useState(query);
  const [loaded, setLoaded] = useState<Loaded>();

  // Si la búsqueda de la URL cambia (enlace, atrás/adelante), el campo de texto la sigue.
  // Patrón de React «ajustar estado al cambiar una prop»: se hace durante el render,
  // sin useEffect, para no pintar un fotograma con el texto viejo.
  const [syncedQuery, setSyncedQuery] = useState(query);
  if (query !== syncedQuery) {
    setSyncedQuery(query);
    setText(query);
  }

  useEffect(() => {
    if (!query || peekSearch(lang, query)) return;
    // AbortController: si cambia la búsqueda antes de que responda la anterior,
    // se cancela la vieja para que su respuesta no pise a la nueva.
    const controller = new AbortController();
    searchCards(lang, query, controller.signal)
      .then((results) => setLoaded({ key, results }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded({ key, error: err instanceof Error ? err.message : 'Error desconocido' });
      });
    return () => controller.abort();
  }, [lang, query, key]);

  // Lo que se pinta sale de la caché si ya está; si no, de la última respuesta de esta búsqueda.
  const cached = query ? peekSearch(lang, query) : undefined;
  const current = loaded?.key === key ? loaded : undefined;
  const results = cached ?? current?.results;
  const error = !results ? current?.error : undefined;
  const loading = !!query && !results && !error;

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (q) setParams({ q, lang }, { replace: true });
    // En el iPhone, quitar el foco cierra el teclado y deja ver los resultados.
    (document.activeElement as HTMLElement | null)?.blur();
  }

  function changeLang(next: Lang) {
    setParams(query ? { q: query, lang: next } : { lang: next }, { replace: true });
  }

  return (
    <main className="screen">
      <TopBar title="Buscar carta" />

      <div className="segmented" role="radiogroup" aria-label="Idioma de la carta">
        {LANGS.map((l) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={l.id === lang}
            className={l.id === lang ? 'active' : ''}
            onClick={() => changeLang(l.id)}
          >
            {l.label}
          </button>
        ))}
      </div>

      <form className="search-form" onSubmit={submit} role="search">
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Nombre o número"
          aria-label="Nombre o número de la carta"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="search-button" disabled={!text.trim()}>
          Buscar
        </button>
      </form>

      {!query && <p className="muted center">{HINTS[lang]}</p>}
      {loading && <p className="muted center">Buscando…</p>}
      {error && <p className="error-box">{error}</p>}
      {results && results.length === 0 && (
        <p className="muted center">{NO_RESULTS[lang]}</p>
      )}

      {results && results.length > 0 && (
        <>
          <p className="muted result-count">
            {results.length} {results.length === 1 ? 'carta' : 'cartas'}
          </p>
          <ul className="result-list">
            {results.map((card) => (
              <li key={card.id}>
                <Link to={`/ficha/${card.lang}/${encodeURIComponent(card.id)}`} className="result-row">
                  <CardImage key={card.image} image={card.image} quality="low" name={card.name} number={card.printedNumber} className="thumb" />
                  <span className="result-text">
                    <span className="result-name">{card.name}</span>
                    {card.nameHint && <span className="name-hint">{card.nameHint}</span>}
                    <span className="muted">{card.setName}</span>
                    <span className="muted">{card.printedNumber}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
