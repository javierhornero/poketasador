import { getSetting } from './db';
import { isProvider, PROVIDERS, type Provider } from './recognize';

/** Proveedor elegido en Ajustes (Claude si no se ha elegido) y su clave, si está guardada. */
export async function loadProvider(): Promise<{ provider: Provider; apiKey: string | null }> {
  const saved = await getSetting('provider');
  const provider: Provider = isProvider(saved) ? saved : 'claude';
  const apiKey = (await getSetting(PROVIDERS[provider].keySetting)) ?? null;
  return { provider, apiKey };
}
