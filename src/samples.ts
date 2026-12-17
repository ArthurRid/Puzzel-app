// Procedural built-in puzzle pictures (no image files, no network).
// Every picture is drawn with Canvas 2D from a seeded RNG, so it is identical on every run.

export interface Sample { id: string; title: string }

export const SAMPLES: Sample[] = [
  { id: 'tulpen', title: 'Tulpenveld' },
  { id: 'grachten', title: 'Grachtenhuisjes' },
  { id: 'weide', title: 'Bloemenweide' },
  { id: 'zee', title: 'Zonsondergang aan zee' },
  { id: 'herfst', title: 'Herfstbos' },
  { id: 'markt', title: 'Fruitmarkt' },
];

const W = 1600;
const H = 1200;
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;
type HSL = [number, number, number];

// ---------------------------------------------------------------- utilities

interface Rnd {
  (): number;
  r(a: number, b: number): number;
  i(a: number, b: number): number;
  pick<T>(arr: readonly T[]): T;
  ch(p: number): boolean;
}

function makeRnd(seed: number): Rnd {
  let a = seed >>> 0;
  const f = (() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rnd;
  f.r = (x, y) => x + (y - x) * f();
  f.i = (x, y) => Math.floor(x + (y - x + 1) * f());
  f.pick = <T>(arr: readonly T[]): T => arr[Math.floor(f() * arr.length)] as T;
  f.ch = (p) => f() < p;
  return f;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const hsl = (h: number, s: number, l: number, a = 1): string =>
  `hsla(${h.toFixed(1)},${Math.max(0, Math.min(100, s)).toFixed(1)}%,${Math.max(0, Math.min(100, l)).toFixed(1)}%,${a})`;
const hc = (v: HSL, dl = 0, a = 1, ds = 0, dh = 0): string => hsl(v[0] + dh, v[1] + ds, v[2] + dl, a);
const jit = (R: Rnd, v: HSL, dh: number, dl: number, a = 1): string =>
  hsl(v[0] + R.r(-dh, dh), v[1], v[2] + R.r(-dl, dl), a);

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function get2d(c: HTMLCanvasElement): Ctx {
  const x = c.getContext('2d');
  if (!x) throw new Error('canvas 2d not available');
  return x;
}

function lin(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: Array<[number, string]>): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
}

function ell(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot: number, fill: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.2, rx), Math.max(0.2, ry), rot, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function circ(ctx: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.2, r), 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function glow(ctx: Ctx, x: number, y: number, r: number, col: string, col0?: string): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col0 ?? col);
  g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function leaf(ctx: Ctx, x: number, y: number, len: number, ang: number, fill: string, width = 0.34): void {
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const hx = (cs * len) / 2, hy = (sn * len) / 2;
  const nx = -sn * len * width, ny = cs * len * width;
  ctx.beginPath();
  ctx.moveTo(x - hx, y - hy);
  ctx.quadraticCurveTo(x + nx, y + ny, x + hx, y + hy);
  ctx.quadraticCurveTo(x - nx, y - ny, x - hx, y - hy);
  ctx.fillStyle = fill;
  ctx.fill();
}

function cloud(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, light = '#ffffff', shade = 'rgba(190,200,222,1)'): void {
  const n = Math.max(7, Math.round(w / 22));
  const puffs: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = R.r(-1, 1);
    const px = x + (t * w) / 2;
    const k = 1 - Math.abs(t);
    const pr = h * (0.25 + 0.45 * k) * R.r(0.7, 1.1);
    const py = y - h * 0.6 * k * R.r(0.2, 1) + pr * 0.2;
    puffs.push([px, py, pr]);
  }
  const path = new Path2D();
  let top = y;
  for (const [px, py, pr] of puffs) { path.moveTo(px + pr, py); path.arc(px, py, pr, 0, TAU); top = Math.min(top, py - pr); }
  const bottom = y + h * 0.3;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - w, top - 5, w * 2, bottom - top + 5);
  ctx.clip();
  ctx.fillStyle = lin(ctx, 0, top, 0, bottom, [[0, light], [0.4, light], [1, shade]]);
  ctx.fill(path);
  const hi = new Path2D();
  for (const [px, py, pr] of puffs) { const r2 = pr * 0.82; hi.moveTo(px - pr * 0.12 + r2, py - pr * 0.2); hi.arc(px - pr * 0.12, py - pr * 0.2, r2, 0, TAU); }
  ctx.fillStyle = light;
  ctx.globalAlpha = 0.85;
  ctx.fill(hi);
  ctx.globalAlpha = 1;
  ctx.restore();
}

function birds(ctx: Ctx, R: Rnd, x0: number, y0: number, x1: number, y1: number, n: number, col: string, size: number): void {
  ctx.strokeStyle = col;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    const x = R.r(x0, x1), y = R.r(y0, y1), s = size * R.r(0.6, 1.3), f = R.r(0.3, 0.8);
    ctx.lineWidth = Math.max(1.6, s * 0.16);
    ctx.beginPath();
    ctx.moveTo(x - s, y - s * f * 0.6);
    ctx.quadraticCurveTo(x - s * 0.45, y - s * f, x, y);
    ctx.quadraticCurveTo(x + s * 0.45, y - s * f, x + s, y - s * f * 0.6);
    ctx.stroke();
  }
}

/** Soft brush dabs for painterly texture inside a rectangle. */
function dabs(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, n: number, size: number, cols: string[]): void {
  for (let i = 0; i < n; i++) {
    ell(ctx, x + R() * w, y + R() * h, size * R.r(0.5, 1.4), size * R.r(0.25, 0.6), R.r(-0.4, 0.4), R.pick(cols));
  }
}

function grain(ctx: Ctx, amt: number, seed: number): void {
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  let s = seed | 0;
  for (let i = 0; i < d.length; i += 4) {
    s = (Math.imul(s, 1103515245) + 12345) | 0;
    const v = (((s >>> 16) & 255) / 255 - 0.5) * amt;
    d[i] = (d[i] as number) + v;
    d[i + 1] = (d[i + 1] as number) + v;
    d[i + 2] = (d[i + 2] as number) + v;
  }
  ctx.putImageData(img, 0, 0);
}

function vignette(ctx: Ctx, col = 'rgba(70,35,10,0.22)'): void {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.05);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- shared props

const TULIP_COLS: HSL[] = [
  [355, 82, 50], [48, 96, 56], [335, 78, 70], [282, 52, 46], [24, 95, 55], [45, 60, 93], [342, 80, 38], [8, 90, 62],
];

function drawTulip(ctx: Ctx, R: Rnd, x: number, y: number, sz: number, col: HSL): void {
  if (sz < 7) {
    ell(ctx, x, y - sz * 0.5, sz * 0.32, sz * 0.42, 0, jit(R, col, 5, 7));
    return;
  }
  const sway = R.r(-0.12, 0.12) * sz;
  const hx = x + sway, hy = y - sz * 0.92;
  const green = hsl(R.r(95, 125), 45, R.r(26, 38));
  ctx.strokeStyle = green;
  ctx.lineWidth = Math.max(1, sz * 0.07);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x, y - sz * 0.5, hx, hy);
  ctx.stroke();
  if (sz > 12) {
    for (const side of [-1, 1]) {
      if (R.ch(0.25)) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + side * sz * 0.38, y - sz * 0.28, x + side * sz * R.r(0.12, 0.3), y - sz * R.r(0.55, 0.75));
      ctx.quadraticCurveTo(x + side * sz * 0.06, y - sz * 0.3, x, y);
      ctx.fillStyle = hsl(R.r(95, 120), 40, R.r(32, 44));
      ctx.fill();
    }
  }
  const w = sz * 0.3, h = sz * 0.5;
  const dl = R.r(-7, 7);
  ctx.beginPath();
  ctx.moveTo(hx - w, hy - h);
  ctx.quadraticCurveTo(hx - w * 1.15, hy + h * 0.05, hx, hy + h * 0.12);
  ctx.quadraticCurveTo(hx + w * 1.15, hy + h * 0.05, hx + w, hy - h);
  ctx.quadraticCurveTo(hx + w * 0.55, hy - h * 0.6, hx + w * 0.3, hy - h * 0.75);
  ctx.lineTo(hx, hy - h * 1.12);
  ctx.lineTo(hx - w * 0.3, hy - h * 0.75);
  ctx.quadraticCurveTo(hx - w * 0.55, hy - h * 0.6, hx - w, hy - h);
  ctx.fillStyle = hc(col, dl - 6);
  ctx.fill();
  // front petal
  ctx.beginPath();
  ctx.moveTo(hx, hy + h * 0.1);
  ctx.quadraticCurveTo(hx - w * 0.85, hy - h * 0.3, hx - w * 0.15, hy - h * 1.02);
  ctx.quadraticCurveTo(hx, hy - h * 1.12, hx + w * 0.15, hy - h * 1.02);
  ctx.quadraticCurveTo(hx + w * 0.85, hy - h * 0.3, hx, hy + h * 0.1);
  ctx.fillStyle = hc(col, dl + 4);
  ctx.fill();
  if (sz > 18) ell(ctx, hx - w * 0.25, hy - h * 0.45, w * 0.12, h * 0.3, 0.15, 'rgba(255,255,255,0.35)');
}

const HOUSE_COLS: Array<{ col: HSL; brick: boolean }> = [
  { col: [12, 50, 40], brick: true },
  { col: [42, 72, 58], brick: false },
  { col: [186, 30, 40], brick: false },
  { col: [4, 46, 29], brick: true },
  { col: [40, 50, 86], brick: false },
  { col: [214, 36, 34], brick: false },
  { col: [18, 62, 62], brick: false },
  { col: [96, 24, 44], brick: false },
  { col: [352, 48, 64], brick: false },
  { col: [24, 38, 34], brick: true },
  { col: [198, 42, 70], brick: false },
];
const GABLES = ['step', 'neck', 'bell', 'spout', 'cornice'] as const;
type Gable = (typeof GABLES)[number];

function housePath(x: number, w: number, sh: number, pk: number, base: number, style: Gable): Path2D {
  const p = new Path2D();
  const cx = x + w / 2;
  const gh = sh - pk;
  p.moveTo(x, base);
  p.lineTo(x, sh);
  if (style === 'step') {
    const steps = 4, sH = gh / steps, topW = w * 0.3, d = (w / 2 - topW / 2) / (steps - 1);
    let px = x, py = sh;
    for (let k = 0; k < steps; k++) {
      py -= sH; p.lineTo(px, py);
      if (k < steps - 1) { px += d; p.lineTo(px, py); }
    }
    p.lineTo(cx, py - sH * 0.6);
    px = x + w - (steps - 1) * d;
    p.lineTo(px, py);
    for (let k = 0; k < steps; k++) {
      py += sH; p.lineTo(px, py);
      if (k < steps - 1) { px += d; p.lineTo(px, py); }
    }
  } else if (style === 'neck') {
    const nl = cx - w * 0.22, nr = cx + w * 0.22;
    p.quadraticCurveTo(nl, sh, nl, sh - gh * 0.42);
    p.lineTo(nl, pk + gh * 0.22);
    p.quadraticCurveTo(cx, pk - gh * 0.18, nr, pk + gh * 0.22);
    p.lineTo(nr, sh - gh * 0.42);
    p.quadraticCurveTo(nr, sh, x + w, sh);
  } else if (style === 'bell') {
    p.bezierCurveTo(x + w * 0.04, sh - gh * 0.5, x + w * 0.28, sh - gh * 0.42, x + w * 0.28, pk + gh * 0.25);
    p.quadraticCurveTo(cx, pk - gh * 0.12, x + w * 0.72, pk + gh * 0.25);
    p.bezierCurveTo(x + w * 0.72, sh - gh * 0.42, x + w * 0.96, sh - gh * 0.5, x + w, sh);
  } else if (style === 'spout') {
    p.lineTo(cx, pk);
    p.lineTo(x + w, sh);
  } else {
    p.lineTo(x, sh - 14);
    p.lineTo(x + w, sh - 14);
  }
  p.lineTo(x + w, base);
  p.closePath();
  return p;
}

function drawWindow(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, box: boolean): void {
  ctx.fillStyle = '#f4efe2';
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = lin(ctx, x, y, x + w, y + h, [[0, '#a9cde0'], [0.4, '#45667a'], [1, '#203039']]);
  ctx.fillRect(x, y, w, h);
  if (R.ch(0.5)) {
    const cc = R.pick(['rgba(255,255,255,0.8)', 'rgba(200,60,50,0.75)', 'rgba(240,210,120,0.8)', 'rgba(255,240,230,0.85)']);
    ctx.fillStyle = cc;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w * 0.3, y); ctx.quadraticCurveTo(x + w * 0.12, y + h * 0.5, x + w * 0.22, y + h); ctx.lineTo(x, y + h);
    ctx.moveTo(x + w, y); ctx.lineTo(x + w * 0.7, y); ctx.quadraticCurveTo(x + w * 0.88, y + h * 0.5, x + w * 0.78, y + h); ctx.lineTo(x + w, y + h);
    ctx.fill();
  }
  if (R.ch(0.25)) circ(ctx, x + w * 0.5, y + h * 0.82, Math.min(w, h) * 0.12, R.pick(['#d8453b', '#f0c040', '#5aa05a']));
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.1, y + h); ctx.lineTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.7, y); ctx.lineTo(x + w * 0.3, y + h);
  ctx.fill();
  ctx.fillStyle = '#f4efe2';
  ctx.fillRect(x + w / 2 - 1.5, y, 3, h);
  ctx.fillRect(x, y + h * 0.5 - 1.5, w, 3);
  if (h > 50) { ctx.fillRect(x, y + h * 0.25 - 1, w, 2); ctx.fillRect(x, y + h * 0.75 - 1, w, 2); }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(x - 4, y + h + 4, w + 8, 3);
  if (box) {
    ctx.fillStyle = R.pick(['#7a4a2a', '#2f5a3a', '#b5603a', '#3c4a6a']);
    ctx.fillRect(x - 5, y + h + 2, w + 10, 12);
    for (let i = 0; i < 16; i++) circ(ctx, x - 3 + R() * (w + 6), y + h + R.r(-5, 3), R.r(2.5, 4.5), hsl(R.r(90, 130), 50, R.r(25, 40)));
    for (let i = 0; i < 4; i++) ell(ctx, x - 3 + R() * (w + 6), y + h + 14 + R.r(0, 10), 2.5, 5, 0, hsl(R.r(90, 130), 50, 32));
    const fc = R.pick([[355, 80, 52], [330, 70, 70], [45, 95, 60], [280, 45, 60], [0, 0, 97]] as HSL[]);
    for (let i = 0; i < 13; i++) circ(ctx, x - 2 + R() * (w + 4), y + h + R.r(-7, 2), R.r(2.5, 4), jit(R, fc, 6, 8));
  }
}

