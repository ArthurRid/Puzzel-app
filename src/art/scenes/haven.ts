// Haventje in de avond: a fairytale harbour town at golden evening / early blue hour.
import { W, H, TAU, rng, wobble, smooth, poly, blob, ink, brush, glow, vgrad, paper, edgeShade } from '../kit';
import type { Rnd, Pt } from '../kit';

export const meta = { id: 'haven', title: 'Haventje in de avond', order: 2 };

type Ctx = CanvasRenderingContext2D;

// ---- palette (7 hues + one warm light) ----
const INK = '#2A2142'; // plum-navy ink line
const SKY_TOP = '#2E3B78';
const LILAC = '#8C7BBE';
const ROSE = '#E3909B';
const PEACH = '#F6C08C';
const OCHRE = '#E2A647';
const BRICK = '#B9533F';
const TEAL = '#5F8F8C';
const CREAM = '#F2E4C4';
const OLIVE = '#6E8A52';
const SEA = '#3C5A8E';
const AMBER = '#F2B85B'; // the one warm light colour
const AMBER_HI = '#FFE3A1';

const WATER_Y = 815; // waterline of the harbour quay
const QUAY_Y = 1012; // near edge of the foreground quay
const HORIZON = 600;

// ---------- colour helpers ----------
function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): string {
  const A = hex(a);
  const B = hex(b);
  const f = (i: number) => Math.round(A[i]! + (B[i]! - A[i]!) * t);
  return `rgb(${f(0)},${f(1)},${f(2)})`;
}
function mixh(a: string, b: string, t: number): string {
  const A = hex(a);
  const B = hex(b);
  const f = (i: number) => Math.round(A[i]! + (B[i]! - A[i]!) * t).toString(16).padStart(2, '0');
  return `#${f(0)}${f(1)}${f(2)}`;
}
function rgba(c: string, a: number): string {
  const [r, g, b] = hex(c);
  return `rgba(${r},${g},${b},${a})`;
}

function line(ctx: Ctx, R: Rnd, pts: Pt[], col: string, lw: number, amp = 0.8) {
  const p = smooth(wobble(R, pts, amp, 14, false), false);
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(p);
  ctx.restore();
}

