// Reconocimiento con DeepSeek. Su API no tiene SDK propio para navegador, así que
// se llama con fetch. Diferencias con Claude:
// - Solo garantiza «JSON válido» (response_format json_object), no un esquema
//   concreto: la respuesta se valida aquí con zod.
// - Solo el modelo deepseek-flash acepta imágenes.
import { z } from 'zod';
import { recognitionSchema, RecognitionError, SYSTEM_PROMPT, toRecognition, type Recognition } from './recognize';

const BASE_URL = 'https://api.deepseek.com';
const MODEL = 'deepseek-flash';
const TIMEOUT_MS = 30_000;

// DeepSeek pide que el prompt diga «json» y dé un ejemplo de la salida.
const JSON_INSTRUCTIONS = `

Responde solo con un objeto json con exactamente estos campos, por ejemplo:
{"is_pokemon_card": true, "language": "en", "name": "Charizard ex", "name_en": "Charizard ex", "number": "006", "total": "165", "set_code": "MEW", "year": "2023", "confidence": "high"}`;

/** fetch con la clave, límite de tiempo y errores traducidos. */
async function call(apiKey: string, path: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    if (timeout.aborted) throw new RecognitionError('El reconocimiento ha tardado demasiado. Repite la foto o búscala a mano.');
    throw new RecognitionError('Sin conexión con el servicio de reconocimiento. Comprueba la cobertura.');
  }
  if (!response.ok) throw await httpError(response);
  return response.json();
}

async function httpError(response: Response): Promise<RecognitionError> {
  switch (response.status) {
    case 401:
      return new RecognitionError('La clave de DeepSeek no es válida.', true);
    case 402:
      return new RecognitionError('Tu cuenta de DeepSeek no tiene saldo. Recárgalo en platform.deepseek.com.');
    case 429:
      return new RecognitionError('Demasiadas peticiones seguidas. Espera unos segundos y repite.');
    case 500:
    case 503:
      return new RecognitionError('DeepSeek está saturado. Inténtalo de nuevo en un momento.');
  }
  // 400/422 y demás: el mensaje de la API explica qué ha fallado.
  const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  return new RecognitionError(`DeepSeek ha rechazado la petición (${response.status}): ${body?.error?.message ?? response.statusText}`);
}

/** Comprueba la clave pidiendo la lista de modelos (no gasta saldo). */
export async function verifyDeepseekKey(apiKey: string): Promise<void> {
  await call(apiKey, '/models', { method: 'GET' });
}

interface ChatResponse {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
}

export async function recognizeWithDeepseek(apiKey: string, jpegBase64: string, signal?: AbortSignal): Promise<Recognition> {
  const data = (await call(
    apiKey,
    '/chat/completions',
    {
      method: 'POST',
      body: JSON.stringify({
        model: MODEL,
        // Sin «modo razonamiento»: leer una carta no lo necesita y así responde antes.
        thinking: { type: 'disabled' },
        response_format: { type: 'json_object' },
        max_tokens: 1000,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT + JSON_INSTRUCTIONS },
          {
            role: 'user',
            content: [
              // detail "high": conservar la resolución para leer el número pequeño.
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpegBase64}`, detail: 'high' } },
              { type: 'text', text: 'Identifica esta carta.' },
            ],
          },
        ],
      }),
    },
    signal,
  )) as ChatResponse;

  const choice = data.choices?.[0];
  if (choice?.finish_reason === 'content_filter') {
    throw new RecognitionError('No se ha podido analizar esta foto. Prueba a repetirla.');
  }
  let json: unknown;
  try {
    json = JSON.parse(choice?.message?.content ?? '');
  } catch {
    json = undefined;
  }
  const parsed = recognitionSchema(z).safeParse(json);
  if (!parsed.success) throw new RecognitionError('La respuesta del reconocimiento no se ha podido leer. Repite la foto.');
  return toRecognition(parsed.data);
}