function drawHouse(ctx: Ctx, R: Rnd, x: number, w: number, sh: number, pk: number, base: number, style: Gable, col: HSL, brick: boolean, shopChance: number): void {
  const cx = x + w / 2;
  const path = housePath(x, w, sh, pk, base, style);
  ctx.fillStyle = lin(ctx, 0, pk, 0, base, [[0, hc(col, 6)], [1, hc(col, -6)]]);
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  if (brick) {
    for (let yy = pk; yy < base; yy += 9) {
      ctx.fillStyle = 'rgba(255,240,220,0.12)';
      ctx.fillRect(x, yy, w, 1.5);
      const off = (Math.round(yy / 9) % 2) * 11;
      for (let xx = x - off; xx < x + w; xx += 22) {
        if (R.ch(0.35)) { ctx.fillStyle = hc(col, R.r(-8, 8), 0.5); ctx.fillRect(xx + 1, yy + 1.5, 20, 7.5); }
      }
    }
  } else {
    dabs(ctx, R, x, pk, w, base - pk, Math.round((w * (base - pk)) / 900), 7, [hc(col, 5, 0.15), hc(col, -5, 0.15)]);
  }
  // shading on the left edge: gives depth between houses
  ctx.fillStyle = lin(ctx, x, 0, x + 16, 0, [[0, 'rgba(0,0,0,0.28)'], [1, 'rgba(0,0,0,0)']]);
  ctx.fillRect(x, pk - 30, 16, base - pk + 30);
  ctx.restore();
  // gable trim
  if (style !== 'spout' || R.ch(0.5)) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 6, 0, w + 12, sh + 2);
    ctx.clip();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#f3ecdc';
    ctx.stroke(path);
    ctx.restore();
  }
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(40,20,10,0.45)';
  ctx.stroke(path);
  // cornice band
  ctx.fillStyle = '#f3ecdc';
  if (style === 'cornice') {
    ctx.fillRect(x - 3, sh - 22, w + 6, 12);
    ctx.fillRect(x - 3, sh - 8, w + 6, 6);
    for (let bx = x + 8; bx < x + w - 6; bx += 12) ctx.fillRect(bx, sh - 36, 5, 14);
    ctx.fillRect(x - 3, sh - 40, w + 6, 5);
  } else {
    ctx.fillRect(x, sh - 3, w, 6);
  }
  if (style !== 'cornice') {
    const gy = sh - (sh - pk) * 0.48;
    const gw = Math.min(w * 0.22, 32), gh = 40;
    drawWindow(ctx, R, cx - gw / 2, gy - gh / 2, gw, gh, false);
    ctx.fillStyle = '#3a2a20';
    ctx.fillRect(cx - 4, pk + (style === 'spout' ? (sh - pk) * 0.25 : 6), 8, 16);
  }
  // upper floors
  const groundH = 150;
  const top = sh + 14;
  const region = base - groundH - top;
  const nF = Math.max(1, Math.floor(region / 92));
  const fH = region / nF;
  const cols = w > 182 ? 3 : 2;
  const ww = (w / cols) * 0.55;
  const wh = fH * 0.64;
  for (let f = 0; f < nF; f++) {
    const shut = R.ch(0.22);
    for (let c2 = 0; c2 < cols; c2++) {
      const wx = x + (w * (c2 + 0.5)) / cols - ww / 2;
      const wy = top + f * fH + fH * 0.18;
      if (shut) {
        const sc = R.pick([[150, 45, 30], [0, 60, 38], [210, 40, 35]] as HSL[]);
        for (const sx of [wx - ww * 0.42 - 4, wx + ww + 4]) {
          ctx.fillStyle = hc(sc);
          ctx.fillRect(sx, wy - 2, ww * 0.42, wh + 4);
          ctx.fillStyle = '#f3ecdc';
          ctx.beginPath();
          ctx.moveTo(sx, wy - 2); ctx.lineTo(sx + ww * 0.42, wy - 2); ctx.lineTo(sx + ww * 0.21, wy + wh * 0.5 + 1); ctx.closePath();
          ctx.moveTo(sx, wy + wh + 2); ctx.lineTo(sx + ww * 0.42, wy + wh + 2); ctx.lineTo(sx + ww * 0.21, wy + wh * 0.5 + 1); ctx.closePath();
          ctx.fill();
        }
      }
      if (!brick || R.ch(0.5)) { ctx.fillStyle = 'rgba(255,250,240,0.85)'; ctx.fillRect(wx - 6, wy - 12, ww + 12, 6); }
      drawWindow(ctx, R, wx, wy, ww, wh, f === nF - 1 ? R.ch(0.7) : R.ch(0.2));
    }
  }
  // ground floor
  const gy = base - groundH;
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(x, gy, w, groundH);
  const dw = Math.max(36, w * 0.24), dh = 112;
  const left = R.ch(0.5);
  const dx = left ? x + w * 0.1 : x + w * 0.9 - dw;
  const doorCol = R.pick(['#2f5d3a', '#8b2a2a', '#1f3c66', '#33302e', '#6b8f3a', '#c46a2a', '#1e5b5b']);
  ctx.fillStyle = '#f3ecdc';
  ctx.fillRect(dx - 6, base - dh - 34, dw + 12, dh + 34);
  ctx.fillStyle = lin(ctx, dx, base - dh - 28, dx, base - dh - 4, [[0, '#cfe3ee'], [1, '#5c7c8f']]);
  ctx.fillRect(dx, base - dh - 28, dw, 22);
  ctx.fillStyle = '#f3ecdc';
  for (let k = 1; k < 4; k++) ctx.fillRect(dx + (dw * k) / 4 - 1, base - dh - 28, 2, 22);
  ctx.fillStyle = doorCol;
  ctx.fillRect(dx, base - dh, dw, dh);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(dx + 6, base - dh + 8, dw / 2 - 9, dh * 0.4);
  ctx.strokeRect(dx + dw / 2 + 3, base - dh + 8, dw / 2 - 9, dh * 0.4);
  ctx.strokeRect(dx + 6, base - dh * 0.45, dw - 12, dh * 0.35);
  circ(ctx, dx + (left ? dw - 7 : 7), base - dh * 0.5, 3, '#e8c860');
  ctx.fillStyle = '#9a958c';
  ctx.fillRect(dx - 10, base - 8, dw + 20, 8);
  // shop or big window
  const sx = left ? dx + dw + 14 : x + 10;
  const sw = left ? x + w - 10 - sx : dx - 14 - sx;
  if (sw > 30) {
    drawWindow(ctx, R, sx, gy + 28, sw, 84, false);
    if (R.ch(shopChance)) {
      const ac: HSL = R.pick([[0, 70, 48], [150, 45, 35], [210, 55, 42], [40, 85, 50]] as HSL[]);
      const ay = gy + 10;
      for (let k = 0; k < 8; k++) {
        ctx.fillStyle = k % 2 ? '#f6f1e4' : hc(ac);
        const x0 = sx - 8 + ((sw + 16) * k) / 8;
        ctx.beginPath();
        ctx.moveTo(x0 + 3, ay); ctx.lineTo(x0 + (sw + 16) / 8 + 3, ay);
        ctx.lineTo(x0 + (sw + 16) / 8, ay + 34); ctx.lineTo(x0, ay + 34);
        ctx.fill();
      }
      for (let k = 0; k < 8; k++) circ(ctx, sx - 8 + ((sw + 16) * (k + 0.5)) / 8, ay + 34, (sw + 16) / 16, k % 2 ? '#f6f1e4' : hc(ac));
    }
    if (R.ch(0.6)) {
      // plant pots by the facade
      const px = left ? x + w - 20 : x + 16;
      ctx.fillStyle = '#b5603a';
      ctx.fillRect(px - 9, base - 22, 18, 22);
      for (let k = 0; k < 14; k++) circ(ctx, px + R.r(-12, 12), base - 26 - R() * 26, R.r(3, 6), hsl(R.r(90, 130), 45, R.r(25, 42)));
      for (let k = 0; k < 6; k++) circ(ctx, px + R.r(-11, 11), base - 30 - R() * 22, 3, R.pick(['#e8504a', '#f7d24a', '#ffffff', '#e68ac0']));
    }
  }
}

function drawBike(ctx: Ctx, R: Rnd, x: number, y: number, s: number, col: string, flip: boolean): void {
  const r = 25 * s;
  const d = flip ? -1 : 1;
  const A: [number, number] = [x - 34 * s * d, y - r];
  const F: [number, number] = [x + 34 * s * d, y - r];
  const B: [number, number] = [x - 2 * s * d, y - r];
  const S: [number, number] = [x - 12 * s * d, y - r - 34 * s];
  const Hh: [number, number] = [x + 24 * s * d, y - r - 36 * s];
  ctx.lineCap = 'round';
  for (const [wx, wy] of [A, F]) {
    ctx.strokeStyle = '#1e1e22';
    ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.arc(wx, wy, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,200,210,0.6)';
    ctx.lineWidth = 0.8 * s;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 8; ctx.moveTo(wx - Math.cos(a) * r, wy - Math.sin(a) * r); ctx.lineTo(wx + Math.cos(a) * r, wy + Math.sin(a) * r); }
    ctx.stroke();
  }
  ctx.strokeStyle = col;
  ctx.lineWidth = 4.5 * s;
  ctx.beginPath();
  ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(S[0], S[1]); ctx.lineTo(A[0], A[1]);
  ctx.moveTo(B[0], B[1]); ctx.quadraticCurveTo(x + 8 * s * d, y - r - 30 * s, Hh[0], Hh[1]);
  ctx.moveTo(Hh[0], Hh[1]); ctx.lineTo(F[0], F[1]);
  ctx.stroke();
  // mudguards
  ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.arc(A[0], A[1], r + 4 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  ctx.beginPath(); ctx.arc(F[0], F[1], r + 4 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  ell(ctx, S[0], S[1] - 3 * s, 9 * s, 3.5 * s, 0, '#2b211c');
  ctx.strokeStyle = '#26262a';
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(Hh[0], Hh[1]); ctx.lineTo(Hh[0] - 4 * s * d, Hh[1] - 10 * s); ctx.lineTo(Hh[0] - 18 * s * d, Hh[1] - 8 * s);
  ctx.stroke();
  if (R.ch(0.6)) {
    const bx = F[0] - 14 * s, by = Hh[1] - 4 * s;
    ctx.fillStyle = '#b88a4a';
    ctx.fillRect(bx, by, 28 * s, 18 * s);
    ctx.strokeStyle = 'rgba(90,55,20,0.7)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(bx, by + k * 4.5 * s); ctx.lineTo(bx + 28 * s, by + k * 4.5 * s); ctx.stroke(); }
    for (let k = 0; k < 10; k++) circ(ctx, bx + R() * 28 * s, by - R() * 8 * s, 3.5 * s, R.pick(['#e8504a', '#f7d24a', '#ffffff', '#e68ac0', '#5aa05a', '#5aa05a']));
  }
}

function tree(ctx: Ctx, R: Rnd, x: number, ground: number, top: number, rad: number, cols: HSL[], dabN: number): void {
  ctx.fillStyle = '#4a3628';
  ctx.beginPath();
  ctx.moveTo(x - 14, ground); ctx.lineTo(x - 7, top + rad); ctx.lineTo(x + 7, top + rad); ctx.lineTo(x + 14, ground);
  ctx.fill();
  const cy = top + rad * 0.8;
  for (let i = 0; i < dabN; i++) {
    const a = R() * TAU, d = Math.sqrt(R()) * rad;
    const px = x + Math.cos(a) * d * 1.1, py = cy + Math.sin(a) * d * 0.85;
    const shade = (py - cy) / rad; // darker at bottom
    const cc = R.pick(cols);
    leaf(ctx, px, py, R.r(8, 16), R() * TAU, hc(cc, -shade * 10 + R.r(-6, 6)), 0.4);
  }
}

// ---------------------------------------------------------------- 1. Tulpenveld

function windmill(ctx: Ctx, R: Rnd, x: number, gy: number, s: number): void {
  const bh = 240 * s, bw = 118 * s, tw = 66 * s;
  ctx.fillStyle = lin(ctx, x - bw / 2, 0, x + bw / 2, 0, [[0, '#5f6a5c'], [0.5, '#46514a'], [1, '#2f3832']]);
  ctx.beginPath();
  ctx.moveTo(x - bw / 2, gy); ctx.lineTo(x - tw / 2, gy - bh); ctx.lineTo(x + tw / 2, gy - bh); ctx.lineTo(x + bw / 2, gy);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,25,20,0.35)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    ctx.beginPath();
    ctx.moveTo(x - bw / 2 + bw * t, gy); ctx.lineTo(x - tw / 2 + tw * t, gy - bh);
    ctx.stroke();
  }
  // brick base
  ctx.fillStyle = '#8f3b2c';
  ctx.fillRect(x - bw / 2 - 4, gy - 46 * s, bw + 8, 46 * s);
  ctx.fillStyle = 'rgba(255,220,200,0.15)';
  for (let yy = gy - 46 * s; yy < gy; yy += 7) ctx.fillRect(x - bw / 2 - 4, yy, bw + 8, 1.2);
  // door and windows
  ctx.fillStyle = '#2d5b3a';
  ctx.fillRect(x - 13 * s, gy - 40 * s, 26 * s, 40 * s);
  ctx.fillStyle = '#f2ead8';
  ctx.fillRect(x - 13 * s, gy - 42 * s, 26 * s, 4);
  for (const [wx, wy] of [[0, 0.45], [-0.18, 0.7], [0.15, 0.85]] as Array<[number, number]>) {
    ctx.fillStyle = '#f2ead8';
    ctx.fillRect(x + wx * bw - 8 * s, gy - bh * wy - 10 * s, 16 * s, 20 * s);
    ctx.fillStyle = '#26343c';
    ctx.fillRect(x + wx * bw - 6 * s, gy - bh * wy - 8 * s, 12 * s, 16 * s);
  }
  // gallery
  const gy2 = gy - bh * 0.34;
  ctx.fillStyle = '#3a2c22';
  ctx.fillRect(x - bw * 0.62, gy2, bw * 1.24, 7 * s);
  ctx.strokeStyle = '#3a2c22';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - bw * 0.62, gy2 - 16 * s); ctx.lineTo(x + bw * 0.62, gy2 - 16 * s);
  for (let k = 0; k <= 10; k++) { const xx = x - bw * 0.62 + (bw * 1.24 * k) / 10; ctx.moveTo(xx, gy2); ctx.lineTo(xx, gy2 - 16 * s); }
  ctx.moveTo(x - bw * 0.62, gy2 + 7 * s); ctx.lineTo(x - bw * 0.5, gy2 + 40 * s);
  ctx.moveTo(x + bw * 0.62, gy2 + 7 * s); ctx.lineTo(x + bw * 0.5, gy2 + 40 * s);
  ctx.stroke();
  // cap
  const capY = gy - bh;
  ctx.fillStyle = '#3b2f2b';
  ctx.beginPath();
  ctx.moveTo(x - tw / 2 - 8 * s, capY + 4);
  ctx.quadraticCurveTo(x - tw / 2, capY - 50 * s, x, capY - 52 * s);
  ctx.quadraticCurveTo(x + tw / 2, capY - 50 * s, x + tw / 2 + 8 * s, capY + 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(x - tw / 2, capY);
  ctx.quadraticCurveTo(x - tw / 2 + 4, capY - 40 * s, x - 8 * s, capY - 48 * s);
  ctx.lineTo(x - 14 * s, capY);
  ctx.fill();
  // sails
  const hx = x - 6 * s, hy = capY - 22 * s;
  const L = 232 * s;
  const a0 = 0.42;
  for (let k = 0; k < 4; k++) {
    const a = a0 + (k * Math.PI) / 2;
    const ux = Math.cos(a), uy = Math.sin(a);
    const nx = -uy, ny = ux;
    const sw = 34 * s;
    const p0x = hx + ux * L * 0.18, p0y = hy + uy * L * 0.18;
    const p1x = hx + ux * L, p1y = hy + uy * L;
    ctx.fillStyle = 'rgba(244,232,205,0.85)';
    ctx.beginPath();
    ctx.moveTo(p0x, p0y); ctx.lineTo(p1x, p1y); ctx.lineTo(p1x + nx * sw, p1y + ny * sw); ctx.lineTo(p0x + nx * sw * 0.8, p0y + ny * sw * 0.8);
    ctx.fill();
    ctx.strokeStyle = '#5a2e22';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let j = 0; j <= 14; j++) {
      const t = 0.18 + (0.82 * j) / 14;
      const wq = sw * (0.8 + 0.2 * ((t - 0.18) / 0.82));
      ctx.moveTo(hx + ux * L * t, hy + uy * L * t);
      ctx.lineTo(hx + ux * L * t + nx * wq, hy + uy * L * t + ny * wq);
    }
    ctx.moveTo(p0x + nx * sw * 0.8, p0y + ny * sw * 0.8); ctx.lineTo(p1x + nx * sw, p1y + ny * sw);
    ctx.moveTo(p0x + nx * sw * 0.4, p0y + ny * sw * 0.4); ctx.lineTo(p1x + nx * sw * 0.5, p1y + ny * sw * 0.5);
    ctx.stroke();
    ctx.strokeStyle = '#3a2418';
    ctx.lineWidth = 6 * s;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(p1x, p1y); ctx.stroke();
  }
  circ(ctx, hx, hy, 9 * s, '#2a1d16');
  void R;
}

