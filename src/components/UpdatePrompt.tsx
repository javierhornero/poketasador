import { useRegisterSW } from 'virtual:pwa-register/react';

// Registra el service worker y avisa cuando hay una versión nueva desplegada.
// El SW nuevo se descarga en segundo plano y espera; solo toma el control
// cuando el usuario pulsa «Actualizar» (updateServiceWorker recarga la página).
export default function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div className="update-toast" role="status">
      <span>Hay una versión nueva</span>
      <button className="small-button" onClick={() => updateServiceWorker(true)}>Actualizar</button>
      <button className="small-button ghost" onClick={() => setNeedRefresh(false)}>Luego</button>
    </div>
  );
}
