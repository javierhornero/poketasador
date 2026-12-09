import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { guideToVideoRect, photoFromFile, photoFromVideo, type PreparedPhoto } from '../lib/image';

interface Props {
  onPhoto: (photo: PreparedPhoto) => void;
}

// Cámara trasera en directo con un marco para encuadrar la carta.
//
// getUserMedia pide permiso y devuelve un MediaStream (el vídeo de la cámara),
// que se conecta a un <video>. Al disparar se copia el fotograma actual a un
// canvas recortando el marco. Si la cámara no está disponible (permiso denegado,
// navegador sin soporte), se usa <input type="file" capture>, que abre la cámara
// nativa del iPhone y devuelve la foto hecha.
export default function Camera({ onPhoto }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'starting' | 'live' | 'unavailable'>('starting');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let cancelled = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState('unavailable');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) return;
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();
        setState('live');
      } catch {
        if (!cancelled) setState('unavailable');
      }
    }
    start();

    // Al salir de la pantalla hay que parar la cámara: si no, sigue encendida
    // (y en el iPhone se queda el indicador verde).
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function shoot() {
    const video = videoRef.current;
    const guide = guideRef.current;
    const container = containerRef.current;
    if (!video || !guide || !container || busy) return;
    setBusy(true);
    try {
      const crop = guideToVideoRect(video, guide.getBoundingClientRect(), container.getBoundingClientRect());
      onPhoto(await photoFromVideo(video, crop));
    } finally {
      setBusy(false);
    }
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // para poder elegir la misma foto otra vez
    if (!file) return;
    setBusy(true);
    try {
      onPhoto(await photoFromFile(file));
    } finally {
      setBusy(false);
    }
  }

  const fileInput = (label: string, className: string) => (
    <label className={className}>
      {label}
      <input type="file" accept="image/*" capture="environment" onChange={pickFile} hidden />
    </label>
  );

  return (
    <div className="camera">
      <div className="camera-view" ref={containerRef}>
        {/* playsInline: en iPhone, sin esto el vídeo se abre a pantalla completa. */}
        <video ref={videoRef} playsInline muted autoPlay className={state === 'live' ? '' : 'hidden'} />
        {state === 'live' && <div className="camera-guide" ref={guideRef} aria-hidden="true" />}
        {state === 'starting' && <p className="camera-message">Abriendo la cámara…</p>}
        {state === 'unavailable' && (
          <div className="camera-message">
            <p>No se puede usar la cámara en directo (permiso denegado o no disponible).</p>
            {fileInput('Hacer una foto', 'primary-button')}
          </div>
        )}
      </div>

      {state === 'live' && (
        <div className="camera-controls">
          {fileInput('Elegir foto', 'secondary-button')}
          <button type="button" className="shutter" onClick={shoot} disabled={busy} aria-label="Hacer foto" />
          <span className="camera-controls-spacer" />
        </div>
      )}
    </div>
  );
}
