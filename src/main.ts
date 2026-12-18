/// <reference types="vite/client" />
import './style.css';
import './library.css';
import './collections.css';
import { collections } from './collections';
import { Session, duration } from './session';
import { getImage, listSaves, removeSave, type Save } from './storage';
import { sfx, soundEnabled, setSoundEnabled } from './audio';
import { CUTE_SHAPES } from './shapes';
import { Game, canSplit, cropFor, gridFor, previewLines, type PuzzleImage } from './game';
import { SAMPLES, drawSample } from './samples';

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
  sections: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 3v18M3 12h18"/><rect x="5.5" y="5.5" width="4" height="4" rx=".8" fill="currentColor" stroke="none"/>'),
  play: svg('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>'),
  fit: svg(
    '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/>',
  ),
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
  b.addEventListener('click', () => {
    if (!b.matches('.arrow, .sound-toggle, .hint-button')) sfx.tick();
    onTap();
  });
  return b;
}

/* Storage may throw (private browsing, blocked storage, sandboxed preview frames).
   The app must keep working without it. */
function storeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function storeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* fine: remembered for this visit only */
  }
}

/* Timeouts that belong to the current screen; all cleared when the screen changes, so nothing
   (like the Gefeliciteerd sheet) can pop up after she has left. */
const screenTimers = new Set<number>();
function later(fn: () => void, ms: number) {
  const id = window.setTimeout(() => {
    screenTimers.delete(id);
    fn();
  }, ms);
  screenTimers.add(id);
  return id;
}
function clearScreenTimers() {
  screenTimers.forEach((id) => clearTimeout(id));
  screenTimers.clear();
}

