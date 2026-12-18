// Registers the service worker so the game can be installed (Add to Home Screen
// on iPad, Install app in desktop Chrome and Edge) and played offline.
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext || location.protocol === 'file:') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // no offline support, but the game still runs
    });
  });
}
