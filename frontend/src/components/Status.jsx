// Small shared pieces for loading, empty and error states.
export function Loading({ text = 'Loading…' }) {
  return <p className="py-12 text-center text-sm text-muted" role="status">{text}</p>;
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="rounded-2xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-inset ring-red-200" role="alert">
      <p>{error.message || String(error)}</p>
      {onRetry && <button onClick={onRetry} className="mt-2 font-semibold underline underline-offset-2">Try again</button>}
    </div>
  );
}

export function Empty({ text, action }) {
  return (
    <div className="py-12 text-center">
      <p className="text-muted">{text}</p>
      {action}
    </div>
  );
}