// ---------- sky ----------
function sky(ctx: Ctx, R: Rnd) {
  ctx.fillStyle = vgrad(ctx, 0, HORIZON, [
    [0, SKY_TOP],
    [0.3, mixh(SKY_TOP, LILAC, 0.55)],
    [0.55, LILAC],
    [0.75, ROSE],
    [0.92, PEACH],
    [1, mixh(PEACH, CREAM, 0.4)],
  ]);
  ctx.fillRect(0, 0, W, HORIZON + 4);
  // painted colour bands with wobbly edges
  const bands: Array<[number, number, string, number]> = [
    [70, 150, mixh(SKY_TOP, LILAC, 0.3), 0.55],
    [190, 250, mixh(LILAC, SKY_TOP, 0.25), 0.5],
    [300, 350, mixh(LILAC, ROSE, 0.45), 0.55],
    [390, 440, mixh(ROSE, PEACH, 0.3), 0.55],
    [480, 520, mixh(PEACH, ROSE, 0.2), 0.5],
  ];
  for (const [y0, y1, c, a] of bands) {
    const top: Pt[] = [];
    const bot: Pt[] = [];
    for (let x = -20; x <= W + 20; x += 80) {
      top.push([x, y0 + Math.sin(x * 0.004 + y0) * 10 + R.r(-4, 4)]);
      bot.push([x, y1 + Math.sin(x * 0.005 + y1) * 8 + R.r(-4, 4)]);
    }
    const pts = top.concat(bot.reverse());
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = c;
    ctx.fill(smooth(pts, true));
    ctx.restore();
  }
  // long streak clouds, lit from the low sun on the left
  const clouds: Array<[number, number, number, number]> = [
    [240, 230, 420, 18],
    [620, 300, 300, 14],
    [130, 380, 360, 16],
    [980, 250, 380, 15],
    [820, 430, 260, 12],
    [1420, 350, 320, 14],
    [470, 470, 300, 11],
  ];
  for (const [cx, cy, w, h] of clouds) {
    const lit = mixh(PEACH, AMBER_HI, 0.3);
    const body = cy < 320 ? mixh(LILAC, ROSE, 0.35) : mixh(ROSE, LILAC, 0.25);
    for (let k = 0; k < 3; k++) {
      const p = blob(R, cx + R.r(-w * 0.25, w * 0.25), cy + k * h * 0.5, w * R.r(0.3, 0.5), h * R.r(0.5, 0.9), 0.18);
      ink(ctx, p, body);
    }
    ctx.save();
    ctx.globalAlpha = 0.85;
    ink(ctx, blob(R, cx - w * 0.05, cy + h * 0.9, w * 0.42, h * 0.28, 0.2), lit);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - w, cy - h * 2, w * 2, h * 4);
    ctx.clip();
    brush(ctx, R, cx - w * 0.45, cy - h * 0.3, w * 0.9, h * 1.2, 14, rgba(CREAM, 0.25), 26, 1.6, 0);
    ctx.restore();
  }
  // dry-brush texture across the sky bands
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 220; i++) {
    const x = R() * W;
    const y = R() * (HORIZON - 30);
    const l = R.r(60, 160);
    ctx.strokeStyle = y < 260 ? rgba(R.ch(0.5) ? LILAC : SKY_TOP, 0.14) : rgba(R.ch(0.5) ? PEACH : LILAC, 0.14);
    ctx.lineWidth = R.r(2, 5);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + l / 2, y + R.r(-2, 2), x + l, y + R.r(-1.5, 1.5));
    ctx.stroke();
  }
  ctx.restore();
  // thin high wisps in the deep blue
  for (let i = 0; i < 9; i++) {
    const cx = R() * W;
    const cy = 40 + R() * 170;
    const w = R.r(120, 260);
    ctx.save();
    ctx.globalAlpha = R.r(0.4, 0.6);
    ctx.fillStyle = R.ch(0.5) ? LILAC : mixh(LILAC, ROSE, 0.4);
    ctx.fill(blob(R, cx, cy, w * 0.5, R.r(4, 8), 0.25));
    ctx.fill(blob(R, cx + w * 0.2, cy + 7, w * 0.3, R.r(3, 5), 0.25));
    ctx.restore();
  }
  // stars in the deep blue band
  const S = rng(77);
  for (let i = 0; i < 110; i++) {
    const x = S() * W;
    const y = Math.pow(S(), 1.7) * 280;
    if (x > 1120 && x < 1380 && y > 220) continue;
    const r = S.r(0.9, 2.6) * (y < 140 ? 1 : 0.7);
    ctx.fillStyle = mix(CREAM, AMBER_HI, S());
    ctx.globalAlpha = S.r(0.55, 1);
    ctx.fill(blob(S, x, y, r, r, 0.3, 6));
    if (r > 2.2) {
      ctx.strokeStyle = CREAM;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x - r * 2.6, y);
      ctx.lineTo(x + r * 2.6, y);
      ctx.moveTo(x, y - r * 2.6);
      ctx.lineTo(x, y + r * 2.6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // thin crescent moon, high and left (cool counterpoint to the lamp)
  const mx = 300;
  const my = 110;
  const cres: Pt[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * 0.35 + (i / 14) * Math.PI * 1.3;
    cres.push([mx + Math.cos(a) * 26 + R.r(-0.6, 0.6), my + Math.sin(a) * 26 + R.r(-0.6, 0.6)]);
  }
  for (let i = 14; i >= 0; i--) {
    const a = Math.PI * 0.35 + (i / 14) * Math.PI * 1.3;
    cres.push([mx + 9 + Math.cos(a) * 20, my - 3 + Math.sin(a) * 22]);
  }
  ctx.fillStyle = mixh(CREAM, AMBER_HI, 0.3);
  ctx.fill(smooth(cres, true));
}

function gull(ctx: Ctx, R: Rnd, x: number, y: number, s: number, col: string) {
  const fl = R.r(-0.3, 0.3);
  line(ctx, R, [[x - s, y - s * (0.2 + fl)], [x - s * 0.45, y - s * 0.45], [x, y]], col, Math.max(1.4, s * 0.16), 0.3);
  line(ctx, R, [[x, y], [x + s * 0.45, y - s * 0.5], [x + s, y - s * (0.15 - fl)]], col, Math.max(1.4, s * 0.16), 0.3);
}

// ---------- distant sea + headland ----------
function farSea(ctx: Ctx, R: Rnd) {
  ctx.fillStyle = vgrad(ctx, HORIZON, WATER_Y, [
    [0, mixh(LILAC, PEACH, 0.35)],
    [0.4, mixh(LILAC, SEA, 0.35)],
    [1, mixh(SEA, LILAC, 0.2)],
  ]);
  ctx.fillRect(0, HORIZON, W, WATER_Y - HORIZON + 4);
  // far headland, hazy
  const hp: Pt[] = [[880, HORIZON + 2]];
  for (let x = 880; x <= 1660; x += 40) hp.push([x, HORIZON - 14 - Math.sin((x - 880) / 260) * 26 - R.r(0, 4)]);
  hp.push([1660, HORIZON + 2]);
  ctx.fillStyle = mixh(LILAC, ROSE, 0.25);
  ctx.fill(smooth(hp, true));
  // glints on the far sea
  for (let i = 0; i < 70; i++) {
    const y = HORIZON + 6 + Math.pow(R(), 1.3) * 180;
    const x = 900 + R() * 700;
    line(ctx, R, [[x, y], [x + R.r(10, 40), y]], rgba(R.ch(0.5) ? PEACH : CREAM, 0.45), 1.5, 0.4);
  }
  // a tiny distant sailboat
  ctx.fillStyle = mixh(CREAM, ROSE, 0.2);
  ctx.fill(poly(R, [[1500, HORIZON + 14], [1508, HORIZON - 16], [1514, HORIZON + 14]], 0.4));
  ctx.fillStyle = mixh(SEA, INK, 0.3);
  ctx.fillRect(1494, HORIZON + 14, 24, 3);
}

// ---------- hill ----------
function hillTop(x: number) {
  return 300 + x * 0.32 + Math.sin(x / 140) * 14;
}

function hill(ctx: Ctx, R: Rnd) {
  const pts: Pt[] = [[-20, WATER_Y]];
  for (let x = -20; x <= 1120; x += 30) {
    const y = x < 1000 ? hillTop(x) : hillTop(1000) + (x - 1000) * 0.9;
    pts.push([x, Math.min(y, WATER_Y)]);
  }
  pts.push([1120, WATER_Y]);
  const p = smooth(pts, true);
  ink(ctx, p, vgrad(ctx, 280, WATER_Y, [[0, mixh(OLIVE, LILAC, 0.45)], [1, mixh(OLIVE, INK, 0.25)]]));
  ctx.save();
  ctx.clip(p);
  brush(ctx, R, 0, 280, 1120, 540, 260, rgba(mixh(OLIVE, CREAM, 0.3), 0.35), 12, 2, -0.3);
  brush(ctx, R, 0, 280, 1120, 540, 200, rgba(INK, 0.15), 10, 2, -0.3);
  ctx.restore();
}

function tree(ctx: Ctx, R: Rnd, x: number, y: number, s: number, kind: number, haze: number) {
  const base = mixh(mixh(OLIVE, TEAL, R.r(0, 0.5)), LILAC, haze);
  const dark = mixh(base, INK, 0.35);
  const lit = mixh(base, PEACH, 0.35);
  const lw = haze > 0.3 ? undefined : INK;
  ctx.fillStyle = mixh('#5A3E36', LILAC, haze);
  ctx.fillRect(x - s * 0.06, y - s * 0.4, s * 0.12, s * 0.4);
  if (kind === 0) {
    // cypress
    const p = poly(R, [[x, y - s * 2.1], [x + s * 0.32, y - s * 1.2], [x + s * 0.3, y - s * 0.3], [x - s * 0.3, y - s * 0.3], [x - s * 0.32, y - s * 1.2]], 1);
    ink(ctx, p, base, lw, 1.6);
    ctx.save();
    ctx.clip(p);
    ctx.fillStyle = dark;
    ctx.fillRect(x + s * 0.05, y - s * 2.2, s, s * 2);
    brush(ctx, R, x - s * 0.3, y - s * 2, s * 0.25, s * 1.6, 8, rgba(lit, 0.8), s * 0.25, 1.6, -1.2);
    ctx.restore();
  } else {
    const p = blob(R, x, y - s * 0.8, s * 0.7, s * 0.6, 0.14);
    ink(ctx, p, base, lw, 1.6);
    ctx.save();
    ctx.clip(p);
    ctx.fillStyle = dark;
    ctx.fill(blob(R, x + s * 0.4, y - s * 0.5, s * 0.6, s * 0.6, 0.1));
    ctx.fillStyle = lit;
    ctx.fill(blob(R, x - s * 0.35, y - s * 1.05, s * 0.3, s * 0.22, 0.2));
    ctx.restore();
  }
}

// ---------- houses ----------
type Roof = 'step' | 'bell' | 'point' | 'hip' | 'flat';
interface House {
  x: number;
  base: number;
  w: number;
  h: number;
  col: string;
  roof: Roof;
  tier: 0 | 1 | 2;
  shutters?: string;
  door?: string;
}
interface Lit { x: number; y: number; w: number; h: number }
const litWindows: Lit[] = [];

function gableTop(hs: House, x0: number, y0: number): Pt[] {
  // points along the top of the facade, from left (x0,y0) to right (x0+w,y0)
  const w = hs.w;
  const gh = w * (hs.roof === 'bell' ? 0.62 : 0.55);
  const pts: Pt[] = [];
  if (hs.roof === 'step') {
    const n = 3;
    const sw = w / (2 * n + 1);
    const sh = gh / (n + 0.6);
    let cx = x0;
    let cy = y0;
    for (let i = 0; i < n; i++) {
      pts.push([cx, cy - sh]);
      cx += sw;
      pts.push([cx, cy - sh]);
      cy -= sh;
    }
    pts.push([cx, cy - sh * 0.6]);
    pts.push([cx + sw, cy - sh * 0.6]);
    cx += sw;
    for (let i = 0; i < n; i++) {
      pts.push([cx, cy]);
      cx += sw;
      pts.push([cx, cy]);
      cy += sh;
    }
    pts.pop();
    pts.push([x0 + w, cy]);
  } else if (hs.roof === 'bell') {
    const nw = w * 0.42;
    const cx = x0 + w / 2;
    pts.push([x0, y0]);
    pts.push([x0 + w * 0.12, y0 - gh * 0.08]);
    pts.push([cx - nw / 2 - w * 0.02, y0 - gh * 0.35]);
    pts.push([cx - nw / 2, y0 - gh * 0.8]);
    pts.push([cx - nw * 0.3, y0 - gh * 0.95]);
    pts.push([cx, y0 - gh * 1.05]);
    pts.push([cx + nw * 0.3, y0 - gh * 0.95]);
    pts.push([cx + nw / 2, y0 - gh * 0.8]);
    pts.push([cx + nw / 2 + w * 0.02, y0 - gh * 0.35]);
    pts.push([x0 + w * 0.88, y0 - gh * 0.08]);
    pts.push([x0 + w, y0]);
  } else if (hs.roof === 'point') {
    pts.push([x0, y0]);
    pts.push([x0 + w / 2, y0 - gh]);
    pts.push([x0 + w, y0]);
  } else {
    pts.push([x0, y0]);
    pts.push([x0 + w, y0]);
  }
  return pts;
}

function windowAt(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, hs: House, lit: boolean, arched: boolean) {
  const t = hs.tier;
  const frame = t === 0 ? mixh(CREAM, LILAC, 0.3) : CREAM;
  const glassDark = mixh(SEA, INK, 0.35);
  const fr = poly(R, arched
    ? [[x, y + h], [x, y + w * 0.35], [x + w * 0.2, y + w * 0.08], [x + w * 0.5, y], [x + w * 0.8, y + w * 0.08], [x + w, y + w * 0.35], [x + w, y + h]]
    : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 0.5);
  if (t > 0) {
    ctx.fillStyle = frame;
    ctx.save();
    ctx.translate(-1.5, -1.5);
    ctx.scale(1, 1);
    ctx.restore();
    const fp = poly(R, [[x - 2.5, y - 2.5], [x + w + 2.5, y - 2.5], [x + w + 2.5, y + h + 2.5], [x - 2.5, y + h + 2.5]], 0.6);
    if (!arched) ctx.fill(fp);
  }
  if (lit) {
    ctx.fillStyle = vgrad(ctx, y, y + h, [[0, AMBER_HI], [0.6, AMBER], [1, mixh(AMBER, BRICK, 0.3)]]);
    ctx.fill(fr);
    if (t > 0) {
      // curtain or silhouette of a plant
      ctx.fillStyle = rgba(BRICK, 0.55);
      if (R.ch(0.5)) {
        ctx.fill(poly(R, [[x, y], [x + w * 0.3, y], [x + w * 0.12, y + h], [x, y + h]], 0.4));
        ctx.fill(poly(R, [[x + w, y], [x + w * 0.7, y], [x + w * 0.88, y + h], [x + w, y + h]], 0.4));
      } else if (R.ch(0.5) && w < 30) {
        // potted plant on the sill, seen against the light
        ctx.fillStyle = rgba(INK, 0.5);
        ctx.fill(poly(R, [[x + w * 0.38, y + h], [x + w * 0.35, y + h * 0.84], [x + w * 0.65, y + h * 0.84], [x + w * 0.62, y + h]], 0.3));
        ctx.fill(blob(R, x + w * 0.5, y + h * 0.76, w * 0.2, h * 0.1, 0.35, 8));
      }
    }
    litWindows.push({ x, y, w, h });
  } else {
    ctx.fillStyle = t === 0 ? mixh(glassDark, LILAC, 0.35) : glassDark;
    ctx.fill(fr);
    if (t > 0) {
      ctx.fillStyle = rgba(ROSE, 0.35);
      ctx.fill(poly(R, [[x + w * 0.1, y + h * 0.1], [x + w * 0.45, y + h * 0.1], [x + w * 0.1, y + h * 0.5]], 0.3));
    }
  }
  if (t > 0) {
    ctx.strokeStyle = frame;
    ctx.lineWidth = t === 2 ? 2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + (arched ? w * 0.1 : 0));
    ctx.lineTo(x + w / 2 + R.r(-0.5, 0.5), y + h);
    ctx.moveTo(x, y + h * 0.45);
    ctx.lineTo(x + w, y + h * 0.45 + R.r(-0.6, 0.6));
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.stroke(fr);
  }
}

function shutter(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, col: string) {
  const p = poly(R, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 0.4);
  ink(ctx, p, col, INK, 1);
  ctx.strokeStyle = rgba(INK, 0.4);
  ctx.lineWidth = 1;
  for (let yy = y + 4; yy < y + h - 2; yy += 4) {
    ctx.beginPath();
    ctx.moveTo(x + 1.5, yy);
    ctx.lineTo(x + w - 1.5, yy + 0.6);
    ctx.stroke();
  }
}

function flowerBox(ctx: Ctx, R: Rnd, x: number, y: number, w: number) {
  ink(ctx, poly(R, [[x - 3, y], [x + w + 3, y], [x + w + 1, y + 7], [x - 1, y + 7]], 0.4), mixh(BRICK, INK, 0.25), INK, 1);
  const cols = [ROSE, BRICK, CREAM, mixh(ROSE, LILAC, 0.4), OCHRE];
  for (let i = 0; i < Math.max(3, w / 4.5); i++) {
    const fx = x - 2 + R() * (w + 4);
    const fy = y - R.r(1, 6);
    ctx.fillStyle = mixh(OLIVE, INK, 0.2);
    ctx.fill(blob(R, fx, fy + 2, 3.5, 2.6, 0.3, 6));
    ctx.fillStyle = R.pick(cols);
    ctx.fill(blob(R, fx + R.r(-1, 1), fy - 1, 2.6, 2.4, 0.3, 6));
  }
  // trailing leaves
  for (let i = 0; i < 3; i++) {
    const fx = x + R() * w;
    line(ctx, R, [[fx, y + 6], [fx + R.r(-3, 3), y + R.r(10, 16)]], mixh(OLIVE, INK, 0.1), 2, 0.6);
  }
}

