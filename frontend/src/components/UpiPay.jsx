import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, rupees } from '../api.js';

const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

// Pay the canteen's UPI ID directly, then enter the transaction ID.
// The order is confirmed only after canteen staff check the payment.
export default function UpiPay({ order, checkout, onSubmitted, onCancel }) {
  const { upi } = checkout;
  const [qr, setQr] = useState('');
  const [utr, setUtr] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showUtr, setShowUtr] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(upi.link, { margin: 1, width: 240, errorCorrectionLevel: 'M' })
      .then(setQr)
      .catch(() => setQr(''));
  }, [upi.link]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    const clean = utr.replace(/\s/g, '');
    if (clean && !/^\d{12}$/.test(clean)) {
      setError('The transaction ID has 12 digits. Leave it empty if you can\'t find it.');
      return;
    }
    setBusy(true);
    try {
      await api(`/orders/${order.orderId}/payment/submitted`, { method: 'POST', body: clean ? { utr: clean } : {} });
      onSubmitted();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const phone = isPhone();

  return (
    <div className="mt-3 rounded-xl border border-stone-200 bg-white p-4 text-stone-900">
      <p className="text-sm font-semibold">Step 1 · Pay {rupees(order.totalPaise)} by UPI</p>

      {phone && (
        <a href={upi.link} className="mt-3 block w-full rounded-xl bg-green-700 px-4 py-3 text-center font-medium text-white hover:bg-green-800">
          Open UPI app to pay
        </a>
      )}

      <div className="mt-3 flex flex-col items-center gap-2">
        {qr ? (
          <img src={qr} alt={`UPI QR code to pay ${rupees(order.totalPaise)} to ${upi.payeeName}`} className="h-48 w-48 rounded-lg border border-stone-200" />
        ) : (
          <div className="h-48 w-48 rounded-lg bg-stone-100" aria-hidden="true" />
        )}
        <p className="text-center text-xs text-stone-600">
          {phone ? 'Or scan this from another phone' : 'Scan with GPay, PhonePe, Paytm or any UPI app'}
        </p>
      </div>

      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-stone-500">Pay to</dt><dd className="font-medium">{upi.payeeName}</dd>
        <dt className="text-stone-500">UPI ID</dt><dd className="font-mono">{upi.payeeId}</dd>
        <dt className="text-stone-500">Amount</dt><dd className="font-medium tabular-nums">{rupees(order.totalPaise)} (pay exactly this)</dd>
        <dt className="text-stone-500">Note</dt><dd className="font-mono">{upi.reference}</dd>
      </dl>

      <form onSubmit={submit} className="mt-5 border-t border-stone-200 pt-4">
        <p className="text-sm font-semibold">Step 2 · Paid? Tell the canteen</p>
        <p className="mt-0.5 text-xs text-stone-600">The canteen will check its UPI account for {rupees(order.totalPaise)} with note {upi.reference}, then send your token.</p>

        {showUtr ? (
          <div className="mt-3">
            <label htmlFor="utr" className="text-sm font-medium">UPI transaction ID (optional)</label>
            <input
              id="utr"
              inputMode="numeric"
              autoComplete="off"
              maxLength={16}
              value={utr}
              onChange={(e) => setUtr(e.target.value.replace(/[^\d ]/g, ''))}
              placeholder="12 digits, e.g. 412345678901"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 font-mono tracking-wider focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>
        ) : (
          <button type="button" onClick={() => setShowUtr(true)} className="mt-2 text-sm text-blue-800 hover:underline">
            + Add transaction ID (helps the canteen find it faster)
          </button>
        )}

        {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="mt-3 w-full rounded-xl bg-blue-900 px-4 py-3 font-medium text-white hover:bg-blue-800 disabled:opacity-60">
          {busy ? 'Sending…' : "I've paid"}
        </button>
        <p className="mt-2 text-center text-xs text-stone-500">Only tap this after the payment succeeded in your UPI app.</p>
        <button type="button" onClick={onCancel} className="mt-1 w-full text-sm text-stone-600 hover:underline">Cancel</button>
      </form>
    </div>
  );
}
