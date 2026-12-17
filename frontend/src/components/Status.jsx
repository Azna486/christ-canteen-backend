// Small shared pieces for loading, empty and error states.
export function Loading({ text = 'Loading…' }) {
  return <p className="py-10 text-center text-stone-500" role="status">{text}</p>;
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
      <p>{error.message || String(error)}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-2 font-medium underline">Try again</button>
      )}
    </div>
  );
}

export function Empty({ text }) {
  return <p className="py-10 text-center text-stone-500">{text}</p>;
}
