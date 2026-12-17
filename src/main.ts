/// <reference types="vite/client" />
import './style.css';
import { unlockAudio, sfx, soundEnabled, setSoundEnabled } from './audio';
import { CUTE_SHAPES } from './shapes';
import { Game, gridFor, previewLines, type PuzzleImage } from './game';
import { SAMPLES, drawSample, sampleThumb } from './samples';

/* ------------------------------------------------------------------ */
/* Icons (inline, so the single-file build needs no asset files)        */
/* ------------------------------------------------------------------ */

const svg = (body: string, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

const ICON = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  next: svg('<path d="M9 5l7 7-7 7"/>'),
  eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/>'),
  frame: svg(
    '<rect x="3" y="3" width="18" height="18" rx="2.5"/><rect x="8" y="8" width="8" height="8" rx="1" stroke-dasharray="2 2.2"/>',
  ),
  bulb: svg(
    '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
  ),
  broom: svg(
    '<path d="M19 3l-7.5 7.5"/><path d="M11.5 10.5c-2.5-.5-4.8.6-6 2.8L3 18c2 2 4.5 3 7 3l3.2-3.7c1.6-1.9 1.6-4.4-.2-6.2z"/><path d="M7 14.5l3.5 3.5M5.2 17l2.3 2.3"/>',
  ),
  soundOn: svg(
    '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
  ),
  soundOff: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  photo: svg(
    '<rect x="2.5" y="5" width="19" height="15" rx="3"/><circle cx="8.5" cy="10.5" r="1.8"/><path d="M21.5 16.5l-5.5-5-7.5 8.5"/><path d="M8 5l1.3-2h5.4L16 5"/>',
  ),
  play: svg('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>'),
};

const PIECE_PATH =
  'M20 30H40C40 30 36 22 40 16C44 10 56 10 60 16C64 22 60 30 60 30H80V50C80 50 88 46 94 50C100 54 100 66 94 70C88 74 80 70 80 70V90H20V70C20 70 28 74 34 70C40 66 40 54 34 50C28 46 20 50 20 50Z';

const PIECE_ICON = `<svg viewBox="0 0 110 100" aria-hidden="true">
  <path d="${PIECE_PATH}" fill="#d27f5c" stroke="#a9593a" stroke-width="3" stroke-linejoin="round"/>
  <path d="M26 36H42M26 36V46" stroke="#f3c2a8" stroke-width="5" stroke-linecap="round" fill="none"/>
</svg>`;

const MEDAL_ICON = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <g transform="translate(60 60)">
    ${[0, 45, 90, 135, 180, 225, 270, 315]
      .map(
        (a) =>
          `<circle cx="${Math.cos((a * Math.PI) / 180) * 50}" cy="${Math.sin((a * Math.PI) / 180) * 50}" r="5" fill="${a % 90 ? '#8fac88' : '#e3b04b'}"/>`,
      )
      .join('')}
  </g>
  <g transform="translate(8 12) scale(0.95)">
    <path d="${PIECE_PATH}" fill="#d27f5c" stroke="#a9593a" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="43" cy="55" r="4" fill="#fff6ec"/><circle cx="59" cy="55" r="4" fill="#fff6ec"/>
    <path d="M42 65Q51 74 60 65" fill="none" stroke="#fff6ec" stroke-width="4.5" stroke-linecap="round"/>
  </g>
