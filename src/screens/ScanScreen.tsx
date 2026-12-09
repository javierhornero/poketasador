import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import ApiKeyForm from '../components/ApiKeyForm';
import Camera from '../components/Camera';
import CardImage from '../components/CardImage';
import TopBar from '../components/TopBar';
import { loadProvider } from '../lib/providerSettings';
import { identify, type Identification } from '../lib/identify';
import type { PreparedPhoto } from '../lib/image';
import { PROVIDERS, recognizeCard, RecognitionError, type Provider } from '../lib/recognize';
import { cardLink, isScanMode, type ScanMode } from '../lib/scan';

type Step =
  | { kind: 'camera' }
  | { kind: 'working'; photo: PreparedPhoto; label: string }
  | { kind: 'candidates'; photo: PreparedPhoto; result: Identification }
  | { kind: 'error'; photo: PreparedPhoto; message: string; badKey: boolean };

// Escanear: cámara → reconocimiento con Claude → búsqueda en TCGdex → candidatas.
// Si hay una sola candidata clara se pasa directamente a confirmarla.
export default function ScanScreen() {
  const [params] = useSearchParams();
  const modo = params.get('modo');
  const navigate = useNavigate();
  const [provider, setProvider] = useState<Provider>('claude');
  const [apiKey, setApiKey] = useState<string | null>(); // undefined = cargando
  const [step, setStep] = useState<Step>({ kind: 'camera' });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    loadProvider().then((p) => {
      setProvider(p.provider);
      setApiKey(p.apiKey);
    });
    // Al salir de la pantalla se cancela el reconocimiento en curso.
    return () => controllerRef.current?.abort();
  }, []);

  // Las fotos se muestran con una URL temporal (blob:); hay que liberarla al cambiar de foto.
  const photoUrl = step.kind === 'camera' ? undefined : step.photo.previewUrl;
  useEffect(() => {
    if (!photoUrl) return;
    return () => URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  if (!isScanMode(modo)) return <Navigate to="/" replace />;
  const scanMode: ScanMode = modo;

  async function analyse(photo: PreparedPhoto) {
    if (!apiKey) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      setStep({ kind: 'working', photo, label: 'Reconociendo la carta…' });
      const rec = await recognizeCard(provider, apiKey, photo.base64, controller.signal);
      if (!rec.isPokemonCard) {
        setStep({ kind: 'error', photo, badKey: false, message: 'No parece una carta Pokémon. Repite la foto con la carta dentro del marco.' });
        return;
      }
      setStep({ kind: 'working', photo, label: `Buscando «${rec.name}» ${rec.number}…` });
      const result = await identify(rec, controller.signal);
      if (result.confident) {
        navigate(cardLink(result.candidates[0], scanMode), { replace: true });
        return;
      }
      setStep({ kind: 'candidates', photo, result });
    } catch (err) {
      if (controller.signal.aborted) return;
      setStep({
        kind: 'error',
        photo,
        message: err instanceof Error ? err.message : 'Error desconocido.',
        badKey: err instanceof RecognitionError && err.badKey,
      });
    }
  }

  const retry = () => setStep({ kind: 'camera' });
  const manualSearch = (query = '', lang = 'en') =>
    `/buscar?${new URLSearchParams({ ...(query && { q: query }), lang, modo: scanMode })}`;

  return (
    <main className="screen scan-screen">
      <TopBar title={scanMode === 'carta' ? 'Modo carta' : 'Modo lote'} />

      {apiKey === null && (
        <section className="settings-section">
          <h2>Falta la clave de {PROVIDERS[provider].label}</h2>
          <ApiKeyForm provider={provider} onSaved={setApiKey} />
        </section>
      )}

      {apiKey && step.kind === 'camera' && (
        <>
          <Camera onPhoto={analyse} />
          <p className="muted center">
            Encuadra la carta en el marco. ¿No la reconoce? <Link to={manualSearch()}>Búscala a mano</Link>
          </p>
        </>
      )}

      {step.kind !== 'camera' && (
        <img src={step.photo.previewUrl} alt="Foto de la carta" className="scan-photo" />
      )}

      {step.kind === 'working' && <p className="muted center working">{step.label}</p>}

      {step.kind === 'error' && (
        <>
          <p className="error-box">{step.message}</p>
          <div className="button-row">
            {step.badKey ? (
              <Link to="/ajustes" className="primary-button">Ir a Ajustes</Link>
            ) : (
              <button type="button" className="primary-button" onClick={retry}>Repetir foto</button>
            )}
            <Link to={manualSearch()} className="secondary-button">Buscar a mano</Link>
          </div>
        </>
      )}

      {step.kind === 'candidates' && (
        <>
          <h2 className="section-title">
            {step.result.candidates.length ? '¿Cuál es tu carta?' : 'No se ha encontrado la carta'}
          </h2>
          <ul className="candidate-grid">
            {step.result.candidates.map((card) => (
              <li key={card.id}>
                <Link to={cardLink(card, scanMode)} className="candidate">
                  <CardImage key={card.image} image={card.image} quality="low" name={card.name} number={card.printedNumber} className="thumb" />
                  <span className="candidate-name">{card.name}</span>
                  <span className="muted">{card.setName}</span>
                  <span className="muted">{card.printedNumber}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="button-row">
            <button type="button" className="secondary-button" onClick={retry}>Repetir foto</button>
            <Link to={manualSearch(step.result.manualQuery, step.result.lang)} className="secondary-button">
              Buscar a mano
            </Link>
          </div>
        </>
      )}
    </main>
  );
}
