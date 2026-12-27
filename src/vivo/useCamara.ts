import { useEffect, useState, type RefObject } from 'react';

export type EstadoCamara = 'abriendo' | 'lista' | 'denegada' | 'no-disponible';

/** Conecta la cámara trasera a un <video> y la recupera al volver a la app. */
export function useCamara(video: RefObject<HTMLVideoElement | null>, intento: number): EstadoCamara {
  const [estado, setEstado] = useState<EstadoCamara>('abriendo');

  useEffect(() => {
    let stream: MediaStream | undefined;
    let cerrado = false;
    const parar = () => stream?.getTracks().forEach((t) => t.stop());

    async function abrir() {
      if (!navigator.mediaDevices?.getUserMedia) return setEstado('no-disponible');
      try {
        parar();
        const nuevo = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        });
        if (cerrado) return nuevo.getTracks().forEach((t) => t.stop());
        stream = nuevo;
        const v = video.current!;
        v.srcObject = nuevo;
        await v.play();
        if (!cerrado) setEstado('lista');
      } catch (err) {
        if (cerrado) return;
        const nombre = err instanceof DOMException ? err.name : '';
        setEstado(nombre === 'NotAllowedError' || nombre === 'SecurityError' ? 'denegada' : 'no-disponible');
      }
    }

    // iOS corta la cámara al cambiar de app: al volver se abre otra vez si hace falta.
    const alVolver = () => {
      if (document.visibilityState !== 'visible' || !stream) return;
      const pista = stream.getVideoTracks()[0];
      if (!pista || pista.readyState === 'ended' || pista.muted) abrir();
      else video.current?.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', alVolver);
    abrir();
    return () => {
      cerrado = true;
      document.removeEventListener('visibilitychange', alVolver);
      parar();
    };
  }, [video, intento]);

  return estado;
}
