import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// QR code of the token's secret value; canteen staff scan it at the counter.
export default function TokenQR({ value, label }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: 200, errorCorrectionLevel: 'M' }).then(setSrc).catch(() => setSrc(''));
  }, [value]);
  if (!src) return null;
  return <img src={src} alt={`QR code for ${label}`} className="mx-auto mt-3 h-36 w-36 rounded-lg border border-stone-200" />;
}