function house(ctx: Ctx, R: Rnd, hs: House) {
  const { x, base, w, h, tier } = hs;
  const haze = tier === 0 ? 0.42 : tier === 1 ? 0.14 : 0;
  const col = mixh(hs.col, LILAC, haze + (tier === 2 ? 0.07 : 0));
  const top = base - h;
  const outline: Pt[] = [[x, base]];
  const gt = gableTop(hs, x, top);
  outline.push(...gt);
  outline.push([x + w, base]);
  const lw = tier === 0 ? undefined : tier === 1 ? 1.6 : 2.2;
  const lineCol = tier === 0 ? undefined : INK;

  // pitched roof behind facade for hip / flat
  if (hs.roof === 'hip') {
    const rh = w * 0.42;
    const roofCol = mixh(R.ch(0.5) ? BRICK : mixh(SEA, LILAC, 0.3), LILAC, haze);
    // chimney
    const chx = x + w * R.r(0.55, 0.75);
    ink(ctx, poly(R, [[chx, top - rh * 0.9], [chx + w * 0.1, top - rh * 0.9], [chx + w * 0.1, top - rh * 0.2], [chx, top - rh * 0.2]], 0.5), mixh(BRICK, LILAC, haze + 0.1), lineCol, 1.2);
    const rp = poly(R, [[x - w * 0.06, top + 2], [x + w * 0.18, top - rh], [x + w * 0.82, top - rh], [x + w * 1.06, top + 2]], 0.8);
    ink(ctx, rp, roofCol, lineCol, lw ? lw * 0.8 : 1);
    ctx.save();
    ctx.clip(rp);
    ctx.strokeStyle = rgba(INK, 0.25);
    ctx.lineWidth = 1.2;
    for (let yy = top - rh + 6; yy < top; yy += 7) {
      ctx.beginPath();
      ctx.moveTo(x - w * 0.1, yy + R.r(-0.5, 0.5));
      ctx.lineTo(x + w * 1.1, yy + R.r(-0.5, 0.5));
      ctx.stroke();
    }
    ctx.fillStyle = rgba(INK, 0.22);
    ctx.fillRect(x - w * 0.2, top - rh, w * 0.58, rh);
    ctx.restore();
    if (tier > 0 && w > 70) {
      // dormer
      const dx = x + w * 0.3;
      const dw = w * 0.22;
      ink(ctx, poly(R, [[dx, top - 2], [dx, top - rh * 0.55], [dx + dw / 2, top - rh * 0.85], [dx + dw, top - rh * 0.55], [dx + dw, top - 2]], 0.5), mixh(CREAM, LILAC, haze), INK, 1.2);
      windowAt(ctx, R, dx + dw * 0.22, top - rh * 0.5, dw * 0.56, rh * 0.38, hs, R.ch(0.6), false);
    }
  }

  const fp = poly(R, outline, tier === 2 ? 1.1 : 0.8);
  ink(ctx, fp, col, lineCol, lw ?? 1);
  ctx.save();
  ctx.clip(fp);
  // shadow side (light from the low sun on the left)
  ctx.fillStyle = rgba(INK, 0.16);
  ctx.fillRect(x - 2, top - w, w * 0.16 + 2, h + w);
  // dusk: facades cool down toward the ground
  ctx.fillStyle = vgrad(ctx, top - w * 0.6, base, [[0, rgba(PEACH, 0.1)], [0.5, rgba(SEA, 0)], [1, rgba(SEA, tier === 2 ? 0.28 : 0.2)]]);
  ctx.fillRect(x - 2, top - w, w + 4, h + w);
  // warm rim on the lit edge
  ctx.fillStyle = rgba(PEACH, 0.22);
  ctx.fillRect(x + w * 0.92, top - w, w * 0.1, h + w);
  if (tier > 0) {
    brush(ctx, R, x, top - w * 0.6, w, h + w * 0.6, Math.round((w * h) / 240), rgba(mixh(hs.col, INK, 0.35), 0.14), 12, 1.6, 1.57);
    brush(ctx, R, x, top - w * 0.6, w, h + w * 0.6, Math.round((w * h) / 420), rgba(CREAM, 0.13), 9, 1.4, 1.57);
  }
  ctx.restore();
  // gable trim line
  if (hs.roof === 'point' && tier > 0) {
    const tr = mixh(BRICK, INK, 0.2);
    line(ctx, R, [[x - 4, top + 4], [x + w / 2, top - w * 0.55 - 4], [x + w + 4, top + 4]], tr, tier === 2 ? 5 : 3.5, 0.6);
  }
  if (hs.roof === 'flat' && tier > 0) {
    ink(ctx, poly(R, [[x - 4, top - 2], [x + w + 4, top - 2], [x + w + 4, top + 7], [x - 4, top + 7]], 0.5), mixh(CREAM, hs.col, 0.2), INK, 1.2);
  }
  // cornice band between floors (some houses)

  // windows
  const groundH = tier === 2 ? Math.min(78, h * 0.3) : 0;
  const upper = h - groundH;
  const floors = Math.max(1, Math.round(upper / (tier === 0 ? 36 : tier === 1 ? 48 : 62)));
  const fh = upper / floors;
  const cols = w > 118 ? (R.ch(0.6) ? 3 : 2) : w > 50 ? 2 : 1;
  const cw = w / cols;
  const ww = Math.min(cw * R.r(0.34, 0.52), tier === 0 ? 10 : R.r(18, 27));
  const wh = fh * R.r(0.48, 0.64);
  const arched = R.ch(0.3);
  const lightChance = tier === 0 ? 0.45 : 0.5;
  for (let f = 0; f < floors; f++) {
    const wy = top + f * fh + fh * 0.24;
    for (let c = 0; c < cols; c++) {
      const wx = x + c * cw + (cw - ww) / 2;
      if (hs.shutters && tier > 0) {
        shutter(ctx, R, wx - ww * 0.48 - 2, wy - 1, ww * 0.45, wh + 2, hs.shutters);
        shutter(ctx, R, wx + ww + 2, wy - 1, ww * 0.45, wh + 2, hs.shutters);
      }
      windowAt(ctx, R, wx, wy, ww, wh, hs, R.ch(lightChance), arched && f === 0);
      if (tier > 0 && R.ch(0.32)) flowerBox(ctx, R, wx, wy + wh + 1.5, ww);
    }
  }
  // gable window
  if ((hs.roof === 'step' || hs.roof === 'bell' || hs.roof === 'point') && tier > 0) {
    const gw = w * 0.16;
    const gy = top - w * 0.3;
    windowAt(ctx, R, x + w / 2 - gw / 2, gy, gw, w * 0.18, hs, R.ch(0.5), true);
    if (hs.roof === 'point' && R.ch(0.6)) {
      // hoist beam (Dutch gables)
      line(ctx, R, [[x + w / 2, top - w * 0.45], [x + w / 2 + 2, top - w * 0.55 - 10]], INK, 2.5, 0.2);
    }
  }
  // ground floor for the waterfront row
  if (tier === 2) {
    const gy = base - groundH;
    ink(ctx, poly(R, [[x - 2, gy - 4], [x + w + 2, gy - 4], [x + w + 2, gy + 3], [x - 2, gy + 3]], 0.5), mixh(hs.col, INK, 0.35), INK, 1);
    const dw = Math.min(34, w * 0.28);
    const dx = x + w * R.r(0.12, 0.55);
    const door: Pt[] = [[dx, base], [dx, gy + 22], [dx + dw * 0.2, gy + 12], [dx + dw / 2, gy + 9], [dx + dw * 0.8, gy + 12], [dx + dw, gy + 22], [dx + dw, base]];
    const dp = poly(R, door, 0.6);
    ink(ctx, dp, hs.door ?? TEAL, INK, 1.6);
    ctx.save();
    ctx.clip(dp);
    ctx.strokeStyle = rgba(INK, 0.35);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(dx + dw / 2, gy + 9);
    ctx.lineTo(dx + dw / 2, base);
    ctx.stroke();
    ctx.restore();
    // shop window beside the door
    const sx = dx + dw + 10 > x + w - 30 ? x + 8 : dx + dw + 10;
    const sw = Math.min(x + w - 8 - sx, dx - 8 - sx > 20 ? dx - 8 - sx : 50);
    if (sw > 18) {
      windowAt(ctx, R, sx, gy + 16, sw, groundH - 30, hs, R.ch(0.7), false);
      if (R.ch(0.45)) {
        // striped shop awning
        const ay = gy + 10;
        const ap = poly(R, [[sx - 6, ay], [sx + sw + 6, ay], [sx + sw + 12, ay + 20], [sx - 12, ay + 20]], 0.5);
        const ac = R.pick([BRICK, TEAL, ROSE, OCHRE]);
        ink(ctx, ap, CREAM, INK, 1.4);
        ctx.save();
        ctx.clip(ap);
        ctx.fillStyle = ac;
        for (let k = sx - 14; k < sx + sw + 14; k += 12) ctx.fillRect(k, ay - 2, 6, 24);
        ctx.restore();
        // scalloped edge
        for (let k = sx - 12; k < sx + sw + 10; k += 8) {
          ctx.fillStyle = ac;
          ctx.fill(blob(R, k + 4, ay + 21, 4, 3, 0.1, 6));
        }
      }
    }
  }
}

function makeRow(R: Rnd, x0: number, x1: number, baseAt: (x: number) => number, tier: 0 | 1 | 2, wmin: number, wmax: number, hmin: number, hmax: number, cols: string[]): House[] {
  const out: House[] = [];
  let x = x0;
  const roofs: Roof[] = ['step', 'bell', 'point', 'hip', 'flat', 'point', 'hip'];
  let last: Roof = 'flat';
  let lastCol = '';
  while (x < x1) {
    const w = R.r(wmin, wmax);
    let roof = R.pick(roofs);
    if (roof === last) roof = R.pick(roofs);
    let col = R.pick(cols);
    if (col === lastCol) col = R.pick(cols);
    if (col === lastCol) col = cols[(cols.indexOf(col) + 1) % cols.length]!;
    out.push({
      x,
      base: baseAt(x + w / 2),
      w,
      h: R.r(hmin, hmax),
      col,
      roof,
      tier,
      shutters: R.ch(0.4) ? R.pick([TEAL, mixh(SEA, CREAM, 0.3), OLIVE, BRICK]) : undefined,
      door: R.pick([TEAL, BRICK, mixh(SEA, CREAM, 0.15), OCHRE, OLIVE]),
    });
    last = roof;
    lastCol = col;
    x += w + (tier === 0 ? R.r(6, 30) : tier === 1 && R.ch(0.3) ? R.r(26, 50) : R.r(-2, 4));
  }
  return out;
}