</svg>`;

/* ------------------------------------------------------------------ */
/* Small helpers                                                        */
/* ------------------------------------------------------------------ */

const app = document.getElementById('app')!;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  html?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  return el;
}

function button(cls: string, html: string, onTap: () => void, label?: string) {
  const b = h('button', cls, html);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', onTap);
  return b;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function fadeOutRemove(el: HTMLElement, ms = 350) {
  el.classList.add('out');
  setTimeout(() => el.remove(), ms);
}

/* iOS: audio may only start from a real tap. Unlock on the first tap, and
   again after the app comes back from the background. */
let needUnlock = true;
const doUnlock = () => {
  if (!needUnlock) return;
  needUnlock = false;
  unlockAudio();
};
document.addEventListener('pointerup', doUnlock, true);
document.addEventListener('click', doUnlock, true);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') needUnlock = true;
});
// No long-press menus or pinch zoom anywhere.
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

/* ------------------------------------------------------------------ */
/* Image loading                                                        */
/* ------------------------------------------------------------------ */

const MAX_SIDE = 2048;

function toCanvas(src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const s = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      try {
        if (!bmp.width || !bmp.height) throw new Error('empty');
        return toCanvas(bmp, bmp.width, bmp.height);
      } finally {
        bmp.close();
      }
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    if (!img.naturalWidth) throw new Error('empty');
    return toCanvas(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ------------------------------------------------------------------ */
/* State                                                                */
/* ------------------------------------------------------------------ */

const COUNTS = [
  { n: 16, label: 'Heel makkelijk' },
  { n: 36, label: 'Makkelijk' },
  { n: 64, label: 'Ontspannen' },
  { n: 100, label: 'Gemiddeld' },
  { n: 144, label: 'Uitdagend' },
  { n: 225, label: 'Moeilijk' },
  { n: 400, label: 'Meester' },
];
const COUNT_KEY = 'puzzel.count';

function savedCountIndex() {
  const n = Number(localStorage.getItem(COUNT_KEY));
  const i = COUNTS.findIndex((c) => c.n === n);
  return i >= 0 ? i : 1; // default 36
}

let current: HTMLElement | null = null;
let game: Game | null = null;
let cleanup: (() => void) | null = null;

function show(screen: HTMLElement, onLeave?: () => void) {
  cleanup?.();
  cleanup = onLeave ?? null;
  current?.remove();
  current = screen;
  app.appendChild(screen);
}

function closeOverlays() {
  document.querySelectorAll('.overlay, .toasts').forEach((el) => el.remove());
}

/* ------------------------------------------------------------------ */
/* Home                                                                 */
/* ------------------------------------------------------------------ */

function showHome() {
  closeOverlays();
  const screen = h('div', 'screen home scroll');
  const inner = h('div', 'home-inner');
  screen.appendChild(inner);

  const brand = h('div', 'brand');
  brand.innerHTML = `<span class="brand-icon">${PIECE_ICON}</span><h1>Puzzeltijd</h1>`;
  inner.appendChild(brand);
  inner.appendChild(h('p', 'subtitle', 'Kies een mooie foto en maak er rustig een puzzel van.'));

  const input = h('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.hidden = true;

  const err = h('p', 'error-note');
  const card = button(
    'photo-card',
    `<span class="pc-icon">${ICON.photo}</span><span><span class="pc-title">Kies een foto</span><span class="pc-sub">Uit je eigen fotoalbum</span></span>`,
    () => {
      err.classList.remove('show');
      input.value = '';
      input.click();
    },
  );
  const sub = card.querySelector('.pc-sub')!;

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    sub.textContent = 'Even geduld…';
    card.disabled = true;
    try {
      const img = await loadPhoto(file);
      showPicker(img);
    } catch {
      err.textContent = 'Deze foto kon niet worden geopend. Probeer een andere.';
      err.classList.add('show');
    } finally {
      sub.textContent = 'Uit je eigen fotoalbum';
      card.disabled = false;
    }
  });

  inner.append(card, input, err);
  inner.appendChild(h('h2', 'section-title', 'Of kies een plaatje'));

  const grid = h('div', 'sample-grid');
  for (const s of SAMPLES) {
    const b = button('sample', '', () => showPicker(drawSample(s.id)), s.title);
    const ph = h('div', 'thumb-ph');
    b.appendChild(ph);
    b.appendChild(h('span', '', s.title));
    grid.appendChild(b);
    // Draw thumbnails after first paint so the home screen appears instantly.
    requestAnimationFrame(() => {
      try {
        const t = sampleThumb(s.id, 480);
        ph.replaceWith(t);
      } catch {
        /* keep placeholder */
      }
    });
  }
  inner.appendChild(grid);
  show(screen);
}

/* ------------------------------------------------------------------ */
/* Picker                                                               */
/* ------------------------------------------------------------------ */

function showPicker(image: PuzzleImage) {
  closeOverlays();
  const screen = h('div', 'screen picker');

  const top = h('div', 'topbar');
  top.append(button('btn btn-back', `${ICON.back}Terug`, () => showHome()), h('h2', '', 'Hoeveel stukjes?'));

  const wrap = h('div', 'preview-wrap');
  const frame = h('div', 'preview-frame');
  const canvas = h('canvas');
  frame.appendChild(canvas);
  wrap.appendChild(frame);

  let index = savedCountIndex();
  const aspect = image.width / image.height;

  // Preview: image + faint cut lines, sized to fit the free space.
  let lastKey = '';
  const drawPreview = () => {
    const pad = 24; // frame padding
    const availW = wrap.clientWidth - pad;
    const availH = wrap.clientHeight - pad;
    if (availW <= 0 || availH <= 0) return;
    let w = availW;
    let hgt = w / aspect;
    if (hgt > availH) {
      hgt = availH;
      w = hgt * aspect;
    }
    w = Math.floor(w);
    hgt = Math.floor(hgt);
    const key = `${w}x${hgt}:${index}`;
    if (key === lastKey) return;
    lastKey = key;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = hgt + 'px';
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { cols, rows } = gridFor(COUNTS[index].n, aspect);
    try {
      previewLines(ctx, cols, rows, canvas.width, canvas.height, 12345);
    } catch {
      /* lines are a nicety */
    }
  };
  const ro = new ResizeObserver(() => drawPreview());
  ro.observe(wrap);

  // Carousel of piece counts.
  const row = h('div', 'carousel-row');
  const track = h('div', 'carousel');
  track.tabIndex = 0;
  track.setAttribute('role', 'listbox');
  track.setAttribute('aria-label', 'Aantal stukjes');
  const lead = h('div', 'spacer');
  const tail = h('div', 'spacer');
  track.appendChild(lead);
  const items = COUNTS.map((c, i) => {
    const it = h('button', 'count', `<b>${c.n}</b><small>stukjes</small><span>${c.label}</span>`);
    it.type = 'button';
    it.setAttribute('role', 'option');
    it.addEventListener('click', () => goTo(i, true));
    track.appendChild(it);
    return it;
  });
  track.appendChild(tail);

  const prev = button('arrow', ICON.back, () => goTo(index - 1, true), 'Minder stukjes');
  const next = button('arrow', ICON.next, () => goTo(index + 1, true), 'Meer stukjes');
  row.append(prev, track, next);

  const centerOf = (i: number) => items[i].offsetLeft + items[i].offsetWidth / 2;

  function scrollToIndex(i: number, smooth: boolean) {
    const left = centerOf(i) - track.clientWidth / 2;
    track.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
  }

  function setIndex(i: number, sound: boolean) {
    if (i === index) return;
    index = i;
    localStorage.setItem(COUNT_KEY, String(COUNTS[i].n));
    if (sound) sfx.carousel();
    lastKey = '';
    drawPreview();
    updateArrows();
  }

  function updateArrows() {
    prev.disabled = index === 0;
    next.disabled = index === COUNTS.length - 1;
    items.forEach((it, i) => {
      it.classList.toggle('active', i === index);
      it.setAttribute('aria-selected', String(i === index));
    });
  }

  // While we scroll on purpose, the passing items should not take over.
  let target: number | null = null;
  let targetTimer = 0;
  function goTo(i: number, smooth: boolean) {
    i = Math.max(0, Math.min(COUNTS.length - 1, i));
    setIndex(i, true);
    target = smooth ? i : null;
    clearTimeout(targetTimer);
    targetTimer = window.setTimeout(() => (target = null), 900);
    scrollToIndex(i, smooth);
  }
  track.addEventListener('pointerdown', () => (target = null));

  // Scale and fade items by their distance from the middle.
  let raf = 0;
  function onScroll() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const mid = track.scrollLeft + track.clientWidth / 2;
      let best = 0;
      let bestD = Infinity;
      items.forEach((it, i) => {
        const d = Math.abs(centerOf(i) - mid);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
        const t = Math.min(d / (it.offsetWidth + 8), 2);
        it.style.transform = `scale(${1 - 0.17 * t})`;
        it.style.opacity = String(1 - 0.3 * t);
      });
      if (target === null) setIndex(best, true);
      else if (best === target) target = null;
    });
  }
  track.addEventListener('scroll', onScroll, { passive: true });
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') goTo(index - 1, true);
    if (e.key === 'ArrowRight') goTo(index + 1, true);
  });

  const sizeSpacers = () => {
    const w = Math.max(0, track.clientWidth / 2 - items[0].offsetWidth / 2 - 4);
    lead.style.width = tail.style.width = w + 'px';
    scrollToIndex(index, false);
    onScroll();
  };
  const ro2 = new ResizeObserver(sizeSpacers);
  ro2.observe(track);

  const start = button('btn btn-primary start-btn', `${ICON.play}Start`, () =>
    startGame(image, COUNTS[index].n),
  );

  screen.append(top, wrap, row, start);
  show(screen, () => {
    ro.disconnect();
    ro2.disconnect();
    cancelAnimationFrame(raf);
    clearTimeout(targetTimer);
    canvas.width = canvas.height = 0;
  });
  updateArrows();
  sizeSpacers();
  drawPreview();
}

/* ------------------------------------------------------------------ */
/* Game                                                                 */
/* ------------------------------------------------------------------ */

async function startGame(image: PuzzleImage, count: number) {
  // 1. Overlay first, and let it paint.
  const prep = h('div', 'preparing', `${PIECE_ICON}<div>Even voorbereiden…</div>`);
  document.body.appendChild(prep);
  const t0 = performance.now();
  await nextFrame();
  await nextFrame();
  await wait(30);

  // 2. Build the game screen underneath.
  const screen = h('div', 'screen game');
  const bar = h('div', 'toolbar');
  const stage = h('div', 'stage');
  screen.append(bar, stage);
  const toasts = h('div', 'toasts');

  let previewOn = false;
  let edgesOn = false;
  let previewOffAt = 0;
  let finished = false;

  const tool = (cls: string, icon: string, word: string, fn: () => void) =>
    button(`tool ${cls}`, `${icon}<span>${word}</span>`, fn);

  const bBack = tool('back', ICON.back, 'Terug', () => askStop());
  const bPreview = tool('', ICON.eye, 'Voorbeeld', () => {
    if (performance.now() - previewOffAt < 400) return; // that tap just closed it
    setPreview(!previewOn);
  });
  const bEdges = tool('', ICON.frame, 'Randjes', () => {
    edgesOn = !edgesOn;
    bEdges.setAttribute('aria-pressed', String(edgesOn));
    game?.setEdgeFilter(edgesOn);
  });
  const bHint = tool('', ICON.bulb, 'Tip', () => game?.hint());
  const bTidy = tool('', ICON.broom, 'Opruimen', () => game?.tidy());
  const bSound = tool('', '', '', () => {
    setSoundEnabled(!soundEnabled());
    paintSound();
    if (soundEnabled()) sfx.tick();
  });
  const paintSound = () => {
    const on = soundEnabled();
    bSound.innerHTML = `${on ? ICON.soundOn : ICON.soundOff}<span>Geluid ${on ? 'aan' : 'uit'}</span>`;
    bSound.setAttribute('aria-label', on ? 'Geluid staat aan' : 'Geluid staat uit');
  };
  paintSound();
  bPreview.setAttribute('aria-pressed', 'false');
  bEdges.setAttribute('aria-pressed', 'false');
  bar.append(bBack, bPreview, bEdges, bHint, bTidy, bSound);

  // While the preview is shown, any tap anywhere turns it off.
  const offTap = (e: PointerEvent) => {
    if (!previewOn) return;
    e.stopPropagation();
    e.preventDefault();
    previewOffAt = performance.now();
    setPreview(false);
  };
  function setPreview(on: boolean) {
    previewOn = on;
    bPreview.setAttribute('aria-pressed', String(on));
    game?.setPreview(on);
    if (on) setTimeout(() => window.addEventListener('pointerdown', offTap, true), 0);
    else window.removeEventListener('pointerdown', offTap, true);
  }

  function toast(text: string, cls = '', ms = 2800) {
    const t = h('div', `toast ${cls}`, '');
    t.textContent = text;
    toasts.appendChild(t);
    setTimeout(() => fadeOutRemove(t, 500), ms);
  }

  function leave(to: 'home' | 'picker') {
    if (to === 'home') showHome();
    else showPicker(image);
  }

  async function askStop() {
    if (finished) return leave('picker');
    const yes = await confirmModal('Wil je stoppen met deze puzzel?', 'Ja, stoppen', 'Nee, verder');
    if (yes) leave('picker');
  }

  show(screen, () => {
    window.removeEventListener('pointerdown', offTap, true);
    game?.destroy();
    game = null;
    toasts.remove();
  });
  document.body.appendChild(toasts);
  await nextFrame();

  const { cols, rows } = gridFor(count, image.width / image.height);
  const cute = CUTE_SHAPES[Math.floor(Math.random() * CUTE_SHAPES.length)];
  try {
    game = new Game(stage, {
      image,
      cols,
      rows,
      seed: Date.now(),
      cuteId: cute.id,
      onNearlyDone() {
        sfx.shimmer();
        toast('Bijna klaar!', '', 3000);
      },
      onCuteFound(name: string) {
        toast(`Je hebt ${name} gevonden!`, 'cute', 3400);
      },
      onComplete() {
        finished = true;
        setTimeout(() => showComplete(image), 700);
      },
    });
  } catch (e) {
    console.error(e);
    prep.remove();
    showPicker(image);
    return;
  }

  // 3. Keep the overlay up briefly so it feels calm, then fade.
  const left = 600 - (performance.now() - t0);
  if (left > 0) await wait(left);
  fadeOutRemove(prep, 450);
}

/* ------------------------------------------------------------------ */
/* Overlays                                                             */
/* ------------------------------------------------------------------ */

function confirmModal(question: string, yes: string, no: string): Promise<boolean> {
  return new Promise((resolve) => {
    const ov = h('div', 'overlay');
    const dlg = h('div', 'dialog');
    dlg.setAttribute('role', 'alertdialog');
    dlg.appendChild(h('h2', '', question));
    dlg.appendChild(h('p', '', 'Je puzzel gaat dan verloren.'));
    const acts = h('div', 'actions');
    const done = (v: boolean) => {
      fadeOutRemove(ov);
      resolve(v);
    };
    const bNo = button('btn btn-primary', no, () => done(false));
    const bYes = button('btn btn-quiet', yes, () => done(true));
    acts.append(bNo, bYes);
    dlg.appendChild(acts);
    ov.appendChild(dlg);
    // A tap on the dim background means "keep going".
    ov.addEventListener('click', (e) => {
      if (e.target === ov) done(false);
    });
    document.body.appendChild(ov);
    bNo.focus({ preventScroll: true });
  });
}

const CHEERS = [
  'Wat heb je dat mooi gedaan!',
  'Prachtig gelegd, helemaal af!',
  'Knap gedaan, stukje voor stukje!',
  'Wat een mooie puzzel is het geworden!',
];

function showComplete(image: PuzzleImage) {
  if (document.querySelector('.overlay.complete')) return;
  const ov = h('div', 'overlay complete');
  const dlg = h('div', 'dialog');
  dlg.innerHTML = `<span class="medal">${MEDAL_ICON}</span><h2>Gefeliciteerd!</h2>`;
  const p = h('p');
  p.textContent = CHEERS[Math.floor(Math.random() * CHEERS.length)];
  dlg.appendChild(p);
  const acts = h('div', 'actions');
  acts.append(
    button('btn btn-primary', 'Nog een keer', () => showPicker(image)),
    button('btn btn-warm', `${ICON.photo}Andere foto`, () => showHome()),
  );
  dlg.appendChild(acts);
  ov.appendChild(dlg);
  document.body.appendChild(ov);
}

/* ------------------------------------------------------------------ */
/* Start                                                                */
/* ------------------------------------------------------------------ */

showHome();

if (import.meta.env.DEV) {
  (window as any).__puzzel = {
    showComplete: () => showComplete(drawSample(SAMPLES[0].id)),
    confirm: () => confirmModal('Wil je stoppen met deze puzzel?', 'Ja, stoppen', 'Nee, verder'),
    picker: (i = 0) => showPicker(drawSample(SAMPLES[i].id)),
    game: () => game,
  };
}
