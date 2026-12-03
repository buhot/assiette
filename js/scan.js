// Scan de code-barres : BarcodeDetector natif (Chrome Android) ou, à défaut,
// ponyfill zxing-wasm chargé à la demande (Safari iOS, Firefox).
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const PONYFILL = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.3/dist/es/ponyfill.js/+esm';

async function detector() {
  if ('BarcodeDetector' in window) {
    const supported = await window.BarcodeDetector.getSupportedFormats();
    if (FORMATS.some((f) => supported.includes(f))) return new window.BarcodeDetector({ formats: FORMATS });
  }
  const { BarcodeDetector } = await import(PONYFILL);
  return new BarcodeDetector({ formats: FORMATS });
}

// Ouvre la caméra dans le <dialog> `overlay` et résout avec le code lu, ou null si annulé.
export function scan(overlay) {
  return new Promise((resolve) => {
    const video = overlay.querySelector('video');
    const status = overlay.querySelector('[data-status]');
    const form = overlay.querySelector('form');
    let stream, timer, done = false;

    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      overlay.close();
      overlay.querySelector('[data-close]').onclick = null;
      overlay.oncancel = null;
      form.onsubmit = null;
      resolve(code);
    };

    overlay.showModal();
    overlay.oncancel = (e) => { e.preventDefault(); finish(null); };
    status.textContent = 'Ouverture de la caméra…';
    overlay.querySelector('[data-close]').onclick = () => finish(null);
    form.onsubmit = (e) => {
      e.preventDefault();
      const code = form.code.value.replace(/\D/g, '');
      form.reset();
      if (code) finish(code);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false,
        });
        if (done) return finish(null);
        video.srcObject = stream;
        await video.play();
        status.textContent = 'Chargement du lecteur…';
        const det = await detector();
        status.textContent = 'Visez le code-barres';
        const tick = async () => {
          if (done) return;
          try {
            const [hit] = await det.detect(video);
            if (hit?.rawValue) {
              navigator.vibrate?.(60);
              return finish(hit.rawValue);
            }
          } catch { /* image pas prête : on réessaie */ }
          timer = setTimeout(tick, 150);
        };
        tick();
      } catch (e) {
        status.textContent = e.name === 'NotAllowedError'
          ? 'Accès caméra refusé. Saisissez le code ci-dessous.'
          : 'Caméra indisponible. Saisissez le code ci-dessous.';
      }
    })();
  });
}