function sceneTulpen(ctx: Ctx, R: Rnd): void {
  const HY = 470;
  ctx.fillStyle = lin(ctx, 0, 0, 0, HY, [[0, '#4f8fd0'], [0.5, '#8fc3ea'], [0.85, '#d3e9f3'], [1, '#fbe7c4']]);
  ctx.fillRect(0, 0, W, HY + 5);
  glow(ctx, 1420, 110, 300, 'rgba(255,246,210,0.85)');
  circ(ctx, 1420, 110, 48, '#fff8dc');
  for (let i = 0; i < 11; i++) cloud(ctx, R, R.r(-50, W + 50), R.r(60, 340), R.r(160, 360), R.r(40, 85));
  birds(ctx, R, 300, 80, 900, 260, 9, 'rgba(40,50,70,0.75)', 13);
  // distant land: tree line + farms
  ctx.fillStyle = 'rgba(120,150,150,0.9)';
  ctx.beginPath();
  ctx.moveTo(0, HY);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, HY - 10 - 14 * Math.abs(Math.sin(x * 0.013 + 1)) - R() * 7);
  ctx.lineTo(W, HY);
  ctx.fill();
  for (let i = 0; i < 70; i++) circ(ctx, R.r(0, W), HY - R.r(8, 26), R.r(5, 12), hsl(R.r(120, 160), 20, R.r(40, 52), 0.9));
  for (const fx of [180, 520, 760, 1420]) {
    const s = R.r(0.8, 1.2);
    ctx.fillStyle = R.pick(['#c9c2b0', '#b9785a', '#e8e0cc']);
    ctx.fillRect(fx, HY - 16 * s, 34 * s, 16 * s);
    ctx.fillStyle = '#8a3c2c';
    ctx.beginPath(); ctx.moveTo(fx - 4, HY - 16 * s); ctx.lineTo(fx + 17 * s, HY - 34 * s); ctx.lineTo(fx + 34 * s + 4, HY - 16 * s); ctx.fill();
  }
  ctx.fillStyle = '#7fae5a';
  ctx.fillRect(0, HY - 3, W, 6);
  windmill(ctx, R, 1185, HY + 14, 0.95);

  // field
  const VX = W * 0.42;
  const xAt = (bx: number, y: number) => VX + ((bx - VX) * (y - HY)) / (H - HY);
  ctx.fillStyle = lin(ctx, 0, HY, 0, H, [[0, '#9a7a5a'], [1, '#5a3a24']]);
  ctx.fillRect(0, HY, W, H - HY);
  const stripes: Array<{ a: number; b: number; col: HSL }> = [];
  let last = -1;
  for (let bx = -16000; bx < 17000; bx += 330) {
    let k = R.i(0, TULIP_COLS.length - 1);
    if (k === last) k = (k + 1) % TULIP_COLS.length;
    last = k;
    stripes.push({ a: bx, b: bx + 262, col: TULIP_COLS[k] as HSL });
  }
  for (const st of stripes) {
    ctx.fillStyle = lin(ctx, 0, HY, 0, H, [[0, hc(st.col, 5)], [0.25, hc(st.col, -12)], [1, hsl(110, 40, 22)]]);
    ctx.beginPath();
    ctx.moveTo(VX, HY); ctx.lineTo(xAt(st.a, H), H); ctx.lineTo(xAt(st.b, H), H); ctx.closePath();
    ctx.fill();
  }
  // soil clods in furrows (near part only)
  for (let i = 0; i < 1400; i++) {
    const y = HY + 40 + Math.pow(R(), 0.6) * (H - HY - 40);
    const st = R.pick(stripes);
    const s = (y - HY) / (H - HY);
    const xa = xAt(st.b, y), xb = xAt(st.a + 330, y);
    if (xb < 0 || xa > W) continue;
    ell(ctx, R.r(xa, xb), y, 2 + 9 * s, 1 + 4 * s, 0, hsl(25, R.r(25, 40), R.r(20, 38)));
  }
  let y = HY + 1;
  while (y < H + 70) {
    const s = (y - HY) / (H - HY);
    const sz = 3 + 66 * s;
    for (const st of stripes) {
      const xa = xAt(st.a, y), xb = xAt(st.b, y);
      if (xb < -sz || xa > W + sz) continue;
      const step = sz * 0.72;
      for (let x = xa + step * 0.5 * R(); x < xb; x += step * R.r(0.85, 1.15)) {
        drawTulip(ctx, R, x + R.r(-0.15, 0.15) * sz, y + R.r(-0.1, 0.1) * sz, sz * R.r(0.85, 1.1), st.col);
      }
    }
    y += Math.max(1.1, sz * 0.4);
  }
  // atmospheric haze near horizon
  ctx.fillStyle = lin(ctx, 0, HY, 0, HY + 110, [[0, 'rgba(240,232,220,0.55)'], [1, 'rgba(240,232,220,0)']]);
  ctx.fillRect(0, HY, W, 110);
  // a few butterflies over the field
  for (let i = 0; i < 4; i++) butterfly(ctx, R, R.r(100, W - 100), R.r(560, 900), R.r(22, 34));
}

// ---------------------------------------------------------------- 2. Grachtenhuisjes

function churchTower(ctx: Ctx, x: number, base: number, col: string): void {
  ctx.fillStyle = col;
  ctx.fillRect(x - 40, base - 300, 80, 300);
  ctx.fillRect(x - 32, base - 370, 64, 70);
  ctx.fillRect(x - 24, base - 430, 48, 60);
  ctx.beginPath();
  ctx.moveTo(x - 20, base - 430); ctx.quadraticCurveTo(x - 20, base - 470, x, base - 480);
  ctx.quadraticCurveTo(x + 20, base - 470, x + 20, base - 430); ctx.fill();
  ctx.fillRect(x - 2, base - 540, 4, 70);
  ctx.beginPath(); ctx.moveTo(x - 10, base - 500); ctx.lineTo(x, base - 545); ctx.lineTo(x + 10, base - 500); ctx.fill();
  circ(ctx, x, base - 260, 22, 'rgba(255,255,255,0.55)');
  ctx.strokeStyle = 'rgba(60,70,90,0.6)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, base - 260); ctx.lineTo(x, base - 276); ctx.moveTo(x, base - 260); ctx.lineTo(x + 11, base - 255); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  for (const yy of [base - 340, base - 405]) { ctx.fillRect(x - 14, yy, 10, 24); ctx.fillRect(x + 4, yy, 10, 24); }
}

function houseRow(ctx: Ctx, R: Rnd, base: number, shMin: number, shMax: number, shop: number): void {
  let x = -24;
  let lastC = -1;
  let lastS = -1;
  while (x < W + 10) {
    const w = R.r(150, 212);
    let ci = R.i(0, HOUSE_COLS.length - 1);
    if (ci === lastC) ci = (ci + 3) % HOUSE_COLS.length;
    lastC = ci;
    let si = R.i(0, GABLES.length - 1);
    if (si === lastS) si = (si + 2) % GABLES.length;
    lastS = si;
    const style = GABLES[si] as Gable;
    const sh = R.r(shMin, shMax);
    const pk = style === 'cornice' ? sh : sh - R.r(95, 150);
    const hc0 = HOUSE_COLS[ci] as { col: HSL; brick: boolean };
    drawHouse(ctx, R, x, w, sh, pk, base, style, hc0.col, hc0.brick, shop);
    x += w;
  }
}

