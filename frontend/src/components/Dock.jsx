import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

// Apple-style dock. With a mouse, icons grow as the pointer passes over them
// and a label floats above. On phones (no hover) each icon shows its label underneath.
const BASE = 44;   // px, resting size of each icon button
const MAX = 64;    // px, size right under the pointer
const RANGE = 120; // px, how far the magnification reaches

function sizeFor(mouseX, el) {
  if (mouseX == null || !el) return BASE;
  const r = el.getBoundingClientRect();
  const d = Math.abs(mouseX - (r.left + r.width / 2));
  return d > RANGE ? BASE : BASE + (MAX - BASE) * Math.cos((d / RANGE) * (Math.PI / 2));
}

function DockItem({ item, mouseX }) {
  const ref = useRef(null);
  const size = sizeFor(mouseX, ref.current);
  const Icon = item.icon;
  const content = (
    <>
      <span
        ref={ref}
        style={{ width: size, height: size }}
        className={`relative flex items-center justify-center rounded-full transition-[width,height,background-color] duration-150 ease-out ${
          item.active ? 'bg-navy text-white' : 'bg-paper text-ink/70 group-hover:text-ink'
        }`}
      >
        <Icon className="h-[45%] w-[45%]" strokeWidth={item.active ? 2.2 : 1.8} aria-hidden="true" />
        {item.badge > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sky px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white">
            {item.badge > 9 ? '9+' : item.badge}
          </span>
        )}
      </span>
      {/* hover tooltip (mouse) */}
      <span className="pointer-events-none absolute -top-9 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-medium text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 [@media(hover:hover)]:block">
        {item.label}
      </span>
      {/* always-on label (touch) */}
      <span className={`mt-1 text-[11px] font-medium leading-none [@media(hover:hover)]:hidden ${item.active ? 'text-navy' : 'text-muted'}`}>
        {item.label}
      </span>
    </>
  );
  const cls = 'group relative flex flex-col items-center justify-end focus-visible:outline-none focus-visible:[&>span:first-child]:ring-2 focus-visible:[&>span:first-child]:ring-sky';
  const aria = item.badge > 0 ? `${item.label}, ${item.badge} new` : item.label;
  return item.to ? (
    <Link to={item.to} className={cls} aria-label={aria} aria-current={item.active ? 'page' : undefined}>{content}</Link>
  ) : (
    <button type="button" onClick={item.onClick} className={cls} aria-label={aria}>{content}</button>
  );
}

export default function Dock({ items }) {
  const [mouseX, setMouseX] = useState(null);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div
        onPointerMove={(e) => setMouseX(e.pointerType === 'mouse' ? e.clientX : null)}
        onPointerLeave={() => setMouseX(null)}
        className="flex items-end gap-3 rounded-[28px] border border-line bg-white/90 px-4 pb-2 pt-2 shadow-[0_8px_30px_-12px_rgba(31,43,91,0.35)] backdrop-blur-md"
      >
        {items.map((it) => <DockItem key={it.label} item={it} mouseX={mouseX} />)}
      </div>
    </nav>
  );
}
