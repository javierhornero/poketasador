// Reconocimiento de la carta con Claude (API de Anthropic), llamada directamente
// desde el navegador con la clave que el usuario guarda en Ajustes.
//
// El SDK y zod se cargan con import() dinámico: solo se descargan al escanear,
// no al abrir la app.

export const MODEL = 'claude-opus-5-5';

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

const SYSTEM_PROMPT = `Identificas cartas del juego de cartas coleccionables Pokémon (Pokémon TCG) a partir de una foto hecha con el móvil.

Lee los datos impresos en la carta, tal como aparecen:
- name: el nombre de la carta en su idioma y alfabeto originales, con sufijos como "ex", "V", "VMAX", "GX" ("Charizard ex", "リザードンex", "Investigación de Profesores").
- name_en: el nombre oficial en inglés de esa carta, si lo conoces; si no, repite name.
- number y total: el número de colección, normalmente abajo a la izquierda o derecha, con forma "025/198". number es lo que va antes de la barra, con sus ceros y letras ("025", "TG05", "GG01"); total lo que va después ("198", "S-P"). Si no hay barra, total vacío.
- set_code: el código de expansión impreso junto al número ("SV2a", "PAL", "OBF"), o vacío.
- language: "en" inglés, "es" español, "ja" japonés, "other" cualquier otro. Fíjate en los textos de reglas (HP/PS, Weakness/Debilidad, Retreat/Retirada, japonés).

confidence: "high" si has leído con claridad nombre y número; "medium" si alguno es dudoso; "low" si la foto está borrosa, cortada o no se lee.
Si la foto no es una carta Pokémon, is_pokemon_card = false y el resto vacío.
No inventes: si un dato no se lee, déjalo vacío.`;

async function createClient(apiKey: string) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  return new Anthropic({
    apiKey,
    // Permite usar el SDK desde el navegador (añade la cabecera
    // anthropic-dangerous-direct-browser-access). Aceptable en una app personal:
    // la clave es del propio usuario y solo vive en su móvil.
    dangerouslyAllowBrowser: true,
    // Mientras se negocia no se puede esperar mucho: 30 s y un solo reintento.
    timeout: 30_000,
    maxRetries: 1,
  });
}

/** Comprueba que una clave funciona. Consultar un modelo no gasta tokens. */
export async function verifyApiKey(apiKey: string): Promise<void> {
  const client = await createClient(apiKey);
  try {
    await client.models.retrieve(MODEL);
  } catch (err) {
    throw await toRecognitionError(err);
  }
}

/** Manda la foto (JPEG en base64) a Claude y devuelve los datos leídos. */
export async function recognizeCard(apiKey: string, jpegBase64: string, signal?: AbortSignal): Promise<Recognition> {
  const [client, { z }, { betaZodOutputFormat }] = await Promise.all([
    createClient(apiKey),
    import('zod'),
    import('@anthropic-ai/sdk/helpers/beta/zod'),
  ]);

  // Esquema de la respuesta: con «structured outputs» la API garantiza que
  // Claude responde con un JSON que cumple exactamente este esquema.
  const schema = z.object({
    is_pokemon_card: z.boolean(),
    language: z.enum(['en', 'es', 'ja', 'other']),
    name: z.string(),
    name_en: z.string(),
    number: z.string(),
    total: z.string(),
    set_code: z.string(),
    confidence: z.enum(['high', 'medium', 'low']),
  });

  try {
    const response = await client.beta.messages.parse(
      {
        model: MODEL,
        max_tokens: 4096,
        // Leer una carta es una tarea sencilla: esfuerzo bajo = más rápido y barato.
        output_config: { effort: 'low', format: betaZodOutputFormat(schema) },
        // Si el modelo rechazara la petición por error, el servidor la repite con
        // otro modelo automáticamente.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
              { type: 'text', text: 'Identifica esta carta.' },
            ],
          },
        ],
      },
      { signal },
    );

    if (response.stop_reason === 'refusal') {
      throw new RecognitionError('No se ha podido analizar esta foto. Prueba a repetirla.');
    }
    const out = response.parsed_output;
    if (!out) throw new RecognitionError('La respuesta del reconocimiento no se ha podido leer. Repite la foto.');
    return {
      isPokemonCard: out.is_pokemon_card,
      language: out.language,
      name: out.name.trim(),
      nameEn: out.name_en.trim(),
      number: out.number.trim(),
      total: out.total.trim(),
      setCode: out.set_code.trim(),
      confidence: out.confidence,
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    throw await toRecognitionError(err);
  }
}

/** Traduce los errores del SDK (clases tipadas, de más concreta a más general) a mensajes en español. */
async function toRecognitionError(err: unknown): Promise<RecognitionError> {
  if (err instanceof RecognitionError) return err;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  if (err instanceof Anthropic.AuthenticationError) {
    return new RecognitionError('La clave de la API no es válida.', true);
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return new RecognitionError('Esta clave no tiene permiso para usar el modelo.', true);
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new RecognitionError('Demasiadas peticiones seguidas. Espera unos segundos y repite.');
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new RecognitionError('El reconocimiento ha tardado demasiado. Repite la foto o búscala a mano.');
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new RecognitionError('Sin conexión con el servicio de reconocimiento. Comprueba la cobertura.');
  }
  if (err instanceof Anthropic.InternalServerError) {
    // 500, 529 (saturado)…: problema temporal del servicio.
    return new RecognitionError('El servicio de reconocimiento está saturado. Inténtalo de nuevo en un momento.');
  }
  if (err instanceof Anthropic.BadRequestError) {
    // Por ejemplo, saldo insuficiente en la cuenta de Anthropic: el mensaje de la API lo explica.
    return new RecognitionError(`La API ha rechazado la petición: ${err.message}`);
  }
  if (err instanceof Anthropic.APIError) {
    return new RecognitionError(`Error de la API (${err.status ?? '?'}): ${err.message}`);
  }
  return new RecognitionError('Error inesperado en el reconocimiento.');
}
