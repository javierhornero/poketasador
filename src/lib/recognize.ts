// Reconocimiento de la carta a partir de la foto, con el proveedor de IA que se
// elija en Ajustes (Claude o DeepSeek). La llamada se hace directamente desde el
// navegador con la clave del usuario, que solo vive en su móvil (IndexedDB).
//
// Lo común (qué datos se piden, cómo se validan, errores) está aquí. El código de
// cada proveedor está en su propio archivo y se carga con import() dinámico:
// solo se descarga el del proveedor que se usa, y solo al escanear.
import type { z as Zod } from 'zod';

export type Provider = 'claude' | 'deepseek';

export const PROVIDERS: Record<
  Provider,
  { label: string; keySetting: 'apiKey' | 'deepseekKey'; keyPlaceholder: string; keysUrl: string; keysSite: string }
> = {
  claude: {
    label: 'Claude',
    keySetting: 'apiKey',
    keyPlaceholder: 'sk-ant-…',
    keysUrl: 'https://console.anthropic.com/settings/keys',
    keysSite: 'console.anthropic.com → API Keys',
  },
  deepseek: {
    label: 'DeepSeek',
    keySetting: 'deepseekKey',
    keyPlaceholder: 'sk-…',
    keysUrl: 'https://platform.deepseek.com/api_keys',
    keysSite: 'platform.deepseek.com → API keys',
  },
};

export function isProvider(value: unknown): value is Provider {
  return value === 'claude' || value === 'deepseek';
}

export interface Recognition {
  isPokemonCard: boolean;
  language: 'en' | 'es' | 'ja' | 'other';
  /** Nombre tal como va impreso ("Charizard ex", "リザードンex"). */
  name: string;
  /** Nombre en inglés (para buscar si el impreso no aparece). */
  nameEn: string;
  /** Número de colección antes de la barra ("025"), "" si no se lee. */
  number: string;
  /** Lo que va tras la barra ("198", "S-P"), "" si no hay. */
  total: string;
  /** Código de expansión impreso ("SV2a", "PAL"), "" si no hay. */
  setCode: string;
  /** Año del copyright impreso abajo («©2023 Pokémon» → "2023"), "" si no se lee. */
  year: string;
  confidence: 'high' | 'medium' | 'low';
}

/** Error con un mensaje ya preparado para enseñar al usuario. */
export class RecognitionError extends Error {
  /** true si el fallo es de la clave (no válida o sin permisos): hay que cambiarla. */
  readonly badKey: boolean;
  constructor(message: string, badKey = false) {
    super(message);
    this.badKey = badKey;
  }
}

export const SYSTEM_PROMPT = `Identificas cartas del juego de cartas coleccionables Pokémon (Pokémon TCG) a partir de una foto hecha con el móvil.

Lee los datos impresos en la carta, tal como aparecen:
- name: el nombre de la carta en su idioma y alfabeto originales, con sufijos como "ex", "V", "VMAX", "GX" ("Charizard ex", "リザードンex", "Investigación de Profesores").
- name_en: el nombre oficial en inglés de esa carta, si lo conoces; si no, repite name.
- number y total: el número de colección, normalmente abajo a la izquierda o derecha, con forma "025/198". number es lo que va antes de la barra, con sus ceros y letras ("025", "TG05", "GG01"); total lo que va después ("198", "S-P"). Si no hay barra, total vacío.
- set_code: el código de la expansión, MUY importante para distinguir reimpresiones de la misma carta. En cartas inglesas y españolas modernas va abajo a la izquierda, junto a la letra de regulación y el idioma: "G PAL EN 012/193" → "PAL"; "H MEW ES" → "MEW". En japonesas va junto al número: "SV2a", "s12a", "SV-P". Solo el código, sin la letra de regulación ni el idioma. Si la carta no lleva código (cartas antiguas), vacío.
- year: el año del copyright de la línea más pequeña de abajo ("©2023 Pokémon / Nintendo…" → "2023"). Si hay varios años, el más reciente. Vacío si no se lee.
- language: "en" inglés, "es" español, "ja" japonés, "other" cualquier otro. Fíjate en los textos de reglas (HP/PS, Weakness/Debilidad, Retreat/Retirada, japonés).

confidence: "high" si has leído con claridad nombre y número; "medium" si alguno es dudoso; "low" si la foto está borrosa, cortada o no se lee.
Si la foto no es una carta Pokémon, is_pokemon_card = false y el resto vacío.
No inventes: si un dato no se lee, déjalo vacío.`;

/**
 * Esquema de la respuesta, el mismo para los dos proveedores. Recibe zod como
 * parámetro para que zod no entre en el código que se carga al abrir la app.
 */
export function recognitionSchema(z: typeof Zod) {
  return z.object({
    is_pokemon_card: z.boolean(),
    language: z.enum(['en', 'es', 'ja', 'other']),
    name: z.string(),
    name_en: z.string(),
    number: z.string(),
    total: z.string(),
    set_code: z.string(),
    year: z.string(),
    confidence: z.enum(['high', 'medium', 'low']),
  });
}

export type RecognitionOutput = Zod.infer<ReturnType<typeof recognitionSchema>>;

export function toRecognition(out: RecognitionOutput): Recognition {
  return {
    isPokemonCard: out.is_pokemon_card,
    language: out.language,
    name: out.name.trim(),
    nameEn: out.name_en.trim(),
    number: out.number.trim(),
    total: out.total.trim(),
    setCode: out.set_code.trim(),
    year: out.year.trim(),
    confidence: out.confidence,
  };
}

/** Comprueba que una clave funciona (sin gastar saldo). */
export async function verifyApiKey(provider: Provider, apiKey: string): Promise<void> {
  if (provider === 'claude') return (await import('./recognizeClaude')).verifyClaudeKey(apiKey);
  return (await import('./recognizeDeepseek')).verifyDeepseekKey(apiKey);
}

/** Manda la foto (JPEG en base64) al proveedor elegido y devuelve los datos leídos. */
export async function recognizeCard(
  provider: Provider,
  apiKey: string,
  jpegBase64: string,
  signal?: AbortSignal,
): Promise<Recognition> {
  if (provider === 'claude') return (await import('./recognizeClaude')).recognizeWithClaude(apiKey, jpegBase64, signal);
  return (await import('./recognizeDeepseek')).recognizeWithDeepseek(apiKey, jpegBase64, signal);
}
