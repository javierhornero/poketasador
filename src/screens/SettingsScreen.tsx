import { useEffect, useState } from 'react';
import ApiKeyForm from '../components/ApiKeyForm';
import TopBar from '../components/TopBar';
import { deleteSetting, getSetting } from '../lib/db';

// Ajustes. De momento solo la clave de la API; el dominio de eBay y el
// porcentaje inicial llegan en la fase 5.
export default function SettingsScreen() {
  const [apiKey, setApiKey] = useState<string | null>(); // undefined = cargando, null = no hay
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    getSetting('apiKey').then((key) => setApiKey(key ?? null));
  }, []);

  async function remove() {
    if (!window.confirm('¿Borrar la clave de este móvil? Tendrás que volver a introducirla para escanear.')) return;
    await deleteSetting('apiKey');
    setApiKey(null);
  }

  return (
    <main className="screen">
      <TopBar title="Ajustes" />

      <section className="settings-section">
        <h2>Clave de la API de reconocimiento</h2>
        {apiKey === undefined && <p className="muted">Cargando…</p>}

        {apiKey && !editing && (
          <>
            {/* Solo se enseñan el principio y el final: la clave entera no se muestra nunca. */}
            <p className="key-preview">
              {apiKey.slice(0, 7)}…{apiKey.slice(-4)}
            </p>
            <div className="button-row">
              <button type="button" className="secondary-button" onClick={() => setEditing(true)}>
                Cambiar
              </button>
              <button type="button" className="secondary-button danger" onClick={remove}>
                Borrar
              </button>
            </div>
          </>
        )}

        {(apiKey === null || editing) && (
          <ApiKeyForm
            onSaved={(key) => {
              setApiKey(key);
              setEditing(false);
            }}
          />
        )}
      </section>
    </main>
  );
}