function sceneGrachten(ctx: Ctx, R: Rnd): void {
  const QY = 800; // street top / house base
  ctx.fillStyle = lin(ctx, 0, 0, 0, 520, [[0, '#5b9bd8'], [0.6, '#a6d0ec'], [1, '#e8f2f2']]);
  ctx.fillRect(0, 0, W, 560);
  glow(ctx, 260, 90, 260, 'rgba(255,248,215,0.8)');
  for (let i = 0; i < 9; i++) cloud(ctx, R, R.r(-60, W + 60), R.r(50, 230), R.r(170, 360), R.r(45, 85));
  birds(ctx, R, 500, 40, 1300, 170, 10, 'rgba(40,50,70,0.75)', 12);
  churchTower(ctx, 1010, 520, '#a9b7c6');
  // a few rooftop trees in the distance
  for (let i = 0; i < 40; i++) circ(ctx, R.r(0, W), R.r(300, 380), R.r(14, 30), hsl(R.r(95, 130), 28, R.r(46, 56), 0.9));
  houseRow(ctx, R, QY, 230, 340, 0.4);
  // street
  ctx.fillStyle = '#8c8276';
  ctx.fillRect(0, QY, W, 100);
  for (let yy = QY + 2, row = 0; yy < QY + 98; yy += 11, row++) {
    for (let xx = -(row % 2) * 9; xx < W; xx += 18) {
      ctx.fillStyle = hsl(R.r(20, 35), R.r(8, 20), R.r(42, 60));
      ctx.beginPath();
      ctx.roundRect(xx + 1, yy + 1, 16, 9, 3);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, QY, W, 6);
  // trees along the canal
  tree(ctx, R, 120, QY + 60, 330, 150, [[100, 45, 34], [90, 50, 42], [110, 40, 28], [75, 50, 45]], 1400);
  tree(ctx, R, 1470, QY + 60, 350, 140, [[100, 45, 34], [90, 50, 42], [110, 40, 28], [75, 50, 45]], 1300);
  // lamp posts
  for (const lx of [420, 980, 1330]) {
    ctx.fillStyle = '#26352d';
    ctx.fillRect(lx - 4, QY - 120, 8, 200);
    ctx.fillRect(lx - 10, QY + 70, 20, 12);
    ctx.beginPath(); ctx.moveTo(lx - 16, QY - 122); ctx.lineTo(lx + 16, QY - 122); ctx.lineTo(lx + 10, QY - 160); ctx.lineTo(lx - 10, QY - 160); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(lx - 9, QY - 155, 18, 28);
    ctx.fillStyle = '#26352d';
    ctx.beginPath(); ctx.moveTo(lx - 14, QY - 158); ctx.lineTo(lx, QY - 176); ctx.lineTo(lx + 14, QY - 158); ctx.fill();
  }
  // bikes
  const bikeCols = ['#c0392b', '#2c3e50', '#16a085', '#f1c40f', '#8e44ad', '#e67e22', '#2e86c1', '#1d1d1d'];
  for (let bx = 250; bx < W - 120; bx += R.r(120, 230)) {
    if (Math.abs(bx - 420) < 50 || Math.abs(bx - 980) < 50 || Math.abs(bx - 1330) < 50) continue;
    drawBike(ctx, R, bx, QY + 78, R.r(0.95, 1.1), R.pick(bikeCols), R.ch(0.5));
  }
  // flower tubs along the quay
  for (const fx of [560, 1180]) {
    ctx.fillStyle = '#6a4a32';
    ctx.fillRect(fx - 26, QY + 46, 52, 34);
    for (let k = 0; k < 40; k++) circ(ctx, fx + R.r(-28, 28), QY + 46 - R() * 34, R.r(4, 7), hsl(R.r(90, 130), 45, R.r(25, 42)));
    for (let k = 0; k < 26; k++) circ(ctx, fx + R.r(-26, 26), QY + 44 - R() * 30, R.r(3, 5), R.pick(['#e8504a', '#f7d24a', '#ffffff', '#e68ac0', '#9b59b6']));
  }
  // quay edge + wall
  const WY = 930;
  ctx.fillStyle = '#cfc8bb';
  ctx.fillRect(0, QY + 96, W, 12);
  ctx.fillStyle = '#7a3a2a';
  ctx.fillRect(0, QY + 108, W, WY - QY - 108);
  for (let yy = QY + 108; yy < WY; yy += 8) {
    ctx.fillStyle = 'rgba(255,220,200,0.18)';
    ctx.fillRect(0, yy, W, 1.2);
    for (let xx = (yy % 16) - 10; xx < W; xx += 20) if (R.ch(0.3)) { ctx.fillStyle = hsl(10, 45, R.r(22, 36), 0.6); ctx.fillRect(xx, yy + 1, 18, 6); }
  }
  // water reflection: mirror the facades (artistic licence: skip the street)
  const snap = makeCanvas(W, QY);
  get2d(snap).drawImage(ctx.canvas, 0, 0, W, QY, 0, 0, W, QY);
  ctx.fillStyle = '#2a5560';
  ctx.fillRect(0, WY, W, H - WY);
  for (let j = 0; j < H - WY; j += 2) {
    const k = 1 + j / 120;
    const off = Math.sin(j * 0.11) * 2.2 * k + Math.sin(j * 0.031 + 1.3) * 3;
    const sy = QY - 6 - j * 1.05;
    ctx.drawImage(snap, 0, sy, W, 2, off, WY + j, W, 2);
  }
  ctx.fillStyle = lin(ctx, 0, WY, 0, H, [[0, 'rgba(15,40,50,0.6)'], [0.12, 'rgba(30,70,80,0.38)'], [1, 'rgba(20,55,75,0.55)']]);
  ctx.fillRect(0, WY, W, H - WY);
  ctx.lineCap = 'round';
  for (let i = 0; i < 900; i++) {
    const yy = R.r(WY + 4, H);
    const s = 0.4 + (yy - WY) / (H - WY);
    ctx.strokeStyle = R.ch(0.5) ? `rgba(255,255,255,${R.r(0.12, 0.35)})` : `rgba(10,30,40,${R.r(0.12, 0.3)})`;
    ctx.lineWidth = 1.5 * s + 0.5;
    const xx = R.r(-20, W), l = R.r(10, 50) * s;
    ctx.beginPath(); ctx.moveTo(xx, yy); ctx.quadraticCurveTo(xx + l / 2, yy - 2 * s, xx + l, yy); ctx.stroke();
  }
  // canal boat
  const bx = 560, by = 1085;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ell(ctx, bx + 190, by + 42, 230, 16, 0, 'rgba(10,30,40,0.35)');
  ctx.fillStyle = '#1f4a6e';
  ctx.beginPath();
  ctx.moveTo(bx, by); ctx.lineTo(bx + 380, by); ctx.quadraticCurveTo(bx + 430, by, bx + 445, by - 18);
  ctx.lineTo(bx + 420, by + 40); ctx.lineTo(bx + 20, by + 40); ctx.quadraticCurveTo(bx - 8, by + 30, bx, by);
  ctx.fill();
  ctx.fillStyle = '#b5814a';
  ctx.fillRect(bx, by - 8, 390, 10);
  ctx.fillStyle = '#f4efe2';
  ctx.fillRect(bx + 10, by + 10, 400, 4);
  for (let k = 0; k < 6; k++) {
    ctx.fillStyle = R.pick(['#e74c3c', '#f1c40f', '#ecf0f1', '#27ae60', '#e67e22']);
    ctx.beginPath(); ctx.roundRect(bx + 30 + k * 58, by - 26, 48, 20, 6); ctx.fill();
  }
  ctx.fillStyle = '#5a3a22';
  ctx.fillRect(bx + 8, by - 70, 4, 64);
  ctx.fillStyle = '#d0312d';
  ctx.fillRect(bx + 12, by - 70, 36, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bx + 12, by - 62, 36, 8);
  ctx.fillStyle = '#21468b';
  ctx.fillRect(bx + 12, by - 54, 36, 8);
  // ducks
  for (const [dx, dy] of [[1150, 1010], [1210, 1035], [1265, 1000], [260, 1140]] as Array<[number, number]>) {
    ell(ctx, dx, dy, 22, 9, 0, '#8a6a4a');
    ell(ctx, dx + 4, dy - 4, 14, 6, 0, '#6a5038');
    circ(ctx, dx + 18, dy - 13, 7, '#2e6b3a');
    ctx.fillStyle = '#f0a020';
    ctx.beginPath(); ctx.moveTo(dx + 24, dy - 14); ctx.lineTo(dx + 32, dy - 12); ctx.lineTo(dx + 24, dy - 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(dx, dy + 8, 30, 5, 0, 0, Math.PI); ctx.stroke();
  }
}

// ---------------------------------------------------------------- 3. Bloemenweide

function butterfly(ctx: Ctx, R: Rnd, x: number, y: number, s: number): void {
  const pal = R.pick([
    ['#f08a24', '#3a2210', '#ffffff'],
    ['#5aa0e8', '#1e2a50', '#e8f4ff'],
    ['#f6e04a', '#8a7a20', '#ffffff'],
    ['#ffffff', '#4a4a4a', '#f0c040'],
    ['#e85a8a', '#3a1a2a', '#ffe0ee'],
  ]) as [string, string, string];
  const tilt = R.r(-0.5, 0.5);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  for (const side of [-1, 1]) {
    ell(ctx, side * s * 0.45, -s * 0.25, s * 0.5, s * 0.36, side * -0.5, pal[1]);
    ell(ctx, side * s * 0.43, -s * 0.25, s * 0.42, s * 0.29, side * -0.5, pal[0]);
    ell(ctx, side * s * 0.32, s * 0.25, s * 0.3, s * 0.24, side * 0.5, pal[1]);
    ell(ctx, side * s * 0.31, s * 0.24, s * 0.23, s * 0.18, side * 0.5, pal[0]);
    circ(ctx, side * s * 0.62, -s * 0.38, s * 0.07, pal[2]);
    circ(ctx, side * s * 0.5, -s * 0.12, s * 0.05, pal[2]);
    circ(ctx, side * s * 0.33, s * 0.3, s * 0.06, pal[1]);
  }
  ell(ctx, 0, 0, s * 0.07, s * 0.42, 0, '#2a2020');
  ctx.strokeStyle = '#2a2020';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.38); ctx.quadraticCurveTo(-s * 0.1, -s * 0.6, -s * 0.2, -s * 0.7);
  ctx.moveTo(0, -s * 0.38); ctx.quadraticCurveTo(s * 0.1, -s * 0.6, s * 0.2, -s * 0.7);
  ctx.stroke();
  ctx.restore();
}

function bee(ctx: Ctx, x: number, y: number, s: number, rot: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ell(ctx, -s * 0.15, -s * 0.45, s * 0.35, s * 0.22, -0.4, 'rgba(235,245,255,0.75)');
  ell(ctx, s * 0.15, -s * 0.45, s * 0.35, s * 0.22, 0.4, 'rgba(235,245,255,0.75)');
  ell(ctx, 0, 0, s * 0.55, s * 0.36, 0, '#f2b51c');
  ctx.fillStyle = '#2a1e12';
  for (const bx of [-0.18, 0.12]) ctx.fillRect(bx * s, -s * 0.34, s * 0.13, s * 0.68);
  circ(ctx, s * 0.52, 0, s * 0.2, '#2a1e12');
  circ(ctx, s * 0.58, -s * 0.06, s * 0.05, '#ffffff');
  ctx.restore();
}

type Flower = 'daisy' | 'poppy' | 'corn' | 'butter' | 'cosmos' | 'lupin' | 'clover';

function drawFlower(ctx: Ctx, R: Rnd, kind: Flower, x: number, y: number, sz: number): void {
  const stemH = sz * (kind === 'lupin' ? 1.25 : R.r(0.7, 1.1));
  const hx = x + R.r(-0.15, 0.15) * sz, hy = y - stemH;
  if (sz > 14) {
    ctx.strokeStyle = hsl(R.r(90, 120), 45, R.r(28, 38));
    ctx.lineWidth = Math.max(1, sz * 0.035);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x, y - stemH * 0.5, hx, hy); ctx.stroke();
  }
  const s = sz;
  switch (kind) {
    case 'daisy': {
      if (s < 10) { circ(ctx, hx, hy, s * 0.22, '#fbfaf4'); circ(ctx, hx, hy, s * 0.08, '#f2c230'); break; }
      const n = s < 22 ? 8 : 12;
      const rot = R() * TAU;
      for (let k = 0; k < n; k++) {
        const a = rot + (k / n) * TAU;
        ell(ctx, hx + Math.cos(a) * s * 0.15, hy + Math.sin(a) * s * 0.1, s * 0.14, s * 0.045, a, k % 2 ? '#ffffff' : '#f1efe6');
      }
      circ(ctx, hx, hy, s * 0.08, '#f2b81c');
      circ(ctx, hx - s * 0.02, hy - s * 0.02, s * 0.04, '#ffd84a');
      break;
    }
    case 'poppy': {
      if (s < 10) { circ(ctx, hx, hy, s * 0.2, '#e0301e'); break; }
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + R.r(0, 0.5);
        circ(ctx, hx + Math.cos(a) * s * 0.1, hy + Math.sin(a) * s * 0.07, s * 0.17, k % 2 ? '#e3321f' : '#f04a2a');
      }
      ell(ctx, hx - s * 0.06, hy - s * 0.08, s * 0.08, s * 0.04, -0.4, 'rgba(255,200,170,0.5)');
      circ(ctx, hx, hy, s * 0.05, '#2a1a1a');
      break;
    }
    case 'corn': {
      const col = R.pick(['#3f6fd6', '#4a7ce8', '#5560c8']);
      if (s < 10) { circ(ctx, hx, hy, s * 0.16, col); break; }
      const nk = s < 22 ? 6 : 9;
      for (let k = 0; k < nk; k++) {
        const a = (k / nk) * TAU;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + Math.cos(a - 0.25) * s * 0.18, hy + Math.sin(a - 0.25) * s * 0.18);
        ctx.lineTo(hx + Math.cos(a) * s * 0.24, hy + Math.sin(a) * s * 0.24);
        ctx.lineTo(hx + Math.cos(a + 0.25) * s * 0.18, hy + Math.sin(a + 0.25) * s * 0.18);
        ctx.fill();
      }
      circ(ctx, hx, hy, s * 0.06, '#2a2a6a');
      break;
    }
    case 'butter': {
      if (s < 10) { circ(ctx, hx, hy, s * 0.12, '#ffd21c'); break; }
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU - Math.PI / 2;
        circ(ctx, hx + Math.cos(a) * s * 0.07, hy + Math.sin(a) * s * 0.07, s * 0.075, '#ffd21c');
      }
      circ(ctx, hx, hy, s * 0.05, '#e8a010');
      circ(ctx, hx - s * 0.04, hy - s * 0.05, s * 0.025, 'rgba(255,255,255,0.8)');
      break;
    }
    case 'cosmos': {
      const col: HSL = R.pick([[325, 75, 72], [320, 70, 55], [340, 60, 85]] as HSL[]);
      if (s < 10) { circ(ctx, hx, hy, s * 0.2, hc(col)); break; }
      const rot = R() * TAU;
      for (let k = 0; k < 8; k++) {
        const a = rot + (k / 8) * TAU;
        ell(ctx, hx + Math.cos(a) * s * 0.14, hy + Math.sin(a) * s * 0.1, s * 0.14, s * 0.07, a, hc(col, k % 2 ? 4 : -2));
      }
      circ(ctx, hx, hy, s * 0.06, '#f2c230');
      break;
    }
    case 'lupin': {
      const col: HSL = R.pick([[275, 55, 55], [320, 60, 65], [235, 50, 58], [300, 45, 70]] as HSL[]);
      const n = Math.max(3, Math.round(s / 3));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const yy = hy + s * 0.55 - t * s * 0.75;
        const rr = s * 0.08 * (1 - t * 0.6);
        circ(ctx, hx - rr * 0.8, yy, rr, hc(col, t * 15 - 5));
        circ(ctx, hx + rr * 0.8, yy - rr * 0.4, rr, hc(col, t * 15));
      }
      break;
    }
    case 'clover': {
      if (s < 10) { circ(ctx, hx, hy, s * 0.12, '#e8a0c8'); break; }
      for (let k = 0; k < 14; k++) circ(ctx, hx + R.r(-1, 1) * s * 0.08, hy + R.r(-1, 1) * s * 0.08, s * 0.04, hsl(330, 55, R.r(65, 85)));
      break;
    }
  }
}

function sceneWeide(ctx: Ctx, R: Rnd): void {
  const HY = 360;
  ctx.fillStyle = lin(ctx, 0, 0, 0, HY, [[0, '#5a9ad8'], [0.7, '#a8d2ee'], [1, '#f2eccf']]);
  ctx.fillRect(0, 0, W, HY + 20);
  glow(ctx, 250, 80, 240, 'rgba(255,248,215,0.85)');
  circ(ctx, 250, 80, 42, '#fff8dc');
  for (let i = 0; i < 9; i++) cloud(ctx, R, R.r(-50, W + 50), R.r(50, 250), R.r(150, 320), R.r(40, 75));
  birds(ctx, R, 700, 50, 1400, 200, 7, 'rgba(40,50,70,0.7)', 12);
  // hills
  for (const [yb, col, amp] of [[HY - 30, '#9ec29a', 30], [HY + 5, '#86b06a', 24], [HY + 30, '#74a050', 14]] as Array<[number, string, number]>) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, H);
    const ph = R() * 6;
    for (let x = 0; x <= W; x += 10) ctx.lineTo(x, yb - amp * Math.sin(x * 0.004 + ph) - amp * 0.4 * Math.sin(x * 0.011 + ph * 2));
    ctx.lineTo(W, H);
    ctx.fill();
    for (let i = 0; i < 30; i++) {
      const tx = R.r(0, W), ty = yb - amp * Math.sin(tx * 0.004 + ph) - amp * 0.4 * Math.sin(tx * 0.011 + ph * 2);
      circ(ctx, tx, ty - 6, R.r(6, 13), hsl(R.r(100, 140), 30, R.r(30, 42)));
    }
  }
  // little farm with red roof
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(1180, HY - 22, 60, 26);
  ctx.fillStyle = '#b8452e';
  ctx.beginPath(); ctx.moveTo(1172, HY - 22); ctx.lineTo(1210, HY - 50); ctx.lineTo(1248, HY - 22); ctx.fill();
  ctx.fillStyle = '#6a4a3a';
  ctx.fillRect(1205, HY - 12, 10, 16);
  // meadow base
  ctx.fillStyle = lin(ctx, 0, HY + 20, 0, H, [[0, '#7aa84a'], [1, '#3e6a26']]);
  ctx.fillRect(0, HY + 20, W, H - HY - 20);
  ctx.fillStyle = lin(ctx, 0, HY - 30, 0, HY + 120, [[0, 'rgba(245,240,220,0)'], [0.3, 'rgba(245,240,220,0.45)'], [1, 'rgba(245,240,220,0)']]);
  ctx.fillRect(0, HY - 30, W, 150);
  const kinds: Flower[] = ['daisy', 'poppy', 'corn', 'butter', 'cosmos', 'lupin', 'clover'];
  const base = [1.2, 1.0, 0.8, 1.0, 0.8, 0.5, 0.5];
  const ph = kinds.map(() => [R() * 6, R() * 6]);
  const pickKind = (x: number, y: number): Flower => {
    let tot = 0;
    const ws = kinds.map((_, k) => {
      const p = ph[k] as number[];
      const w = (base[k] as number) * Math.max(0.05, 1 + 1.3 * Math.sin(x * 0.006 + (p[0] as number)) * Math.sin(y * 0.01 + (p[1] as number)));
      tot += w;
      return w;
    });
    let r = R() * tot;
    for (let k = 0; k < kinds.length; k++) { r -= ws[k] as number; if (r <= 0) return kinds[k] as Flower; }
    return 'daisy';
  };
  const hooks: Array<{ y: number; fn: () => void }> = [
    { y: 470, fn: () => {
      // big lone oak
      const tx = 1290, ty = 470;
      ctx.fillStyle = '#5a3e2a';
      ctx.beginPath(); ctx.moveTo(tx - 16, ty); ctx.lineTo(tx - 9, ty - 150); ctx.lineTo(tx + 9, ty - 150); ctx.lineTo(tx + 18, ty); ctx.fill();
      ctx.strokeStyle = '#5a3e2a'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(tx, ty - 110); ctx.lineTo(tx - 60, ty - 180); ctx.moveTo(tx, ty - 120); ctx.lineTo(tx + 70, ty - 190); ctx.stroke();
      for (let i = 0; i < 18; i++) {
        const cx = tx + R.r(-150, 150), cy = ty - 210 + R.r(-80, 60), r = R.r(40, 70);
        circ(ctx, cx, cy, r, hsl(R.r(95, 115), 40, R.r(34, 40)));
      }
      for (let i = 0; i < 1500; i++) {
        const a = R() * TAU, d = Math.sqrt(R());
        const px = tx + Math.cos(a) * d * 190, py = ty - 210 + Math.sin(a) * d * 120;
        leaf(ctx, px, py, R.r(9, 15), R() * TAU, hsl(R.r(85, 125), 45, R.r(30, 52) - (py - (ty - 210)) / 12), 0.42);
      }
      ell(ctx, tx, ty + 4, 170, 14, 0, 'rgba(30,60,20,0.35)');
    } },
    { y: 700, fn: () => {
      // wooden fence
      ctx.strokeStyle = '#7a5a3a';
      ctx.lineCap = 'round';
      const fy = (x: number) => 700 + x * 0.12;
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#6a4a2e';
      for (const dy of [-62, -32]) { ctx.beginPath(); ctx.moveTo(-10, fy(-10) + dy); ctx.lineTo(620, fy(620) + dy); ctx.stroke(); }
      for (let x = 10; x < 640; x += 90) {
        ctx.fillStyle = '#6a4a2e';
        ctx.fillRect(x - 9, fy(x) - 84, 18, 88);
        ctx.fillStyle = '#8a6a48';
        ctx.fillRect(x - 9, fy(x) - 84, 6, 88);
      }
      ctx.strokeStyle = 'rgba(255,230,190,0.35)'; ctx.lineWidth = 2;
      for (const dy of [-64, -34]) { ctx.beginPath(); ctx.moveTo(-10, fy(-10) + dy); ctx.lineTo(620, fy(620) + dy); ctx.stroke(); }
    } },
  ];
  let y = HY + 26;
  while (y < H + 80) {
    while (hooks.length && (hooks[0] as { y: number }).y <= y) hooks.shift()!.fn();
    const s = (y - HY) / (H - HY);
    const sz = 5 + 78 * Math.pow(s, 1.35);
    // grass
    const gap = Math.max(4.2, sz * 0.27);
    for (let g = 0; g < 3; g++) {
      ctx.strokeStyle = hsl(85 + g * 12 + R.r(-5, 5), 45, 26 + g * 9 + s * 4);
      ctx.lineWidth = Math.max(0.8, sz * 0.03);
      ctx.beginPath();
      for (let x = R() * gap; x < W; x += gap * 3 * R.r(0.6, 1.4)) {
        const gx = x + g * gap, gh = sz * R.r(0.5, 1.0), lean = R.r(-0.35, 0.35) * gh;
        ctx.moveTo(gx, y + R.r(0, 4));
        ctx.quadraticCurveTo(gx + lean * 0.3, y - gh * 0.6, gx + lean, y - gh);
      }
      ctx.stroke();
    }
    // flowers
    const step = sz * 0.82;
    for (let x = R() * step; x < W + sz; x += step * R.r(0.5, 1.5)) {
      if (R.ch(0.15)) continue;
      drawFlower(ctx, R, pickKind(x, y), x, y + R.r(-2, 2), sz * R.r(0.8, 1.15));
    }
    y += Math.max(2.8, sz * 0.32);
  }
  for (let i = 0; i < 9; i++) butterfly(ctx, R, R.r(80, W - 80), R.r(380, 1050), R.r(28, 62));
  for (let i = 0; i < 8; i++) bee(ctx, R.r(80, W - 80), R.r(450, 1100), R.r(18, 30), R.r(-0.4, 0.4));
}

