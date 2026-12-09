// Reconocimiento con Claude (API de Anthropic) usando el SDK oficial.
// Este archivo y el SDK solo se descargan si se usa Claude.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { recognitionSchema, RecognitionError, SYSTEM_PROMPT, toRecognition, type Recognition } from './recognize';

export const CLAUDE_MODEL = 'claude-opus-5-5';

function createClient(apiKey: string) {
  return new Anthropic({
    apiKey,
    // Permite usar el SDK desde el navegador (añade la cabecera
    // anthropic-dangerous-direct-browser-access). Aceptable en una app personal:
    // la clave es del propio usuario y solo vive en su móvil.
    dangerouslyAllowBrowser: true,
    // En la tienda no se puede esperar mucho: 30 s como máximo y un solo reintento.
    timeout: 30_000,
    maxRetries: 1,
  });
}

/** Comprueba que una clave funciona. Consultar un modelo no gasta tokens. */
export async function verifyClaudeKey(apiKey: string): Promise<void> {
  const client = createClient(apiKey);
  try {
    await client.models.retrieve(CLAUDE_MODEL);
  } catch (err) {
    throw toRecognitionError(err);
  }
}

/** Manda la foto (JPEG en base64) a Claude y devuelve los datos leídos. */
export async function recognizeWithClaude(apiKey: string, jpegBase64: string, signal?: AbortSignal): Promise<Recognition> {
  const client = createClient(apiKey);

  // Con «structured outputs» la API garantiza que Claude responde con un JSON
  // que cumple exactamente este esquema.
  const schema = recognitionSchema(z);

  try {
    const response = await client.beta.messages.parse(
      {
        model: CLAUDE_MODEL,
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
    return toRecognition(out);
  } catch (err) {
    if (signal?.aborted) throw err;
    throw toRecognitionError(err);
  }
}

/** Traduce los errores del SDK (clases tipadas, de más concreta a más general) a mensajes en español. */
function toRecognitionError(err: unknown): RecognitionError {
  if (err instanceof RecognitionError) return err;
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
