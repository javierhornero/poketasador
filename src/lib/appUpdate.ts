// Buscar e instalar una versión nueva de la app a mano (botón de Ajustes).
//
// Normalmente el service worker comprueba solo si hay versión nueva al abrir la
// app, y entonces sale el aviso «Hay una versión nueva». Esto hace lo mismo bajo
// demanda: pide al servidor el sw.js; si ha cambiado, el navegador descarga la
// versión nueva y la deja «esperando»; entonces se le dice que tome el control
// (SKIP_WAITING) y se recarga la página con la versión nueva.

export type UpdateResult = 'updating' | 'latest' | 'unsupported';

/** Espera a que un service worker que se está instalando termine (o falle). */
function waitInstalled(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    if (worker.state !== 'installing') return resolve();
    worker.addEventListener('statechange', () => {
      if (worker.state !== 'installing') resolve();
    });
  });
}

export async function checkForUpdate(): Promise<UpdateResult> {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return 'unsupported';

  await registration.update(); // lanza un error si no hay conexión
  if (registration.installing) await waitInstalled(registration.installing);

  const waiting = registration.waiting;
  if (!waiting) return 'latest';

  // Cuando el SW nuevo tome el control, recargar para usar ya los archivos nuevos.
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
  waiting.postMessage({ type: 'SKIP_WAITING' });
  return 'updating';
}
