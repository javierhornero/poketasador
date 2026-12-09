import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import App from './App';
import './styles.css';

// HashRouter (URLs tipo /poketasador/#/ajustes): GitHub Pages solo sirve
// archivos estáticos y no sabe redirigir /poketasador/ajustes a index.html.
// Con el # la ruta la gestiona React en el navegador y recargar nunca da 404.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