function freeImage(img: PuzzleImage) {
  try {
    if (img instanceof HTMLCanvasElement) img.width = img.height = 0;
    else img.close();
  } catch {
    /* ignore */
  }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function fadeOutRemove(el: HTMLElement, ms = 350) {
  el.classList.add('out');
  setTimeout(() => el.remove(), ms);
}

/* iOS audio unlock: audio.ts itself listens to every pointerup/touchend/click and resumes the
   context whenever it is not running (also after coming back from the background). */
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

async function loadPhoto(file: Blob): Promise<HTMLCanvasElement> {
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
const GAMES_KEY = 'puzzel.gamesDone'; // finished puzzles, for the first-time coach line
const COACH_GAMES = 3;

const randomSeed = () => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
const randomCute = () => CUTE_SHAPES[Math.floor(Math.random() * CUTE_SHAPES.length)].id;

function savedCountIndex() {
  const n = Number(storeGet(COUNT_KEY));
  const i = COUNTS.findIndex((c) => c.n === n);
  return i >= 0 ? i : 1; // default 36
}

let current: HTMLElement | null = null;
let game: Game | null = null;
let cleanup: (() => void) | null = null;
/* Back navigation is screen-specific. A running puzzle must finish saving first. */
let onBack: (() => void) | null = null;
/* Bumped on every screen change, so async work (like starting a game) can see it was cancelled. */
let screenGen = 0;
/* Extra things to undo when the current screen goes away (e.g. listeners of the complete panel). */
const leaveHooks = new Set<() => void>();

function show(screen: HTMLElement, onLeave?: () => void) {
  screenGen++;
  clearScreenTimers();
  onBack = null;
  leaveHooks.forEach((fn) => fn());
  leaveHooks.clear();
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

function navigation(screen: HTMLElement, library: boolean) {
  const nav = h('nav', 'bottom-nav');
  const icon = (path: string) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="7"/>${path}</svg>`;
  const home = button('nav-home', icon('<circle cx="21" cy="10" r="2"/><path d="M5 23l8-10 6 7 3-3 5 6"/>')+'Galerij', () => { browse(0); });
  const mine = button('nav-library', icon('<circle cx="16" cy="11" r="5"/><path d="M7 25a9 7 0 0 1 18 0Z"/>')+'Mijn puzzels', () => showLibrary());
  const sets = button('nav-sets',svg('<rect x="6" y="3" width="15" height="17" rx="3"/><path d="M3 6v12a4 4 0 0 0 4 4h10M13.5 7l1.3 2.8 3 .4-2.2 2.1.5 3-2.6-1.4-2.7 1.4.5-3-2.2-2.1 3-.4z"/>')+'Collecties',() => browse(0,true));
  const daily = button('nav-day',svg('<path d="M8 5H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M8 12l3 3 5-5"/><rect x="8" y="2" width="8" height="5" rx="2"/>')+'Dagelijks',dailyPuzzle);
  (library ? mine : overview ? sets : home).setAttribute('aria-current','page');
  nav.append(home,sets,daily,mine);
  screen.append(nav);
}

function tile(save: Save, floating: boolean, library: boolean) {
  const count = save.cols * save.rows + 1;
  const percent = Math.floor(100 * save.board.locked.length / count) + '%';
  const stats = save.done ? count + ' stukjes · ' + duration(save.elapsed) : percent;
  const url = URL.createObjectURL(save.thumb);
  leaveHooks.add(() => URL.revokeObjectURL(url));
  const img = h('img');
  img.alt = '';
  img.loading = 'lazy';
  img.src = url;
  const b = button(floating ? 'resume-card' : 'puzzle-tile', '', async () => {
    const gen = screenGen;
    b.disabled = true;
    try {
      const blob = await getImage(save.id);
      const image = await loadPhoto(blob);
      if (gen !== screenGen) return freeImage(image);
      if (save.done) showPicker(image, save.title);
      else await startGame(image, {cols:save.cols, rows:save.rows}, save.seed, save.cuteId, save.title, save, library);
    } catch {
      if (gen === screenGen) alert('Deze puzzel kon niet worden geopend. Probeer het opnieuw.');
    } finally { b.disabled = false; }
  }, (save.done ? 'Opnieuw spelen' : 'Verder puzzelen') + ' · ' + save.title + ' · ' + stats);
  b.append(img);
  if (floating) b.append(h('span','', 'Bezig<br>'+percent), h('span','go',ICON.next));
  else b.append(h('span', save.done ? 'stats' : 'percent', stats));
  return b;
}

async function latest(screen: HTMLElement) {
  try {
    const save = (await listSaves()).find(s => !s.done);
    if (screen === current && save) screen.append(tile(save,true,false));
  } catch {
    if (screen === current) screen.querySelector('.home-inner')?.append(h('p','', 'Opgeslagen puzzels zijn nu niet beschikbaar.'));
  }
}

async function showLibrary(done = false) {
  closeOverlays();
  const screen = h('div', 'screen home scroll library');
  const inner = h('div','home-inner');
  screen.append(inner);
  inner.append(h('div','brand','<h1>Mijn puzzels</h1>'));
  const tabs = h('div','library-tabs');
  const active = button('tab-busy','Bezig', () => showLibrary());
  const complete = button('tab-done','Voltooid', () => showLibrary(true));
  active.setAttribute('aria-pressed',String(!done));
  complete.setAttribute('aria-pressed',String(done));
  tabs.append(active,complete);
  const grid = h('div','saved-grid');
  const note = h('p','library-note','Even geduld…');
  note.setAttribute('role','status');
  inner.append(tabs,grid,note);
  navigation(screen,true);
  show(screen);
  guardHistory();
  onBack = () => { if (!document.querySelector('.overlay')) showHome(); else guardHistory(); };
  try {
    const items = (await listSaves()).filter(s => s.done === done);
    if (current !== screen) return;
    if (!items.length) {
      note.textContent = done ? 'Hier komen je voltooide puzzels.' : 'Je hebt nog geen puzzels om verder te spelen.';
      inner.append(button('btn btn-primary','Kies een puzzel',showHome));
      return;
    }
    note.remove();
    for (const save of items) {
      const item = h('div','saved-item');
      const remove = button('delete-save','×', async () => {
        if (!await confirmModal('Puzzel verwijderen?', 'Verwijderen','Annuleren') || current !== screen) return;
        try {
          await removeSave(save.id);
          if (current === screen) showLibrary(done);
        } catch { alert('Verwijderen is niet gelukt.'); }
      }, 'Verwijder ' + save.title);
      item.append(tile(save,false,true), remove);
      grid.append(item);
    }
    const edit = button('manage-saves','Beheer', () => {
      const editing = grid.classList.toggle('editing');
      edit.textContent = editing ? 'Klaar' : 'Beheer';
      grid.querySelectorAll('button.puzzle-tile').forEach(b => (b as HTMLButtonElement).disabled = editing);
    });
    tabs.append(edit);
  } catch {
    note.textContent = 'Je puzzels konden niet worden geladen.';
    inner.append(button('btn btn-primary','Opnieuw proberen', () => showLibrary(done)));
  }
}

type Artwork = typeof collections[number]['puzzles'][number];
// Alternate collections in the gallery, keeping the original order in each set.
const allPuzzles: Artwork[] = [];
for (let row = 0; collections.some(set => row < set.puzzles.length); row++) {
  for (const set of collections) if (set.puzzles[row]) allPuzzles.push(set.puzzles[row]);
}
// Themed views reuse the original artwork and keep the gallery unique.
const [farm, houses, holidays, dutch] = collections.map(c => c.puzzles);
const themes = [
  { title: 'Huisdieren', puzzles: [holidays[6], holidays[9], farm[3], holidays[7], farm[10], farm[4], farm[12], farm[13], farm[6], farm[7], holidays[3], holidays[4]] },
  { title: 'Dieren', puzzles: [dutch[10], dutch[7], dutch[9], farm[11], holidays[8], farm[1], holidays[2], farm[0]] },
  { title: 'Bloemen', puzzles: [dutch[5], farm[3], farm[6], dutch[0], houses[0], holidays[5], farm[0], houses[9]] },
  { title: 'Winter', puzzles: [houses[4], dutch[1], holidays[0], farm[13], holidays[2], farm[12], holidays[6], holidays[7]] },
  { title: 'Aan het water', puzzles: [houses[1], houses[7], dutch[4], houses[5], farm[5], houses[3], houses[2], dutch[10]] },
  { title: 'Kunst', puzzles: [dutch[3], dutch[6], dutch[8], dutch[9], dutch[5], dutch[7], dutch[10], dutch[11]] },
  { title: 'Herfst', puzzles: [farm[9], farm[8], houses[2], dutch[2]] },
  { title: 'Avond', puzzles: [holidays[4], houses[8], farm[9], holidays[3], dutch[2], holidays[8]] },
];
// Give the new portraits a place directly below the holiday banner.
const featuredPair = [holidays[6], holidays[9]];
const galleryPuzzles = allPuzzles.filter(p => !featuredPair.includes(p));
galleryPuzzles.splice(4, 0, ...featuredPair);
const groups = [{ title: 'Alle', puzzles: galleryPuzzles }, ...collections, ...themes];
const newPuzzles = new Set(holidays.slice(6,10));

function collectionCover(index: number) {
  const set = groups[index];
  if (set.title === 'Huisdieren') return holidays[7]; // Chihuahua with the snow globe
  return set.puzzles[[0,0,2,0,2][index] ?? 0] ?? set.puzzles[0];
}

let pendingArt: AbortController | undefined;
async function openArt(puzzle: Artwork) {
  pendingArt?.abort();
  const request = pendingArt = new AbortController();
  const screen = current;
  const tile = screen?.querySelectorAll<HTMLButtonElement>('.art-tile');
  const target = Array.from(tile ?? []).find(b => b.title === puzzle.title);
  target?.setAttribute('aria-busy','true');
  try {
    const response = await fetch(puzzle.full, { signal: request.signal });
    if (!response.ok) throw new Error('Afbeelding ontbreekt');
    const image = await loadPhoto(await response.blob());
    if (screen !== current || request !== pendingArt) return freeImage(image);
    showPicker(image, puzzle.title);
  } catch {
    if (screen === current && !request.signal.aborted)
      alert('Laden mislukt. Tik opnieuw op de puzzel om het nog eens te proberen.');
  } finally {
    target?.removeAttribute('aria-busy');
    if (request === pendingArt) pendingArt = undefined;
  }
}

let category = 0;
let overview = false;
let detail = false;
let galleryTop = 0;

function browse(index: number, allCollections = false) {
  category = index;
  overview = allCollections && index === 0;
  detail = allCollections && index > 0;
  const feed = current?.querySelector('.gallery-feed');
  if (feed) feed.scrollTop = 0;
  galleryTop = 0;
  showHome();
}

function dailyPuzzle() {
  const now = new Date();
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const sample = allPuzzles[day % allPuzzles.length];
  void openArt(sample);
}

function showHome() {
  closeOverlays();
  const screen = h('div', 'screen home gallery');
  const inner = h('div', 'home-inner');
  const header = h('header','gallery-head');
  const feed = h('div','gallery-feed scroll');
  const grid = h('div','art-grid');
  feed.append(grid);
  inner.append(header,feed);
  screen.append(inner);
  if (detail) {
    screen.className += ' set-detail';
    const back = button('set-back',ICON.back,() => browse(0,true),'Terug naar collecties');
    header.append(back,h('h1','',groups[category].title));
    thumbnail(collectionCover(category),header);
  } else {
    header.append(h('h1','',overview ? 'Collecties' : 'Galerij'));
  }

  const input = h('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.hidden = true;
  const err = h('p', 'error-note');
  err.setAttribute('role','alert');
  const card = button('own-photo', ICON.photo + '<span>Eigen foto</span>', () => {
    err.classList.remove('show');
    input.value = '';
    input.click();
  });
  const sub = card.querySelector('span')!;
  header.append(card,input,err);
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    sub.textContent = 'Even geduld…';
    card.disabled = true;
    try {
      const img = await loadPhoto(file);
      if (current === screen) showPicker(img); else freeImage(img);
    } catch {
      err.textContent = 'Deze foto kon niet worden geopend. Probeer een andere.';
      err.classList.add('show');
    } finally {
      sub.textContent = 'Eigen foto';
      card.disabled = false;
    }
  });

  if (!overview && !detail) {
    const row = h('div','filter-row');
    const strip = h('div','filters');
    groups.forEach(({title}, i) => {
      const chip = button('filter','', () => browse(i));
      chip.textContent = ['Alle','Boerderij','Huizen','Feestdagen','Nederland'][i] ?? title;
      chip.setAttribute('aria-pressed',String(i === category));
      strip.append(chip);
    });
    const squares = [3,14].flatMap(x => [3,14].map(y =>
      `<rect x="${x}" y="${y}" width="7" height="7" rx="2"/>`)).join('');
    row.append(strip,button('all-sets',svg(squares),() => browse(0,true),'Alle collecties'));
    header.append(row);
  }

  function thumbnail(puzzle: Artwork, parent: HTMLElement) {
    const slot = h('span','art-slot');
    const img = h('img');
    img.loading = 'lazy';
    img.alt = '';
    img.src = puzzle.thumb;
    slot.append(img);
    parent.append(slot);
  }
  function banner(i: number) {
    const set = groups[i];
    const b = button('set-cover','',() => browse(i,true),set.title + ' · ' + set.puzzles.length + ' puzzels');
    const art = h('span','cover-art');
    b.dataset.collection = String(i);
    const covers = [[2,0,4,6,9,11],[2,1,4,6,8,9],[7,0,1,8,2,6],[2,0,3,6,9,4]][i-1];
    covers.forEach(index => thumbnail(set.puzzles[index] ?? set.puzzles[0],art));
    const title = h('strong');
    title.textContent = set.title;
    b.append(art,h('span','ribbon','Collectie'),title);
    grid.append(b);
  }
  if (overview) {
    grid.className += ' set-grid';
    const all = button('set-feature','',() => browse(0),'Alle puzzels');
    collections.slice(0,4).forEach((set,i) => thumbnail(set.puzzles[[0,0,7,2][i]] ?? set.puzzles[0],all));
    all.append(h('strong','','Alle puzzels'));
    grid.append(all);
    groups.slice(1).forEach((set,i) => {
      const cover = button('set-card','',() => browse(i+1,true),set.title);
      thumbnail(collectionCover(i+1),cover);
      cover.append(h('strong','',set.title));
      grid.append(cover);
    });
  } else {
    groups[category].puzzles.forEach((s,i) => {
      const featured = [3,1,2,4][(i-4)/10];
      if (!category && featured && groups[featured]) banner(featured);
      const b = button('art-tile','',() => openArt(s),s.title);
      thumbnail(s,b);
      if (newPuzzles.has(s)) b.append(h('span','art-flag','Nieuw'));
      else if (holidays.slice(0,3).includes(s)) b.append(h('span','art-flag seasonal','Kerstmis'));
      b.title = s.title;
      grid.append(b);
    });
  }

  if (!detail) navigation(screen,false);
  show(screen, () => { galleryTop = feed.scrollTop; pendingArt?.abort(); });
  feed.scrollTop = galleryTop;
  const selected = header.querySelector<HTMLElement>('[aria-pressed=true]');
  if (selected) selected.scrollIntoView({block:'nearest',inline:'center'});
  if (!detail) void latest(screen);
  if (overview || category) {
    guardHistory();
    onBack = () => browse(0,detail);
  } else dropGuard();
}

/* ------------------------------------------------------------------ */
/* Picker                                                               */
/* ------------------------------------------------------------------ */

function showPicker(image: PuzzleImage, title = 'Eigen foto', goBack = showHome) {
  closeOverlays();
  const screen = h('div', 'screen picker');
  // Chosen once per visit to the picker, so the preview shows exactly the puzzle she will get.
  const seed = randomSeed();
  const cuteId = randomCute();

  const top = h('div', 'topbar');
  top.append(
    button('btn btn-back', `${ICON.back}Terug`, () => {
      goBack();
      freeImage(image);
    }),
    h('h2', '', 'Hoeveel stukjes?'),
  );

  const wrap = h('div', 'preview-wrap');
  const frame = h('div', 'preview-frame');
  const canvas = h('canvas');
  frame.appendChild(canvas);
  wrap.appendChild(frame);

  let index = savedCountIndex();
  const aspect = image.width / image.height;
  const grids = COUNTS.map((c) => gridFor(c.n, aspect));

  // Preview: the same centre crop and cut lines as the real puzzle, sized to fit the free space.
  let lastKey = '';
  const drawPreview = () => {
    const { cols, rows } = grids[index];
    const crop = cropFor(image, cols, rows);
    const aspect = crop.sw / crop.sh;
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
    ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, canvas.width, canvas.height);
    try {
      previewLines(ctx, cols, rows, canvas.width, canvas.height, seed, cuteId);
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
    // The real number she will play (the grid for this picture + the special cute piece), so it
    // matches the "Nog …" counter in the game.
    const real = grids[i].cols * grids[i].rows + 1;
    const it = h('button', 'count', `<b>${real}</b><small>stukjes</small><span>${c.label}</span>`);
    it.setAttribute('aria-label', `${real} stukjes, ${c.label}`);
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
    storeSet(COUNT_KEY, String(COUNTS[i].n));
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
    startGame(image, grids[index], seed, cuteId, title),
  );

  screen.append(top, wrap, row, start);
  show(screen, () => {
    ro.disconnect();
    ro2.disconnect();
    cancelAnimationFrame(raf);
    clearTimeout(targetTimer);
    canvas.width = canvas.height = 0;
  });
  guardHistory();
  onBack = () => {
    goBack();
    freeImage(image);
  };
  updateArrows();
  sizeSpacers();
  drawPreview();
}

/* ------------------------------------------------------------------ */
/* Game                                                                 */
/* ------------------------------------------------------------------ */

async function startGame(image: PuzzleImage, grid: { cols: number; rows: number }, seed: number, cuteId: string, title: string, saved?: Save, library = false) {
  // 1. Overlay first, and let it paint. It has its own Terug, which cancels the start.
  document.querySelectorAll('.preparing').forEach((el) => el.remove()); // a double tap on Start
  const prep = h('div', 'preparing', `${PIECE_ICON}<div>Even voorbereiden…</div>`);
  let cancelled = false;
  let myGen = screenGen; // the picker's, then the game screen's
  let built = false;
  let finished = false;
  let session: Session | undefined;
  function returnToList() {
    if (library && !finished) showLibrary(); else showHome();
    freeImage(image);
  }
  const bCancel = button('btn btn-back prep-back', `${ICON.back}Terug`, () => {
    if (cancelled) return;
    cancelled = true;
    fadeOutRemove(prep, 300);
    // If the game screen is already built underneath, leave it (this destroys the game).
    if (built && screenGen === myGen) {
      if (saved) returnToList(); else showPicker(image,title);
    } else if (saved) freeImage(image);
  });
  prep.appendChild(bCancel);
  document.body.appendChild(prep);
  const t0 = performance.now();
  // Stop quietly if she cancelled, or left the picker some other way (back swipe).
  const stale = () => cancelled || screenGen !== myGen || !prep.isConnected;
  await nextFrame();
  await nextFrame();
  await wait(30);
  if (stale()) {
    if (saved && !cancelled) freeImage(image);
    prep.remove();
    return;
  }

  // 2. Build the game screen underneath.
  const screen = h('div', 'screen game');
  const bar = h('div', 'toolbar');
  const stage = h('div', 'stage');
  screen.append(bar, stage);

  let previewOn = false;
  let edgesOn = false;

  let celebrating = false;
  const inventory = h('dialog', 'inventory');
  inventory.setAttribute('aria-label', 'Stukjes kiezen');
  const gridView = h('div', 'inventory-grid');
  const chosen = new Set<number>();
  const chevron = svg('<path d="M3 15l9-5 9 5"/>');
  const openTray = button('tray-handle', chevron, openInventory, 'Stukjes kiezen');
  openTray.setAttribute('aria-haspopup', 'dialog');
  const closeTray = button('tray-handle', chevron, () => inventory.close(), 'Stukjes sluiten');
  const send = button('inventory-send', '', () => {
    if (!chosen.size) return;
    game?.sendToBoard(chosen);
    inventory.close();
  });
  send.setAttribute('aria-live', 'polite');
  function countChosen() {
    send.disabled = !chosen.size;
    send.textContent = 'Verstuur (' + chosen.size + ')';
  }
  let thumbnails: IntersectionObserver | undefined;
  function openInventory() {
    if (!game || celebrating || inventory.open) return;
    const ids = game.inventoryIds();
    chosen.clear();
    countChosen();
    const tile = h('canvas');
    tile.width = tile.height = 192;
    // Only encode thumbnails close to the visible rows on large puzzles.
    thumbnails?.disconnect();
    thumbnails = new IntersectionObserver((entries, observer) => {
      if (!inventory.open || !game || observer !== thumbnails) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target as HTMLImageElement;
        img.src = game.inventoryThumb(Number(img.dataset.id), tile);
        observer.unobserve(img);
      }
    }, { root: gridView, rootMargin: '250px 0px' });
    const items = document.createDocumentFragment();
    for (const [index,id] of ids.entries()) {
      const item = button('inventory-item', '', () => {
        if (chosen.has(id)) chosen.delete(id);
        else chosen.add(id);
        item.setAttribute('aria-pressed', String(chosen.has(id)));
        countChosen();
      }, 'Stukje ' + (index + 1));
      item.setAttribute('aria-pressed', 'false');
      const img = h('img');
      img.alt = '';
      img.draggable = false;
      img.dataset.id = String(id);
      thumbnails.observe(img);
      item.append(img);
      items.append(item);
    }
    if (!ids.length) {
      const part = game.sectionState();
      const active = part.active === null ? null : part.sections[part.active];
      const text = active && active.placed === active.total ? 'Dit deel is klaar! Kies een ander deel.' :
        edgesOn ? 'Geen randstukjes meer in de bak.' :
        active ? 'Alle stukjes van dit deel liggen op het bord.' : 'Alle stukjes liggen op het bord.';
      items.append(h('p', '', text));
    }
    gridView.replaceChildren(items);
    inventory.showModal();
    gridView.scrollTop = 0;
  }
  inventory.addEventListener('close', () => {
    if (inventory.open) return;
    thumbnails?.disconnect();
    thumbnails = undefined;
    gridView.replaceChildren();
  });
  inventory.addEventListener('click', e => {
    if (e.target === inventory && e.clientY < inventory.getBoundingClientRect().top) inventory.close();
  });
  inventory.append(closeTray, gridView, send);
  stage.append(openTray);
  screen.append(inventory);


  const tool = (cls: string, icon: string, word: string, fn: () => void) =>
    button(`tool ${cls}`, `${icon}<span>${word}</span>`, fn);

  const bBack = tool('back', ICON.back, 'Terug', () => askStop());

  /* Voorbeeld: press and hold = peek (release hides); a short tap = stays open until the next tap. */
  let pressAt = 0;
  let pressing = false;
  const bPreview = tool('', ICON.eye, 'Voorbeeld', () => {});
  bPreview.addEventListener('click', (e) => {
    if (e.detail === 0) setPreview(!previewOn); // keyboard / switch access
  });
  bPreview.addEventListener('pointerdown', (e) => {
    if (previewOn || !e.isPrimary) return;
    pressing = true;
    pressAt = performance.now();
    setPreview(true);
  });
  const endPress = () => {
    if (!pressing) return;
    pressing = false;
    if (performance.now() - pressAt > 450) setPreview(false); // it was a hold: peek is over
  };
  bPreview.addEventListener('pointerup', endPress);
  bPreview.addEventListener('pointercancel', endPress);

  const bEdges = tool('', ICON.frame, 'Randjes', () => {
    edgesOn = !edgesOn;
    paintEdges();
    game?.setEdgeFilter(edgesOn);
  });
  const paintEdges = () => bEdges.setAttribute('aria-pressed', String(edgesOn));
  const bHint = tool('hint-button', ICON.bulb, 'Tip', () => game?.hint());
  const bTidy = tool('', ICON.broom, 'Opruimen', () => game?.tidy());

  // A single saved puzzle, with an optional view/filter over its four regions.
  const splitAvailable = canSplit(grid.cols, grid.rows);
  const sectionDialog = h('dialog', 'section-dialog');
  sectionDialog.setAttribute('aria-labelledby', 'section-heading');
  const sectionHeader = h('div', 'section-header');
  const sectionHeading = h('h2', '', 'Puzzel in delen');
  sectionHeading.id = 'section-heading';
  const closeSections = button('section-close', svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    () => sectionDialog.close(), 'Sluiten');
  sectionHeader.append(sectionHeading, closeSections);
  const sectionMap = h('div', 'section-map');
  const sectionImage = h('canvas');
  sectionImage.setAttribute('aria-hidden', 'true');
  sectionMap.append(sectionImage);
  const sectionSummary = h('p', 'section-summary');
  const fullPuzzle = button('btn section-whole', 'Hele puzzel', () => chooseSection(null));
  sectionDialog.append(sectionHeader, sectionSummary, sectionMap, fullPuzzle);
  screen.append(sectionDialog);
  const bSections = tool('section-tool', ICON.sections, 'Delen', openSections);
  bSections.setAttribute('aria-haspopup', 'dialog');
  bSections.setAttribute('aria-pressed', 'false');
  let activeWasDone = false;

  function paintSections() {
    if (!game || !splitAvailable) return;
    const { active, sections } = game.sectionState();
    bSections.querySelector('span')!.textContent = active === null ? 'Delen' : 'Deel ' + (active + 1);
    bSections.setAttribute('aria-pressed', String(active !== null));
    bSections.setAttribute('aria-label', active === null ? 'Puzzel in delen' :
      'Deel ' + (active + 1) + ', ander deel kiezen');
    const part = active === null ? null : sections[active];
    activeWasDone = !!part && part.placed === part.total;
  }

  function chooseSection(id: number | null) {
    if (!game) return;
    sectionDialog.close();
    game.setSection(id);
    paintSections();
  }

  function openSections() {
    if (!game || celebrating || leaving || sectionDialog.open) return;
    const { active, sections } = game.sectionState();
    if (!sections.length) return;
    // The map uses exactly the same center crop and cell boundaries as the board.
    const { sx, sy, sw, sh } = cropFor(image, grid.cols, grid.rows);
    const scale = 520 / Math.max(grid.cols, grid.rows);
    sectionImage.width = Math.round(grid.cols * scale);
    sectionImage.height = Math.round(grid.rows * scale);
    sectionImage.getContext('2d')!.drawImage(image, sx, sy, sw, sh, 0, 0, sectionImage.width, sectionImage.height);
    sectionMap.style.aspectRatio = grid.cols + ' / ' + grid.rows;
    sectionMap.style.setProperty('--map-ratio', String(grid.cols / grid.rows));
    sectionMap.querySelectorAll('button').forEach(el => el.remove());
    sectionSummary.textContent = sections.filter(s => s.placed === s.total).length + ' van 4 delen klaar';
    for (const part of sections) {
      const done = part.placed === part.total;
      const isActive = part.id === active;
      const tile = button('section-tile', '', () => chooseSection(part.id),
        'Deel ' + (part.id + 1) + ': ' + part.placed + ' van ' + part.total + ' stukjes' + (done ? ', klaar' : ''));
      tile.style.left = 100 * part.x / grid.cols + '%';
      tile.style.top = 100 * part.y / grid.rows + '%';
      tile.style.width = 100 * part.w / grid.cols + '%';
      tile.style.height = 100 * part.h / grid.rows + '%';
      tile.setAttribute('aria-pressed', String(isActive));
      tile.classList.toggle('done', done);
      const label = h('span', 'section-label', '<b>Deel ' + (part.id + 1) + (done ? ' ✓' : '') +
        '</b><small>' + (done ? 'Klaar' : part.placed + ' / ' + part.total) + '</small>');
      tile.append(label);
      sectionMap.append(tile);
    }
    fullPuzzle.setAttribute('aria-pressed', String(active === null));
    sectionDialog.showModal();
  }
  sectionDialog.addEventListener('click', e => {
    if (e.target !== sectionDialog) return;
    const r = sectionDialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) sectionDialog.close();
  });
  const bSound = tool('sound-toggle', '', '', () => {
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
  paintEdges();

  // "Nog 23": how many pieces are still to go.
  const progress = h('div', 'progress');
  progress.setAttribute('aria-live', 'polite');
  progress.innerHTML = '<small>Nog</small><b>…</b>';
  const progNum = progress.querySelector('b')!;
  const progLabel = progress.querySelector('small')!;
  const setProgress = (placed: number, total: number) => {
    const left = Math.max(0, total - placed);
    progLabel.textContent = left ? 'Nog' : 'Klaar';
    progNum.textContent = left ? String(left) : '✓';
    progress.setAttribute('aria-label', left ? `Nog ${left} stukjes` : 'Klaar!');
  };
  /* Board zoomed in: a big "Passend" button brings the whole puzzle back into view. */
  const bFit = tool('fit', ICON.fit, 'Passend', () => game?.resetZoom());
  bFit.hidden = true;

  /* Status area in the toolbar: the counter, a short message (coach line, "Tik nu op de plek…",
     "Bijna klaar!", the cute-piece news) and Passend. Messages live here so they never cover the
     board, the tray or the Voorbeeld picture. */
  const status = h('div', 'status');
  const msg = h('div', 'msg');
  msg.setAttribute('aria-live', 'polite');
  const msgIcon = h('span', 'msg-icon', PIECE_ICON);
  const msgText = h('span', 'msg-text');
  msg.append(msgIcon, msgText);
  status.append(progress, msg, bFit);
  bar.append(bBack, status, bPreview, bEdges, bHint, bTidy);
  if (splitAvailable) {
    bar.classList.add('with-sections');
    bar.append(bSections);
  }
  bar.append(bSound);

  /* While the preview is shown, any tap anywhere closes it, and that tap does nothing else:
     its pointer events and the click that follows are swallowed in the capture phase. */
  let swallowUntil = 0;
  const swallow = (e: Event) => {
    if (performance.now() > swallowUntil) return;
    e.stopPropagation();
    e.preventDefault();
    if (e.type === 'click') swallowUntil = 0;
  };
  const offTap = (e: PointerEvent) => {
    if (!previewOn) return;
    e.stopPropagation();
    e.preventDefault();
    swallowUntil = performance.now() + 700;
    setPreview(false);
  };
  window.addEventListener('pointerup', swallow, true);
  window.addEventListener('click', swallow, true);
  let offTimer = 0;
  function setPreview(on: boolean) {
    if (on === previewOn) return;
    previewOn = on;
    bPreview.setAttribute('aria-pressed', String(on));
    game?.setPreview(on);
    paintCoach();
    clearTimeout(offTimer);
    if (on) offTimer = window.setTimeout(() => window.addEventListener('pointerdown', offTap, true), 0);
    else window.removeEventListener('pointerdown', offTap, true);
  }

  // Messages in the toolbar: a short news line ("Bijna klaar!") wins for a few seconds over the
  // first-time coach line or "tap the spot" while a piece is selected. Hidden during Voorbeeld.
  let coachOn = Number(storeGet(GAMES_KEY) || 0) < COACH_GAMES;
  let selectOn = false;
  let news: { text: string; cls: string } | null = null;
  let newsTimer = 0;
  const paintCoach = () => {
    const m = celebrating
      ? null
      : news
        ? news
        : selectOn
          ? { text: 'Tik nu op de plek waar het stukje moet.', cls: 'select' }
          : coachOn
            ? { text: 'Sleep een stukje omhoog naar de puzzel, of tik erop en dan op de plek.', cls: '' }
            : null;
    if (m && msgText.textContent !== m.text) {
      msgText.textContent = m.text;
      msg.classList.remove('pop');
      void msg.offsetWidth; // restart the little pop-in
      msg.classList.add('pop');
    }
    msg.classList.remove('select', 'news', 'cute');
    if (m) m.cls.split(' ').filter(Boolean).forEach((c) => msg.classList.add(c));
    msg.classList.toggle('show', !!m && !previewOn);
  };

  function toast(text: string, cls = '', ms = 2800) {
    if (celebrating) return;
    news = { text, cls: `news ${cls}` };
    clearTimeout(newsTimer);
    newsTimer = window.setTimeout(() => {
      news = null;
      paintCoach();
    }, ms);
    paintCoach();
  }

  const error = button('save-error', 'Opslaan mislukt. Tik om opnieuw te proberen.', () => session?.save());
  error.hidden = true;
  error.setAttribute('role','alert');
  screen.append(error);
  let leaving = false;
  async function askStop(replay = false) {
    if (leaving || !session || (celebrating && !finished)) return;
    leaving = true;
    screen.style.pointerEvents = 'none';
    const ok = await session.save();
    if (current !== screen) return;
    if (!ok && !await confirmModal('Opslaan mislukt. Toch stoppen?', 'Zonder opslaan','Verder puzzelen',
      'De laatste zetten kunnen verloren gaan. Controleer de vrije ruimte op je iPad.')) {
      leaving = false;
      screen.style.pointerEvents = '';
      return;
    }
    if (current !== screen) return;
    if (replay) showPicker(image,title);
    else returnToList();
  }

  show(screen, () => {
    thumbnails?.disconnect();
    session?.close();
    prep.remove();
    clearTimeout(offTimer);
    window.removeEventListener('pointerdown', offTap, true);
    window.removeEventListener('pointerup', swallow, true);
    window.removeEventListener('click', swallow, true);
    clearTimeout(newsTimer);
    game?.destroy();
    game = null;
  });
  myGen = screenGen;
  built = true;
  guardHistory();
  onBack = () => {
    guardHistory();
    if (sectionDialog.open) { sectionDialog.close(); return; }
    if (inventory.open) { inventory.close(); return; }
    if (!session) { bCancel.click(); return; }
    if (!finished && document.querySelector('.overlay')) return;
    void askStop();
  };
  await nextFrame();
  if (stale()) return; // cancelled while the screen was being built: show() was already undone

  const { cols, rows } = grid;
  try {
    game = new Game(stage, {
      resume: saved?.board,
      onTrayHeight(height) { openTray.style.bottom = height + 'px'; },
      onMove(board) { void session?.save(board); },
      image,
      cols,
      rows,
      seed,
      cuteId,
      onNearlyDone() {
        toast('Bijna klaar!', '', 3000);
      },
      onCuteFound(name: string) {
        toast(`Je hebt ${name} gevonden!`, 'cute', 3400);
      },
      onCelebrate() {
        celebrating = true;
        openTray.hidden = true;
        setPreview(false);
        screen.classList.add('celebrating');
        news = null;
        paintCoach();
      },
      onSelectChange(selected: boolean) {
        selectOn = selected;
        paintCoach();
      },
      onEdgeFilterChange(on: boolean) {
        edgesOn = on;
        paintEdges();
      },
      onProgress(placed: number, total: number) {
        setProgress(placed, total);
        if (game && splitAvailable) {
          const { active, sections } = game.sectionState();
          const part = active === null ? null : sections[active];
          const done = !!part && part.placed === part.total;
          if (done && !activeWasDone && placed < total) toast('Deel klaar! Kies een ander deel.', '', 4200);
          activeWasDone = done;
        }
      },
      onZoomChange(zoom: number) {
        bFit.hidden = !(zoom > 1.02);
      },
      onFirstMove() {
        coachOn = false;
        paintCoach();
      },
      onComplete() {
        if (finished) return;
        finished = true;
        celebrating = true;
        openTray.hidden = true;
        screen.classList.add('celebrating');
        paintCoach();
        storeSet(GAMES_KEY, String(Number(storeGet(GAMES_KEY) || 0) + 1));
        // Let her admire the framed picture for a moment first.
        later(() => showComplete(image, stage, grid, session?.time(), askStop), 1200);
      },
    });
  } catch (e) {
    console.error(e);
    prep.remove();
    if (saved) returnToList(); else showPicker(image,title);
    alert('De puzzel kon niet worden geopend.');
    return;
  }
  if (progNum.textContent === '…') setProgress(0, game.piecesLeft());
  paintSections();
  paintCoach();

  // 3. Keep the overlay up briefly so it feels calm, then fade.
  const left = 600 - (performance.now() - t0);
  if (left > 0) await wait(left);
  await nextFrame(); // let a Terug tap that came in during the build be handled first
  if (stale() || !game) return;
  cancelled = true; // too late to cancel: the game's own Terug takes over
  session = new Session(image,{cols,rows,seed,cuteId,title},game.snapshot(),saved,
    failed => { error.hidden = !failed; });
  if (!saved) sfx.deal();
  fadeOutRemove(prep, 450);
}

/* ------------------------------------------------------------------ */
/* Back-swipe guard                                                     */
/* ------------------------------------------------------------------ */

/* History: home is the app's own entry; picker and game share ONE extra entry on top of it, so a
   back press there lands on home's entry and we decide what happens (onBack). Going home by a
   button removes that extra entry again, so the next back press behaves normally. */
let ignorePops = 0;
function guardHistory() {
  try {
    if (!(history.state && history.state.puzzel)) history.pushState({ puzzel: 1 }, '');
  } catch {
    /* sandboxed frame: no guard, fine */
  }
}
function dropGuard() {
  try {
    if (history.state && history.state.puzzel) {
      ignorePops++;
      history.back();
    }
  } catch {
    /* fine */
  }
}
window.addEventListener('popstate', () => {
  if (ignorePops > 0) {
    ignorePops--;
    if (onBack) guardHistory(); // a new screen came up before the pop arrived
    return;
  }
  onBack?.();
});

/* ------------------------------------------------------------------ */
/* Overlays                                                             */
/* ------------------------------------------------------------------ */

function confirmModal(question: string, yes: string, no: string, detail = 'Je puzzel gaat dan verloren.'): Promise<boolean> {
  return new Promise((resolve) => {
    const ov = h('div', 'overlay');
    const dlg = h('div', 'dialog');
    dlg.setAttribute('role', 'alertdialog');
    dlg.appendChild(h('h2', '', question));
    dlg.appendChild(h('p', '', detail));
    const acts = h('div', 'actions');
    const done = (v: boolean) => {
      ov.remove();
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

/* Where the finished picture is on screen (viewport px), from the game's own layout. */
function boardRect(stage: HTMLElement, cols: number, rows: number): { x: number; y: number; w: number; h: number } | null {
  const g = game as unknown as { _homePoint?(id: number): [number, number] } | null;
  const canvas = stage.querySelector('canvas');
  if (!g?._homePoint || !canvas) return null;
  try {
    // piece 0 is top-left, piece cols*rows-1 bottom-right; their centres give the board box.
    const s = stage.getBoundingClientRect();
    const [x0, y0] = g._homePoint(0);
    const [x1, y1] = g._homePoint(cols * rows - 1);
    const cw = (x1 - x0) / (cols - 1);
    const ch = (y1 - y0) / (rows - 1);
    if (!(cw > 0 && ch > 0)) return null;
    return { x: s.left + x0 - cw / 2, y: s.top + y0 - ch / 2, w: cw * cols, h: ch * rows };
  } catch {
    return null;
  }
}

function showComplete(image: PuzzleImage, stage?: HTMLElement, grid?: { cols: number; rows: number }, elapsed?:number, exit?:(replay?:boolean)=>void) {
  if (document.querySelector('.overlay.complete')) return;
  const ov = h('div', 'overlay complete');
  const panel = h('div', 'sheet');
  panel.setAttribute('role', 'dialog');
  panel.innerHTML = `<span class="medal">${MEDAL_ICON}</span><div class="sheet-text"><h2>Gefeliciteerd!</h2></div>`;
  const p = h('p');
  p.textContent = grid && elapsed !== undefined ? (grid.cols * grid.rows + 1) + ' stukjes · ' + duration(elapsed) : CHEERS[Math.floor(Math.random() * CHEERS.length)];
  panel.querySelector('.sheet-text')!.appendChild(p);
  const acts = h('div', 'actions');
  acts.append(
    button('btn btn-primary', 'Nog een keer', () => exit ? exit(true) : showPicker(image)),
    button('btn btn-warm', `${ICON.photo}Andere foto`, () => {
      if (exit) return exit(false);
      showHome();
      freeImage(image);
    }),
  );
  // TODO: a "Bewaar foto" button once saving works outside the preview frame (downloads are blocked there).
  panel.appendChild(acts);
  ov.appendChild(panel);
  document.body.appendChild(ov);

  // Move the framed picture into the free space beside / above the sheet, so nothing covers it.
  // The canvas lives in .stage (below the toolbar, overflow hidden), so the free area is the part
  // of the stage that the sheet does not cover.
  const canvas = stage?.querySelector('canvas');
  if (!stage || !grid || !canvas) return;
  const fit = () => {
    if (!canvas.isConnected || !panel.isConnected) return;
    const r = boardRect(stage, grid.cols, grid.rows); // fresh: the game re-lays out on rotation
    if (!r) return;
    const cs = stage.getBoundingClientRect();
    // offsetWidth/Height ignore the slide-in transform, so this is where the sheet ends up.
    const side = window.innerWidth > window.innerHeight;
    const right = side ? Math.min(cs.right, window.innerWidth - panel.offsetWidth) : cs.right;
    const bottom = side ? cs.bottom : Math.min(cs.bottom, window.innerHeight - panel.offsetHeight);
    const reg = { x: cs.left, y: cs.top, w: right - cs.left, h: bottom - cs.top };
    const frame = Math.max(10, Math.min(r.w, r.h) * 0.04) + 6;
    const bw = r.w + frame * 2;
    const bh = r.h + frame * 2;
    const k = Math.min(1.12, (reg.w - 40) / bw, (reg.h - 40) / bh);
    if (!(k > 0.2)) return;
    const cx = r.x + r.w / 2 - cs.left; // board centre, stage px (= canvas px before transform)
    const cy = r.y + r.h / 2 - cs.top;
    const tx = reg.x + reg.w / 2 - cs.left - k * cx;
    const ty = reg.y + reg.h / 2 - cs.top - k * cy;
    const lx = r.x - cs.left - frame;
    const ly = r.y - cs.top - frame;
    canvas.style.clipPath = `inset(${ly}px ${canvas.offsetWidth - lx - bw}px ${canvas.offsetHeight - ly - bh}px ${lx}px round 8px)`;
    canvas.style.transformOrigin = '0 0';
    canvas.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
  };
  // Re-fit after rotation / resize, once the game has re-laid out (its own ResizeObserver).
  let raf = 0;
  const refit = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => (raf = requestAnimationFrame(fit)));
  };
  window.addEventListener('resize', refit);
  const ro = new ResizeObserver(refit);
  ro.observe(stage);
  leaveHooks.add(() => {
    window.removeEventListener('resize', refit);
    ro.disconnect();
    cancelAnimationFrame(raf);
  });
  canvas.classList.add('framed');
  requestAnimationFrame(fit);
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
