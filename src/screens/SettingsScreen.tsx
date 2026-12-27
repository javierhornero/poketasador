import { useEffect, useState } from 'react';
import ApiKeyForm from '../components/ApiKeyForm';
import AppUpdateSection from '../components/AppUpdateSection';
import EbayDomainSection from '../components/EbayDomainSection';
import InitialPercentSection from '../components/InitialPercentSection';
import LiveSection from '../components/LiveSection';
import TopBar from '../components/TopBar';
import { deleteSetting, getSetting, setSetting } from '../lib/db';
import { loadProvider } from '../lib/providerSettings';
import { PROVIDERS, type Provider } from '../lib/recognize';

// Ajustes: reconocimiento, eBay, porcentaje inicial y actualización de la app.
// Todo se guarda en IndexedDB, en el propio móvil.
export default function SettingsScreen() {
  const [provider, setProvider] = useState<Provider>();

  useEffect(() => {
    loadProvider().then((p) => setProvider(p.provider));
  }, []);

  async function choose(next: Provider) {
    await setSetting('provider', next);
    setProvider(next);
  }

  return (
    <main className="screen">
      <TopBar title="Ajustes" />

      <section className="settings-section">
        <h2>Reconocimiento de cartas</h2>
        {!provider && <p className="muted">Cargando…</p>}
        {provider && (
          <>
            <div className="segmented" role="radiogroup" aria-label="Proveedor de reconocimiento">
              {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={p === provider}
                  className={p === provider ? 'active' : ''}
                  onClick={() => choose(p)}
                >
                  {PROVIDERS[p].label}
                </button>
              ))}
            </div>
            {/* key: al cambiar de proveedor, la sección empieza de cero. */}
            <KeySection key={provider} provider={provider} />
          </>
        )}
      </section>

      <EbayDomainSection />
      <InitialPercentSection />
      <LiveSection />
      <AppUpdateSection />
    </main>
  );
}

function KeySection({ provider }: { provider: Provider }) {
  const info = PROVIDERS[provider];
  const [apiKey, setApiKey] = useState<string | null>(); // undefined = cargando, null = no hay
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    getSetting(info.keySetting).then((key) => setApiKey(key ?? null));
  }, [info.keySetting]);

  async function remove() {
    if (!window.confirm(`¿Borrar la clave de ${info.label} de este móvil? Tendrás que volver a introducirla para escanear.`)) return;
    await deleteSetting(info.keySetting);
    setApiKey(null);
  }

  return (
    <div className="key-section">
      <h3>Clave de {info.label}</h3>
      {apiKey === undefined && <p className="muted">Cargando…</p>}

      {apiKey && !editing && (
        <>
          {/* Solo se enseñan el principio y el final: la clave entera no se muestra nunca. */}
          <p className="key-preview">
            {apiKey.slice(0, 6)}…{apiKey.slice(-4)}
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
          provider={provider}
          onSaved={(key) => {
            setApiKey(key);
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
