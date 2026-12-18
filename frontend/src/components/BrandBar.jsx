// University + CSA logos across the top of every page (both apps).
// Files live in frontend/public/brand/.
export default function BrandBar({ wide = false }) {
  return (
    <div className="border-b border-stone-200 bg-white">
      <div className={`mx-auto flex items-center justify-between gap-4 px-4 py-2 ${wide ? 'max-w-6xl' : 'max-w-5xl'}`}>
        <img src="/brand/christ-university.png" alt="CHRIST (Deemed to be University)" className="h-9 w-auto sm:h-11" />
        <img src="/brand/csa-we-care.png" alt="Centre for Social Action, We Care" className="h-10 w-auto sm:h-12" />
      </div>
    </div>
  );
}

// Larger, centred version for the login screens.
export function BrandLogos() {
  return (
    <div className="flex items-center justify-center gap-5">
      <img src="/brand/christ-university.png" alt="CHRIST (Deemed to be University)" className="h-14 w-auto" />
      <span className="h-12 w-px bg-stone-300" aria-hidden="true" />
      <img src="/brand/csa-we-care.png" alt="Centre for Social Action, We Care" className="h-16 w-auto" />
    </div>
  );
}
