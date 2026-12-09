import { useState, type FormEvent } from 'react';
import { setSetting } from '../lib/db';
import { PROVIDERS, verifyApiKey, type Provider } from '../lib/recognize';

// Pide la clave del proveedor de reconocimiento, comprueba que funciona y la
// guarda en el móvil (IndexedDB). Se usa la primera vez que se escanea y en Ajustes.
export default function ApiKeyForm({ provider, onSaved }: { provider: Provider; onSaved: (key: string) => void }) {
  const info = PROVIDERS[provider];
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<'idle' | 'checking' | 'error'>('idle');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const key = value.trim();
    if (!key) return;
    setStatus('checking');
    try {
      await verifyApiKey(provider, key);
      await setSetting(info.keySetting, key);
      onSaved(key);
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'No se ha podido comprobar la clave.');
    }
  }

  return (
    <form className="api-key-form" onSubmit={submit}>
      <p className="muted">
        Para reconocer las cartas, la app manda la foto a {info.label} con tu clave de su API. Créala en{' '}
        <a href={info.keysUrl} target="_blank" rel="noopener noreferrer">
          {info.keysSite}
        </a>
        . Se guarda solo en este móvil.
      </p>
      <input
        type="text"
        className="text-input"
        placeholder={info.keyPlaceholder}
        aria-label={`Clave de la API de ${info.label}`}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      {status === 'error' && <p className="error-box">{error}</p>}
      <button type="submit" className="primary-button" disabled={!value.trim() || status === 'checking'}>
        {status === 'checking' ? 'Comprobando…' : 'Guardar clave'}
      </button>
    </form>
  );
}
