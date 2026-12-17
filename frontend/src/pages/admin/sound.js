// Short "ding" made in the browser (no sound file needed).
let ctx = null;

export function soundEnabled() {
  try { return localStorage.getItem('portal_sound') === 'on'; } catch { return false; }
}

export function setSoundEnabled(on) {
  try { localStorage.setItem('portal_sound', on ? 'on' : 'off'); } catch { /* storage blocked */ }
  if (on) unlock();
}

// Browsers only allow sound after a click, so this runs from the toggle button.
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function ding() {
  if (!soundEnabled() || !ctx) return;
  const now = ctx.currentTime;
  [880, 1320].forEach((freq, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, now + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.3, now + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.35);
    o.connect(g).connect(ctx.destination);
    o.start(now + i * 0.18);
    o.stop(now + i * 0.18 + 0.4);
  });
}
