// Genera src/data/pokemon-names.json: los nombres de todos los Pokémon en
// inglés, español y japonés, a partir de los datos públicos de PokéAPI.
// Se usa para buscar cartas japonesas escribiendo el nombre en español o inglés.
//
// Ejecutar con `npm run names` cuando salgan Pokémon nuevos.
import { writeFile } from 'node:fs/promises';

const CSV_URL = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv';
// Identificadores de idioma de PokéAPI (languages.csv).
const LANG = { ja: '11', es: '7', en: '9' };

const res = await fetch(CSV_URL);
if (!res.ok) throw new Error(`No se pudo descargar el CSV (${res.status})`);
const csv = await res.text();

/** @type {Map<number, { en?: string, es?: string, ja?: string }>} */
const species = new Map();
for (const line of csv.split('\n').slice(1)) {
  // Columnas: pokemon_species_id, local_language_id, name, genus. El nombre no lleva comas.
  const [id, langId, name] = line.split(',');
  const lang = Object.keys(LANG).find((k) => LANG[k] === langId);
  if (!lang || !name) continue;
  const entry = species.get(Number(id)) ?? {};
  entry[lang] = name.trim();
  species.set(Number(id), entry);
}

// Formato compacto: [número de Pokédex, inglés, español, japonés].
const rows = [...species.entries()]
  .filter(([, n]) => n.en && n.ja)
  .sort(([a], [b]) => a - b)
  .map(([id, n]) => [id, n.en, n.es ?? n.en, n.ja]);

await writeFile(new URL('../src/data/pokemon-names.json', import.meta.url), JSON.stringify(rows) + '\n');
console.log(`pokemon-names.json: ${rows.length} Pokémon`);
