import { useEffect, useRef, useState } from 'react';

// Camera QR scanner for the counter. Uses the browser's built-in BarcodeDetector
// when available (Chrome on Android / Mac), otherwise the jsQR library.
// Cameras only work on secure pages: http://localhost or https://.
export default function QrScanner({ onResult, onClose }) {
  const videoRef = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream, stopped = false, timer;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError('Camera scanning needs a secure page (https://, or http://localhost on this computer). Type the token instead.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch {
        setError('Could not open the camera. Allow camera access in the browser, or type the token instead.');
        return;
      }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play().catch(() => {});

      let detector = null;
      if ('BarcodeDetector' in window) {
        try { detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { detector = null; }
      }
      const jsQR = detector ? null : (await import('jsqr')).default;

      const tick = async () => {
        if (stopped) return;
        if (video.readyState >= 2) {
          try {
            let text = null;
            if (detector) {
              const codes = await detector.detect(video);
              text = codes[0]?.rawValue || null;
            } else {
              canvas.width = video.videoWidth; canvas.height = video.videoHeight;
              ctx.drawImage(video, 0, 0);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              text = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data || null;
            }
            if (text) { onResult(text.trim()); return; }
          } catch { /* keep trying */ }
        }
        timer = setTimeout(tick, 200);
      };
      tick();
    }
    start();
    return () => { stopped = true; clearTimeout(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); };
  }, [onResult]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Scan token QR code">
      <div className="w-full max-w-sm rounded-2xl bg-white p-4">
        <p className="font-semibold">Scan the student's token QR</p>
        {error
          ? <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>
          : <video ref={videoRef} playsInline muted className="mt-3 aspect-square w-full rounded-lg bg-black object-cover" />}
        <button onClick={onClose} className="mt-3 w-full rounded-lg border border-stone-300 py-2 text-sm hover:bg-stone-100">Close</button>
      </div>
    </div>
  );
}