// ---------------------------------------------------------------- 4. Zonsondergang aan zee

function sailboat(ctx: Ctx, R: Rnd, x: number, y: number, s: number, sail: string): void {
  ctx.fillStyle = 'rgba(70,40,80,0.35)';
  ctx.fillRect(x - 28 * s, y + 4, 56 * s, 3 * s);
  for (let k = 0; k < 6; k++) ctx.fillRect(x + R.r(-10, 10) * s, y + 8 + k * 6 * s, R.r(4, 14) * s, 2 * s);
  ctx.fillStyle = '#3a2a3e';
  ctx.beginPath();
  ctx.moveTo(x - 34 * s, y - 8 * s); ctx.lineTo(x + 38 * s, y - 8 * s); ctx.lineTo(x + 26 * s, y + 4 * s); ctx.lineTo(x - 26 * s, y + 4 * s);
  ctx.fill();
  ctx.fillStyle = '#4a3446';
  ctx.fillRect(x - 1.5 * s, y - 110 * s, 3 * s, 102 * s);
  ctx.fillStyle = sail;
  ctx.beginPath(); ctx.moveTo(x - 3 * s, y - 106 * s); ctx.quadraticCurveTo(x - 30 * s, y - 50 * s, x - 34 * s, y - 14 * s); ctx.lineTo(x - 3 * s, y - 14 * s); ctx.fill();
  ctx.fillStyle = 'rgba(255,240,220,0.9)';
  ctx.beginPath(); ctx.moveTo(x + 3 * s, y - 100 * s); ctx.quadraticCurveTo(x + 30 * s, y - 50 * s, x + 32 * s, y - 14 * s); ctx.lineTo(x + 3 * s, y - 14 * s); ctx.fill();
  ctx.fillStyle = 'rgba(255,180,120,0.35)';
  ctx.beginPath(); ctx.moveTo(x + 3 * s, y - 100 * s); ctx.quadraticCurveTo(x + 30 * s, y - 50 * s, x + 32 * s, y - 14 * s); ctx.lineTo(x + 18 * s, y - 14 * s); ctx.fill();
}

function beachHut(ctx: Ctx, R: Rnd, x: number, base: number, w: number, h: number, col: HSL): void {
  ell(ctx, x + w / 2, base + 8, w * 0.7, 10, 0, 'rgba(90,50,40,0.25)');
  ctx.fillStyle = '#b98a5a';
  ctx.fillRect(x - 10, base - 10, w + 20, 14);
  ctx.fillStyle = hc(col);
  ctx.fillRect(x, base - h, w, h - 10);
  ctx.fillStyle = hc(col, -10, 0.5);
  for (let k = 1; k < 9; k++) ctx.fillRect(x + (w * k) / 9 - 1, base - h, 2, h - 10);
  const rc = R.pick(['#f6f2e8', '#3a3a4a', '#c8453a', '#2f5a8a']);
  ctx.fillStyle = rc;
  ctx.beginPath(); ctx.moveTo(x - 10, base - h + 4); ctx.lineTo(x + w / 2, base - h - 46); ctx.lineTo(x + w + 10, base - h + 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = hc(col, 8);
  ctx.beginPath(); ctx.moveTo(x + 6, base - h + 2); ctx.lineTo(x + w / 2, base - h - 36); ctx.lineTo(x + w - 6, base - h + 2); ctx.fill();
  circ(ctx, x + w / 2, base - h - 14, 8, '#f6f2e8');
  ctx.fillStyle = '#f6f2e8';
  const dw = w * 0.42;
  ctx.fillRect(x + w / 2 - dw / 2 - 3, base - h * 0.78 - 3, dw + 6, h * 0.78 - 10 + 3);
  ctx.fillStyle = hc(col, -16);
  ctx.fillRect(x + w / 2 - dw / 2, base - h * 0.78, dw, h * 0.78 - 10);
  ctx.fillStyle = '#bfe0ee';
  ctx.fillRect(x + w / 2 - dw / 2 + 5, base - h * 0.72, dw - 10, 18);
  circ(ctx, x + w / 2 + dw / 2 - 7, base - h * 0.4, 2.5, '#f0d060');
  // warm sunset rim light
  ctx.fillStyle = 'rgba(255,170,90,0.18)';
  ctx.fillRect(x + w * 0.7, base - h, w * 0.3, h - 10);
}

function sceneZee(ctx: Ctx, R: Rnd): void {
  const HY = 560;
  const SX = 960, SY = 470;
  ctx.fillStyle = lin(ctx, 0, 0, 0, HY, [[0, '#33407e'], [0.28, '#6d4c90'], [0.55, '#c95c7c'], [0.75, '#f08c5c'], [0.9, '#fbbf68'], [1, '#ffe2a2']]);
  ctx.fillRect(0, 0, W, HY);
  // stars high up
  for (let i = 0; i < 60; i++) circ(ctx, R.r(0, W), R.r(0, 130), R.r(0.6, 1.8), `rgba(255,255,240,${R.r(0.3, 0.8)})`);
  glow(ctx, SX, SY, 520, 'rgba(255,200,120,0.55)');
  glow(ctx, SX, SY, 170, 'rgba(255,240,190,0.8)');
  const sg = ctx.createRadialGradient(SX - 15, SY - 15, 5, SX, SY, 70);
  sg.addColorStop(0, '#fffbe6'); sg.addColorStop(1, '#ffc860');
  circ(ctx, SX, SY, 70, sg);
  // streaky lit clouds
  for (let i = 0; i < 26; i++) {
    const cy = R.r(70, 470);
    const cx = R.r(-100, W + 100);
    const len = R.r(200, 560);
    const t = cy / HY;
    const top = hsl(290 - t * 40, 40, 35 + t * 25, 0.85);
    const bot = hsl(30 + (1 - t) * 330 > 360 ? 0 : 25 - t * 10, 95, 62 + t * 12, 0.95);
    for (let k = 0; k < 9; k++) {
      const ex = cx + R.r(-0.5, 0.5) * len, ey = cy + R.r(-8, 8);
      const rx = len * R.r(0.15, 0.32), ry = R.r(7, 18) * (1 - t * 0.3);
      ell(ctx, ex, ey, rx, ry, 0, lin(ctx, 0, ey - ry, 0, ey + ry, [[0, top], [1, bot]]));
    }
  }
  birds(ctx, R, 200, 150, 1400, 380, 11, 'rgba(50,30,60,0.8)', 15);
  // distant spit + lighthouse
  ctx.fillStyle = '#5a3a6a';
  ctx.beginPath(); ctx.moveTo(1240, HY); ctx.quadraticCurveTo(1350, HY - 18, 1600, HY - 22); ctx.lineTo(1600, HY); ctx.fill();
  const LX = 1460;
  ctx.fillStyle = '#f4e8e0';
  ctx.beginPath(); ctx.moveTo(LX - 16, HY - 18); ctx.lineTo(LX - 10, HY - 150); ctx.lineTo(LX + 10, HY - 150); ctx.lineTo(LX + 16, HY - 18); ctx.fill();
  ctx.fillStyle = '#c8384a';
  for (const [a, b] of [[0.15, 0.32], [0.5, 0.67], [0.85, 0.95]]) {
    const y0 = HY - 18 - 132 * (a as number), y1 = HY - 18 - 132 * (b as number);
    ctx.fillRect(LX - 16 + 6 * (a as number), y1, 32 - 12 * (a as number), y0 - y1);
  }
  ctx.fillStyle = '#3a2a3e';
  ctx.fillRect(LX - 14, HY - 154, 28, 6);
  ctx.fillStyle = '#ffe890';
  ctx.fillRect(LX - 8, HY - 172, 16, 18);
  ctx.fillStyle = '#3a2a3e';
  ctx.beginPath(); ctx.moveTo(LX - 12, HY - 172); ctx.lineTo(LX, HY - 186); ctx.lineTo(LX + 12, HY - 172); ctx.fill();
  glow(ctx, LX, HY - 163, 60, 'rgba(255,240,170,0.6)');
  // sea
  const SEA = 880;
  ctx.fillStyle = lin(ctx, 0, HY, 0, SEA, [[0, '#f6b47c'], [0.25, '#d27880'], [0.6, '#7a5a92'], [1, '#4a4a86']]);
  ctx.fillRect(0, HY, W, SEA - HY);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const t = Math.pow(R(), 0.8);
    const yy = HY + 2 + t * (SEA - HY);
    const l = 6 + 60 * t * R.r(0.5, 1.2);
    ctx.strokeStyle = R.ch(0.5) ? `rgba(255,200,190,${R.r(0.15, 0.4)})` : `rgba(50,30,90,${R.r(0.15, 0.35)})`;
    ctx.lineWidth = 0.8 + 2.5 * t;
    const xx = R.r(-30, W);
    ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + l, yy); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 1500; i++) {
    const t = Math.pow(R(), 0.9);
    const yy = HY + 2 + t * (SEA - HY);
    const spread = 40 + t * 380;
    const xx = SX + (R() + R() + R() - 1.5) * spread;
    const l = 4 + 40 * t * R.r(0.4, 1);
    ell(ctx, xx, yy, l / 2, 0.8 + 2 * t, 0, `rgba(255,${R.i(200, 240)},${R.i(140, 200)},${R.r(0.3, 0.8)})`);
  }
  ctx.globalCompositeOperation = 'source-over';
  // boats
  sailboat(ctx, R, 380, 640, 0.75, '#e85a3a');
  sailboat(ctx, R, 1200, 620, 0.55, '#fff0e0');
  sailboat(ctx, R, 640, 600, 0.38, '#f2c040');
  sailboat(ctx, R, 1460, 700, 0.9, '#3a78c0');
  sailboat(ctx, R, 150, 590, 0.32, '#e88ab0');
  // shore: wet sand + foam
  ctx.fillStyle = lin(ctx, 0, SEA - 10, 0, SEA + 80, [[0, '#c9887e'], [1, '#e2a97e']]);
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 10) ctx.lineTo(x, SEA - 6 + 8 * Math.sin(x * 0.012) + 4 * Math.sin(x * 0.04));
  ctx.lineTo(W, H);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,245,235,0.85)';
  ctx.lineWidth = 3;
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 10) {
      const yy = SEA - 6 - band * 14 + 8 * Math.sin(x * 0.012 + band) + 4 * Math.sin(x * 0.04 + band * 2);
      if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.lineWidth = 3 - band;
    ctx.stroke();
  }
  // sun reflection on wet sand
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 160; i++) ell(ctx, SX + (R() + R() - 1) * 260, R.r(SEA + 8, SEA + 70), R.r(10, 40), R.r(1, 2.5), 0, `rgba(255,200,140,${R.r(0.1, 0.35)})`);
  ctx.globalCompositeOperation = 'source-over';
  // dry sand
  ctx.fillStyle = lin(ctx, 0, 950, 0, H, [[0, '#ebb98a'], [1, '#d9946a']]);
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 10) ctx.lineTo(x, 945 + 10 * Math.sin(x * 0.006 + 1));
  ctx.lineTo(W, H);
  ctx.fill();
  dabs(ctx, R, 0, 940, W, 260, 2200, 3, ['rgba(255,230,200,0.35)', 'rgba(170,100,70,0.25)', 'rgba(255,210,170,0.3)']);
  // beach huts
  const hutCols: HSL[] = [[208, 55, 48], [45, 90, 60], [4, 70, 56], [165, 45, 58], [338, 70, 74], [40, 30, 92], [262, 40, 62], [26, 90, 58]];
  let hi = 0;
  for (const hx of [20, 150, 280, 410, 540, 1110, 1240, 1370, 1500]) {
    beachHut(ctx, R, hx, 1010 + (hx > 800 ? 6 : 0), 110, 120, hutCols[hi % hutCols.length] as HSL);
    hi++;
  }
  // windbreak
  const wbx = 720, wby = 1080;
  for (let k = 0; k < 6; k++) {
    ctx.fillStyle = k % 2 ? '#f6f0e4' : '#2f7ab8';
    ctx.beginPath(); ctx.moveTo(wbx + k * 34, wby - 60 - k * 2); ctx.lineTo(wbx + k * 34 + 34, wby - 62 - k * 2); ctx.lineTo(wbx + k * 34 + 34, wby + 2); ctx.lineTo(wbx + k * 34, wby); ctx.fill();
  }
  ctx.fillStyle = '#6a4a32';
  for (let k = 0; k <= 6; k++) ctx.fillRect(wbx + k * 34 - 2, wby - 66 - k * 2, 4, 76);
  // towels, parasol, footprints, starfish
  const towel = (tx: number, ty: number, tw: number, th: number, a: string, b: string) => {
    ctx.save(); ctx.translate(tx, ty); ctx.transform(1, 0, -0.35, 1, 0, 0);
    for (let k = 0; k < 6; k++) { ctx.fillStyle = k % 2 ? b : a; ctx.fillRect(0, (k * th) / 6, tw, th / 6 + 0.5); }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let k = 0; k < tw; k += 8) { ctx.fillRect(k, -4, 3, 4); ctx.fillRect(k, th, 3, 4); }
    ctx.restore();
  };
  towel(650, 1100, 150, 70, '#f1c40f', '#e74c3c');
  towel(1140, 1100, 140, 64, '#2e86c1', '#f6f0e4');
  const ux = 1230, uy = 1100;
  ell(ctx, ux - 30, uy + 4, 120, 18, 0, 'rgba(120,60,40,0.25)');
  ctx.fillStyle = '#f6f0e4'; ctx.fillRect(ux - 3, uy - 170, 6, 172);
  for (let k = 0; k < 8; k++) {
    ctx.fillStyle = k % 2 ? '#f6f0e4' : '#e5554f';
    ctx.beginPath(); ctx.moveTo(ux, uy - 190);
    ctx.lineTo(ux - 140 + k * 35, uy - 140); ctx.quadraticCurveTo(ux - 122 + k * 35, uy - 130, ux - 105 + k * 35, uy - 140);
    ctx.fill();
  }
  for (let k = 0; k < 7; k++) {
    const fx = 905 - k * 4, fy = 1195 - k * 17;
    ell(ctx, fx + (k % 2) * 14, fy, 6, 10, 0.3, 'rgba(150,90,60,0.35)');
  }
  for (const [sx, sy, sc] of [[700, 1180, '#e8743a'], [1340, 1170, '#d84a5a'], [420, 1060, '#f0a040']] as Array<[number, number, string]>) {
    ctx.fillStyle = sc;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 7 : 18; ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); }
    ctx.fill();
  }
  // beach ball, bucket, sand castle
  const bbx = 1000, bby = 1110;
  circ(ctx, bbx, bby, 30, '#ffffff');
  for (const [a, col] of [[0, '#e74c3c'], [2.1, '#f1c40f'], [4.2, '#2e86c1']] as Array<[number, string]>) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(bbx, bby); ctx.arc(bbx, bby, 30, a, a + 1.05); ctx.fill();
  }
  circ(ctx, bbx - 9, bby - 10, 7, 'rgba(255,255,255,0.6)');
  ctx.fillStyle = '#e8453c';
  ctx.beginPath(); ctx.moveTo(1060, 1100); ctx.lineTo(1100, 1100); ctx.lineTo(1094, 1140); ctx.lineTo(1066, 1140); ctx.fill();
  ctx.strokeStyle = '#a02a24'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(1080, 1100, 20, Math.PI, 0); ctx.stroke();
  const cxs = 520, cys = 1150;
  ctx.fillStyle = '#d29a62';
  ctx.fillRect(cxs - 60, cys - 40, 120, 40);
  ctx.fillRect(cxs - 25, cys - 80, 50, 40);
  for (let k = 0; k < 6; k++) ctx.fillRect(cxs - 60 + k * 22, cys - 50, 12, 10);
  for (let k = 0; k < 3; k++) ctx.fillRect(cxs - 25 + k * 19, cys - 90, 12, 10);
  ctx.fillStyle = '#8a5a3a'; ctx.fillRect(cxs - 9, cys - 22, 18, 22);
  ctx.fillStyle = '#5a3a2a'; ctx.fillRect(cxs - 1, cys - 130, 2, 42);
  ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.moveTo(cxs + 1, cys - 130); ctx.lineTo(cxs + 26, cys - 122); ctx.lineTo(cxs + 1, cys - 114); ctx.fill();
  // shells & pebbles
  for (let i = 0; i < 90; i++) {
    const sx = R.r(0, W), sy = R.r(1030, H);
    ell(ctx, sx, sy, R.r(3, 8), R.r(2, 5), R() * 3, R.pick(['#fff4e6', '#f2c8b0', '#c8a088', '#e8d8c8', '#a88070']));
  }
  // dunes in the corners with marram grass
  const dune = (pts: Array<[number, number]>, x0: number, x1: number) => {
    ctx.fillStyle = lin(ctx, 0, 1000, 0, H, [[0, '#f0c494'], [1, '#c98a5e']]);
    ctx.beginPath();
    ctx.moveTo(pts[0]![0], H);
    for (const [px, py] of pts) ctx.lineTo(px, py);
    ctx.lineTo(pts[pts.length - 1]![0], H);
    ctx.fill();
    for (let i = 0; i < 520; i++) {
      const gx = R.r(x0, x1);
      let gy = H;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k]!, b = pts[k + 1]!;
        if (gx >= a[0] && gx <= b[0]) gy = a[1] + ((gx - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
      }
      gy += R.r(0, H - gy);
      const gh = R.r(30, 80) * (0.6 + (gy - 1000) / 400);
      ctx.strokeStyle = hsl(R.r(60, 90), R.r(30, 45), R.r(35, 60));
      ctx.lineWidth = R.r(1.2, 2.5);
      const lean = R.r(-0.5, 0.2) * gh;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + lean * 0.2, gy - gh * 0.6, gx + lean, gy - gh); ctx.stroke();
    }
  };
  dune([[-10, 1060], [120, 1040], [260, 1070], [400, 1130], [470, 1210]], -10, 440);
  dune([[1200, 1210], [1290, 1110], [1420, 1060], [1540, 1050], [1610, 1060]], 1230, 1610);
  ctx.fillStyle = '#6a4a32';
  for (let k = 0; k < 6; k++) ctx.fillRect(40 + k * 60, 1030 + k * 12, 7, 50);
  ctx.strokeStyle = 'rgba(80,60,40,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = 0; k < 5; k++) { ctx.moveTo(44 + k * 60, 1040 + k * 12); ctx.quadraticCurveTo(74 + k * 60, 1056 + k * 12, 104 + k * 60, 1052 + k * 12); }
  ctx.stroke();
}

