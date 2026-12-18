import { cues } from './cues';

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
  if (master) master.gain.value = on ? 1 : 0;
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
    master.gain.value = 1;
    master.connect(ctx.destination);
    prepare(ctx);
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

type Cue = keyof typeof cues;
const buffers = new Map<Cue, AudioBuffer>();

// Short PCM cues are ready for the very first tap. Decode the two longer
// jingles asynchronously once, well before they are needed.
function prepare(c: AudioContext) {
  for (const key of Object.keys(cues) as Cue[]) {
    const cue = cues[key];
    const bytes = Uint8Array.from(atob(cue.data), ch => ch.charCodeAt(0));
    if (cue.format === 'mp3') {
      void c.decodeAudioData(bytes.buffer).then(b => buffers.set(key, b)).catch(() => {});
      continue;
    }
    const samples = new Int16Array(bytes.buffer);
    const b = c.createBuffer(1, samples.length, 44100);
    const out = b.getChannelData(0);
    for (let i = 0; i < samples.length; i++) out[i] = samples[i] / 32768;
    buffers.set(key, b);
  }
}

function play(key: Cue) {
  const c = ready();
  const buffer = buffers.get(key);
  if (!c || !buffer) return;
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.connect(master!);
  source.start();
}

export const sfx = {
  tick: () => play('tick'),
  carousel: () => play('carousel'),
  deal: () => play('deal'),
  snap: () => play('snap'),
  join: () => play('join'),
  reward: () => play('reward'),
  complete: () => play('complete'),
};