function terraceWall(ctx: Ctx, R: Rnd, x0: number, x1: number, yAt: (x: number) => number, hgt: number, haze: number) {
  const top: Pt[] = [];
  for (let x = x0; x <= x1; x += 30) top.push([x, yAt(x)]);
  const bot = top.map(([x, y]) => [x, y + hgt] as Pt).reverse();
  const p = poly(R, top.concat(bot), 0.8);
  const c = mixh(mixh(OCHRE, CREAM, 0.4), LILAC, haze + 0.2);
  ink(ctx, p, c, haze > 0.3 ? undefined : INK, 1.4);
  ctx.save();
  ctx.clip(p);
  ctx.strokeStyle = rgba(INK, 0.22);
  ctx.lineWidth = 1;
  for (let x = x0; x < x1; x += R.r(14, 22)) {
    const y = yAt(x);
    for (let yy = y + 4; yy < y + hgt; yy += 8) {
      ctx.strokeRect(x + ((yy / 8) % 2) * 8, yy, R.r(12, 18), 7);
    }
  }
  ctx.restore();
}

// ---------- lighthouse ----------
const LX = 1250;
const LBASE = 692;
function rocksPath(R: Rnd): Path2D {
  const pts: Pt[] = [[1040, WATER_Y + 4], [1080, 790], [1110, 760], [1150, 742], [1190, 712], [1230, 696], [1300, 690], [1350, 704], [1400, 722], [1450, 714], [1520, 735], [1600, 728], [1620, WATER_Y + 4]];
  return poly(R, pts, 2.5);
}

function lighthouse(ctx: Ctx, R: Rnd) {
  // rocks
  const rp = rocksPath(R);
  ink(ctx, rp, mixh('#7C6A78', LILAC, 0.1), INK, 2.2);
  ctx.save();
  ctx.clip(rp);
  // stacked boulders: lit top-left, shadowed lower-right
  const RB = rng(4411);
  for (let i = 0; i < 34; i++) {
    const x = 1060 + RB() * 560;
    const yTop = x < 1300 ? 700 + (1300 - x) * 0.42 : 700 + (x - 1300) * 0.1;
    const y = yTop + 14 + RB() * (WATER_Y - yTop);
    const s = RB.r(18, 44);
    const c = mixh(mixh('#7C6A78', R.pick([LILAC, PEACH, INK, TEAL]), RB.r(0.1, 0.3)), LILAC, 0.05);
    const bp = poly(RB, [[x - s, y + s * 0.4], [x - s * 0.8, y - s * 0.3], [x - s * 0.1, y - s * 0.6], [x + s * 0.8, y - s * 0.35], [x + s, y + s * 0.4]], 1.2);
    ink(ctx, bp, c, rgba(INK, 0.7), 1.4);
    ctx.save();
    ctx.clip(bp);
    ctx.fillStyle = rgba(PEACH, 0.3);
    ctx.fill(poly(RB, [[x + s, y], [x + s * 0.8, y - s * 0.3], [x + s * 0.1, y - s * 0.6], [x - s * 0.2, y - s * 0.4], [x + s * 0.4, y - s * 0.05]], 1));
    ctx.fillStyle = rgba(INK, 0.25);
    ctx.fillRect(x - s * 1.3, y - s, s, s * 2);
    ctx.restore();
  }
  brush(ctx, R, 1040, 690, 580, 130, 60, rgba(INK, 0.18), 12, 2, 0.9);
  ctx.fillStyle = rgba(INK, 0.25);
  ctx.fillRect(1040, 790, 600, 40);
  ctx.restore();
  // grass tufts on the rock top
  for (let i = 0; i < 18; i++) {
    const x = 1120 + R() * 470;
    const y = x < 1300 ? 698 + (1300 - x) * 0.45 : 696 + (x - 1300) * 0.12;
    ctx.fillStyle = mixh(OLIVE, PEACH, R.r(0, 0.3));
    ctx.fill(blob(R, x, y + 4, R.r(8, 16), R.r(4, 7), 0.3));
  }

  // keeper's cottage
  const kx = 1330;
  const kb = 712;
  ink(ctx, poly(R, [[kx - 6, kb - 52], [kx + 40, kb - 82], [kx + 86, kb - 52]], 0.8), BRICK, INK, 2);
  const kp = poly(R, [[kx, kb], [kx, kb - 54], [kx + 80, kb - 54], [kx + 80, kb]], 0.8);
  ink(ctx, kp, CREAM, INK, 2);
  ctx.save();
  ctx.clip(kp);
  ctx.fillStyle = rgba(INK, 0.15);
  ctx.fillRect(kx - 10, kb - 60, 26, 60);
  ctx.restore();
  windowAt(ctx, R, kx + 12, kb - 40, 16, 20, { x: kx, base: kb, w: 80, h: 54, col: CREAM, roof: 'point', tier: 1 }, true, false);
  ink(ctx, poly(R, [[kx + 46, kb], [kx + 46, kb - 34], [kx + 62, kb - 34], [kx + 62, kb]], 0.5), TEAL, INK, 1.4);
  line(ctx, R, [[kx + 66, kb - 82], [kx + 66, kb - 66]], INK, 6, 0.3);

  // tower: tapered, cream with brick bands
  const bw = 46;
  const tw = 30;
  const top = 368;
  const tp = poly(R, [[LX - bw, LBASE], [LX - tw, top], [LX + tw, top], [LX + bw, LBASE]], 1);
  ink(ctx, tp, CREAM, INK, 2.4);
  ctx.save();
  ctx.clip(tp);
  const bands = 4;
  for (let i = 0; i < bands; i++) {
    const y0 = top + 30 + i * 78;
    ctx.fillStyle = BRICK;
    ctx.fill(poly(R, [[LX - 60, y0 + 6], [LX + 60, y0 - 4], [LX + 60, y0 + 34], [LX - 60, y0 + 42]], 1));
  }
  ctx.fillStyle = rgba(INK, 0.2);
  ctx.fillRect(LX - 64, top, 50, LBASE - top);
  ctx.fillStyle = rgba(PEACH, 0.3);
  ctx.fillRect(LX + 32, top, 28, LBASE - top);
  brush(ctx, R, LX - 50, top, 100, LBASE - top, 60, rgba(INK, 0.12), 10, 1.5, 0.1);
  ctx.restore();
  // little tower windows + door
  for (const [yy, lit] of [[470, false], [560, true]] as Array<[number, boolean]>) {
    windowAt(ctx, R, LX - 6, yy, 12, 20, { x: 0, base: 0, w: 0, h: 0, col: CREAM, roof: 'flat', tier: 1 }, lit, true);
  }
  ink(ctx, poly(R, [[LX - 12, LBASE], [LX - 12, LBASE - 34], [LX, LBASE - 42], [LX + 12, LBASE - 34], [LX + 12, LBASE]], 0.6), mixh(SEA, CREAM, 0.15), INK, 1.6);
  // gallery
  ink(ctx, poly(R, [[LX - 44, top + 2], [LX + 44, top + 2], [LX + 40, top + 12], [LX - 40, top + 12]], 0.6), mixh(INK, SEA, 0.3), INK, 1.6);
  // lantern room
  const ly = top - 50;
  glow(ctx, LX, ly + 22, 330, AMBER, 0.6);
  glow(ctx, LX, ly + 22, 90, AMBER_HI, 0.55);
  const lp = poly(R, [[LX - 24, top + 2], [LX - 24, ly], [LX + 24, ly], [LX + 24, top + 2]], 0.6);
  ink(ctx, lp, vgrad(ctx, ly, top, [[0, AMBER_HI], [0.5, '#FFF4D2'], [1, AMBER]]), INK, 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const dx of [-8, 8]) {
    ctx.moveTo(LX + dx, ly);
    ctx.lineTo(LX + dx + R.r(-0.5, 0.5), top + 2);
  }
  ctx.stroke();
  // railing
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(LX - 42, top - 14);
  ctx.lineTo(LX + 42, top - 14);
  for (let dx = -40; dx <= 40; dx += 10) {
    ctx.moveTo(LX + dx, top - 14);
    ctx.lineTo(LX + dx, top + 2);
  }
  ctx.stroke();
  // cap
  ink(ctx, poly(R, [[LX - 32, ly + 2], [LX - 18, ly - 22], [LX, ly - 34], [LX + 18, ly - 22], [LX + 32, ly + 2]], 0.8), BRICK, INK, 2);
  line(ctx, R, [[LX, ly - 34], [LX, ly - 52]], INK, 2.4, 0.2);
  ctx.fillStyle = INK;
  ctx.fill(blob(R, LX, ly - 54, 4, 4, 0.1, 8));

  // soft beams (very faint wedges)
  for (const [ex, ey0, ey1, a] of [[LX - 640, ly - 70, ly + 40, 0.22], [LX + 420, ly - 30, ly + 50, 0.16]] as Array<[number, number, number, number]>) {
    const g = ctx.createLinearGradient(LX, 0, ex, 0);
    g.addColorStop(0, rgba(AMBER_HI, a));
    g.addColorStop(1, rgba(AMBER_HI, 0));
    ctx.fillStyle = g;
    ctx.fill(smooth([[LX, ly + 16], [ex, ey0], [ex, ey1], [LX, ly + 30]], true));
  }
}

