// All sounds are synthesised with Web Audio: tiny, no licences, and easy to
// swap for recorded samples later (see the sound brief, section 11b).

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

// Storage may throw (private mode, blocked cookies, sandboxed frames): never let that break sound.
function readPref(): string | null {
  try {
    return localStorage.getItem('puzzel.sound');
  } catch {
    return null;
  }
}
let enabled = readPref() !== 'off';

export function soundEnabled() {
  return enabled;
}

export function setSoundEnabled(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem('puzzel.sound', on ? 'on' : 'off');
  } catch {
    /* keep the choice for this visit only */
  }
}

/** resume() returns a promise that rejects when there was no user gesture: swallow that. */
function safeResume() {
  if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
  try {
    const p = ctx.resume();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* ignore */
  }
}

/** Call from a real tap (touchend/click) so iOS lets audio start. Cheap when already running,
 *  so it is safe to call on every tap (iOS can suspend/interrupt the context at any time). */
export function unlockAudio() {
  if (ctx && ctx.state === 'running') return;
  try {
    // Play through the silent switch, like a game (decision in tech-stack notes).
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback';
  } catch {
    /* not supported */
  }
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  safeResume();
  // A silent buffer finishes the unlock on older iOS versions.
  try {
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  } catch {
    /* ignore */
  }
}

// Unlock/resume on every real gesture end while the context is not running, and try again when
// the app comes back to the front (iOS suspends or interrupts audio in the background).
if (typeof document !== 'undefined') {
  const onGesture = () => {
    if (!ctx || ctx.state !== 'running') unlockAudio();
  };
  document.addEventListener('pointerup', onGesture, true);
  document.addEventListener('touchend', onGesture, true);
  document.addEventListener('click', onGesture, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') safeResume();
  });
}

function ready(): AudioContext | null {
  if (!enabled || !ctx || !master) return null;
  if (ctx.state !== 'running') safeResume();
  return ctx;
}

let noiseBuf: AudioBuffer | null = null;
function noise(c: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** A short wooden knock: a filtered click plus a quickly decaying body tone. */
function knock(c: AudioContext, t: number, freq: number, vol: number, len: number) {
  // body
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq * 1.6, t);
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.02);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + len + 0.02);
  // second partial makes it sound hollow/wooden
  const o2 = c.createOscillator();
  o2.type = 'triangle';
  o2.frequency.value = freq * 2.7;
  const g2 = c.createGain();
  g2.gain.setValueAtTime(vol * 0.25, t);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + len * 0.4);
  o2.connect(g2).connect(master!);
  o2.start(t);
  o2.stop(t + len);
  // tick (soft, not sharp)
  const n = c.createBufferSource();
  n.buffer = noise(c);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 2200;
  f.Q.value = 1.2;
  const gn = c.createGain();
  gn.gain.setValueAtTime(vol * 0.35, t);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
  n.connect(f).connect(gn).connect(master!);
  n.start(t, Math.random() * 0.3, 0.04);
}

function bell(c: AudioContext, t: number, freq: number, vol: number, len: number) {
  // marimba / celesta-ish: sine + soft overtone, fast attack, long decay
  for (const [mult, v] of [
    [1, 1],
    [4, 0.12],
    [2, 0.2],
  ] as const) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * mult;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len * (mult === 1 ? 1 : 0.4));
    o.connect(g).connect(master!);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}

const semis = (n: number) => Math.pow(2, n / 12);

export const sfx = {
  tick() {
    const c = ready();
    if (!c) return;
    knock(c, c.currentTime, 1300, 0.06, 0.05);
  },
  carousel() {
    const c = ready();
    if (!c) return;
    knock(c, c.currentTime, 1800, 0.05, 0.04);
  },
  pickup() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    const n = c.createBufferSource();
    n.buffer = noise(c);
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    n.connect(f).connect(g).connect(master!);
    n.start(t, Math.random() * 0.3, 0.1);
  },
  /** Piece locks on the board: soft wooden "tok", ±1 semitone. */
  snap() {
    const c = ready();
    if (!c) return;
    const f = 520 * semis(Math.random() * 2 - 1);
    knock(c, c.currentTime, f, 0.45, 0.15);
  },
  /** Loose pieces join: deeper "tok-tok". */
  join() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    const f = 380 * semis(Math.random() * 2 - 1);
    knock(c, t, f, 0.5, 0.14);
    knock(c, t + 0.08, f * 0.9, 0.4, 0.16);
  },
  /** Back to tray or rejected: soft low plop. */
  plop() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(master!);
    o.start(t);
    o.stop(t + 0.2);
  },
  /** Special cute piece placed: 3-note music-box twinkle. */
  special() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    const base = 1046.5; // C6
    [0, 4, 7].forEach((s, i) => bell(c, t + i * 0.12, base * semis(s), 0.18, 0.6));
  },
  /** Near-finish encouragement: gentle shimmer. */
  shimmer() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    for (let i = 0; i < 10; i++) {
      bell(c, t + i * 0.09 + Math.random() * 0.03, 1568 * semis([0, 2, 4, 7, 9, 12][i % 6]), 0.06, 0.5);
    }
  },
  /** Completion: rising chime run into a sustained major chord with sparkles. */
  complete() {
    const c = ready();
    if (!c) return;
    const t = c.currentTime;
    const root = 523.25; // C5, a bit lower/rounder than the original
    const run = [0, 4, 7, 12, 14, 16, 19];
    run.forEach((s, i) => bell(c, t + i * 0.13, root * semis(s), 0.22, 0.9));
    const ct = t + run.length * 0.13 + 0.1;
    // soft whoosh
    const n = c.createBufferSource();
    n.buffer = noise(c);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(300, ct - 0.3);
    f.frequency.exponentialRampToValueAtTime(1800, ct);
    const gn = c.createGain();
    gn.gain.setValueAtTime(0.0001, ct - 0.3);
    gn.gain.exponentialRampToValueAtTime(0.12, ct - 0.05);
    gn.gain.exponentialRampToValueAtTime(0.0001, ct + 0.25);
    n.connect(f).connect(gn).connect(master!);
    n.start(ct - 0.3, 0, 0.6);
    // chord
    [0, 4, 7, 12].forEach((s) => bell(c, ct, (root / 2) * semis(s), 0.16, 2.2));
    // sparkles on top
    for (let i = 0; i < 8; i++) {
      bell(c, ct + 0.1 + i * 0.11, root * 4 * semis([0, 4, 7, 12][i % 4]), 0.035, 0.5);
    }
  },
};
