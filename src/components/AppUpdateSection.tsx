import { useState } from 'react';
import { checkForUpdate } from '../lib/appUpdate';

/** Fecha y hora de compilación, legible. */
const BUILD_DATE = new Date(__BUILD_DATE__).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

type Status = 'idle' | 'checking' | 'updating' | 'latest' | 'unsupported' | 'error';

const MESSAGES: Partial<Record<Status, string>> = {
  updating: 'Instalando la versión nueva…',
  latest: 'Ya tienes la última versión.',
  unsupported: 'Este navegador no permite actualizar desde aquí. Recarga la página.',
  error: 'No se ha podido comprobar. Revisa la conexión.',
};

export default function AppUpdateSection() {
  const [status, setStatus] = useState<Status>('idle');

  async function check() {
    setStatus('checking');
    try {
      setStatus(await checkForUpdate());
    } catch {
      setStatus('error');
    }
  }

  return (
    <section className="settings-section">
      <h2>Aplicación</h2>
      <p className="muted">Versión del {BUILD_DATE}</p>
      <button
        type="button"
        className="primary-button wide"
        onClick={check}
        disabled={status === 'checking' || status === 'updating'}
      >
        {status === 'checking' ? 'Buscando…' : 'Buscar actualización'}
      </button>
      {MESSAGES[status] && <p className={status === 'error' ? 'error-box' : 'muted center'}>{MESSAGES[status]}</p>}
    </section>
  );
}