// ---------- boats ----------
function boat(ctx: Ctx, R: Rnd, x: number, wy: number, len: number, hull: string, stripe: string, dir: 1 | -1, mast: boolean, cabin: boolean) {
  const hh = len * 0.22;
  const bowUp = hh * 0.45;
  const b = (px: number) => x + dir * px;
  const hullPts: Pt[] = [
    [b(-len / 2), wy - hh],
    [b(-len * 0.1), wy - hh + 2],
    [b(len * 0.3), wy - hh - bowUp * 0.3],
    [b(len / 2 + len * 0.04), wy - hh - bowUp],
    [b(len * 0.38), wy - hh * 0.25],
    [b(len * 0.25), wy],
    [b(-len * 0.4), wy],
    [b(-len * 0.48), wy - hh * 0.4],
  ];
  // reflection (broken)
  ctx.save();
  ctx.beginPath();
  for (let yy = wy + 2; yy < wy + hh * 2.2; yy += 5) ctx.rect(x - len, yy, len * 2, 3);
  ctx.clip();
  ctx.translate(R.r(-3, 3), 2 * wy);
  ctx.scale(1, -1);
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = mixh(hull, SEA, 0.3);
  ctx.fill(smooth(hullPts, true));
  if (mast) {
    ctx.strokeStyle = mixh(INK, SEA, 0.3);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - dir * len * 0.05, wy - hh);
    ctx.lineTo(x - dir * len * 0.05, wy - hh - len * 0.9);
    ctx.stroke();
  }
  ctx.restore();

  if (cabin) {
    const cx0 = b(-len * 0.32);
    const cx1 = b(-len * 0.02);
    const cp = poly(R, [[cx0, wy - hh + 2], [cx0, wy - hh - len * 0.16], [cx1, wy - hh - len * 0.16], [cx1, wy - hh + 2]], 0.5);
    ink(ctx, cp, CREAM, INK, 1.6);
    const wx = Math.min(cx0, cx1) + len * 0.05;
    windowAt(ctx, R, wx, wy - hh - len * 0.12, len * 0.07, len * 0.07, { x: 0, base: 0, w: 0, h: 0, col: CREAM, roof: 'flat', tier: 1 }, R.ch(0.6), false);
    ink(ctx, poly(R, [[cx0 - dir * 4, wy - hh - len * 0.16], [cx1 + dir * 4, wy - hh - len * 0.16], [cx1 + dir * 2, wy - hh - len * 0.19], [cx0 - dir * 2, wy - hh - len * 0.19]], 0.4), mixh(BRICK, INK, 0.1), INK, 1.2);
  }
  if (mast) {
    const mx = b(len * 0.05);
    const mh = len * 0.95;
    line(ctx, R, [[mx, wy - hh], [mx, wy - hh - mh]], mixh('#6B4A3A', INK, 0.2), Math.max(2.4, len * 0.025), 0.4);
    // stays
    line(ctx, R, [[mx, wy - hh - mh], [b(len * 0.52), wy - hh - bowUp]], rgba(INK, 0.7), 1, 0.2);
    line(ctx, R, [[mx, wy - hh - mh], [b(-len * 0.48), wy - hh]], rgba(INK, 0.7), 1, 0.2);
    // boom with furled sail
    const sy = wy - hh - mh * 0.22;
    ink(ctx, poly(R, [[mx, sy - 4], [b(-len * 0.42), sy - 2], [b(-len * 0.42), sy + 5], [mx, sy + 6]], 0.6), mixh(CREAM, ROSE, 0.2), INK, 1.2);
    // pennant
    ink(ctx, poly(R, [[mx, wy - hh - mh], [b(-len * 0.16), wy - hh - mh + 5], [mx, wy - hh - mh + 10]], 0.4), BRICK, INK, 1);
  }
  const hp = smooth(wobble(R, hullPts, 0.8, 16, true), true);
  ink(ctx, hp, hull, INK, 2);
  ctx.save();
  ctx.clip(hp);
  ctx.fillStyle = stripe;
  ctx.fillRect(x - len, wy - hh - bowUp - 2, len * 2, hh * 0.28 + bowUp * 0.6);
  ctx.fillStyle = rgba(INK, 0.25);
  ctx.fillRect(x - len, wy - hh * 0.35, len * 2, hh);
  brush(ctx, R, x - len / 2, wy - hh - bowUp, len, hh + bowUp, 16, rgba(CREAM, 0.2), 10, 1.4, 0);
  ctx.restore();
  // waterline ripple
  line(ctx, R, [[x - len * 0.55, wy + 1], [x + len * 0.55, wy + 1]], rgba(CREAM, 0.55), 2, 1);
}

function rowboat(ctx: Ctx, R: Rnd, x: number, wy: number, len: number, hull: string) {
  const hh = len * 0.18;
  const pts: Pt[] = [[x - len / 2, wy - hh], [x + len / 2, wy - hh - 3], [x + len * 0.38, wy], [x - len * 0.4, wy]];
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = mixh(hull, SEA, 0.3);
  ctx.fill(poly(R, pts.map(([px, py]) => [px + 2, 2 * wy - py] as Pt), 0.6));
  ctx.restore();
  ink(ctx, poly(R, pts, 0.6), hull, INK, 1.8);
  ink(ctx, poly(R, [[x - len / 2 + 2, wy - hh], [x + len / 2 - 2, wy - hh - 3], [x + len / 2 - 6, wy - hh + 3], [x - len / 2 + 6, wy - hh + 4]], 0.4), mixh('#6B4A3A', CREAM, 0.3), INK, 1);
  line(ctx, R, [[x - len * 0.1, wy - hh - 1], [x - len * 0.35, wy + 8]], '#6B4A3A', 2.4, 0.3);
}

// ---------- water ----------
function water(ctx: Ctx, R: Rnd) {
  const snap = document.createElement('canvas');
  snap.width = W;
  snap.height = H;
  snap.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
  ctx.fillStyle = vgrad(ctx, WATER_Y, QUAY_Y, [
    [0, mixh(LILAC, SEA, 0.35)],
    [0.5, mixh(SEA, LILAC, 0.2)],
    [1, mixh(SEA, INK, 0.25)],
  ]);
  ctx.fillRect(0, WATER_Y, W, QUAY_Y - WATER_Y + 20);
  // broken mirrored strips of the town
  let y = WATER_Y;
  while (y < QUAY_Y + 10) {
    const d = y - WATER_Y;
    const sh = 3 + d * 0.035;
    if (!(d > 30 && R.ch(0.22))) {
      const sy = WATER_Y - d * 1.05 - sh;
      const a = Math.max(0.12, 0.62 - d / 260);
      const dx = R.r(-4, 4) * (1 + d / 50);
      ctx.globalAlpha = a;
      ctx.drawImage(snap, 0, Math.max(0, sy), W, sh, dx, y, W, sh);
      ctx.globalAlpha = a * 0.35;
      ctx.drawImage(snap, 0, Math.max(0, sy - 4), W, sh + 4, dx + R.r(-10, 10), y - 1, W, sh + 4);
    }
    y += sh + (d > 20 ? R.r(1, 3) : 0.5);
  }
  ctx.globalAlpha = 1;
  snap.width = snap.height = 0;
  // cool tint
  ctx.fillStyle = rgba(SEA, 0.3);
  ctx.fillRect(0, WATER_Y, W, QUAY_Y - WATER_Y + 20);
  // extra sparkle dashes for lit windows
  for (const lw of litWindows) {
    const cy = lw.y + lw.h / 2;
    if (cy > WATER_Y || lw.y < 380) continue;
    const ry = 2 * WATER_Y - cy;
    if (ry > QUAY_Y - 4) continue;
    for (let k = 0; k < 3; k++) {
      const yy = ry + R.r(-10, 10) + k * 4;
      const xx = lw.x + lw.w / 2 + R.r(-6, 6);
      line(ctx, R, [[xx - R.r(4, 10), yy], [xx + R.r(4, 10), yy]], rgba(AMBER, 0.65), 2, 0.4);
    }
  }
  // lighthouse light path on the water
  for (let i = 0; i < 34; i++) {
    const yy = WATER_Y + 18 + i * 5.5 + R.r(-2, 2);
    const ww = 8 + i * 1.6;
    const xx = LX + Math.sin(i * 1.7) * 10 + R.r(-6, 6);
    line(ctx, R, [[xx - ww * R.r(0.3, 1), yy], [xx + ww * R.r(0.3, 1), yy]], rgba(i % 3 === 0 ? AMBER_HI : AMBER, 0.75 - i * 0.012), 2.4, 0.5);
  }
  // ripples
  for (let i = 0; i < 420; i++) {
    const yy = WATER_Y + 6 + Math.pow(R(), 0.8) * (QUAY_Y - WATER_Y);
    const xx = R() * W;
    const l = 14 + (yy - WATER_Y) * R.r(0.15, 0.5);
    line(ctx, R, [[xx, yy], [xx + l, yy + R.r(-0.5, 0.5)]], R.ch(0.55) ? rgba(mixh(LILAC, CREAM, 0.35), 0.4) : rgba(mixh(SEA, INK, 0.3), 0.4), 1.4 + (yy - WATER_Y) / 120, 0.4);
  }
}

// ---------- foreground quay ----------
function quay(ctx: Ctx, R: Rnd) {
  const top: Pt[] = [];
  for (let x = -20; x <= W + 20; x += 40) top.push([x, QUAY_Y + R.r(-2, 2)]);
  const p = poly(R, [...top, [W + 20, H + 10], [-20, H + 10]], 1);
  const stone = '#8E7C88';
  ink(ctx, p, vgrad(ctx, QUAY_Y, H, [[0, mixh(stone, PEACH, 0.25)], [1, mixh(stone, INK, 0.3)]]), INK, 2.4);
  // kerb stones
  let x = -10;
  while (x < W) {
    const w = R.r(70, 120);
    ink(ctx, poly(R, [[x, QUAY_Y], [x + w - 3, QUAY_Y], [x + w - 4, QUAY_Y + 22], [x + 1, QUAY_Y + 24]], 0.8), mixh(mixh(stone, CREAM, 0.35), PEACH, R.r(0, 0.25)), INK, 1.4);
    x += w;
  }
  // cobbles with perspective
  let y = QUAY_Y + 30;
  let row = 0;
  while (y < H + 10) {
    const s = 12 + (y - QUAY_Y) * 0.16;
    let cx = (row % 2) * s * 0.5 - s;
    while (cx < W + s) {
      const c = mixh(mixh(stone, R.pick([CREAM, LILAC, PEACH, INK]), R.r(0.05, 0.18)), INK, (y - QUAY_Y) / 1000);
      ink(ctx, blob(R, cx, y, s * 0.46, s * 0.3, 0.14, 9), c, rgba(INK, 0.3), 1.1);
      cx += s * R.r(0.95, 1.1);
    }
    y += s * 0.62;
    row++;
  }
}

