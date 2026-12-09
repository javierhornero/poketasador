import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import CardImage from '../components/CardImage';
import TopBar from '../components/TopBar';
import { cardLink, scanBackLink, scanContextFrom, scanParams } from '../lib/scan';
import { loadPokemonNames, suggestNames, type NameIndex } from '../lib/pokemonNames';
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
  // Si se llega desde el escaneo (?modo=…), elegir una carta lleva a confirmarla;
  // el contexto del escaneo se conserva en la URL al cambiar la búsqueda.
  const scan = scanContextFrom(params);
  const extra: Record<string, string> = scan ? scanParams(scan) : {};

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

  // Autocompletado: la tabla de nombres se carga al abrir la pantalla y las
  // sugerencias se calculan al escribir. Se ocultan cuando el texto ya es la
  // búsqueda lanzada (al elegir una sugerencia o pulsar Buscar).
  const [names, setNames] = useState<NameIndex | null>(null);
  useEffect(() => {
    let active = true;
    loadPokemonNames()
      .then((index) => active && setNames(index))
      .catch(() => {}); // sin tabla, simplemente no hay sugerencias
    return () => {
      active = false;
    };
  }, []);
  const suggestions = useMemo(
    () => (names && text.trim() !== query ? suggestNames(names, text, lang) : []),
    [names, text, query, lang],
  );

  function runSearch(value: string) {
    const q = value.trim();
    if (q) setParams({ q, lang, ...extra }, { replace: true });
    // En el iPhone, quitar el foco cierra el teclado y deja ver los resultados.
    (document.activeElement as HTMLElement | null)?.blur();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    runSearch(text);
  }

  function pickSuggestion(value: string) {
    setText(value);
    runSearch(value);
  }

  function changeLang(next: Lang) {
    setParams(query ? { q: query, lang: next, ...extra } : { lang: next, ...extra }, { replace: true });
  }

  return (
    <main className="screen">
      <TopBar title="Buscar carta" backTo={scan && scanBackLink(scan)} />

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

      <div className="search-box">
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
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestions.length > 0}
            aria-controls="name-suggestions"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="search-button" disabled={!text.trim()}>
            Buscar
          </button>
        </form>

        {suggestions.length > 0 && (
          <ul className="suggestions" id="name-suggestions" role="listbox" aria-label="Sugerencias">
            {suggestions.map((s) => (
              <li key={s.dex} role="option" aria-selected={false}>
                <button type="button" onClick={() => pickSuggestion(s.text)}>
                  <span className="suggestion-label">{s.label}</span>
                  {s.secondary.length > 0 && <span className="muted">{s.secondary.join(' · ')}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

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
                <Link to={cardLink(card, scan)} replace={!!scan} className="result-row">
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