// ---------------------------------------------------------------- 5. Herfstbos

const AUTUMN: HSL[] = [[18, 85, 52], [32, 92, 54], [6, 70, 44], [45, 92, 56], [24, 70, 40], [12, 80, 60], [70, 45, 42], [38, 85, 64]];

function mushroom(ctx: Ctx, R: Rnd, x: number, y: number, s: number, red: boolean): void {
  ell(ctx, x, y + 2, s * 0.4, s * 0.08, 0, 'rgba(50,25,10,0.35)');
  ctx.fillStyle = '#f2e8d4';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.1, y); ctx.lineTo(x - s * 0.08, y - s * 0.6); ctx.lineTo(x + s * 0.08, y - s * 0.6); ctx.lineTo(x + s * 0.12, y);
  ctx.fill();
  ctx.fillStyle = 'rgba(120,90,60,0.25)';
  ctx.fillRect(x + s * 0.02, y - s * 0.58, s * 0.08, s * 0.58);
  if (red) { ell(ctx, x, y - s * 0.38, s * 0.13, s * 0.04, 0, '#ffffff'); }
  const capY = y - s * 0.55;
  ctx.fillStyle = red ? '#d8281c' : '#8a5426';
  ctx.beginPath();
  ctx.ellipse(x, capY, s * 0.42, s * 0.32, 0, Math.PI, 0);
  ctx.quadraticCurveTo(x, capY + s * 0.08, x - s * 0.42, capY);
  ctx.fill();
  ell(ctx, x - s * 0.14, capY - s * 0.18, s * 0.12, s * 0.06, -0.3, 'rgba(255,255,255,0.3)');
  if (red) for (let k = 0; k < 7; k++) circ(ctx, x + R.r(-0.32, 0.32) * s, capY - R.r(0.04, 0.26) * s, s * R.r(0.03, 0.05), '#fbf6ea');
}

function squirrel(ctx: Ctx, x: number, y: number, s: number): void {
  const fur = '#b5501f', dark = '#7a3412', belly = '#f2d2a2';
  // tail
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.moveTo(x + 0.12 * s, y - 0.05 * s);
  ctx.bezierCurveTo(x + 0.8 * s, y - 0.02 * s, x + 0.85 * s, y - 0.8 * s, x + 0.48 * s, y - 1.0 * s);
  ctx.bezierCurveTo(x + 0.3 * s, y - 1.1 * s, x + 0.18 * s, y - 0.92 * s, x + 0.32 * s, y - 0.82 * s);
  ctx.bezierCurveTo(x + 0.52 * s, y - 0.62 * s, x + 0.44 * s, y - 0.25 * s, x + 0.05 * s, y - 0.25 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,120,0.55)';
  ctx.lineWidth = Math.max(1, s * 0.012);
  ctx.beginPath();
  for (let k = 0; k < 26; k++) {
    const t = k / 26;
    const ax = x + (0.2 + 0.5 * Math.sin(t * 3)) * s, ay = y - (0.1 + 0.85 * t) * s;
    ctx.moveTo(ax, ay); ctx.lineTo(ax + 0.08 * s, ay - 0.03 * s);
  }
  ctx.stroke();
  // body
  ell(ctx, x, y - 0.3 * s, 0.2 * s, 0.3 * s, -0.25, fur);
  ell(ctx, x - 0.08 * s, y - 0.3 * s, 0.09 * s, 0.2 * s, -0.25, belly);
  ell(ctx, x + 0.05 * s, y - 0.1 * s, 0.17 * s, 0.1 * s, 0, dark);
  ell(ctx, x - 0.08 * s, y - 0.02 * s, 0.12 * s, 0.035 * s, 0, dark);
  // head
  circ(ctx, x - 0.13 * s, y - 0.62 * s, 0.14 * s, fur);
  ell(ctx, x - 0.25 * s, y - 0.58 * s, 0.09 * s, 0.07 * s, 0.2, fur);
  ell(ctx, x - 0.24 * s, y - 0.55 * s, 0.06 * s, 0.04 * s, 0.2, belly);
  ctx.fillStyle = fur;
  ctx.beginPath(); ctx.moveTo(x - 0.12 * s, y - 0.72 * s); ctx.lineTo(x - 0.08 * s, y - 0.9 * s); ctx.lineTo(x - 0.02 * s, y - 0.7 * s); ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.moveTo(x - 0.08 * s, y - 0.86 * s); ctx.lineTo(x - 0.08 * s, y - 0.94 * s); ctx.lineTo(x - 0.05 * s, y - 0.84 * s); ctx.fill();
  circ(ctx, x - 0.17 * s, y - 0.65 * s, 0.028 * s, '#1a0f08');
  circ(ctx, x - 0.18 * s, y - 0.66 * s, 0.01 * s, '#ffffff');
  circ(ctx, x - 0.33 * s, y - 0.59 * s, 0.018 * s, '#2a1a10');
  // paws + acorn
  ell(ctx, x - 0.25 * s, y - 0.42 * s, 0.05 * s, 0.065 * s, 0, '#8a5a2a');
  ctx.fillStyle = '#5a3a1a';
  ctx.beginPath(); ctx.ellipse(x - 0.25 * s, y - 0.47 * s, 0.055 * s, 0.03 * s, 0, Math.PI, 0); ctx.fill();
  ell(ctx, x - 0.2 * s, y - 0.4 * s, 0.05 * s, 0.03 * s, 0.4, fur);
}

function stump(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number): void {
  ell(ctx, x, y + 4, w * 0.75, h * 0.18, 0, 'rgba(50,25,10,0.35)');
  ctx.fillStyle = lin(ctx, x - w / 2, 0, x + w / 2, 0, [[0, '#4a2e1e'], [0.5, '#7a5236'], [1, '#3a2216']]);
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 14, y); ctx.lineTo(x - w / 2, y - h); ctx.lineTo(x + w / 2, y - h); ctx.lineTo(x + w / 2 + 16, y);
  ctx.fill();
  ell(ctx, x, y - h, w / 2, w * 0.16, 0, '#d8b07a');
  ctx.strokeStyle = 'rgba(140,90,50,0.6)';
  ctx.lineWidth = 1.5;
  for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.ellipse(x, y - h, (w / 2) * (k / 5), w * 0.16 * (k / 5), 0, 0, TAU); ctx.stroke(); }
  for (let k = 0; k < 40; k++) circ(ctx, x + R.r(-0.6, 0.6) * w, y - R() * h * 0.5, R.r(3, 7), hsl(R.r(70, 100), 40, R.r(28, 42)));
}