function crate(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, wood: string, fruit?: string) {
  const p = poly(R, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 0.8);
  if (fruit) {
    for (let i = 0; i < 9; i++) {
      ink(ctx, blob(R, x + 10 + (i % 5) * (w - 20) / 4 + R.r(-3, 3), y - 2 - Math.floor(i / 5) * 8 + R.r(-2, 2), 9, 8, 0.12, 9), fruit, INK, 1);
    }
  }
  ink(ctx, p, wood, INK, 2);
  ctx.save();
  ctx.clip(p);
  ctx.strokeStyle = rgba(INK, 0.45);
  ctx.lineWidth = 1.4;
  for (let yy = y + h / 3; yy < y + h - 2; yy += h / 3) {
    ctx.beginPath();
    ctx.moveTo(x, yy + R.r(-1, 1));
    ctx.lineTo(x + w, yy + R.r(-1, 1));
    ctx.stroke();
  }
  ctx.fillStyle = rgba(INK, 0.18);
  ctx.fillRect(x - w * 0.8, y, w, h);
  brush(ctx, R, x, y, w, h, 18, rgba(CREAM, 0.25), 14, 1.2, 0);
  ctx.restore();
  line(ctx, R, [[x + 4, y + 4], [x + w - 4, y + h - 4]], rgba(INK, 0.5), 2, 0.6);
}

function pot(ctx: Ctx, R: Rnd, x: number, y: number, s: number, flower: string) {
  // leaves + flowers
  for (let i = 0; i < 6; i++) {
    ink(ctx, blob(R, x + R.r(-s * 0.55, s * 0.55), y - s * R.r(0.75, 1.3), s * 0.3, s * 0.22, 0.25), mixh(OLIVE, R.ch(0.5) ? INK : TEAL, 0.2), INK, 1);
  }
  for (let i = 0; i < 7; i++) {
    const fx = x + R.r(-s * 0.5, s * 0.5);
    const fy = y - s * R.r(0.9, 1.6);
    ink(ctx, blob(R, fx, fy, s * 0.14, s * 0.13, 0.25, 7), flower, rgba(INK, 0.6), 1);
    ctx.fillStyle = AMBER_HI;
    ctx.fill(blob(R, fx, fy, s * 0.04, s * 0.04, 0.2, 5));
  }
  const pp = poly(R, [[x - s * 0.45, y - s * 0.62], [x + s * 0.45, y - s * 0.62], [x + s * 0.34, y], [x - s * 0.34, y]], 0.6);
  ink(ctx, pp, mixh(BRICK, OCHRE, 0.25), INK, 1.8);
  ink(ctx, poly(R, [[x - s * 0.5, y - s * 0.66], [x + s * 0.5, y - s * 0.66], [x + s * 0.48, y - s * 0.52], [x - s * 0.48, y - s * 0.52]], 0.4), mixh(BRICK, OCHRE, 0.4), INK, 1.4);
}

function cat(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  // seen from behind, sitting, looking at the harbour
  const fur = mixh(OCHRE, BRICK, 0.35);
  const tail: Pt[] = [[x + s * 0.3, y - s * 0.05], [x + s * 0.75, y + s * 0.02], [x + s * 0.95, y - s * 0.2], [x + s * 0.85, y - s * 0.32]];
  line(ctx, R, tail, INK, s * 0.17, 0.5);
  line(ctx, R, tail, fur, s * 0.12, 0.5);
  const body = blob(R, x, y - s * 0.45, s * 0.42, s * 0.48, 0.06);
  ink(ctx, body, fur, INK, 2);
  const head = blob(R, x - s * 0.02, y - s * 1.02, s * 0.27, s * 0.24, 0.05);
  ink(ctx, poly(R, [[x - s * 0.26, y - s * 1.08], [x - s * 0.22, y - s * 1.34], [x - s * 0.06, y - s * 1.18]], 0.3), fur, INK, 1.8);
  ink(ctx, poly(R, [[x + s * 0.22, y - s * 1.08], [x + s * 0.2, y - s * 1.34], [x + s * 0.03, y - s * 1.18]], 0.3), fur, INK, 1.8);
  ink(ctx, head, fur, INK, 2);
  ctx.save();
  ctx.clip(body);
  for (let i = 0; i < 4; i++) {
    const yy = y - s * 0.75 + i * s * 0.16;
    line(ctx, R, [[x - s * 0.38, yy], [x - s * 0.12, yy + s * 0.05]], rgba(mixh(BRICK, INK, 0.4), 0.7), s * 0.06, 0.5);
    line(ctx, R, [[x + s * 0.38, yy], [x + s * 0.12, yy + s * 0.05]], rgba(mixh(BRICK, INK, 0.4), 0.7), s * 0.06, 0.5);
  }
  ctx.fillStyle = rgba(AMBER_HI, 0.35);
  ctx.fill(blob(R, x - s * 0.3, y - s * 0.55, s * 0.12, s * 0.3, 0.1));
  ctx.restore();
}

function lanternPost(ctx: Ctx, R: Rnd, x: number, base: number, top: number) {
  const post = mixh(INK, SEA, 0.25);
  ink(ctx, poly(R, [[x - 14, base], [x - 9, base - 30], [x + 9, base - 30], [x + 14, base]], 0.6), post, INK, 1.6);
  ink(ctx, poly(R, [[x - 4, base - 30], [x - 3, top + 40], [x + 3, top + 40], [x + 4, base - 30]], 0.4), post, INK, 1.4);
  // scroll arm
  line(ctx, R, [[x, top + 60], [x + 14, top + 52], [x + 10, top + 42]], post, 3, 0.3);
  // lantern head
  glow(ctx, x, top + 18, 90, AMBER, 0.35);
  const lp = poly(R, [[x - 14, top + 38], [x - 18, top + 6], [x + 18, top + 6], [x + 14, top + 38]], 0.5);
  ink(ctx, lp, vgrad(ctx, top, top + 40, [[0, AMBER_HI], [1, AMBER]]), INK, 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, top + 6);
  ctx.lineTo(x, top + 38);
  ctx.stroke();
  ink(ctx, poly(R, [[x - 24, top + 8], [x, top - 14], [x + 24, top + 8]], 0.5), post, INK, 1.8);
  ink(ctx, poly(R, [[x - 12, top + 38], [x + 12, top + 38], [x + 8, top + 46], [x - 8, top + 46]], 0.4), post, INK, 1.4);
  ctx.fillStyle = INK;
  ctx.fill(blob(R, x, top - 18, 4, 4, 0.1, 7));
}

function bollard(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  const c = mixh(INK, SEA, 0.35);
  ink(ctx, blob(R, x, y, s * 0.5, s * 0.14, 0.05), mixh(c, INK, 0.2), INK, 1.6);
  ink(ctx, poly(R, [[x - s * 0.32, y], [x - s * 0.22, y - s * 0.45], [x - s * 0.3, y - s * 0.7], [x + s * 0.3, y - s * 0.7], [x + s * 0.22, y - s * 0.45], [x + s * 0.32, y]], 0.6), c, INK, 1.8);
  const cap = poly(R, [[x - s * 0.42, y - s * 0.68], [x - s * 0.38, y - s * 0.92], [x - s * 0.1, y - s * 1.02], [x + s * 0.1, y - s * 1.02], [x + s * 0.38, y - s * 0.92], [x + s * 0.42, y - s * 0.68]], 0.6);
  ink(ctx, cap, mixh(c, CREAM, 0.12), INK, 1.8);
  ctx.fillStyle = rgba(PEACH, 0.35);
  ctx.fillRect(x + s * 0.16, y - s * 0.68, s * 0.1, s * 0.62);
}

function rope(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  const c = mixh(OCHRE, CREAM, 0.3);
  ink(ctx, blob(R, x, y, s * 0.95, s * 0.36, 0.04, 18), c, INK, 1.8);
  ctx.save();
  ctx.strokeStyle = rgba(INK, 0.55);
  ctx.lineWidth = 1.4;
  for (let i = 1; i < 5; i++) {
    const k = 1 - i * 0.19;
    ctx.stroke(blob(R, x + i * 1.5, y - i * 1.2, s * 0.95 * k, s * 0.36 * k, 0.04, 16));
  }
  // twist ticks
  for (let a = 0; a < TAU; a += 0.35) {
    const px = x + Math.cos(a) * s * 0.85;
    const py = y + Math.sin(a) * s * 0.32;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + 3, py + 3);
    ctx.stroke();
  }
  ctx.restore();
}

