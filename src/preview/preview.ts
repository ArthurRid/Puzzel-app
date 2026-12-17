// Design preview of the midnight look (not wired into the app yet).
import './theme.css';
import { renderScene } from '../art';
import { previewLines } from '../game';
import { rng } from '../art/kit';

const svg = (b: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${b}</svg>`;
const I = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/>'),
  frame: svg('<rect x="3" y="3" width="18" height="18" rx="2.5"/><rect x="8" y="8" width="8" height="8" rx="1" stroke-dasharray="2 2.2"/>'),
  bulb: svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
  broom: svg('<path d="M19 3l-7.5 7.5"/><path d="M11.5 10.5c-2.5-.5-4.8.6-6 2.8L3 18c2 2 4.5 3 7 3l3.2-3.7c1.6-1.9 1.6-4.4-.2-6.2z"/><path d="M7 14.5l3.5 3.5M5.2 17l2.3 2.3"/>'),
  sound: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>'),
  photo: svg('<rect x="2.5" y="5" width="19" height="15" rx="3"/><circle cx="8.5" cy="10.5" r="1.8"/><path d="M21.5 16.5l-5.5-5-7.5 8.5"/><path d="M8 5l1.3-2h5.4L16 5"/>'),
  play: svg('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>'),
};
const PIECE = 'M20 30H40C40 30 36 22 40 16C44 10 56 10 60 16C64 22 60 30 60 30H80V50C80 50 88 46 94 50C100 54 100 66 94 70C88 74 80 70 80 70V90H20V70C20 70 28 74 34 70C40 66 40 54 34 50C28 46 20 50 20 50Z';
const MARK = `<svg viewBox="10 8 90 86"><path d="${PIECE}" fill="none" stroke="#c9a45c" stroke-width="4" stroke-linejoin="round"/><path d="M43 50a9 9 0 1 0 9-11 7 7 0 0 1-9 11z" fill="#e3c98e"/></svg>`;

const mock = document.getElementById('mock')!;
const el = (html: string) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild as HTMLElement; };

function stars(w: number, h: number, seed: number, n = 45) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.className = 'stars';
  const x = c.getContext('2d')!; const R = rng(seed);
  for (let i = 0; i < n; i++) { x.globalAlpha = R.r(0.25, 0.7); x.fillStyle = '#f4ecda'; x.beginPath(); x.arc(R() * w, R() * h * (1 - R() * 0.3), R.r(0.6, 1.4), 0, 7); x.fill(); }
  return c;
}
function scaled(src: HTMLCanvasElement, w: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = Math.round((w * src.height) / src.width);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height); return c;
}

const kasteel = renderScene('kasteel');
const haven = renderScene('haven');

// ---------- Home
const home = el(`<section><p class="label">Beginscherm</p><div class="ipad"><div class="home">
  <header>${MARK}<div><h1 class="wordmark">Puzzlepal</h1><p>Stukje voor stukje, rustig puzzelen.</p></div></header>
  <div class="hero" id="hero"><div class="cap"><div><b>Verder puzzelen</b><small>Kasteel bij maanlicht · 64 stukjes · 40% klaar</small></div>
    <span class="btn primary">${I.play}Verder</span></div></div>
  <div class="side">
    <div class="photo-card"><span class="ic">${I.photo}</span><span><b>Kies een foto</b><small>Uit je eigen fotoalbum</small></span></div>
    <div class="hairline"><h2>Of kies een plaatje</h2></div>
    <div class="grid" id="grid"></div><p style="margin:0;color:var(--lavender);font-size:19px">Meer plaatjes volgen: betoverd bos, bloemendorp, dieren, knusse kamers.</p>
  </div></div></div></section>`);
const ipadH = home.querySelector('.ipad')!; ipadH.prepend(stars(1180, 160, 7));
home.querySelector('#hero')!.prepend(scaled(kasteel, 1000));
const grid = home.querySelector('#grid')!;
for (const [c, t] of [[kasteel, 'Kasteel bij maanlicht'], [haven, 'Haventje in de avond']] as const) {
  const card = el(`<div class="card"><span>${t}</span></div>`);
  card.prepend(c ? scaled(c, 480) : el('<div class="ph"></div>'));
  grid.appendChild(card);
}
mock.appendChild(home);

// ---------- Game
const game = el(`<section><p class="label">Puzzelen</p><div class="ipad"><div class="game">
  <div class="toolbar">
    <span class="tool">${I.back}Terug</span><span class="tool">${I.eye}Voorbeeld</span><span class="tool on">${I.frame}Randjes</span>
    <span class="tool">${I.bulb}Tip</span><span class="tool">${I.broom}Opruimen</span><span class="tool">${I.sound}Geluid</span>
    <div class="progress"><b>41 van 64</b>stukjes op hun plek</div></div>
  <div class="play"><canvas id="board"></canvas></div>
  <div class="tray"><canvas id="tray"></canvas></div></div></div></section>`);
mock.appendChild(game);

const BW = 700, BH = 525, cols = 8, rows = 8;
const board = game.querySelector<HTMLCanvasElement>('#board')!;
board.width = BW * 2; board.height = BH * 2; board.style.width = BW + 'px'; board.style.height = BH + 'px';
const b = board.getContext('2d')!; b.scale(2, 2);
b.fillStyle = '#0e1429'; b.fillRect(0, 0, BW, BH);
b.globalAlpha = 0.16; b.drawImage(haven, 0, 0, BW, BH); b.globalAlpha = 1; // faint guide picture
const R = rng(3); const cw = BW / cols, ch = BH / rows;
b.save(); b.beginPath();
for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
  const edge = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
  if (edge || (y > 2 && x < 5 && R() < 0.8)) b.rect(x * cw, y * ch, cw, ch);
}
b.clip(); b.drawImage(haven, 0, 0, BW, BH); b.restore();
b.save(); b.globalAlpha = 0.5; previewLines(b, cols, rows, BW, BH, 11); b.restore();
b.strokeStyle = '#c9a45c'; b.lineWidth = 1.5; b.strokeRect(0.75, 0.75, BW - 1.5, BH - 1.5);

const tray = game.querySelector<HTMLCanvasElement>('#tray')!;
const TW = 1180, TH = 150; tray.width = TW * 2; tray.height = TH * 2; tray.style.width = TW + 'px'; tray.style.height = TH + 'px';
const t = tray.getContext('2d')!; t.scale(2, 2);
const piece = new Path2D(PIECE);
for (let i = 0; i < 9; i++) {
  const sx = (0.15 + ((i * 0.37) % 0.7)) * 1600, sy = (0.25 + ((i * 0.53) % 0.6)) * 1200;
  t.save(); t.translate(40 + i * 124, 18); t.scale(1.15, 1.15);
  t.save(); t.translate(3, 4); t.fillStyle = 'rgba(0,0,0,.45)'; t.fill(piece); t.restore();
  t.save(); t.clip(piece); t.drawImage(haven, sx, sy, 140, 140, 0, 0, 110, 110); t.restore();
  t.strokeStyle = 'rgba(244,236,218,.35)'; t.lineWidth = 1.2; t.stroke(piece); t.restore();
}
(window as unknown as { __done: boolean }).__done = true;