function sceneHerfst(ctx: Ctx, R: Rnd): void {
  const GY = 690;
  const L = () => AUTUMN[R.i(0, AUTUMN.length - 1)] as HSL;
  ctx.fillStyle = lin(ctx, 0, 0, W, 0, [[0, '#e8a458'], [0.5, '#fbe6b4'], [1, '#eeb066']]);
  ctx.fillRect(0, 0, W, GY + 40);
  // far trees: faint trunks with hazy canopies made of leaves
  for (let i = 0; i < 26; i++) {
    const x = (i + R.r(0.1, 0.9)) * (W / 26), w = R.r(6, 13);
    ctx.fillStyle = 'rgba(165,120,105,0.45)';
    ctx.fillRect(x - w / 2, 150, w, GY - 120);
    const cy = R.r(150, 360), rad = R.r(90, 140);
    for (let k = 0; k < 140; k++) {
      const a = R() * TAU, d = Math.sqrt(R()) * rad;
      leaf(ctx, x + Math.cos(a) * d * 1.2, cy + Math.sin(a) * d * 0.9, R.r(10, 18), R() * TAU, jit(R, L(), 5, 10, 0.32), 0.4);
    }
  }
  for (let k = 0; k < 1500; k++) leaf(ctx, R.r(0, W), R.r(380, 640), R.r(9, 15), R() * TAU, jit(R, L(), 5, 10, 0.22), 0.4);
  // mid trees with branches and their own canopies
  for (const mx of [250, 430, 640, 980, 1170, 1330]) {
    const x = mx + R.r(-30, 30), w = R.r(18, 30);
    ctx.fillStyle = lin(ctx, x - w / 2, 0, x + w / 2, 0, [[0, '#6a4a3e'], [0.6, '#8a6452'], [1, '#4a3228']]);
    ctx.beginPath(); ctx.moveTo(x - w * 0.4, 0); ctx.lineTo(x + w * 0.4, 0); ctx.lineTo(x + w * 0.6, GY + 30); ctx.lineTo(x - w * 0.6, GY + 30); ctx.fill();
    ctx.strokeStyle = '#5a3e32';
    ctx.lineWidth = 5;
    ctx.beginPath();
    const tips: Array<[number, number]> = [];
    for (let k = 0; k < 3; k++) {
      const by = R.r(140, 400), dir = k % 2 ? 1 : -1;
      const ex = x + dir * R.r(90, 150), ey = by - R.r(60, 110);
      ctx.moveTo(x, by); ctx.quadraticCurveTo(x + dir * 60, by - 30, ex, ey);
      tips.push([ex, ey]);
    }
    ctx.stroke();
    for (const [tx, ty] of tips) {
      for (let k = 0; k < 120; k++) {
        const a = R() * TAU, d = Math.sqrt(R()) * 75;
        leaf(ctx, tx + Math.cos(a) * d * 1.3, ty + Math.sin(a) * d * 0.8, R.r(11, 19), R() * TAU, jit(R, L(), 5, 12, 0.85), 0.4);
      }
    }
  }
  // light rays
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x0 = R.r(500, 1300), wdt = R.r(30, 90);
    ctx.fillStyle = lin(ctx, 0, 0, 0, GY + 200, [[0, 'rgba(255,230,170,0.16)'], [1, 'rgba(255,230,170,0)']]);
    ctx.beginPath(); ctx.moveTo(x0, -10); ctx.lineTo(x0 + wdt, -10); ctx.lineTo(x0 + wdt - 260, GY + 200); ctx.lineTo(x0 - 380, GY + 200); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // ground
  ctx.fillStyle = lin(ctx, 0, GY, 0, H, [[0, '#c98a4a'], [1, '#7a3e1c']]);
  ctx.fillRect(0, GY, W, H - GY);
  // winding path
  const pc = (y: number) => { const t = (y - GY) / (H - GY); return 800 + Math.sin(t * 3.4 - 0.6) * 150 * t + 60 * t; };
  const pw = (y: number) => { const t = (y - GY) / (H - GY); return 24 + 560 * Math.pow(t, 1.2); };
  const pathL = (y: number) => pc(y) - pw(y) / 2;
  const pathR = (y: number) => pc(y) + pw(y) / 2;
  ctx.fillStyle = lin(ctx, 0, GY, 0, H, [[0, '#f0cf9c'], [1, '#c99860']]);
  ctx.beginPath();
  for (let y = GY; y <= H; y += 8) ctx.lineTo(pathL(y), y);
  for (let y = H; y >= GY; y -= 8) ctx.lineTo(pathR(y), y);
  ctx.fill();
  // fallen leaves: dense off path, sparse on path
  for (let i = 0; i < 9000; i++) {
    const t = Math.pow(R(), 0.8);
    const y = GY + t * (H - GY + 20);
    const x = R.r(-20, W + 20);
    const onPath = x > pathL(y) && x < pathR(y);
    if (onPath && R.ch(0.85)) continue;
    const sz = 4 + 22 * t;
    leaf(ctx, x, y, sz * R.r(0.7, 1.3), R() * TAU, jit(R, L(), 6, 12), 0.38);
  }
  // undergrowth along the horizon hides the ground line
  for (let i = 0; i < 70; i++) {
    const x = R.r(-40, W + 40);
    if (Math.abs(x - pc(GY)) < 40) continue;
    const by = GY + R.r(-6, 14), rad = R.r(26, 55);
    const col = L();
    ell(ctx, x, by - rad * 0.35, rad * 0.9, rad * 0.6, 0, hc(col, -22, 0.9, -20));
    for (let k = 0; k < 70; k++) {
      const a = R() * TAU, d = Math.sqrt(R()) * rad;
      const ly = by - rad * 0.35 + Math.sin(a) * d * 0.7;
      leaf(ctx, x + Math.cos(a) * d, ly, R.r(8, 14), R() * TAU, jit(R, col, 8, 10, 1), 0.4);
    }
  }
  // pebbles at path edge
  for (let i = 0; i < 140; i++) {
    const y = R.r(GY + 30, H), left = R.ch(0.5);
    const t = (y - GY) / (H - GY);
    const x = (left ? pathL(y) : pathR(y)) + R.r(-10, 10) * (0.3 + t);
    ell(ctx, x, y, 3 + 9 * t, 2 + 5 * t, 0, hsl(30, 15, R.r(55, 75)));
  }
  // fallen log
  const lx0 = 410, ly0 = 830, lx1 = 640, ly1 = 800;
  ctx.strokeStyle = '#5a3a24';
  ctx.lineCap = 'round';
  ctx.lineWidth = 46;
  ctx.beginPath(); ctx.moveTo(lx0, ly0); ctx.lineTo(lx1, ly1); ctx.stroke();
  ctx.strokeStyle = '#7a5236';
  ctx.lineWidth = 20;
  ctx.beginPath(); ctx.moveTo(lx0, ly0 - 10); ctx.lineTo(lx1, ly1 - 10); ctx.stroke();
  ctx.lineCap = 'butt';
  ell(ctx, lx1 + 4, ly1, 15, 23, 0, '#d8b07a');
  for (let k = 1; k < 4; k++) { ctx.strokeStyle = 'rgba(140,90,50,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(lx1 + 4, ly1, 15 * k / 4, 23 * k / 4, 0, 0, TAU); ctx.stroke(); }
  for (let k = 0; k < 50; k++) { const t = R(); circ(ctx, lx0 + (lx1 - lx0) * t, ly0 + (ly1 - ly0) * t - 20 + R.r(-4, 6), R.r(3, 7), hsl(R.r(70, 100), 45, R.r(28, 44))); }
  for (let k = 0; k < 30; k++) { const t = R(); leaf(ctx, lx0 + (lx1 - lx0) * t, ly0 + (ly1 - ly0) * t + R.r(-24, 26), R.r(10, 16), R() * TAU, jit(R, L(), 6, 10), 0.38); }
  // mushrooms
  mushroom(ctx, R, 330, 970, 110, true);
  mushroom(ctx, R, 395, 995, 70, true);
  mushroom(ctx, R, 270, 1000, 55, true);
  mushroom(ctx, R, 560, 850, 50, false);
  mushroom(ctx, R, 600, 860, 36, false);
  for (let i = 0; i < 7; i++) {
    const y = R.r(730, 790), x = R.ch(0.5) ? R.r(150, pathL(y) - 30) : R.r(pathR(y) + 30, 1450);
    mushroom(ctx, R, x, y, R.r(16, 26), R.ch(0.5));
  }
  // near trunks
  for (const [tx, tw] of [[110, 170], [1500, 150]] as Array<[number, number]>) {
    ctx.fillStyle = lin(ctx, tx - tw / 2, 0, tx + tw / 2, 0, [[0, '#3a241a'], [0.45, '#6a4632'], [0.7, '#5a3a2a'], [1, '#2a1a12']]);
    ctx.beginPath();
    ctx.moveTo(tx - tw * 0.4, -10); ctx.lineTo(tx + tw * 0.4, -10);
    ctx.quadraticCurveTo(tx + tw * 0.45, H - 120, tx + tw * 0.8, H + 10);
    ctx.lineTo(tx - tw * 0.8, H + 10);
    ctx.quadraticCurveTo(tx - tw * 0.45, H - 120, tx - tw * 0.4, -10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,10,5,0.45)';
    ctx.lineWidth = 2.5;
    for (let k = 0; k < 40; k++) {
      const bx = tx + R.r(-0.4, 0.4) * tw, by = R.r(0, H), bl = R.r(40, 140);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + R.r(-8, 8), by + bl / 2, bx + R.r(-5, 5), by + bl); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,200,140,0.2)';
    for (let k = 0; k < 20; k++) {
      const bx = tx + R.r(-0.1, 0.3) * tw, by = R.r(0, H);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + R.r(-3, 3), by + R.r(30, 80)); ctx.stroke();
    }
    for (let k = 0; k < 80; k++) circ(ctx, tx + R.r(-0.7, 0.7) * tw, H - R() * 90, R.r(3, 8), hsl(R.r(70, 100), 40, R.r(28, 42)));
  }
  // top canopy
  for (let i = 0; i < 2600; i++) {
    const x = R.r(-40, W + 40);
    const edge = 90 + 140 * Math.pow(Math.abs(x - W / 2) / (W / 2), 1.5) + 40 * Math.sin(x * 0.01);
    const y = R() * edge - 20;
    leaf(ctx, x, y, R.r(14, 30), R() * TAU, jit(R, L(), 6, 14), 0.4);
  }
  for (const tx of [110, 1500]) {
    for (let i = 0; i < 600; i++) {
      const a = R() * TAU, d = Math.sqrt(R()) * 220;
      leaf(ctx, tx + Math.cos(a) * d * 1.1, 260 + Math.sin(a) * d * 1.1, R.r(14, 28), R() * TAU, jit(R, L(), 6, 14), 0.4);
    }
  }
  stump(ctx, R, 1250, 960, 120, 55);
  squirrel(ctx, 1235, 912, 180);
  // ferns
  for (const [fx, fy, dir] of [[pathL(1200) - 20, 1210, -1], [pathR(1200) + 20, 1210, 1]] as Array<[number, number, number]>) {
    for (let f = 0; f < 5; f++) {
      const ang = -Math.PI / 2 + dir * (0.2 + f * 0.25);
      const len = R.r(150, 230);
      ctx.strokeStyle = '#7a4a18';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const ex = fx + Math.cos(ang) * len, ey = fy + Math.sin(ang) * len;
      ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx + Math.cos(ang) * len * 0.6, fy + Math.sin(ang) * len * 0.4, ex, ey);
      ctx.stroke();
      for (let k = 2; k < 18; k++) {
        const t = k / 18;
        const px = fx + (ex - fx) * t, py = fy + (ey - fy) * t + Math.sin(t * Math.PI) * len * 0.1;
        const ll = (1 - t) * 36 + 6;
        for (const sd of [-1.2, 1.2]) leaf(ctx, px + (Math.cos(ang + sd) * ll) / 2, py + (Math.sin(ang + sd) * ll) / 2, ll, ang + sd, hsl(R.r(25, 40), 65, R.r(32, 46)), 0.28);
      }
    }
  }
  // falling leaves
  for (let i = 0; i < 70; i++) leaf(ctx, R.r(0, W), R.r(200, 900), R.r(14, 26), R() * TAU, jit(R, L(), 6, 10), 0.4);
}

// ---------------------------------------------------------------- 6. Fruitmarkt

type Fruit = 'apple' | 'green' | 'orange' | 'lemon' | 'pear' | 'grape' | 'straw' | 'plum' | 'tomato' | 'pepper' | 'cherry';

function shaded(ctx: Ctx, x: number, y: number, rx: number, ry: number, hi: string, base: string, dark: string): void {
  const r = Math.max(rx, ry);
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.05, x, y, r * 1.05);
  g.addColorStop(0, hi); g.addColorStop(0.45, base); g.addColorStop(1, dark);
  ell(ctx, x, y, rx, ry, 0, g);
}

function drawFruit(ctx: Ctx, R: Rnd, kind: Fruit, x: number, y: number, r: number): void {
  switch (kind) {
    case 'apple': {
      const h = R.r(-6, 8);
      shaded(ctx, x, y, r, r * 0.92, hsl(30 + h, 90, 70), hsl(358 + h, 75, 45), hsl(350, 70, 25));
      ctx.strokeStyle = 'rgba(255,220,120,0.35)'; ctx.lineWidth = 1;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x + R.r(-0.5, 0.5) * r, y - r * 0.6); ctx.lineTo(x + R.r(-0.6, 0.6) * r, y + r * 0.5); ctx.stroke(); }
      ctx.strokeStyle = '#4a2e1a'; ctx.lineWidth = Math.max(1, r * 0.1);
      ctx.beginPath(); ctx.moveTo(x, y - r * 0.7); ctx.lineTo(x + r * 0.12, y - r * 1.05); ctx.stroke();
      if (R.ch(0.3)) leaf(ctx, x + r * 0.35, y - r * 0.95, r * 0.6, -0.4, '#4a8a2a');
      break;
    }
    case 'green':
      shaded(ctx, x, y, r, r * 0.92, '#eef6a0', '#9cc83a', '#4a7a1a');
      ctx.strokeStyle = '#4a2e1a'; ctx.lineWidth = Math.max(1, r * 0.1);
      ctx.beginPath(); ctx.moveTo(x, y - r * 0.7); ctx.lineTo(x - r * 0.1, y - r * 1.0); ctx.stroke();
      break;
    case 'orange':
      shaded(ctx, x, y, r, r, '#ffe0a0', '#f5901c', '#b8500a');
      for (let k = 0; k < 6; k++) circ(ctx, x + R.r(-0.6, 0.6) * r, y + R.r(-0.6, 0.6) * r, r * 0.05, 'rgba(160,70,0,0.35)');
      circ(ctx, x + r * 0.1, y - r * 0.1, r * 0.08, '#7a8a2a');
      break;
    case 'lemon':
      shaded(ctx, x, y, r * 1.15, r * 0.82, '#fffbd0', '#f6dc2a', '#b8960a');
      ell(ctx, x + r * 1.1, y, r * 0.18, r * 0.12, 0, '#e0c41a');
      break;
    case 'pear':
      shaded(ctx, x, y + r * 0.2, r * 0.9, r * 0.85, '#f8f4b0', '#c8c84a', '#7a7a1a');
      shaded(ctx, x, y - r * 0.45, r * 0.55, r * 0.55, '#f8f4b0', '#c8c84a', '#8a8a2a');
      ctx.strokeStyle = '#4a2e1a'; ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.beginPath(); ctx.moveTo(x, y - r * 0.95); ctx.lineTo(x + r * 0.1, y - r * 1.3); ctx.stroke();
      break;
    case 'grape': {
      const g = R.ch(0.5);
      for (let row = 0; row < 5; row++) {
        const n = 5 - row;
        for (let k = 0; k < n; k++) {
          const gx = x + (k - (n - 1) / 2) * r * 0.42, gy = y - r * 0.6 + row * r * 0.38;
          if (g) shaded(ctx, gx, gy, r * 0.24, r * 0.24, '#f0f8c0', '#a8c850', '#5a7a2a');
          else shaded(ctx, gx, gy, r * 0.24, r * 0.24, '#c8a0d8', '#6a2a7a', '#2a0a3a');
        }
      }
      break;
    }
    case 'straw': {
      ctx.fillStyle = lin(ctx, x, y - r, x, y + r, [[0, '#ff6a5a'], [1, '#c01a1a']]);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.8, y - r * 0.5);
      ctx.quadraticCurveTo(x - r * 0.9, y + r * 0.4, x, y + r);
      ctx.quadraticCurveTo(x + r * 0.9, y + r * 0.4, x + r * 0.8, y - r * 0.5);
      ctx.quadraticCurveTo(x, y - r * 0.8, x - r * 0.8, y - r * 0.5);
      ctx.fill();
      for (let k = 0; k < 8; k++) circ(ctx, x + R.r(-0.55, 0.55) * r, y + R.r(-0.4, 0.6) * r, Math.max(0.6, r * 0.05), '#ffe070');
      for (let k = 0; k < 5; k++) leaf(ctx, x + (k - 2) * r * 0.25, y - r * 0.6, r * 0.5, -Math.PI / 2 + (k - 2) * 0.5, '#3a8a2a');
      break;
    }
    case 'plum':
      shaded(ctx, x, y, r * 0.9, r, '#b090c8', '#5a2a6a', '#2a0a30');
      ctx.strokeStyle = 'rgba(30,0,30,0.4)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + r * 0.1, y - r * 0.9); ctx.quadraticCurveTo(x + r * 0.35, y, x + r * 0.1, y + r * 0.9); ctx.stroke();
      break;
    case 'tomato':
      shaded(ctx, x, y, r, r * 0.85, '#ffb0a0', '#e8301c', '#901008');
      for (let k = 0; k < 5; k++) leaf(ctx, x + Math.cos(k * 1.26) * r * 0.22, y - r * 0.6 + Math.sin(k * 1.26) * r * 0.1, r * 0.4, k * 1.26, '#3a7a2a');
      break;
    case 'pepper': {
      const pc = R.pick([['#ffb0a0', '#e0281c', '#801008'], ['#fff4a0', '#f2c81c', '#a07a08'], ['#c8f0a0', '#3a9a2a', '#1a5a10']]) as [string, string, string];
      shaded(ctx, x - r * 0.3, y, r * 0.55, r * 0.9, pc[0], pc[1], pc[2]);
      shaded(ctx, x + r * 0.3, y, r * 0.55, r * 0.9, pc[0], pc[1], pc[2]);
      ctx.fillStyle = '#2a6a1a'; ctx.fillRect(x - r * 0.1, y - r * 1.1, r * 0.2, r * 0.3);
      break;
    }
    case 'cherry':
      ctx.strokeStyle = '#4a6a1a'; ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.beginPath(); ctx.moveTo(x - r * 0.4, y); ctx.quadraticCurveTo(x - r * 0.2, y - r, x + r * 0.1, y - r * 1.2); ctx.moveTo(x + r * 0.4, y); ctx.quadraticCurveTo(x + r * 0.3, y - r, x + r * 0.1, y - r * 1.2); ctx.stroke();
      shaded(ctx, x - r * 0.4, y, r * 0.42, r * 0.42, '#ff9090', '#c01020', '#500008');
      shaded(ctx, x + r * 0.4, y + r * 0.05, r * 0.42, r * 0.42, '#ff9090', '#c01020', '#500008');
      break;
  }
}

function crate(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, kind: Fruit, r: number, price: string): void {
  // back
  ctx.fillStyle = '#6a4424';
  ctx.fillRect(x, y, w, h);
  // fruit pile (rows from back to front)
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y - r * 1.6, w - 8, h + r * 1.6);
  ctx.clip();
  const rows = Math.ceil(h / (r * 0.75)) + 1;
  for (let row = 0; row < rows; row++) {
    const ry = y - r * 0.7 + row * r * 0.75;
    const mid = 1 - Math.abs((row / rows) - 0.35) * 0.4;
    const off = (row % 2) * r * 0.9;
    for (let fx = x + off - r * 0.4; fx < x + w + r; fx += r * 1.75 * R.r(0.9, 1.08)) {
      const dome = Math.sin(Math.max(0, Math.min(1, (fx - x) / w)) * Math.PI) * r * 0.6 * mid;
      drawFruit(ctx, R, kind, fx + R.r(-0.1, 0.1) * r, ry - dome + R.r(-0.1, 0.1) * r, r * R.r(0.92, 1.06));
    }
  }
  ctx.restore();
  // front planks
  const fh = h * 0.42;
  for (let k = 0; k < 2; k++) {
    ctx.fillStyle = k ? '#c2915a' : '#d4a46a';
    ctx.fillRect(x - 3, y + h - fh + (k * fh) / 2, w + 6, fh / 2 - 3);
    ctx.fillStyle = 'rgba(90,50,20,0.3)';
    for (let g = 0; g < 4; g++) ctx.fillRect(x + R.r(0, w - 40), y + h - fh + (k * fh) / 2 + R.r(3, fh / 2 - 6), R.r(20, 60), 1.2);
  }
  ctx.fillStyle = '#a87a48';
  ctx.fillRect(x - 5, y - 4, 10, h + 4);
  ctx.fillRect(x + w - 5, y - 4, 10, h + 4);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x - 3, y + h, w + 6, 5);
  // price sign
  const px = x + w * R.r(0.25, 0.6), py = y + h - fh - 32;
  ctx.fillStyle = '#7a5a3a';
  ctx.fillRect(px + 26, py + 30, 4, 26);
  ctx.fillStyle = '#c8a070';
  ctx.fillRect(px - 2, py - 2, 60, 36);
  ctx.fillStyle = '#2a2e2a';
  ctx.fillRect(px + 2, py + 2, 52, 28);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(price, px + 28, py + 17);
}