function fishBasket(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  // fish poking out
  const fishCols = [mixh(SEA, CREAM, 0.5), mixh(TEAL, CREAM, 0.4), mixh(LILAC, CREAM, 0.4)];
  for (let i = 0; i < 6; i++) {
    const fx = x - s * 0.6 + i * s * 0.24 + R.r(-4, 4);
    const fy = y - s * 0.72 - R.r(0, 10);
    const a = R.r(-0.9, -0.3) * (i % 2 ? -1 : 1);
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(a);
    const fp = poly(R, [[-s * 0.06, 0], [-s * 0.08, -s * 0.28], [0, -s * 0.36], [s * 0.08, -s * 0.28], [s * 0.06, 0]], 0.4);
    ink(ctx, fp, R.pick(fishCols), INK, 1.2);
    ink(ctx, poly(R, [[0, -s * 0.34], [-s * 0.07, -s * 0.46], [s * 0.07, -s * 0.46]], 0.3), R.pick(fishCols), INK, 1.2);
    ctx.fillStyle = INK;
    ctx.fillRect(-1.5, -s * 0.08, 3, 3);
    ctx.restore();
  }
  const p = poly(R, [[x - s * 0.8, y - s * 0.75], [x + s * 0.8, y - s * 0.75], [x + s * 0.62, y], [x - s * 0.62, y]], 1);
  ink(ctx, p, mixh(OCHRE, '#8A5A3C', 0.35), INK, 2);
  ctx.save();
  ctx.clip(p);
  ctx.strokeStyle = rgba(INK, 0.4);
  ctx.lineWidth = 1.3;
  for (let yy = y - s * 0.7; yy < y; yy += 7) {
    for (let xx = x - s; xx < x + s; xx += 12) {
      ctx.beginPath();
      ctx.moveTo(xx + ((yy / 7) % 2) * 6, yy);
      ctx.lineTo(xx + ((yy / 7) % 2) * 6 + 8, yy + 4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = rgba(INK, 0.2);
  ctx.fillRect(x - s * 1.35, y - s, s, s);
  ctx.restore();
  ink(ctx, poly(R, [[x - s * 0.86, y - s * 0.82], [x + s * 0.86, y - s * 0.82], [x + s * 0.84, y - s * 0.7], [x - s * 0.84, y - s * 0.7]], 0.5), mixh(OCHRE, CREAM, 0.2), INK, 1.4);
}

function buoy(ctx: Ctx, R: Rnd, x: number, wy: number, s: number) {
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = BRICK;
  ctx.fill(poly(R, [[x - s * 0.4, wy + 2], [x + s * 0.4, wy + 2], [x + s * 0.2, wy + s * 1.1], [x - s * 0.2, wy + s * 1.1]], 0.5));
  ctx.restore();
  const p = poly(R, [[x - s * 0.45, wy], [x - s * 0.3, wy - s * 0.9], [x, wy - s * 1.1], [x + s * 0.3, wy - s * 0.9], [x + s * 0.45, wy]], 0.6);
  ink(ctx, p, BRICK, INK, 1.8);
  ctx.save();
  ctx.clip(p);
  ctx.fillStyle = CREAM;
  ctx.fillRect(x - s, wy - s * 0.62, s * 2, s * 0.26);
  ctx.restore();
  line(ctx, R, [[x, wy - s * 1.1], [x, wy - s * 1.6]], INK, 2, 0.2);
  line(ctx, R, [[x - s * 0.7, wy + 1], [x + s * 0.7, wy + 1]], rgba(CREAM, 0.6), 2, 0.5);
}

function anchor(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  const c = mixh(INK, SEA, 0.3);
  line(ctx, R, [[x, y - s], [x + s * 0.06, y]], c, s * 0.08, 0.5);
  line(ctx, R, [[x - s * 0.35, y - s * 0.12], [x - s * 0.2, y + s * 0.02], [x + s * 0.03, y + s * 0.06], [x + s * 0.26, y + s * 0.0], [x + s * 0.4, y - s * 0.16]], c, s * 0.08, 0.5);
  line(ctx, R, [[x - s * 0.25, y - s * 0.75], [x + s * 0.27, y - s * 0.73]], c, s * 0.07, 0.4);
  ctx.strokeStyle = c;
  ctx.lineWidth = s * 0.05;
  ctx.stroke(blob(R, x - s * 0.01, y - s * 1.08, s * 0.1, s * 0.1, 0.1, 8));
}

function standingGull(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  line(ctx, R, [[x - s * 0.08, y - s * 0.3], [x - s * 0.1, y]], OCHRE, 2.4, 0.2);
  line(ctx, R, [[x + s * 0.08, y - s * 0.3], [x + s * 0.1, y]], OCHRE, 2.4, 0.2);
  ink(ctx, smooth(wobble(R, [[x - s * 0.45, y - s * 0.55], [x - s * 0.2, y - s * 0.72], [x + s * 0.3, y - s * 0.6], [x + s * 0.4, y - s * 0.35], [x + s * 0.05, y - s * 0.25], [x - s * 0.7, y - s * 0.45]], 0.5, 10, true), true), CREAM, INK, 1.8);
  ink(ctx, poly(R, [[x - s * 0.35, y - s * 0.6], [x + s * 0.2, y - s * 0.62], [x + s * 0.05, y - s * 0.42], [x - s * 0.72, y - s * 0.46]], 0.5), mixh(LILAC, SEA, 0.3), INK, 1.4);
  ink(ctx, blob(R, x + s * 0.3, y - s * 0.78, s * 0.16, s * 0.14, 0.05, 10), CREAM, INK, 1.8);
  ink(ctx, poly(R, [[x + s * 0.42, y - s * 0.8], [x + s * 0.62, y - s * 0.76], [x + s * 0.42, y - s * 0.72]], 0.2), OCHRE, INK, 1);
  ctx.fillStyle = INK;
  ctx.fillRect(x + s * 0.33, y - s * 0.83, 2.5, 2.5);
}

function net(ctx: Ctx, R: Rnd, x0: number, y0: number, x1: number, y1: number) {
  const pts: Pt[] = [[x0 - 10, y0 - 6], [x0 + (x1 - x0) * 0.4, y0 - 14], [x1 + 6, y0 + 8], [x1 + 14, y1], [x1 - 20, y1 + 18], [x0 + (x1 - x0) * 0.55, y0 + 40], [x0 + 10, y0 + 66], [x0 - 14, y0 + 40]];
  const p = smooth(wobble(R, pts, 2, 20, true), true);
  ctx.save();
  ctx.fillStyle = rgba(mixh(TEAL, SEA, 0.3), 0.5);
  ctx.fill(p);
  ctx.clip(p);
  ctx.strokeStyle = rgba(mixh(TEAL, CREAM, 0.5), 0.8);
  ctx.lineWidth = 1.1;
  for (let k = -200; k < 400; k += 10) {
    ctx.beginPath();
    ctx.moveTo(x0 + k, y0 - 20);
    ctx.lineTo(x0 + k + 120, y1 + 30);
    ctx.moveTo(x0 + k + 120, y0 - 20);
    ctx.lineTo(x0 + k, y1 + 30);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = rgba(INK, 0.6);
  ctx.lineWidth = 1.4;
  ctx.stroke(p);
  // cork floats
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    ink(ctx, blob(R, x0 + (x1 - x0) * t, y0 - 8 + Math.sin(t * 3) * 8, 7, 5, 0.1, 8), OCHRE, INK, 1.2);
  }
}

function barrel(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  const p = poly(R, [[x - s * 0.42, y], [x - s * 0.5, y - s * 0.6], [x - s * 0.42, y - s * 1.2], [x + s * 0.42, y - s * 1.2], [x + s * 0.5, y - s * 0.6], [x + s * 0.42, y]], 0.8);
  ink(ctx, p, mixh('#8A5A3C', OCHRE, 0.2), INK, 2);
  ctx.save();
  ctx.clip(p);
  for (const yy of [0.2, 0.95]) {
    ctx.fillStyle = mixh(INK, SEA, 0.3);
    ctx.fillRect(x - s, y - s * yy - 4, s * 2, 6);
  }
  ctx.fillStyle = rgba(INK, 0.2);
  ctx.fillRect(x - s * 1.2, y - s * 1.3, s, s * 1.4);
  ctx.restore();
  ink(ctx, blob(R, x, y - s * 1.2, s * 0.42, s * 0.1, 0.05), mixh('#8A5A3C', CREAM, 0.3), INK, 1.6);
}

// ---------- laundry line ----------
function laundry(ctx: Ctx, R: Rnd, x0: number, y0: number, x1: number, y1: number) {
  const sag = 22;
  const at = (t: number): Pt => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag];
  const pts: Pt[] = [];
  for (let t = 0; t <= 1.001; t += 0.1) pts.push(at(t));
  line(ctx, R, pts, INK, 1.4, 0.3);
  const items: Array<[number, string, number, number]> = [[0.12, CREAM, 22, 30], [0.34, ROSE, 16, 22], [0.56, TEAL, 24, 30], [0.8, OCHRE, 14, 18]];
  for (const [t, c, w, h] of items) {
    const [px, py] = at(t);
    const p = poly(R, [[px - w / 2, py], [px + w / 2, py + 1], [px + w / 2 + R.r(-2, 2), py + h], [px - w / 2 + R.r(-2, 2), py + h + R.r(-2, 2)]], 0.6);
    ink(ctx, p, c, INK, 1.2);
    ctx.fillStyle = INK;
    ctx.fillRect(px - w / 2 + 1, py - 2, 2, 4);
    ctx.fillRect(px + w / 2 - 3, py - 2, 2, 4);
  }
}

// ---------- main ----------
export function draw(ctx: CanvasRenderingContext2D): void {
  litWindows.length = 0;
  const R = rng(20240611);
  sky(ctx, R);
  farSea(ctx, R);
  // gulls in the sky
  const G = rng(31);
  const gulls: Array<[number, number, number]> = [[620, 190, 14], [690, 230, 10], [1460, 150, 16], [1060, 120, 9], [1520, 230, 11], [880, 330, 8]];
  for (const [gx, gy, gs] of gulls) gull(ctx, G, gx, gy, gs, mixh(INK, LILAC, 0.2));

  hill(ctx, R);
  {
  const R = rng(5150);

  // back row (highest on the hill)
  const backBase = (x: number) => hillTop(x) + 70;
  const backRow = makeRow(R, -10, 860, backBase, 0, 46, 70, 70, 110, [OCHRE, ROSE, TEAL, CREAM, BRICK]);
  // trees behind back row
  for (let i = 0; i < 16; i++) {
    const x = R() * 900;
    tree(ctx, R, x, hillTop(x) + R.r(30, 60), R.r(26, 40), R.ch(0.4) ? 0 : 1, 0.45);
  }
  // a little church tower in the back row
  const chx = 360;
  const chb = backBase(chx) + 6;
  for (const hs of backRow) if (!(hs.x < chx + 40 && hs.x + hs.w > chx - 10)) house(ctx, R, hs);
  ink(ctx, poly(R, [[chx, chb], [chx, chb - 150], [chx + 34, chb - 150], [chx + 34, chb]], 0.6), mixh(CREAM, LILAC, 0.4));
  ink(ctx, poly(R, [[chx - 4, chb - 150], [chx + 17, chb - 230], [chx + 38, chb - 150]], 0.6), mixh(TEAL, LILAC, 0.4));
  ctx.fillStyle = mixh(AMBER, LILAC, 0.2);
  ctx.fill(blob(R, chx + 17, chb - 125, 7, 7, 0.1, 8));
  ctx.fillStyle = mixh(SEA, LILAC, 0.4);
  ctx.fillRect(chx + 13, chb - 100, 8, 20);
  line(ctx, R, [[chx + 17, chb - 230], [chx + 17, chb - 250]], mixh(INK, LILAC, 0.4), 2, 0.2);
  terraceWall(ctx, R, -20, 900, (x) => backBase(x), 26, 0.3);

  // middle row
  const midBase = (x: number) => Math.min(hillTop(x) + 200, 700);
  for (let i = 0; i < 12; i++) {
    const x = R() * 980;
    tree(ctx, R, x, midBase(x) - R.r(70, 120), R.r(30, 46), R.ch(0.5) ? 0 : 1, 0.2);
  }
  const midRow = makeRow(R, -20, 960, midBase, 1, 66, 96, 120, 180, [ROSE, OCHRE, TEAL, CREAM, BRICK, mixh(ROSE, LILAC, 0.3)]);
  for (const hs of midRow) house(ctx, R, hs);
  const lastMid = midRow[midRow.length - 1]!;
  terraceWall(ctx, R, -20, Math.min(lastMid.x + lastMid.w, 960), (x) => midBase(x), 24, 0.05);

  // waterfront row on the quay wall
  const frontRow = makeRow(R, -30, 1000, () => WATER_Y - 22, 2, 92, 140, 190, 270, [OCHRE, ROSE, TEAL, CREAM, BRICK, mixh(OCHRE, ROSE, 0.4)]);
  // leave an alley gap with the laundry line
  const gapAt = 2;
  for (let i = gapAt + 1; i < frontRow.length; i++) frontRow[i]!.x += 46;
  const fr = frontRow.filter((h) => h.x + h.w < 1030);
  for (const h of fr) h.h *= 1.08 - h.x / 2600;
  // alley: dark passage with steps
  const ga = fr[gapAt]!;
  const alX = ga.x + ga.w;
  ink(ctx, poly(R, [[alX, WATER_Y - 22], [alX, WATER_Y - 200], [alX + 46, WATER_Y - 200], [alX + 46, WATER_Y - 22]], 0.5), mixh(INK, LILAC, 0.25));
  for (let k = 0; k < 6; k++) {
    ctx.fillStyle = mixh(mixh(OCHRE, CREAM, 0.4), INK, 0.3 + k * 0.08);
    ctx.fillRect(alX + 2, WATER_Y - 22 - k * 12 - 10, 42, 6);
  }
  for (const hs of fr) house(ctx, R, hs);
  const nb = fr[gapAt + 1]!;
  laundry(ctx, R, alX - 4, nb.base - nb.h + 70, alX + 50, nb.base - nb.h + 66);
  // a cat on a windowsill: small dark silhouette on a sill of the 2nd front house
  const sh = fr[1]!;
  const scx = sh.x + sh.w * 0.25;
  const scy = sh.base - 78 - 6;
  ctx.fillStyle = INK;
  ctx.fill(blob(R, scx, scy - 9, 8, 10, 0.08));
  ctx.fill(blob(R, scx, scy - 22, 6, 5.5, 0.08));
  ctx.fill(poly(R, [[scx - 6, scy - 24], [scx - 5, scy - 32], [scx - 1, scy - 26]], 0.2));
  ctx.fill(poly(R, [[scx + 6, scy - 24], [scx + 5, scy - 32], [scx + 1, scy - 26]], 0.2));
  line(ctx, R, [[scx + 6, scy - 2], [scx + 14, scy + 10], [scx + 12, scy + 20]], INK, 3, 0.3);

  // harbour quay wall under the front row
  const qw = poly(R, [[-20, WATER_Y - 24], [1070, WATER_Y - 24], [1080, WATER_Y + 4], [-20, WATER_Y + 4]], 0.8);
  ink(ctx, qw, mixh(mixh(OCHRE, CREAM, 0.35), LILAC, 0.2), INK, 2);
  ctx.save();
  ctx.clip(qw);
  ctx.strokeStyle = rgba(INK, 0.3);
  ctx.lineWidth = 1.2;
  for (let x = -20; x < 1080; x += R.r(26, 40)) {
    ctx.beginPath();
    ctx.moveTo(x, WATER_Y - 24);
    ctx.lineTo(x + R.r(-1, 1), WATER_Y + 4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-20, WATER_Y - 10);
  ctx.lineTo(1080, WATER_Y - 10);
  ctx.stroke();
  ctx.fillStyle = rgba(TEAL, 0.4);
  ctx.fillRect(-20, WATER_Y - 2, 1100, 8);
  ctx.restore();
  // mooring posts along the quay
  for (const px of [140, 420, 700, 960]) {
    ink(ctx, poly(R, [[px - 5, WATER_Y + 10], [px - 5, WATER_Y - 40], [px + 5, WATER_Y - 40], [px + 5, WATER_Y + 10]], 0.4), mixh('#6B4A3A', INK, 0.2), INK, 1.4);
  }

  }
  lighthouse(ctx, R);
  gull(ctx, G, 1190, 300, 13, INK);
  gull(ctx, G, 1330, 260, 11, INK);

  water(ctx, R);

  // boats: far (near quay) to near
  boat(ctx, R, 250, 862, 120, BRICK, CREAM, 1, true, false);
  boat(ctx, R, 590, 858, 104, TEAL, OCHRE, -1, false, true);
  rowboat(ctx, R, 820, 850, 70, OCHRE);
  boat(ctx, R, 960, 900, 150, mixh(SEA, CREAM, 0.15), ROSE, -1, true, true);
  boat(ctx, R, 430, 940, 200, OCHRE, TEAL, 1, true, false);
  rowboat(ctx, R, 1545, 880, 80, ROSE);
  buoy(ctx, R, 1130, 960, 26);
  buoy(ctx, R, 760, 900, 18);
  boat(ctx, R, 1420, 985, 170, TEAL, CREAM, -1, true, false);
  boat(ctx, R, 140, 1000, 190, CREAM, BRICK, 1, false, true);

  quay(ctx, R);
  // warm pool of lamplight on the cobbles (flat gouache wash, not a glow)
  ctx.fillStyle = rgba(AMBER, 0.26);
  ctx.fill(blob(R, 600, 1150, 250, 66, 0.12));
  ctx.fillStyle = rgba(AMBER_HI, 0.2);
  ctx.fill(blob(R, 592, 1152, 140, 36, 0.12));
  // cast shadows (light from the right / the lamp)
  const shadowAt = (x: number, y: number, rx: number) => {
    ctx.fillStyle = rgba(INK, 0.32);
    ctx.fill(blob(R, x - rx * 0.15, y, rx, rx * 0.2, 0.12));
  };
  shadowAt(70, 1140, 52);
  shadowAt(205, 1152, 120);
  shadowAt(330, 1210, 70);
  shadowAt(470, 1092, 38);
  shadowAt(420, 1172, 56);
  shadowAt(680, 1140, 40);
  shadowAt(735, 1172, 34);
  shadowAt(890, 1070, 40);
  shadowAt(1010, 1120, 30);
  shadowAt(1150, 1150, 70);
  shadowAt(1390, 1150, 110);
  shadowAt(1530, 1180, 44);
  // foreground props
  barrel(ctx, R, 70, 1140, 80);
  crate(ctx, R, 120, 1085, 120, 70, mixh(OCHRE, '#8A5A3C', 0.5), mixh(OCHRE, AMBER, 0.6));
  crate(ctx, R, 150, 1150, 130, 70, mixh(OCHRE, '#8A5A3C', 0.35), undefined);
  net(ctx, R, 120, 1100, 280, 1150);
  crate(ctx, R, 270, 1130, 110, 80, mixh(TEAL, CREAM, 0.15), BRICK);
  line(ctx, R, [[470, 1062], [400, 1040], [300, 1008], [250, 985]], mixh(OCHRE, CREAM, 0.3), 3, 0.6);
  bollard(ctx, R, 470, 1092, 50);
  rope(ctx, R, 420, 1170, 50);
  lanternPost(ctx, R, 580, 1160, 800);
  pot(ctx, R, 680, 1140, 58, BRICK);
  pot(ctx, R, 735, 1172, 46, ROSE);
  cat(ctx, R, 890, 1070, 62);
  pot(ctx, R, 1010, 1120, 44, CREAM);
  anchor(ctx, R, 1062, 1176, 70);
  fishBasket(ctx, R, 1160, 1150, 80);
  // a small fish dropped on the cobbles: the gull has seen it
  ctx.save();
  ctx.translate(1318, 1024);
  ctx.rotate(0.08);
  ink(ctx, poly(R, [[-16, 0], [-4, -6], [10, -3], [16, -7], [16, 7], [10, 3], [-4, 6]], 0.4), mixh(SEA, CREAM, 0.5), INK, 1.4);
  ctx.fillStyle = INK;
  ctx.fillRect(-11, -2, 2.5, 2.5);
  ctx.restore();
  standingGull(ctx, R, 1262, 1030, 44);
  // fishing rod leaning on the crates, line out over the water
  line(ctx, R, [[318, 1100], [296, 1030], [276, 975], [266, 950]], mixh('#6B4A3A', OCHRE, 0.2), 3.2, 0.3);
  line(ctx, R, [[266, 950], [268, 975], [272, 1000]], rgba(CREAM, 0.7), 1, 0.3);
  ink(ctx, blob(R, 312, 1060, 7, 9, 0.1, 8), mixh(INK, SEA, 0.3), INK, 1.2);
  // fallen petals near the pots
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = R.pick([ROSE, BRICK, CREAM]);
    ctx.fill(blob(R, 640 + R() * 160, 1150 + R() * 40, 2.6, 1.8, 0.2, 6));
  }
  // blue bench with a pot on it
  const bx = 1290;
  const by = 1130;
  ink(ctx, poly(R, [[bx, by - 40], [bx + 200, by - 44], [bx + 200, by - 30], [bx, by - 26]], 0.6), mixh(SEA, CREAM, 0.2), INK, 1.8);
  ink(ctx, poly(R, [[bx + 4, by - 90], [bx + 196, by - 94], [bx + 196, by - 74], [bx + 4, by - 70]], 0.6), mixh(SEA, CREAM, 0.2), INK, 1.8);
  for (const lx of [bx + 14, bx + 180]) {
    line(ctx, R, [[lx, by - 30], [lx, by + 20]], INK, 6, 0.3);
    line(ctx, R, [[lx, by - 92], [lx, by - 40]], INK, 5, 0.3);
  }
  pot(ctx, R, bx + 60, by - 44, 40, ROSE);
  pot(ctx, R, 1530, 1180, 66, OCHRE);

  edgeShade(ctx, 'rgba(30,22,60,0.22)');
  paper(ctx, 2024, 0.09);
}

