import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// index.html is shared scaffolding; attach PWA links here.
for (const [rel, href] of [
  ['manifest', '/manifest.webmanifest'],
  ['icon', '/icon.svg'],
  ['apple-touch-icon', '/icon.svg'],
] as const) {
  if (!document.querySelector(`link[rel="${rel}"]`)) {
    const l = document.createElement('link');
    l.rel = rel;
    l.href = href;
    document.head.appendChild(l);
  }
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker: cache-first app shell; /api/feedback is never cached (see public/sw.js).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        const announce = () => window.dispatchEvent(new Event('teamagi:update-ready'));
        if (reg.waiting && navigator.serviceWorker.controller) announce();
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing;
          sw?.addEventListener('statechange', () => {
            if (sw.state === 'installed' && navigator.serviceWorker.controller) announce();
          });
        });
        window.addEventListener('teamagi:apply-update', () => {
          if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          else location.reload();
        });
      })
      .catch((err) => console.warn('[sw] registration failed', err));
    // Only reload on a controller *swap* (update), not on the very first install.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || !hadController) return;
      reloaded = true;
      location.reload();
    });
  });
}