function sceneMarkt(ctx: Ctx, R: Rnd): void {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 420, [[0, '#5a9ad8'], [1, '#d6ecf4']]);
  ctx.fillRect(0, 0, W, 460);
  for (let i = 0; i < 6; i++) cloud(ctx, R, R.r(0, W), R.r(30, 110), R.r(150, 280), R.r(35, 60));
  birds(ctx, R, 200, 20, 1400, 90, 6, 'rgba(40,50,70,0.7)', 11);
  houseRow(ctx, R, 640, 140, 220, 0);
  // bunting
  const bunt = (y0: number, sag: number) => {
    ctx.strokeStyle = '#5a4a3a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.quadraticCurveTo(W / 2, y0 + sag * 2, W, y0); ctx.stroke();
    const cols = ['#e74c3c', '#f1c40f', '#2e86c1', '#27ae60', '#e67e22', '#ec87c0', '#ffffff'];
    for (let k = 0; k < 40; k++) {
      const t = (k + 0.5) / 40;
      const x = t * W;
      const y = (1 - t) * (1 - t) * y0 + 2 * t * (1 - t) * (y0 + sag * 2) + t * t * y0;
      ctx.fillStyle = cols[k % cols.length] as string;
      ctx.beginPath(); ctx.moveTo(x - 15, y); ctx.lineTo(x + 15, y); ctx.lineTo(x, y + 32); ctx.fill();
    }
  };
  bunt(170, 40);
  // stalls
  const stalls: Array<{ x: number; w: number; col: string }> = [
    { x: -20, w: 560, col: '#d0362a' },
    { x: 520, w: 560, col: '#2f8a4a' },
    { x: 1060, w: 560, col: '#2f6ab0' },
  ];
  const AY = 330, AB = 440;
  for (const st of stalls) {
    // interior
    ctx.fillStyle = lin(ctx, 0, AB, 0, 720, [[0, '#3a2a20'], [1, '#5a4030']]);
    ctx.fillRect(st.x + 10, AB - 10, st.w - 20, 300);
    // poles
    ctx.fillStyle = '#e8e0d0';
    ctx.fillRect(st.x + 14, AY, 10, 700);
    ctx.fillRect(st.x + st.w - 24, AY, 10, 700);
    // hanging produce: garlic and bananas, baskets
    for (let k = 0; k < 7; k++) {
      const hx = st.x + 60 + k * ((st.w - 120) / 6);
      ctx.strokeStyle = '#c8b090'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(hx, AB); ctx.lineTo(hx, AB + 40); ctx.stroke();
      const t = (k + stalls.indexOf(st)) % 3;
      if (t === 0) for (let j = 0; j < 5; j++) shaded(ctx, hx + R.r(-10, 10), AB + 50 + j * 15, 12, 10, '#ffffff', '#efe6d6', '#b0a080');
      else if (t === 1) for (let j = 0; j < 6; j++) { ctx.fillStyle = '#f2d23a'; ctx.beginPath(); ctx.ellipse(hx + (j - 2.5) * 7, AB + 70, 6, 30, (j - 2.5) * 0.15, 0, TAU); ctx.fill(); }
      else { ctx.fillStyle = '#b88a4a'; ctx.beginPath(); ctx.ellipse(hx, AB + 62, 26, 20, 0, 0, Math.PI); ctx.fill(); for (let j = 0; j < 6; j++) circ(ctx, hx + R.r(-18, 18), AB + 60 - R() * 8, 7, R.pick(['#e74c3c', '#f39c12', '#9b59b6', '#27ae60'])); }
    }
  }
  // awnings drawn after interiors so they overlap
  for (const st of stalls) {
    const n = 10;
    for (let k = 0; k < n; k++) {
      const x0 = st.x + (st.w * k) / n, x1 = st.x + (st.w * (k + 1)) / n;
      ctx.fillStyle = k % 2 ? '#f8f2e6' : st.col;
      ctx.beginPath(); ctx.moveTo(x0 + 18, AY); ctx.lineTo(x1 + 18, AY); ctx.lineTo(x1, AB); ctx.lineTo(x0, AB); ctx.fill();
      ctx.beginPath(); ctx.arc((x0 + x1) / 2, AB, (x1 - x0) / 2, 0, Math.PI); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(st.x, AB - 12, st.w, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(st.x + 18, AY, st.w, 8);
  }
  // tables with crates
  const kinds: Fruit[] = ['apple', 'orange', 'lemon', 'green', 'pear', 'grape', 'straw', 'plum', 'tomato', 'pepper', 'cherry', 'apple', 'orange', 'straw', 'lemon'];
  const prices = ['€1,50', '€2,25', '€0,99', '€1,95', '€3,00', '€2,50', '€1,25', '€2,75'];
  const sizes: Record<Fruit, number> = { apple: 24, green: 24, orange: 24, lemon: 20, pear: 22, grape: 30, straw: 15, plum: 18, tomato: 20, pepper: 24, cherry: 16 };
  let ki = 0;
  for (const [ry, cw, ch] of [[600, 150, 90], [720, 170, 110]] as Array<[number, number, number]>) {
    const n = Math.floor((W - 40) / (cw + 14));
    const gap = (W - 40 - n * cw) / (n - 1);
    for (let i = 0; i < n; i++) {
      const x = 20 + i * (cw + gap);
      const kind = kinds[ki++ % kinds.length] as Fruit;
      crate(ctx, R, x, ry, cw, ch, kind, sizes[kind] * (ry > 650 ? 1.05 : 0.9), R.pick(prices));
    }
  }
  // wooden table front with a gingham runner
  ctx.fillStyle = '#9a6a3e';
  ctx.fillRect(0, 836, W, 132);
  for (let yy = 836; yy < 968; yy += 22) {
    ctx.fillStyle = 'rgba(60,30,10,0.35)'; ctx.fillRect(0, yy, W, 2);
    for (let g = 0; g < 14; g++) { ctx.fillStyle = 'rgba(70,40,15,0.25)'; ctx.fillRect(R.r(0, W), yy + R.r(4, 18), R.r(30, 120), 1.5); }
  }
  ctx.fillStyle = '#f6f0e4';
  ctx.fillRect(0, 836, W, 64);
  for (let x = 0; x < W; x += 16) { ctx.fillStyle = (x / 16) % 2 ? 'rgba(200,40,40,0.55)' : 'rgba(0,0,0,0)'; ctx.fillRect(x, 836, 16, 64); }
  for (let y = 836; y < 900; y += 16) { ctx.fillStyle = ((y - 836) / 16) % 2 ? 'rgba(200,40,40,0.55)' : 'rgba(0,0,0,0)'; ctx.fillRect(0, y, W, 16); }
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(0, 836, W, 6);
  for (let x = 0; x < W; x += 16) circ(ctx, x + 8, 900, 8, (x / 16) % 2 ? '#d86a5a' : '#f6f0e4');
  // hanging labels on the table front
  const words = ['Vers!', 'Lekker', 'Zoet', 'Sappig', 'Vers!', 'Lekker', 'Zoet'];
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  words.forEach((wd, i) => {
    const lx = 110 + i * 230, ly = 935;
    ctx.fillStyle = '#2a2e2a';
    ctx.beginPath(); ctx.roundRect(lx - 62, ly - 22, 124, 44, 6); ctx.fill();
    ctx.strokeStyle = '#c8a070'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = R.pick(['#ffe070', '#ffffff', '#ffb0a0', '#b0f0b0']);
    ctx.fillText(wd, lx, ly + 1);
  });
  // cobbles
  ctx.fillStyle = '#7a6e62';
  ctx.fillRect(0, 968, W, H - 968);
  for (let yy = 970, row = 0; yy < H; yy += 16 + row, row++) {
    for (let xx = -(row % 2) * 13; xx < W; xx += 26 + row) {
      ctx.fillStyle = hsl(R.r(20, 35), R.r(8, 20), R.r(40, 62));
      ctx.beginPath(); ctx.roundRect(xx + 1, yy + 1, 24 + row, 14 + row * 0.6, 4); ctx.fill();
    }
  }
  // baskets and buckets on the ground
  const basket = (bx: number, by: number, bw: number, kind: Fruit, r: number) => {
    for (let k = 0; k < 18; k++) drawFruit(ctx, R, kind, bx + R.r(-0.4, 0.4) * bw, by - R.r(0, 0.25) * bw, r);
    ctx.fillStyle = '#b8864a';
    ctx.beginPath(); ctx.moveTo(bx - bw / 2, by); ctx.lineTo(bx + bw / 2, by); ctx.lineTo(bx + bw * 0.4, by + bw * 0.45); ctx.lineTo(bx - bw * 0.4, by + bw * 0.45); ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,20,0.6)'; ctx.lineWidth = 2;
    for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(bx - bw / 2 + k * 2, by + k * bw * 0.09); ctx.lineTo(bx + bw / 2 - k * 2, by + k * bw * 0.09); ctx.stroke(); }
    for (let k = 0; k < 10; k++) { ctx.beginPath(); ctx.moveTo(bx - bw / 2 + (k * bw) / 10, by); ctx.lineTo(bx - bw * 0.4 + (k * bw * 0.8) / 10, by + bw * 0.45); ctx.stroke(); }
  };
  basket(200, 1060, 220, 'apple', 30);
  basket(760, 1080, 200, 'orange', 30);
  basket(1180, 1070, 170, 'pear', 28);
  // flower buckets with tulips
  for (const [bx, col] of [[460, TULIP_COLS[0]], [560, TULIP_COLS[1]], [1360, TULIP_COLS[2]], [1470, TULIP_COLS[4]]] as Array<[number, HSL]>) {
    for (let k = 0; k < 14; k++) drawTulip(ctx, R, bx + R.r(-35, 35), 1090, R.r(60, 80), col);
    ctx.fillStyle = lin(ctx, bx - 45, 0, bx + 45, 0, [[0, '#7a8a94'], [0.5, '#c8d4dc'], [1, '#6a7a84']]);
    ctx.beginPath(); ctx.moveTo(bx - 45, 1070); ctx.lineTo(bx + 45, 1070); ctx.lineTo(bx + 36, 1170); ctx.lineTo(bx - 36, 1170); ctx.fill();
  }
  // a ginger cat sitting on the cobbles
  const cx = 960, cy = 1185;
  ell(ctx, cx, cy, 60, 10, 0, 'rgba(40,25,15,0.35)');
  ctx.strokeStyle = '#d9822e'; ctx.lineWidth = 14; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx + 30, cy - 8); ctx.quadraticCurveTo(cx + 80, cy - 10, cx + 70, cy - 60); ctx.stroke();
  ell(ctx, cx, cy - 45, 40, 50, 0, '#e8923a');
  ell(ctx, cx - 6, cy - 35, 18, 32, 0, '#fbe6c8');
  for (let k = 0; k < 4; k++) { ctx.strokeStyle = '#b8601e'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy - 45, 32, -0.3 + k * 0.25, -0.1 + k * 0.25); ctx.stroke(); }
  circ(ctx, cx, cy - 108, 30, '#e8923a');
  ctx.fillStyle = '#e8923a';
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * 26, cy - 118); ctx.lineTo(cx + d * 22, cy - 150); ctx.lineTo(cx + d * 6, cy - 132); ctx.fill(); }
  ctx.fillStyle = '#f2a0a0';
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * 22, cy - 124); ctx.lineTo(cx + d * 20, cy - 142); ctx.lineTo(cx + d * 11, cy - 132); ctx.fill(); }
  ell(ctx, cx, cy - 98, 14, 9, 0, '#fbe6c8');
  for (const d of [-1, 1]) { ell(ctx, cx + d * 11, cy - 112, 4.5, 6, 0, '#2a3a1a'); circ(ctx, cx + d * 11 - 1, cy - 114, 1.6, '#ffffff'); }
  ctx.fillStyle = '#d0606a';
  ctx.beginPath(); ctx.moveTo(cx - 4, cy - 102); ctx.lineTo(cx + 4, cy - 102); ctx.lineTo(cx, cy - 97); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const d of [-1, 1]) for (const k of [-4, 0, 4]) { ctx.moveTo(cx + d * 8, cy - 99); ctx.lineTo(cx + d * 36, cy - 101 + k * 1.5); }
  ctx.stroke();
  ctx.lineCap = 'butt';
}

// ---------------------------------------------------------------- public API

const SCENES: Record<string, (ctx: Ctx, R: Rnd) => void> = {
  tulpen: sceneTulpen,
  grachten: sceneGrachten,
  weide: sceneWeide,
  zee: sceneZee,
  herfst: sceneHerfst,
  markt: sceneMarkt,
};

function render(id: string): HTMLCanvasElement {
  const c = makeCanvas(W, H);
  const ctx = get2d(c);
  const seed = hashStr(id);
  const R = makeRnd(seed);
  const scene = SCENES[id] ?? sceneTulpen;
  scene(ctx, R);
  vignette(ctx);
  grain(ctx, 10, seed);
  return c;
}

// Keep only the most recent full drawing (each one is ~7.7 MB; iOS caps canvas memory).
let lastFull: { id: string; canvas: HTMLCanvasElement } | null = null;
const thumbs = new Map<string, HTMLCanvasElement>();

function full(id: string): HTMLCanvasElement {
  if (!lastFull || lastFull.id !== id) {
    if (lastFull) { lastFull.canvas.width = 0; lastFull.canvas.height = 0; }
    lastFull = { id, canvas: render(id) };
  }
  return lastFull.canvas;
}

function copyOf(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  get2d(c).drawImage(src, 0, 0);
  return c;
}

/** The full 1600x1200 picture. Returns a fresh canvas the caller owns (and may free). */
export function drawSample(id: string): HTMLCanvasElement {
  return copyOf(full(id));
}

/** A scaled-down version (w wide, 4:3), cached per id and width. Returns a fresh canvas. */
export function sampleThumb(id: string, w: number): HTMLCanvasElement {
  const tw = Math.max(1, Math.round(w));
  const key = `${id}@${tw}`;
  let t = thumbs.get(key);
  if (!t) {
    let src = full(id);
    // halve step by step for a smooth downscale
    while (src.width / 2 >= tw * 1.5) {
      const half = makeCanvas(Math.round(src.width / 2), Math.round(src.height / 2));
      const hctx = get2d(half);
      hctx.imageSmoothingQuality = 'high';
      hctx.drawImage(src, 0, 0, half.width, half.height);
      if (src !== full(id)) { src.width = 0; src.height = 0; }
      src = half;
    }
    t = makeCanvas(tw, Math.round((tw * H) / W));
    const tctx = get2d(t);
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(src, 0, 0, t.width, t.height);
    if (src !== full(id)) { src.width = 0; src.height = 0; }
    thumbs.set(key, t);
  }
  return copyOf(t);
}
