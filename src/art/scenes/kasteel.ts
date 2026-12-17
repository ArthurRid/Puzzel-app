// Kasteel bij maanlicht: a fairytale castle on a hill above a village and a river, at blue hour.
import { W, H, TAU, rng, wobble, smooth, poly, blob, ink, brush, glow, vgrad, paper, edgeShade, type Pt, type Rnd, type Ctx } from '../kit';

export const meta = { id: 'kasteel', title: 'Kasteel bij maanlicht', order: 1 };

// ---- palette (8 hues + one warm light) ----
const SKY_TOP = '#27306e';
const SKY_BLUE = '#34418c';
const LILAC = '#8b77c0';
const ROSE = '#e18ea5';
const PEACH = '#f6b98d';
const MOON = '#f8eed3';
const TEAL = '#2b6466';
const TEAL_DK = '#1b3d4c';
const TEAL_LT = '#4f8f80';
const STONE = '#a994c4';
const STONE_SH = '#5f5089';
const RASP = '#b8475f';
const RASP_SH = '#7c2f55';
const PLUM = '#5b3670';
const WARM = '#F2B85B';
const WARM_HI = '#ffe3a3';
const INKC = '#1c1636';
const FOX = '#e0793a';

const WALLS: Array<[string, string]> = [
  ['#d2aeb6', '#8c7398'],
  ['#b4a4d2', '#716799'],
  ['#d39a8e', '#8d6079'],
  ['#9fb2c8', '#62729a'],
  ['#dcc6b2', '#978298'],
];
const ROOFS: Array<[string, string]> = [
  [RASP, RASP_SH],
  [PLUM, '#3b2352'],
  ['#3d4f8a', '#28305f'],
  ['#c96a4a', '#8a4250'],
];

// ---- geometry ----
// river centre line and width: it winds out of the valley and widens towards us
const RIVER_C: Array<[number, number, number]> = [
  [636, 700, 10], [660, 668, 24], [690, 612, 40], [720, 580, 58], [750, 590, 86], [790, 610, 140],
  [840, 600, 250], [882, 592, 360], [930, 575, 470], [1000, 560, 620], [1080, 555, 760], [1200, 545, 940],
];
const RIVER_L: Pt[] = RIVER_C.map(([y, c, w]) => [c - w / 2, y] as Pt);
const RIVER_R: Pt[] = RIVER_C.map(([y, c, w]) => [c + w / 2, y] as Pt);
const VILLAGE_TOP: Pt[] = [[-60, 548], [0, 545], [120, 532], [260, 556], [400, 596], [520, 626], [650, 648]];
const HILL_TOP: Pt[] = [[600, 660], [700, 630], [790, 590], [870, 540], [950, 492], [1050, 472], [1300, 470], [1420, 500], [1520, 538], [1600, 552], [1660, 556]];
const WATER_Y = 882; // water line at the bridge

/** Linear interpolation along a polyline: given v on axis `ax`, return the other coordinate. */
function along(pts: Pt[], v: number, ax: 0 | 1): number {
  const o = ax === 0 ? 1 : 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    if ((v >= a[ax] && v <= b[ax]) || (v <= a[ax] && v >= b[ax])) {
      const t = (v - a[ax]) / (b[ax] - a[ax] || 1);
      return a[o] + (b[o] - a[o]) * t;
    }
  }
  return v < pts[0]![ax] ? pts[0]![o] : pts[pts.length - 1]![o];
}
const leftBank = (y: number) => along(RIVER_L, y, 1);
const rightBank = (y: number) => along(RIVER_R, y, 1);
const villageTop = (x: number) => along(VILLAGE_TOP, x, 0);
const hillTop = (x: number) => along(HILL_TOP, x, 0);

function riverPath(): Path2D {
  const pts: Pt[] = [...RIVER_L, [500, 1260], ...[...RIVER_R].reverse()];
  const p = new Path2D();
  p.moveTo(pts[0]![0], pts[0]![1]);
  for (const q of pts) p.lineTo(q[0], q[1]);
  p.closePath();
  return p;
}

/** Filled land mass: top contour then down to the bottom of the canvas. */
function land(R: Rnd, top: Pt[], amp = 2): Path2D {
  const w = wobble(R, top, amp, 26, false);
  const p = new Path2D();
  p.moveTo(w[0]![0], w[0]![1]);
  const sm = smooth(w, false);
  p.addPath(sm);
  p.lineTo(top[top.length - 1]![0], H + 40);
  p.lineTo(top[0]![0], H + 40);
  p.closePath();
  return p;
}

const FIELD_COLS = ['#3a7470', '#2f5f66', '#467a6c', '#35577a', '#3e6a5e', '#4b6f7e'];
/** Patchwork of fields and hedgerows: rows of skewed quads, clipped by the caller. */
function fields(ctx: Ctx, R: Rnd, x0: number, x1: number, rowsY: number[], peakX: number) {
  const arc = (x: number, r: number) => Math.pow((x - peakX) / 600, 2) * (30 + r * 14);
  for (let r = 0; r < rowsY.length - 1; r++) {
    const ya = rowsY[r]!, yb = rowsY[r + 1]!;
    let x = x0 + R.r(-60, 0);
    while (x < x1) {
      const w = R.r(140, 260) * (0.7 + r * 0.15);
      const sk = (x - peakX) * 0.06;
      const q: Pt[] = [
        [x + R.r(-6, 6), ya + arc(x, r) + R.r(-5, 5)],
        [x + w + R.r(-6, 6), ya + arc(x + w, r) + R.r(-5, 5)],
        [x + w + sk + R.r(-6, 6), yb + arc(x + w, r + 1) + R.r(-5, 5)],
        [x + sk + R.r(-6, 6), yb + arc(x, r + 1) + R.r(-5, 5)],
      ];
      const p = poly(R, q, 1.5);
      ctx.fillStyle = R.pick(FIELD_COLS);
      ctx.globalAlpha = 0.6;
      ctx.fill(p);
      ctx.globalAlpha = 1;
      if (R.ch(0.45)) {
        // crop rows following the contour
        ctx.save();
        ctx.clip(p);
        ctx.strokeStyle = R.ch(0.5) ? 'rgba(20,45,55,0.2)' : 'rgba(150,200,175,0.12)';
        ctx.lineWidth = 1.6;
        for (let t = 0.1; t < 1; t += 0.12) {
          ctx.beginPath();
          ctx.moveTo(q[0]![0] + (q[3]![0] - q[0]![0]) * t, q[0]![1] + (q[3]![1] - q[0]![1]) * t);
          ctx.lineTo(q[1]![0] + (q[2]![0] - q[1]![0]) * t, q[1]![1] + (q[2]![1] - q[1]![1]) * t);
          ctx.stroke();
        }
        ctx.restore();
      }
      // hedgerow along the top edge, gaps here and there
      for (let k = 0; k < w; k += R.r(8, 13)) {
        if (R.ch(0.12)) k += 20;
        const hx = q[0]![0] + (q[1]![0] - q[0]![0]) * (k / w), hy = q[0]![1] + (q[1]![1] - q[0]![1]) * (k / w);
        ctx.fillStyle = R.ch(0.7) ? TEAL_DK : '#24465a';
        ctx.fill(blob(R, hx, hy - 2, R.r(4, 7) * (0.7 + r * 0.15), R.r(3, 5) * (0.7 + r * 0.15), 0.2, 7));
      }
      x += w;
    }
  }
}

type Pt3 = [number, number, number];

interface Light { x: number; y: number; base: number; r: number }

// ---- small parts ----
function windowShape(R: Rnd, x: number, y: number, w: number, h: number, arch: boolean): Path2D {
  const j = () => R.r(-0.5, 0.5);
  const p = new Path2D();
  if (arch) {
    p.moveTo(x + j(), y + h);
    p.lineTo(x + j(), y + w * 0.5);
    p.quadraticCurveTo(x + j(), y - w * 0.08, x + w / 2, y - w * 0.12);
    p.quadraticCurveTo(x + w + j(), y - w * 0.08, x + w + j(), y + w * 0.5);
    p.lineTo(x + w + j(), y + h);
  } else {
    p.moveTo(x + j(), y + j());
    p.lineTo(x + w + j(), y + j());
    p.lineTo(x + w + j(), y + h + j());
    p.lineTo(x + j(), y + h + j());
  }
  p.closePath();
  return p;
}

function win(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, lit: boolean, arch = false, lw = 1.2) {
  const p = windowShape(R, x, y, w, h, arch);
  if (lit) {
    glow(ctx, x + w / 2, y + h / 2, Math.max(w, h) * 1.5, WARM, 0.32);
    ink(ctx, p, WARM, INKC, lw, [0.7, -0.4]);
    ctx.save();
    ctx.clip(p);
    ctx.fillStyle = WARM_HI;
    ctx.fillRect(x + w * 0.18, y + h * 0.35, w * 0.4, h * 0.5);
    ctx.restore();
    if (w > 7) {
      ctx.save();
      ctx.strokeStyle = INKC;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = Math.max(0.8, w * 0.09);
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y + (arch ? 0 : 1));
      ctx.lineTo(x + w / 2 + R.r(-0.4, 0.4), y + h);
      ctx.moveTo(x, y + h * 0.5);
      ctx.lineTo(x + w, y + h * 0.5 + R.r(-0.4, 0.4));
      ctx.stroke();
      ctx.restore();
    }
  } else {
    ink(ctx, p, '#2c2753', INKC, lw, [0.7, -0.4]);
  }
}

function lantern(ctx: Ctx, R: Rnd, x: number, by: number, s: number, lights: Light[] | null) {
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(x, by);
  ctx.lineTo(x + R.r(-0.6, 0.6), by - 22 * s);
  ctx.stroke();
  ctx.restore();
  glow(ctx, x, by - 25 * s, 26 * s, WARM, 0.45);
  ink(ctx, blob(R, x, by - 25 * s, 3.6 * s, 4.4 * s, 0.1, 8), WARM_HI, INKC, 1 * s, [0.4, -0.3]);
  if (lights) lights.push({ x, y: by - 25 * s, base: by, r: 4 * s });
}

function smoke(ctx: Ctx, R: Rnd, x: number, y: number, s: number) {
  ctx.save();
  ctx.strokeStyle = '#b9a8d6';
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 3 * s;
  ctx.lineCap = 'round';
  const p = new Path2D();
  p.moveTo(x, y);
  let cx = x, cy = y;
  for (let i = 0; i < 4; i++) {
    const nx = cx + R.r(6, 12) * s * (i % 2 ? 1 : 0.4);
    const ny = cy - R.r(10, 16) * s;
    p.quadraticCurveTo(cx + (i % 2 ? -8 : 8) * s, (cy + ny) / 2, nx, ny);
    cx = nx;
    cy = ny;
  }
  ctx.stroke(p);
  ctx.restore();
}

// ---- house: front gable wall facing us, shaded side wall to the right (moon is upper left) ----
function house(ctx: Ctx, R: Rnd, x: number, by: number, s: number, lights: Light[], cat = false, litP = 0.62) {
  const INK = s < 0.7 ? '#3a3166' : INKC;
  const [wall, wallSh] = R.pick(WALLS);
  const [roof, roofSh] = R.pick(ROOFS);
  const w = R.r(54, 80) * s;
  const tall = R.ch(0.45);
  const h = (tall ? R.r(66, 80) : R.r(40, 52)) * s;
  const d = R.r(22, 36) * s;
  const dy = d * 0.42;
  const rh = R.r(30, 44) * s;
  const lw = Math.max(1, 1.8 * s);
  const top = by - h;
  ctx.fillStyle = 'rgba(15,30,40,0.35)';
  ctx.fill(blob(R, x + w * 0.6 + d * 0.5, by + 2, (w + d) * 0.62, 6 * s, 0.1));
  const ridgeX = x + w / 2;
  // side wall (shade)
  const side = poly(R, [[x + w, by], [x + w + d, by - dy], [x + w + d, top - dy], [x + w, top]], 0.8 * s);
  ink(ctx, side, wallSh, INK, lw);
  // roof plane
  const e = 5 * s;
  const roofP = poly(R, [[ridgeX, top - rh], [ridgeX + d, top - rh - dy], [x + w + d + e, top - dy + e * 0.4], [x + w + e, top + e * 0.4]], 0.8 * s);
  ink(ctx, roofP, roof, INK, lw);
  ctx.save();
  ctx.clip(roofP);
  brush(ctx, R, x, top - rh - dy, w + d + e, rh + dy + e, Math.round(14 * s + 4), roofSh, 10 * s, 1.6 * s, 0.75);
  ctx.restore();
  // front wall + gable
  const front = poly(R, [[x, by], [x, top], [ridgeX, top - rh], [x + w, top], [x + w, by]], 0.8 * s);
  ink(ctx, front, wall, INK, lw);
  ctx.save();
  ctx.clip(front);
  brush(ctx, R, x, top - rh, w, h + rh, Math.round(10 * s + 4), 'rgba(90,70,120,0.16)', 9 * s, 2 * s, 1.45);
  ctx.fillStyle = 'rgba(60,50,100,0.16)';
  ctx.fillRect(x, by - h * 0.25, w, h * 0.3);
  ctx.restore();
  // half timbering on some
  if (R.ch(0.35)) {
    ctx.save();
    ctx.clip(front);
    ctx.strokeStyle = PLUM;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(x, top + 2);
    ctx.lineTo(x + w, top + 2 + R.r(-1, 1));
    if (tall) {
      ctx.moveTo(x, top + h * 0.5);
      ctx.lineTo(x + w, top + h * 0.5 + R.r(-1, 1));
    }
    ctx.moveTo(x + w * 0.04, by);
    ctx.lineTo(x + w * 0.04, top);
    ctx.moveTo(x + w * 0.96, by);
    ctx.lineTo(x + w * 0.96, top);
    ctx.stroke();
    ctx.restore();
  }
  // barge boards: roof edge on the gable
  ctx.save();
  ctx.strokeStyle = roof;
  ctx.lineWidth = 4.5 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 4 * s, top + 4 * s);
  ctx.lineTo(ridgeX, top - rh - 1);
  ctx.lineTo(x + w + 4 * s, top + 4 * s);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1 * s;
  ctx.stroke();
  ctx.restore();
  // chimney on the roof plane
  if (R.ch(0.8)) {
    const t = R.r(0.35, 0.7);
    const cxp = ridgeX + d * t + (w / 2) * R.r(0.25, 0.5);
    const cyp = top - rh - dy * t + rh * R.r(0.3, 0.5);
    const cw = 9 * s, ch = 22 * s;
    ink(ctx, poly(R, [[cxp, cyp], [cxp, cyp - ch], [cxp + cw, cyp - ch], [cxp + cw, cyp]], 0.5), wallSh, INK, lw * 0.8);
    ink(ctx, poly(R, [[cxp - 1.5 * s, cyp - ch], [cxp - 1.5 * s, cyp - ch - 4 * s], [cxp + cw + 1.5 * s, cyp - ch - 4 * s], [cxp + cw + 1.5 * s, cyp - ch]], 0.4), INK);
    if (R.ch(0.7)) smoke(ctx, R, cxp + cw / 2, cyp - ch - 6 * s, s);
  }
  // windows: aligned columns, one or two floors
  const ww = R.r(9, 11) * s, wh = ww * 1.35;
  const cols = w > 64 * s ? 3 : 2;
  const doorCol = R.i(0, cols - 1);
  const colX = (c: number) => x + (w * (c + 0.5)) / cols - ww / 2;
  const floors = tall ? [by - h * 0.78, by - h * 0.4] : [by - h * 0.62];
  floors.forEach((fy, fi) => {
    for (let c = 0; c < cols; c++) {
      const ground = fi === floors.length - 1;
      if (ground && c === doorCol) continue;
      const lit = R.ch(litP);
      win(ctx, R, colX(c), fy, ww, wh, lit, false, Math.max(0.8, s));
      if (lit) lights.push({ x: colX(c) + ww / 2, y: fy + wh / 2, base: by, r: ww * 0.5 });
      if (cat && lit && fi === 0 && c === (doorCol + 1) % cols) {
        catOnSill(ctx, colX(c) + ww / 2, fy + wh, s);
        cat = false;
      }
    }
  });
  // door
  const dw = ww * 1.25, dh = Math.min(wh * 1.6, h * 0.5);
  const dx = colX(doorCol) + ww / 2 - dw / 2;
  const doorLit = R.ch(0.3);
  ink(ctx, windowShape(R, dx, by - dh, dw, dh, true), doorLit ? WARM : PLUM, INK, Math.max(0.8, s));
  // gable round window
  if (R.ch(0.6)) {
    const gw = 7 * s;
    const lit = R.ch(0.5);
    ink(ctx, blob(R, ridgeX, top - rh * 0.4, gw * 0.55, gw * 0.55, 0.05, 8), lit ? WARM : '#2c2753', INK, Math.max(0.8, s * 0.9));
    if (lit) lights.push({ x: ridgeX, y: top - rh * 0.4, base: by, r: gw * 0.4 });
  }
  // side wall texture
  ctx.save();
  ctx.clip(side);
  brush(ctx, R, x + w, top - dy, d, h + dy, Math.round(8 * s + 2), 'rgba(28,22,54,0.25)', 8 * s, 1.4 * s, -0.42);
  ctx.restore();
}

function church(ctx: Ctx, R: Rnd, x: number, by: number, s: number, lights: Light[]) {
  const tw = 36 * s, th = 118 * s;
  const nx = x + tw - 4 * s, nw = 120 * s, nh = 52 * s, d = 30 * s, dy = d * 0.42;
  ctx.fillStyle = 'rgba(15,30,40,0.35)';
  ctx.fill(blob(R, x + (tw + nw) / 2 + 12 * s, by + 3, (tw + nw) * 0.6, 7 * s, 0.1));
  // nave: long wall facing us, roof plane behind
  const roofP = poly(R, [[nx - 4 * s, by - nh + 2], [nx + d * 0.4, by - nh - 34 * s], [nx + nw + d * 0.6, by - nh - 34 * s - dy * 0.3], [nx + nw + 6 * s, by - nh + 2]], 0.8);
  ink(ctx, roofP, '#3d4f8a', INKC, 1.8 * s);
  ctx.save();
  ctx.clip(roofP);
  brush(ctx, R, nx, by - nh - 40 * s, nw + d, 44 * s, 24, '#28305f', 10 * s, 1.6 * s, 0);
  ctx.restore();
  const end = poly(R, [[nx + nw, by], [nx + nw + d * 0.6, by - dy * 0.6], [nx + nw + d * 0.6, by - nh - dy * 0.6], [nx + nw, by - nh]], 0.6);
  ink(ctx, end, '#a08cb8', INKC, 1.6 * s);
  const nave = poly(R, [[nx, by], [nx, by - nh], [nx + nw, by - nh], [nx + nw, by]], 0.8);
  ink(ctx, nave, '#e4d3e6', INKC, 1.8 * s);
  for (let i = 0; i < 3; i++) {
    const wx = nx + 22 * s + i * 34 * s;
    win(ctx, R, wx, by - nh + 12 * s, 11 * s, 26 * s, true, true, 1.2 * s);
    lights.push({ x: wx + 5 * s, y: by - nh + 25 * s, base: by, r: 5 * s });
  }
  // tower with spire, shaded right side
  const tower = poly(R, [[x, by], [x, by - th], [x + tw, by - th], [x + tw, by]], 0.8);
  ink(ctx, tower, '#e4d3e6', INKC, 1.8 * s);
  ctx.save();
  ctx.clip(tower);
  ctx.fillStyle = '#a08cb8';
  ctx.fillRect(x + tw * 0.62, by - th - 2, tw, th + 4);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.8 * s;
  ctx.stroke(tower);
  ctx.restore();
  win(ctx, R, x + tw / 2 - 6 * s, by - th + 14 * s, 12 * s, 20 * s, true, true, 1.2 * s);
  ink(ctx, blob(R, x + tw / 2, by - th * 0.55, 8 * s, 8 * s, 0.03, 12), '#f4ecda', INKC, 1.2 * s);
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(x + tw / 2, by - th * 0.55);
  ctx.lineTo(x + tw / 2, by - th * 0.55 - 5 * s);
  ctx.moveTo(x + tw / 2, by - th * 0.55);
  ctx.lineTo(x + tw / 2 + 4 * s, by - th * 0.55 + 1 * s);
  ctx.stroke();
  ctx.restore();
  ink(ctx, windowShape(R, x + tw / 2 - 7 * s, by - 26 * s, 14 * s, 26 * s, true), WARM, INKC, 1.2 * s);
  const sp = poly(R, [[x - 4 * s, by - th], [x + tw / 2, by - th - 80 * s], [x + tw + 4 * s, by - th]], 0.6);
  ink(ctx, sp, PLUM, INKC, 1.8 * s);
  ctx.save();
  ctx.clip(sp);
  ctx.fillStyle = '#3b2352';
  ctx.fillRect(x + tw / 2, by - th - 82 * s, tw, 84 * s);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(x + tw / 2, by - th - 80 * s);
  ctx.lineTo(x + tw / 2, by - th - 96 * s);
  ctx.moveTo(x + tw / 2 - 5 * s, by - th - 90 * s);
  ctx.lineTo(x + tw / 2 + 5 * s, by - th - 90 * s);
  ctx.stroke();
  ctx.restore();
}

function jetty(ctx: Ctx, R: Rnd, x: number, y: number) {
  const len = 120;
  for (let i = 0; i <= 3; i++) {
    const px = x + 10 + i * (len / 3);
    ink(ctx, poly(R, [[px - 3, y + 2], [px - 3, y + 30], [px + 3, y + 30], [px + 3, y + 2]], 0.4), '#6b4f6a', INKC, 1.2);
  }
  const deck = poly(R, [[x, y - 4], [x + len + 10, y - 2], [x + len + 12, y + 6], [x, y + 5]], 0.6);
  ink(ctx, deck, '#b48f86', INKC, 1.6);
  ctx.save();
  ctx.clip(deck);
  ctx.strokeStyle = 'rgba(40,25,50,0.5)';
  ctx.lineWidth = 1;
  for (let px = x + 8; px < x + len + 10; px += 9) {
    ctx.beginPath();
    ctx.moveTo(px, y - 5);
    ctx.lineTo(px + 1, y + 7);
    ctx.stroke();
  }
  ctx.restore();
}

function ducks(ctx: Ctx, R: Rnd, x: number, y: number) {
  const one = (dx: number, dy: number, s: number, white: boolean) => {
    const cx = x + dx, cy = y + dy;
    ctx.save();
    ctx.strokeStyle = '#9a9ad6';
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.4;
    for (const k of [1, 1.7]) {
      ctx.beginPath();
      ctx.ellipse(cx + 2 * s, cy + 3 * s, 16 * s * k, 4 * s * k, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();
    }
    ctx.restore();
    const body = new Path2D();
    body.moveTo(cx - 12 * s, cy);
    body.quadraticCurveTo(cx - 10 * s, cy - 9 * s, cx + 4 * s, cy - 7 * s);
    body.quadraticCurveTo(cx + 12 * s, cy - 8 * s, cx + 14 * s, cy - 12 * s);
    body.quadraticCurveTo(cx + 14 * s, cy + 3 * s, cx - 12 * s, cy);
    body.closePath();
    ink(ctx, body, white ? '#f4ecda' : '#c9b48e', INKC, 1.2);
    ink(ctx, blob(R, cx - 9 * s, cy - 9 * s, 4.5 * s, 4 * s, 0.05, 8), white ? '#f4ecda' : '#c9b48e', INKC, 1.2);
    ink(ctx, poly(R, [[cx - 13 * s, cy - 10 * s], [cx - 19 * s, cy - 8.5 * s], [cx - 13 * s, cy - 7.5 * s]], 0.2), WARM, INKC, 0.8);
  };
  one(0, 0, 1.2, true);
  one(38, 8, 0.62, false);
  one(62, 4, 0.6, false);
  one(84, 10, 0.58, false);
}

function catOnSill(ctx: Ctx, x: number, y: number, s: number) {
  ctx.save();
  ctx.fillStyle = INKC;
  const p = new Path2D();
  p.moveTo(x - 4 * s, y);
  p.quadraticCurveTo(x - 5 * s, y - 7 * s, x - 1 * s, y - 8 * s);
  p.lineTo(x - 2 * s, y - 12 * s);
  p.lineTo(x + 0.5 * s, y - 10 * s);
  p.lineTo(x + 2.5 * s, y - 12 * s);
  p.lineTo(x + 2.5 * s, y - 8 * s);
  p.quadraticCurveTo(x + 5 * s, y - 4 * s, x + 4 * s, y);
  p.closePath();
  ctx.fill(p);
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(x + 4 * s, y);
  ctx.quadraticCurveTo(x + 9 * s, y + 1 * s, x + 8 * s, y + 6 * s);
  ctx.stroke();
  ctx.restore();
}

// ---- trees ----
function roundTree(ctx: Ctx, R: Rnd, x: number, by: number, s: number, col = TEAL, dark = TEAL_DK, lit = TEAL_LT) {
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(x, by);
  ctx.lineTo(x + R.r(-1, 1), by - 26 * s);
  ctx.stroke();
  ctx.restore();
  const r = R.r(20, 28) * s;
  const cy = by - 26 * s - r * 0.7;
  const crown = blob(R, x, cy, r, r * R.r(0.95, 1.2), 0.12);
  ink(ctx, crown, col, INKC, 1.6 * s);
  ctx.save();
  ctx.clip(crown);
  ctx.fillStyle = dark;
  ctx.fill(blob(R, x + r * 0.55, cy + r * 0.35, r * 0.85, r * 0.9, 0.15));
  ctx.fillStyle = lit;
  ctx.fill(blob(R, x - r * 0.45, cy - r * 0.45, r * 0.5, r * 0.4, 0.2));
  brush(ctx, R, x - r, cy - r, r * 2, r * 2, Math.round(10 * s + 3), 'rgba(20,40,50,0.35)', 6 * s, 1.5 * s, 1.2);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.6 * s;
  ctx.stroke(crown);
  ctx.restore();
}

function coneTree(ctx: Ctx, R: Rnd, x: number, by: number, s: number, col = TEAL_DK, lit = TEAL) {
  const h = R.r(70, 100) * s;
  const w = R.r(16, 22) * s;
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers;
    const yb = by - h * t0 * 0.85;
    const ww = w * (1 - t0 * 0.6);
    const yt = yb - h * 0.42;
    const p = poly(R, [[x - ww, yb], [x + R.r(-1, 1), yt], [x + ww, yb]], 0.8 * s);
    ink(ctx, p, col, INKC, 1.4 * s);
    ctx.save();
    ctx.clip(p);
    ctx.fillStyle = lit;
    ctx.beginPath();
    ctx.moveTo(x - ww - 2, yb + 2);
    ctx.lineTo(x, yt);
    ctx.lineTo(x - ww * 0.15, yb + 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// ---- castle parts ----
function roundTower(ctx: Ctx, R: Rnd, cx: number, top: number, bot: number, w: number, roofH: number, wins: number[], flag = true) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  const body = poly(R, [[x0, bot], [x0, top], [x1, top], [x1, bot]], 1);
  ink(ctx, body, STONE, INKC, 2);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = STONE_SH;
  ctx.fillRect(cx + w * 0.18, top - 5, w, bot - top + 10);
  ctx.fillStyle = 'rgba(255,245,235,0.45)';
  ctx.fillRect(x0 + w * 0.1, top, w * 0.08, bot - top);
  // stone courses
  ctx.strokeStyle = 'rgba(60,40,90,0.35)';
  ctx.lineWidth = 1.2;
  for (let y = top + 14; y < bot; y += 13) {
    for (let x = x0 + R.r(0, 14); x < x1; x += R.r(14, 22)) {
      ctx.beginPath();
      ctx.moveTo(x, y + R.r(-1, 1));
      ctx.quadraticCurveTo(x + 5, y + 1.5, x + R.r(7, 11), y + R.r(0, 2));
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 2;
  ctx.stroke(body);
  ctx.restore();
  // corbel ring
  const band = poly(R, [[x0 - 5, top + 12], [x0 - 5, top - 2], [x1 + 5, top - 2], [x1 + 5, top + 12]], 0.6);
  ink(ctx, band, STONE, INKC, 1.6);
  ctx.save();
  ctx.clip(band);
  ctx.fillStyle = STONE_SH;
  ctx.fillRect(cx + w * 0.2, top - 4, w, 20);
  ctx.fillStyle = INKC;
  for (let x = x0 - 2; x < x1 + 4; x += 8) ctx.fillRect(x, top + 6, 3, 6);
  ctx.restore();
  // windows
  wins.forEach((wy, i) => {
    const ww = Math.min(13, w * 0.2);
    win(ctx, R, cx - ww / 2 - w * 0.06 + R.r(-1.5, 1.5), wy, ww, ww * 1.7, i % 3 !== 1 || R.ch(0.5), true, 1.3);
  });
  cone(ctx, R, cx, top - 2, w + 18, roofH, flag);
}

function cone(ctx: Ctx, R: Rnd, cx: number, ey: number, w: number, h: number, flag: boolean) {
  const xl = cx - w / 2, xr = cx + w / 2;
  const ax = cx + R.r(-1.5, 1.5), ay = ey - h;
  const l = wobble(R, [[xl, ey], [ax, ay]], 0.8, 16, false);
  const r = wobble(R, [[ax, ay], [xr, ey]], 0.8, 16, false);
  const p = new Path2D();
  p.moveTo(xl, ey);
  for (const q of l) p.lineTo(q[0], q[1]);
  for (const q of r) p.lineTo(q[0], q[1]);
  p.quadraticCurveTo(cx, ey + w * 0.16, xl, ey);
  p.closePath();
  ink(ctx, p, RASP, INKC, 2);
  ctx.save();
  ctx.clip(p);
  ctx.fillStyle = RASP_SH;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(cx + w * 0.12, ey + 20);
  ctx.lineTo(xr + 4, ey + 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,200,210,0.35)';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(xl + w * 0.1, ey + 10);
  ctx.lineTo(xl + w * 0.2, ey + 10);
  ctx.closePath();
  ctx.fill();
  // tile scallops
  ctx.strokeStyle = 'rgba(40,15,45,0.4)';
  ctx.lineWidth = 1.1;
  for (let t = 0.22; t < 1; t += 0.16) {
    const y = ay + (ey - ay) * t;
    const hw = (w / 2) * t;
    ctx.beginPath();
    for (let x = cx - hw; x < cx + hw; x += 7) {
      ctx.moveTo(x, y + R.r(-0.5, 0.5));
      ctx.quadraticCurveTo(x + 3.5, y + 4 + t * 3, x + 7, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 2;
  ctx.stroke(p);
  ctx.restore();
  if (flag) {
    ctx.save();
    ctx.strokeStyle = INKC;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + 0.5, ay - 26);
    ctx.stroke();
    ctx.restore();
    const f = new Path2D();
    f.moveTo(ax + 0.5, ay - 26);
    f.quadraticCurveTo(ax + 12, ay - 27, ax + 24, ay - 21 + R.r(-2, 2));
    f.quadraticCurveTo(ax + 12, ay - 20, ax + 0.5, ay - 16);
    f.closePath();
    ink(ctx, f, WARM, INKC, 1.2);
  }
}

function crenellated(ctx: Ctx, R: Rnd, x0: number, x1: number, top: number, bot: number, col = STONE) {
  const pts: Pt[] = [[x0, bot], [x0, top]];
  const mw = 11, gap = 9;
  let x = x0;
  while (x + mw < x1) {
    pts.push([x, top - 10], [x + mw, top - 10], [x + mw, top]);
    x += mw + gap;
    pts.push([x, top]);
  }
  pts.push([x1, top], [x1, bot]);
  const p = poly(R, pts, 0.7);
  ink(ctx, p, col, INKC, 2);
  ctx.save();
  ctx.clip(p);
  ctx.strokeStyle = 'rgba(60,40,90,0.3)';
  ctx.lineWidth = 1.2;
  for (let y = top + 10; y < bot; y += 12) {
    for (let xx = x0 + R.r(0, 16); xx < x1; xx += R.r(16, 26)) {
      ctx.beginPath();
      ctx.moveTo(xx, y);
      ctx.lineTo(xx + R.r(8, 12), y + R.r(-1, 1));
      ctx.stroke();
    }
  }
  ctx.restore();
  return p;
}

function castle(ctx: Ctx, R: Rnd) {
  // rocky outcrop under the walls
  const rockCols = ['#7d6c9b', '#9584b0', '#6a5a8a'];
  for (let i = 0; i < 26; i++) {
    const x = R.r(930, 1400), y = R.r(478, 540);
    ink(ctx, blob(R, x, y, R.r(18, 40), R.r(10, 20), 0.18), R.pick(rockCols), INKC, 1.4);
  }
  // tall central tower behind the hall
  roundTower(ctx, R, 1150, 178, 330, 52, 118, [200, 252]);
  // hall
  const hx0 = 1040, hx1 = 1258, htop = 300, hbot = 440;
  const roofP = poly(R, [[hx0 - 10, htop + 4], [hx0 + 30, 236], [hx1 - 34, 236], [hx1 + 10, htop + 4]], 1);
  ink(ctx, roofP, RASP, INKC, 2);
  ctx.save();
  ctx.clip(roofP);
  ctx.fillStyle = RASP_SH;
  ctx.beginPath();
  ctx.moveTo(hx1 - 34, 230);
  ctx.lineTo(hx1 + 20, htop + 10);
  ctx.lineTo(hx1 - 70, htop + 10);
  ctx.closePath();
  ctx.fill();
  brush(ctx, R, hx0 - 10, 236, hx1 - hx0 + 20, 70, 40, 'rgba(60,20,50,0.35)', 10, 1.5, 0);
  ctx.restore();
  // dormers
  for (const dx of [1090, 1150, 1205]) {
    const dp = poly(R, [[dx - 9, 290], [dx - 9, 268], [dx, 256], [dx + 9, 268], [dx + 9, 290]], 0.5);
    ink(ctx, dp, STONE, INKC, 1.4);
    win(ctx, R, dx - 4, 270, 8, 13, dx !== 1205, true, 1);
  }
  const hall = poly(R, [[hx0, hbot], [hx0, htop], [hx1, htop], [hx1, hbot]], 1);
  ink(ctx, hall, STONE, INKC, 2);
  ctx.save();
  ctx.clip(hall);
  brush(ctx, R, hx0, htop, hx1 - hx0, hbot - htop, 50, 'rgba(60,40,90,0.25)', 10, 1.2, 0);
  ctx.fillStyle = 'rgba(138,118,166,0.5)';
  ctx.fillRect(hx0, htop, hx1 - hx0, 9);
  ctx.restore();
  // upper floor: paired windows; main floor: tall arched windows, balcony door, banners
  for (const x of [1056, 1110, 1168, 1222]) {
    const lit = R.ch(0.7);
    win(ctx, R, x, 316, 11, 20, lit, true, 1.2);
    win(ctx, R, x + 16, 316, 11, 20, lit || R.ch(0.4), true, 1.2);
  }
  for (const x of [1058, 1104, 1186, 1232]) win(ctx, R, x - 7, 356, 15, 40, x !== 1104, true, 1.3);
  win(ctx, R, 1140, 352, 20, 46, true, true, 1.4);
  const balc = poly(R, [[1128, 398], [1172, 398], [1168, 408], [1132, 408]], 0.5);
  ink(ctx, balc, STONE, INKC, 1.5);
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(1129, 384);
  ctx.lineTo(1171, 384);
  for (let x = 1132; x < 1171; x += 6) {
    ctx.moveTo(x, 384);
    ctx.lineTo(x, 398);
  }
  ctx.stroke();
  ctx.restore();
  for (const bx of [1081, 1209]) {
    const b = poly(R, [[bx - 8, 350], [bx + 8, 350], [bx + 8, 398], [bx, 390], [bx - 8, 398]], 0.4);
    ink(ctx, b, RASP, INKC, 1.3);
    ctx.save();
    ctx.clip(b);
    ctx.fillStyle = WARM;
    ctx.fillRect(bx - 8, 350, 16, 4);
    ctx.fill(blob(R, bx, 368, 3.5, 4, 0.1, 8));
    ctx.restore();
  }
  // corner turret on the hall
  roundTower(ctx, R, 1262, 258, 312, 26, 54, [272], false);
  // left big tower and right tower stand forward of the curtain wall
  crenellated(ctx, R, 1000, 1310, 418, 500);
  // gate (focal light)
  const gate = windowShape(R, 1131, 440, 42, 58, true);
  glow(ctx, 1152, 470, 110, WARM, 0.55);
  ink(ctx, gate, WARM, INKC, 2.2);
  ctx.save();
  ctx.clip(gate);
  ctx.fillStyle = WARM_HI;
  ctx.fillRect(1140, 462, 24, 40);
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.6;
  for (let x = 1136; x < 1175; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 430);
    ctx.lineTo(x, 456);
    ctx.stroke();
  }
  ctx.restore();
  // arrow slits on curtain wall
  for (const x of [1040, 1075, 1215, 1255]) win(ctx, R, x, 448, 5, 18, false, false, 1);
  roundTower(ctx, R, 992, 232, 505, 76, 128, [262, 318, 374, 430]);
  roundTower(ctx, R, 1335, 268, 508, 70, 108, [296, 352, 408, 462]);
  // ivy creeping up the stones
  for (const [ix, iy, n] of [[972, 470, 14], [1300, 480, 9], [1020, 490, 6]] as Pt3[]) {
    for (let i = 0; i < n; i++) {
      const x = ix + R.r(-14, 14), y = iy + R.r(-40, 30) * (i / n + 0.3);
      ctx.fillStyle = R.ch(0.6) ? TEAL : TEAL_DK;
      ctx.fill(blob(R, x, y, R.r(4, 8), R.r(3, 6), 0.25, 7));
    }
  }
  // warm light falling out of the gate onto the path
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = WARM;
  ctx.fill(poly(R, [[1134, 499], [1170, 499], [1192, 528], [1112, 528]], 1));
  ctx.restore();
  // rampart stepping down the hill to the left
  crenellated(ctx, R, 900, 955, 470, 540, STONE_SH);
  roundTower(ctx, R, 902, 452, 545, 34, 50, [470], false);
}

// ---- river ----
function riverLayer(ctx: Ctx, R: Rnd) {
  const rp = riverPath();
  ctx.save();
  ctx.fillStyle = vgrad(ctx, 640, 1200, [[0, '#e7a7ad'], [0.18, '#b48dbd'], [0.45, '#5b5ca4'], [1, '#2a3678']]);
  ctx.fill(rp);
  ctx.clip(rp);
  // sky reflections: horizontal broken strokes
  for (let i = 0; i < 160; i++) {
    const y = R.r(645, 1200);
    const t = (y - 640) / 560;
    const col = t < 0.25 ? PEACH : t < 0.55 ? ROSE : R.ch(0.5) ? LILAC : '#6d6fb8';
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = R.r(1.5, 3.5);
    const x = R.r(leftBank(y) - 10, rightBank(y));
    const l = R.r(12, 60) * (0.4 + t);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + l, y + R.r(-0.6, 0.6));
    ctx.stroke();
  }
  // moon glade: broken, uneven dabs
  ctx.strokeStyle = MOON;
  for (let y = 985; y < 1200; y += R.r(8, 20)) {
    if (R.ch(0.15)) continue;
    ctx.globalAlpha = R.r(0.35, 0.8);
    ctx.lineWidth = R.r(2, 4.5);
    const hw = (6 + (y - 985) * 0.1) * R.r(0.4, 1.2);
    const x = 266 + R.r(-10, 10) + (y - 985) * 0.05;
    ctx.beginPath();
    ctx.moveTo(x - hw, y);
    ctx.quadraticCurveTo(x, y + R.r(-1.5, 1.5), x + hw * R.r(0.6, 1.3), y + R.r(-1, 1));
    ctx.stroke();
  }
  ctx.restore();
  // bank lines
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 2.2;
  ctx.stroke(smooth(wobble(R, RIVER_L, 1.5, 30, false), false));
  ctx.stroke(smooth(wobble(R, RIVER_R, 1.5, 30, false), false));
  ctx.restore();
}

function reflections(ctx: Ctx, R: Rnd, lights: Light[]) {
  const rp = riverPath();
  ctx.save();
  ctx.clip(rp);
  ctx.lineCap = 'round';
  for (const L of lights) {
    const ry = L.base + (L.base - L.y) * 1.0 + 4;
    if (ry > 1200) continue;
    if (L.x < leftBank(ry) + 4 || L.x > rightBank(ry) - 4) continue;
    if (L.x > BR_X0 - 10 && L.x < BR_X1 + 10 && ry < WATER_Y + 12 && ry > deckY(L.x) - 30) continue;
    for (let k = 0; k < 6; k++) {
      const y = ry + k * R.r(6, 10);
      const hw = Math.max(5, L.r * 1.6) * R.r(0.7, 1.8) * (1 - k * 0.1);
      ctx.globalAlpha = 0.9 - k * 0.13;
      ctx.strokeStyle = k === 0 ? WARM_HI : WARM;
      ctx.lineWidth = R.r(1.6, 2.6);
      const x = L.x + R.r(-2, 2);
      ctx.beginPath();
      ctx.moveTo(x - hw, y);
      ctx.lineTo(x + hw, y + R.r(-0.4, 0.4));
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- bridge ----
const BR_X0 = 330, BR_X1 = 850;
const deckY = (x: number) => 836 - Math.sin(((x - BR_X0) / (BR_X1 - BR_X0)) * Math.PI) * 26;
const ARCHES: Array<[number, number, number]> = [[468, 44, 838], [588, 50, 826], [708, 44, 838]]; // cx, half width, crown y

function bridgeFace(R: Rnd): Path2D {
  const pts: Pt[] = [];
  for (let x = BR_X0; x <= BR_X1; x += 26) pts.push([x, deckY(x) - 14]);
  pts.push([BR_X1 + 10, 892], [BR_X0 - 10, 892]);
  return poly(R, pts, 0.8);
}
function archPath(cx: number, hw: number, crown: number): Path2D {
  const p = new Path2D();
  p.moveTo(cx - hw, WATER_Y + 2);
  p.lineTo(cx - hw, WATER_Y - 14);
  p.bezierCurveTo(cx - hw, crown - 2, cx + hw, crown - 2, cx + hw, WATER_Y - 14);
  p.lineTo(cx + hw, WATER_Y + 2);
  p.closePath();
  return p;
}

function bridge(ctx: Ctx, R: Rnd, lights: Light[]) {
  // reflection first (under water line)
  ctx.save();
  ctx.clip(riverPath());
  ctx.translate(0, WATER_Y * 2 + 4);
  ctx.scale(1, -1);
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#4a3f78';
  ctx.fill(bridgeFace(R));
  ctx.fillStyle = '#9b86b8';
  for (const [cx, hw, cr] of ARCHES) ctx.fill(archPath(cx, hw, cr));
  ctx.restore();
  ctx.save();
  ctx.clip(riverPath());
  ctx.strokeStyle = '#6d6fb8';
  ctx.globalAlpha = 0.6;
  for (let y = WATER_Y + 8; y < WATER_Y + 70; y += R.r(5, 9)) {
    ctx.lineWidth = R.r(1, 2.5);
    const x = R.r(BR_X0, BR_X1 - 60);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + R.r(30, 110), y);
    ctx.stroke();
  }
  ctx.restore();
  // far parapet line
  const far: Pt[] = [];
  for (let x = BR_X0 + 10; x <= BR_X1 - 10; x += 26) far.push([x, deckY(x) - 22]);
  ctx.save();
  ctx.strokeStyle = STONE_SH;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.stroke(smooth(wobble(R, far, 0.6, 20, false), false));
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.4;
  ctx.stroke(smooth(far, false));
  ctx.restore();
  // deck surface strip
  const face = bridgeFace(R);
  ink(ctx, face, vgrad(ctx, 800, 892, [[0, '#9c88b8'], [1, '#6a5a8e']]), INKC, 2.2);
  ctx.save();
  ctx.clip(face);
  // stone blocks
  ctx.strokeStyle = 'rgba(70,50,100,0.38)';
  ctx.lineWidth = 1.3;
  for (let y = 812; y < 895; y += 11) {
    for (let x = BR_X0 + R.r(0, 18); x < BR_X1; x += R.r(18, 28)) {
      ctx.beginPath();
      ctx.moveTo(x, y + R.r(-1, 1));
      ctx.lineTo(x + R.r(10, 15), y + R.r(-1, 1));
      ctx.moveTo(x, y);
      ctx.lineTo(x + R.r(-0.5, 0.5), y + 9);
      ctx.stroke();
    }
  }
  // parapet top band
  ctx.fillStyle = 'rgba(255,245,240,0.35)';
  for (let x = BR_X0; x < BR_X1; x += 12) ctx.fillRect(x, deckY(x + 6) - 14, 12, 4);
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = BR_X0; x <= BR_X1; x += 13) {
    if (x === BR_X0) ctx.moveTo(x, deckY(x) + 2);
    else ctx.lineTo(x, deckY(x) + 2 + R.r(-0.5, 0.5));
  }
  ctx.stroke();
  ctx.restore();
  // arches
  for (const [cx, hw, cr] of ARCHES) {
    const a = archPath(cx, hw, cr);
    ctx.save();
    ctx.translate(1, -1);
    ctx.fillStyle = vgrad(ctx, cr, WATER_Y, [[0, '#211c45'], [0.7, '#3b3a78'], [1, '#c79ab8']]);
    ctx.fill(a);
    ctx.restore();
    ctx.save();
    ctx.clip(a);
    ctx.strokeStyle = PEACH;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    for (let y = WATER_Y - 6; y < WATER_Y + 2; y += 4) {
      ctx.beginPath();
      ctx.moveTo(cx - hw + R.r(0, 20), y);
      ctx.lineTo(cx + hw - R.r(0, 20), y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = INKC;
    ctx.lineWidth = 2;
    ctx.stroke(a);
    // voussoirs
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.6;
    for (let k = 1; k < 10; k++) {
      const t = k / 10;
      const ang = Math.PI * (1 - t);
      const px = cx + Math.cos(ang) * hw;
      const py = WATER_Y - 14 - Math.sin(ang) * (WATER_Y - 14 - cr) * 0.95;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang) * 9, py - Math.sin(ang) * 9);
      ctx.stroke();
    }
    ctx.restore();
  }
  // lanterns on the bridge ends
  lantern(ctx, R, BR_X0 + 28, deckY(BR_X0 + 28) - 12, 1.1, lights);
  lantern(ctx, R, BR_X1 - 28, deckY(BR_X1 - 28) - 12, 1.1, lights);
  for (const L of lights.slice(-2)) L.base = WATER_Y;
}

// ---- foreground ----
function lupin(ctx: Ctx, R: Rnd, x: number, by: number, h: number, col: string, lit: string) {
  ctx.save();
  ctx.strokeStyle = TEAL_DK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, by);
  ctx.quadraticCurveTo(x + R.r(-6, 6), by - h * 0.5, x + R.r(-4, 4), by - h);
  ctx.stroke();
  ctx.restore();
  // leaves
  for (let i = 0; i < 3; i++) {
    const a = R.r(-2.6, -0.5);
    ink(ctx, blob(R, x + Math.cos(a) * 12, by - h * 0.25 + Math.sin(a) * 6, 10, 4, 0.1, 8), TEAL, INKC, 1);
  }
  const n = Math.round(h / 9);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const yy = by - h * 0.35 - t * h * 0.65;
    const r = 6.5 * (1 - t * 0.6);
    for (const side of [-1, 1]) {
      const bx = x + side * r * 0.7 + R.r(-1, 1);
      ink(ctx, blob(R, bx, yy, r, r * 0.8, 0.15, 7), side < 0 ? lit : col, INKC, 0.9, [0.6, -0.4]);
    }
  }
}

function daisy(ctx: Ctx, R: Rnd, x: number, y: number, r: number) {
  ctx.save();
  ctx.strokeStyle = TEAL_DK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + R.r(-3, 3), y + r * 4);
  ctx.stroke();
  ctx.restore();
  const n = R.i(6, 8);
  const ph = R.r(0, TAU);
  for (let i = 0; i < n; i++) {
    const a = ph + (i / n) * TAU;
    ink(ctx, blob(R, x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.3, 0.1, 7), '#f6eedc', INKC, 0.8, [0.4, -0.3]);
  }
  ink(ctx, blob(R, x, y, r * 0.35, r * 0.3, 0.1, 7), WARM, INKC, 0.8);
}

function cupFlower(ctx: Ctx, R: Rnd, x: number, y: number, r: number, col: string) {
  ctx.save();
  ctx.strokeStyle = TEAL_DK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + R.r(-5, 5), y + r * 2, x + R.r(-3, 3), y + r * 4);
  ctx.stroke();
  ctx.restore();
  const p = new Path2D();
  p.moveTo(x - r, y - r * 0.6);
  p.quadraticCurveTo(x - r * 0.5, y - r * 0.2, x - r * 0.3, y - r * 0.8);
  p.quadraticCurveTo(x, y - r * 0.2, x + r * 0.3, y - r * 0.8);
  p.quadraticCurveTo(x + r * 0.5, y - r * 0.2, x + r, y - r * 0.6);
  p.quadraticCurveTo(x + r * 0.9, y + r * 0.6, x, y + r * 0.55);
  p.quadraticCurveTo(x - r * 0.9, y + r * 0.6, x - r, y - r * 0.6);
  p.closePath();
  ink(ctx, p, col, INKC, 1.1);
}

function grass(ctx: Ctx, R: Rnd, x0: number, x1: number, yf: (x: number) => number, n: number, h: number) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = R.r(x0, x1);
    const y = yf(x) + R.r(0, 30);
    ctx.strokeStyle = R.pick([TEAL_LT, TEAL, TEAL_DK, '#6aa58c']);
    ctx.lineWidth = R.r(1.5, 3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + R.r(-4, 4), y - h * 0.5, x + R.r(-10, 10), y - h * R.r(0.5, 1.1));
    ctx.stroke();
  }
  ctx.restore();
}

function fox(ctx: Ctx, R: Rnd, x: number, by: number, s: number) {
  // sitting fox in profile, facing left (towards the castle)
  const tail = new Path2D();
  tail.moveTo(x + 18 * s, by - 6 * s);
  tail.quadraticCurveTo(x + 58 * s, by - 2 * s, x + 54 * s, by - 26 * s);
  tail.quadraticCurveTo(x + 50 * s, by - 40 * s, x + 40 * s, by - 34 * s);
  tail.quadraticCurveTo(x + 42 * s, by - 14 * s, x + 14 * s, by - 16 * s);
  tail.closePath();
  ink(ctx, tail, FOX, INKC, 1.8);
  ink(ctx, blob(R, x + 46 * s, by - 34 * s, 7 * s, 6 * s, 0.1, 8), '#f6eedc', INKC, 1.4);
  const body = new Path2D();
  body.moveTo(x - 10 * s, by);
  body.quadraticCurveTo(x - 16 * s, by - 28 * s, x - 8 * s, by - 50 * s);
  body.quadraticCurveTo(x + 6 * s, by - 56 * s, x + 16 * s, by - 34 * s);
  body.quadraticCurveTo(x + 26 * s, by - 12 * s, x + 22 * s, by);
  body.closePath();
  ink(ctx, body, FOX, INKC, 1.8);
  // chest
  const chest = new Path2D();
  chest.moveTo(x - 12 * s, by - 34 * s);
  chest.quadraticCurveTo(x - 16 * s, by - 16 * s, x - 6 * s, by - 6 * s);
  chest.quadraticCurveTo(x - 2 * s, by - 26 * s, x - 2 * s, by - 44 * s);
  chest.closePath();
  ink(ctx, chest, '#f6eedc', undefined);
  // legs
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 6 * s, by - 18 * s);
  ctx.lineTo(x - 7 * s, by);
  ctx.moveTo(x + 1 * s, by - 18 * s);
  ctx.lineTo(x + 1 * s, by);
  ctx.stroke();
  ctx.restore();
  // head
  const head = new Path2D();
  head.moveTo(x - 2 * s, by - 50 * s);
  head.lineTo(x - 2 * s, by - 66 * s);
  head.lineTo(x + 2 * s, by - 78 * s);
  head.lineTo(x - 7 * s, by - 70 * s);
  head.lineTo(x - 12 * s, by - 78 * s);
  head.lineTo(x - 14 * s, by - 66 * s);
  head.quadraticCurveTo(x - 26 * s, by - 62 * s, x - 30 * s, by - 56 * s);
  head.quadraticCurveTo(x - 20 * s, by - 50 * s, x - 2 * s, by - 50 * s);
  head.closePath();
  ink(ctx, head, FOX, INKC, 1.8);
  ink(ctx, poly(R, [[x - 30 * s, by - 56 * s], [x - 18 * s, by - 52 * s], [x - 6 * s, by - 51 * s], [x - 14 * s, by - 57 * s]], 0.3), '#f6eedc');
  ctx.fillStyle = INKC;
  ctx.fillRect(x - 31 * s, by - 58 * s, 3 * s, 3 * s);
  ctx.beginPath();
  ctx.moveTo(x - 17 * s, by - 63 * s);
  ctx.lineTo(x - 12 * s, by - 62 * s);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INKC;
  ctx.stroke();
  // moonlit rim on the back
  ctx.save();
  ctx.strokeStyle = '#ffd2a0';
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 9 * s, by - 48 * s);
  ctx.quadraticCurveTo(x + 4 * s, by - 53 * s, x + 12 * s, by - 38 * s);
  ctx.stroke();
  ctx.restore();
}

function boat(ctx: Ctx, R: Rnd, x: number, y: number, lights: Light[]) {
  const hull = new Path2D();
  hull.moveTo(x - 58, y - 12);
  hull.quadraticCurveTo(x - 20, y - 6, x + 52, y - 14);
  hull.quadraticCurveTo(x + 46, y + 8, x + 26, y + 10);
  hull.lineTo(x - 36, y + 10);
  hull.quadraticCurveTo(x - 52, y + 4, x - 58, y - 12);
  hull.closePath();
  // reflection
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = PLUM;
  ctx.fill(blob(R, x - 4, y + 18, 52, 8, 0.15));
  ctx.restore();
  ink(ctx, hull, PLUM, INKC, 2);
  ctx.save();
  ctx.clip(hull);
  ctx.fillStyle = RASP;
  ctx.fillRect(x - 60, y - 16, 120, 9);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 2;
  ctx.stroke(hull);
  // oar
  ctx.strokeStyle = '#c99a6a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 14, y - 16);
  ctx.lineTo(x + 30, y + 18);
  ctx.stroke();
  // mooring rope
  ctx.strokeStyle = '#d9c4a0';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - 56, y - 12);
  ctx.quadraticCurveTo(x - 100, y + 6, x - 130, y - 14);
  ctx.stroke();
  ctx.restore();
  lantern(ctx, R, x + 40, y - 12, 1, lights);
  lights[lights.length - 1]!.base = y + 6;
}

function lilyPads(ctx: Ctx, R: Rnd, n: number, region: [number, number, number, number]) {
  for (let i = 0; i < n; i++) {
    const y = R.r(region[2], region[3]);
    const x = R.ch(0.5) ? leftBank(y) + R.r(14, 110) : rightBank(y) - R.r(14, 110);
    if (x < region[0] || x > region[1] || x < leftBank(y) + 12 || x > rightBank(y) - 12) continue;
    const r = R.r(8, 16) * (0.6 + (y - 900) / 600);
    const p = new Path2D();
    const a0 = R.r(0, TAU);
    p.moveTo(x, y);
    p.ellipse(x, y, r, r * 0.38, 0, a0 + 0.35, a0 + TAU - 0.05);
    p.closePath();
    ink(ctx, p, R.ch(0.5) ? TEAL_LT : TEAL, INKC, 1.1);
    if (R.ch(0.3)) ink(ctx, blob(R, x + R.r(-3, 3), y - 3, 4, 3, 0.2, 6), '#f3a5bf', INKC, 0.8);
  }
}

// ---- sky ----
function cloud(ctx: Ctx, R: Rnd, x0: number, x1: number, y: number, h: number, col: string, top: string) {
  const pts: Pt[] = [];
  for (let x = x1; x >= x0; x -= 22) pts.push([x, y + R.r(-1.5, 1.5)]);
  const n = Math.max(3, Math.round((x1 - x0) / R.r(50, 80)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const bump = Math.sin(t * Math.PI) * h * R.r(0.6, 1.1) + h * 0.2;
    pts.push([x0 + (x1 - x0) * t + R.r(-8, 8), y - bump]);
    if (i < n) pts.push([x0 + (x1 - x0) * (t + 0.5 / n), y - bump * 0.78]);
  }
  const p = smooth(pts, true);
  ctx.fillStyle = col;
  ctx.fill(p);
  ctx.save();
  ctx.clip(p);
  ctx.translate(-5, -6);
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = top;
  ctx.lineWidth = 6;
  ctx.stroke(p);
  ctx.restore();

}

function sky(ctx: Ctx, R: Rnd) {
  ctx.fillStyle = vgrad(ctx, 0, 660, [[0, SKY_TOP], [0.3, SKY_BLUE], [0.56, LILAC], [0.78, ROSE], [1, PEACH]]);
  ctx.fillRect(0, 0, W, 680);
  // gouache colour steps: wavy bands
  const bands: Array<[number, string, number]> = [[120, SKY_TOP, 0.35], [230, SKY_BLUE, 0.3], [340, '#6b5fae', 0.25], [430, LILAC, 0.25], [520, ROSE, 0.3]];
  for (const [y, c, a] of bands) {
    const pts: Pt[] = [];
    for (let x = -20; x <= W + 20; x += 80) pts.push([x, y + Math.sin(x * 0.004 + y) * 10 + R.r(-4, 4)]);
    const p = smooth([...pts, [W + 20, y - 60], [-20, y - 60]], true);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = c;
    ctx.fill(p);
    ctx.restore();
  }
  // stars
  for (let i = 0; i < 70; i++) {
    const x = R.r(10, W - 10), y = Math.pow(R(), 1.6) * 360 + 10;
    if (Math.hypot(x - 270, y - 175) < 110) continue;
    const r = R.r(1, 2.6);
    ctx.fillStyle = R.ch(0.3) ? WARM_HI : '#f4ecda';
    ctx.globalAlpha = R.r(0.55, 1);
    ctx.fill(blob(R, x, y, r, r, 0.2, 6));
    ctx.globalAlpha = 1;
  }
  // moon
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = MOON;
  ctx.fill(blob(R, 270, 176, 96, 92, 0.06));
  ctx.globalAlpha = 0.06;
  ctx.fill(blob(R, 270, 176, 132, 126, 0.06));
  ctx.restore();
  const moon = blob(R, 270, 176, 64, 62, 0.05);
  ink(ctx, moon, MOON, '#b9a6c8', 1.6, [2, -1.5]);
  ctx.save();
  ctx.clip(moon);
  ctx.fillStyle = '#e8d9bc';
  for (const [mx, my, mr] of [[248, 160, 14], [292, 196, 10], [284, 150, 7], [256, 205, 8], [300, 170, 5]] as Array<[number, number, number]>) {
    ctx.fill(blob(R, mx, my, mr, mr * 0.85, 0.2, 8));
  }
  ctx.fillStyle = 'rgba(200,180,210,0.35)';
  ctx.fill(blob(R, 300, 182, 50, 64, 0.05));
  ctx.restore();
  // clouds: layered bands, cool high up, warm near the horizon
  const C: Array<[number, number, number, number, string, string]> = [
    [360, 760, 128, 34, '#2c3378', '#5d5fa8'],
    [1180, 1640, 96, 30, '#2b3277', '#575aa2'],
    [-60, 260, 300, 34, '#5a519f', '#9b8acb'],
    [560, 1000, 262, 40, '#5e54a2', '#a18fcd'],
    [1320, 1660, 318, 34, '#6c5aa8', '#b39bd3'],
    [700, 920, 370, 22, '#7a65b0', '#c1a7d8'],
    [60, 620, 446, 38, '#b8739e', '#eea9b5'],
    [-40, 200, 500, 20, '#d48a9f', '#f7b9b0'],
    [620, 1060, 512, 30, '#d98e9d', '#fbc3a4'],
    [1280, 1660, 452, 30, '#c27a9f', '#f2b2b4'],
  ];
  for (const [x0, x1, y, h, c, t] of C) cloud(ctx, R, x0, x1, y, h * 1.5, c, t);
  // bats around the towers
  ctx.save();
  ctx.fillStyle = INKC;
  for (const [bx, by, s] of [[880, 230, 1], [1430, 200, 0.8], [1470, 245, 0.7], [820, 290, 0.6]] as Array<[number, number, number]>) {
    const p = new Path2D();
    p.moveTo(bx - 12 * s, by - 3 * s);
    p.quadraticCurveTo(bx - 6 * s, by - 6 * s, bx - 3 * s, by);
    p.lineTo(bx, by - 2 * s);
    p.lineTo(bx + 3 * s, by);
    p.quadraticCurveTo(bx + 6 * s, by - 6 * s, bx + 12 * s, by - 3 * s);
    p.quadraticCurveTo(bx + 6 * s, by + 1 * s, bx, by + 4 * s);
    p.quadraticCurveTo(bx - 6 * s, by + 1 * s, bx - 12 * s, by - 3 * s);
    ctx.fill(p);
  }
  ctx.restore();
}

// ---- main ----
export function draw(ctx: CanvasRenderingContext2D): void {
  const R = rng(20251217);
  sky(ctx, rng(11));

  // focal glow behind the castle
  glow(ctx, 1150, 400, 460, '#ffc28a', 0.42);

  // far hills (no ink, pale, bluish)
  const RF = rng(12);
  ctx.fillStyle = '#a596c6';
  ctx.fill(land(RF, [[-20, 520], [140, 470], [300, 505], [460, 540], [620, 560], [800, 575], [1000, 590]], 3));
  ctx.fillStyle = '#8780b8';
  ctx.fill(land(RF, [[-20, 590], [200, 560], [420, 580], [620, 600], [760, 612], [900, 604], [1100, 600], [1600, 600]], 3));
  // tiny far trees on the ridge
  ctx.fillStyle = '#7670a8';
  for (let x = 380; x < 900; x += RF.r(14, 30)) {
    const y = along([[-20, 590], [200, 560], [420, 580], [620, 600], [760, 612], [900, 604], [1100, 600]], x, 0);
    ctx.fill(blob(RF, x, y - 4, RF.r(5, 9), RF.r(6, 12), 0.15, 8));
  }

  const lights: Light[] = [];

  // castle hill
  const RH = rng(13);
  const hill = land(RH, HILL_TOP, 2);
  ctx.fillStyle = vgrad(ctx, 460, 1000, [[0, '#3a6f70'], [0.5, '#2c5b63'], [1, TEAL_DK]]);
  ctx.fill(hill);
  ctx.save();
  ctx.clip(hill);
  fields(ctx, RH, 640, 1640, [540, 620, 715, 825, 960], 1180);
  brush(ctx, RH, 600, 470, 1000, 500, 260, 'rgba(20,50,60,0.35)', 16, 2.2, -0.3);
  brush(ctx, RH, 600, 470, 1000, 300, 90, 'rgba(140,190,170,0.25)', 14, 2, -0.3);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 2;
  ctx.stroke(smooth(wobble(RH, HILL_TOP, 1.5, 30, false), false));
  ctx.restore();

  // trees behind the castle on the hill crest
  const RT = rng(14);
  for (const [x, y] of [[1400, 512], [1440, 520], [1480, 530], [935, 505], [1540, 548], [1580, 556]] as Pt[]) coneTree(ctx, RT, x, y, 0.9);

  ctx.save();
  ctx.translate(1150, 505);
  ctx.scale(0.88, 0.88);
  ctx.translate(-1150, -505);
  castle(ctx, rng(15));
  ctx.restore();

  // winding path up to the gate
  const PATH: Pt[] = [[850, 846], [910, 826], [990, 800], [1040, 768], [990, 738], [940, 708], [990, 672], [1070, 640], [1110, 608], [1070, 578], [1060, 548], [1110, 520], [1152, 500]];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 15;
  const pathP = smooth(wobble(RH, PATH, 1.2, 24, false), false);
  ctx.stroke(pathP);
  ctx.strokeStyle = '#d6b7a8';
  ctx.lineWidth = 11;
  ctx.stroke(pathP);
  ctx.strokeStyle = '#efd2b8';
  ctx.lineWidth = 3;
  ctx.translate(-2, -2);
  ctx.stroke(pathP);
  ctx.restore();

  // hill-side: orchard, hamlet along the path, a farm; back to front
  const RHH = rng(16);
  const HILL_HOUSES: Array<[number, number, number]> = [[1135, 628, 0.58], [868, 688, 0.62], [1300, 712, 0.72], [1395, 735, 0.95], [1095, 782, 0.74], [1290, 860, 0.86], [1035, 886, 0.88]];
  // little lanes from each door to the main path
  ctx.save();
  ctx.lineCap = 'round';
  for (const [hx, hy, hs] of HILL_HOUSES) {
    const door: Pt = [hx + 34 * hs, hy + 3];
    let best = PATH[0]!;
    for (const p of PATH) if (Math.hypot(p[0] - door[0], p[1] - door[1]) < Math.hypot(best[0] - door[0], best[1] - door[1])) best = p;
    if (Math.hypot(best[0] - door[0], best[1] - door[1]) > 150) continue;
    const mid: Pt = [(door[0] + best[0]) / 2 + RHH.r(-15, 15), Math.max(door[1], best[1]) + 12];
    const lane = smooth([door, mid, best], false);
    ctx.strokeStyle = 'rgba(28,22,54,0.8)';
    ctx.lineWidth = 7 * hs + 2;
    ctx.stroke(lane);
    ctx.strokeStyle = '#b99a9e';
    ctx.lineWidth = 5 * hs;
    ctx.stroke(lane);
  }
  ctx.restore();
  for (let r = 0; r < 3; r++) {
    for (let x = 1370 + r * 12; x < 1580; x += RT.r(40, 50)) roundTree(ctx, RT, x, 600 + r * 30 + (x - 1370) * 0.12, 0.42 + r * 0.04, '#3a7a6a', TEAL_DK, '#6aa58c');
  }
  for (const [x, y, s] of [[1395, 512, 0.8], [1428, 522, 1.0], [1452, 515, 0.75], [1500, 535, 0.9], [1585, 556, 1.1], [1255, 548, 0.6], [918, 548, 0.7]] as Array<[number, number, number]>) coneTree(ctx, RT, x, y, s);
  house(ctx, RHH, 1135, 628, 0.58, lights);
  roundTree(ctx, RT, 1240, 640, 0.7);
  house(ctx, RHH, 868, 688, 0.62, lights);
  house(ctx, RHH, 1300, 712, 0.72, lights);
  house(ctx, RHH, 1395, 735, 0.95, lights);
  coneTree(ctx, RT, 1090, 712, 0.9);
  house(ctx, RHH, 1095, 782, 0.74, lights);
  roundTree(ctx, RT, 1215, 790, 0.95);
  coneTree(ctx, RT, 1250, 800, 1.05);
  house(ctx, RHH, 1290, 860, 0.86, lights);
  coneTree(ctx, RT, 1450, 850, 1.2);
  roundTree(ctx, RT, 1540, 830, 1.2);
  house(ctx, RHH, 1035, 886, 0.88, lights);
  // bushes along the path
  for (let i = 0; i < PATH.length - 1; i += 1) {
    const p = PATH[i]!;
    const s = 0.6 + (p[1] - 500) / 500;
    ink(ctx, blob(RT, p[0] - 16 * s, p[1] + 10 * s, 9 * s, 6 * s, 0.2, 8), RT.ch(0.5) ? TEAL : '#3a7a6a', INKC, 1.2);
  }
  // lanterns along the path
  for (const i of [1, 3, 5, 7, 9, 11]) {
    const p = PATH[i]!;
    lantern(ctx, RT, p[0] + 11, p[1] + 3, 0.8 + (p[1] - 500) / 450, null);
  }

  // village land (left bank)
  const RV = rng(17);
  const vland = land(RV, VILLAGE_TOP, 2);
  ctx.fillStyle = vgrad(ctx, 530, 1100, [[0, '#407570'], [0.45, '#2f6066'], [1, TEAL_DK]]);
  ctx.fill(vland);
  ctx.save();
  ctx.clip(vland);
  fields(ctx, RV, -60, 700, [560, 630, 710, 800, 920], 120);
  brush(ctx, RV, 0, 530, 660, 600, 220, 'rgba(20,50,60,0.35)', 16, 2.2, 0.25);
  brush(ctx, RV, 0, 530, 660, 250, 70, 'rgba(150,200,175,0.25)', 14, 2, 0.25);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 2;
  ctx.stroke(smooth(wobble(RV, VILLAGE_TOP, 1.5, 30, false), false));
  ctx.restore();

  riverLayer(ctx, rng(18));

  // village lane from the bridge
  const LANE: Pt[] = [[340, 852], [260, 846], [190, 818], [160, 780], [200, 740], [280, 712], [350, 680], [400, 650]];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 16;
  const laneP = smooth(wobble(RV, LANE, 1.2, 24, false), false);
  ctx.stroke(laneP);
  ctx.strokeStyle = '#cfae9e';
  ctx.lineWidth = 12;
  ctx.stroke(laneP);
  ctx.restore();

  // village houses in rows, far to near; trees and gaps between, a church as second landmark
  const rows: Array<[number, number]> = [[598, 0.5], [655, 0.6], [728, 0.72], [808, 0.86], [892, 1.0]];
  let catDone = false;
  rows.forEach(([by, s], ri) => {
    if (ri === 2) {
      // atmospheric haze over the far rows
      ctx.save();
      ctx.clip(vland);
      ctx.fillStyle = vgrad(ctx, 520, 720, [[0, 'rgba(150,130,200,0.42)'], [1, 'rgba(150,130,200,0)']]);
      ctx.fillRect(-60, 500, 760, 230);
      ctx.restore();
    }
    let x = RV.r(-40, 0) + (ri % 2) * 40;
    const limit = leftBank(by) - (ri >= 2 ? 95 : 25);
    while (x < limit) {
      const yb = by + RV.r(-7, 7);
      const w = 90 * s;
      if (x + w > limit) break;
      if (yb < villageTop(x + w / 2) + 14) { x += 30 * s; continue; }
      if (ri === 2 && x > 130 && x < 260 && !catDone) {
        church(ctx, RV, x, yb, s, lights);
        catDone = true;
        x += 190 * s;
        continue;
      }
      if (RV.ch(0.36)) {
        RV.ch(0.55) ? roundTree(ctx, RT, x + 30 * s, yb, s) : coneTree(ctx, RT, x + 20 * s, yb, s);
        x += RV.r(45, 70) * s;
        continue;
      }
      house(ctx, RV, x, yb, s, lights, ri === 4 && x > 100 && x < 260);
      x += RV.r(120, 175) * s;
    }
  });
  // waterfront houses on both banks, their lights fall in the river
  house(ctx, RV, leftBank(770) - 50, 770, 0.8, lights, false, 0.9);
  house(ctx, RV, rightBank(806) + 4, 806, 0.84, lights);
  house(ctx, RV, rightBank(748) + 6, 748, 0.7, lights);
  // downstream: a boathouse on each bank and a little jetty
  house(ctx, RV, leftBank(952) - 70, 952, 1.0, lights, false, 0.95);
  house(ctx, RV, rightBank(934) - 22, 934, 0.92, lights, false, 0.95);
  jetty(ctx, RV, leftBank(985) - 10, 985);

  bridge(ctx, rng(20), lights);
  reflections(ctx, rng(19), lights);

  // bank-side trees and reeds
  const RB = rng(21);
  roundTree(ctx, RB, 560, 700, 0.7);
  coneTree(ctx, RB, 720, 790, 0.85);
  roundTree(ctx, RB, 800, 760, 0.8);
  for (const [x0, y0] of [[330, 905], [250, 975], [880, 975], [930, 1040], [560, 690], [690, 740]] as Pt[]) {
    ctx.save();
    ctx.strokeStyle = TEAL_DK;
    ctx.lineWidth = 2;
    for (let k = 0; k < 7; k++) {
      ctx.beginPath();
      const x = x0 + RB.r(-14, 14);
      ctx.moveTo(x, y0);
      ctx.quadraticCurveTo(x + RB.r(-4, 4), y0 - 14, x + RB.r(-8, 8), y0 - RB.r(18, 30));
      ctx.stroke();
    }
    ctx.restore();
  }

  lilyPads(ctx, RB, 46, [150, 960, 1000, 1195]);
  boat(ctx, RB, 520, 1040, lights);
  reflections(ctx, rng(22), lights.slice(-1));

  ducks(ctx, RB, 735, 1125);
  // right foreground bank
  const RFG = rng(23);
  const FG_R: Pt[] = [[985, 1215], [950, 1120], [958, 1040], [1050, 992], [1200, 975], [1350, 962], [1480, 945], [1660, 935]];
  const fgr = land(RFG, FG_R, 2);
  ctx.fillStyle = vgrad(ctx, 930, 1200, [[0, '#3a7468'], [1, '#183641']]);
  ctx.fill(fgr);
  ctx.save();
  ctx.clip(fgr);
  brush(ctx, RFG, 940, 930, 700, 290, 220, 'rgba(15,40,50,0.4)', 18, 2.5, -1.3);
  brush(ctx, RFG, 940, 930, 700, 120, 80, 'rgba(140,200,170,0.3)', 14, 2, -1.2);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 2.4;
  ctx.stroke(smooth(wobble(RFG, FG_R, 1.5, 30, false), false));
  ctx.restore();
  const fgTop = (x: number) => (x < 1050 ? 992 + (1050 - x) * 0.6 : along(FG_R.slice(3), x, 0));
  // old fence along the bank
  ctx.save();
  ctx.lineCap = 'round';
  const posts: Pt[] = [];
  for (let x = 1300; x < 1640; x += RFG.r(52, 66)) posts.push([x, fgTop(x) + 20 + RFG.r(-3, 3)]);
  for (const k of [0, 1]) {
    ctx.strokeStyle = INKC;
    ctx.lineWidth = 6;
    const rail = posts.map(([x, y]) => [x, y - 18 - k * 16 + RFG.r(-2, 2)] as Pt);
    ctx.stroke(smooth(rail, false));
    ctx.strokeStyle = '#b48f86';
    ctx.lineWidth = 3;
    ctx.stroke(smooth(rail, false));
  }
  for (const [x, y] of posts) ink(ctx, poly(RFG, [[x - 4, y], [x - 4, y - 44], [x, y - 48], [x + 4, y - 44], [x + 4, y]], 0.5), '#9b7a7a', INKC, 1.6);
  ctx.restore();
  grass(ctx, RFG, 960, 1600, fgTop, 170, 32);
  fox(ctx, RFG, 1140, 1028, 1.45);
  // left foreground tuft
  const FG_L: Pt[] = [[-20, 975], [70, 990], [150, 1040], [205, 1115], [240, 1215]];
  const fgl = new Path2D();
  const wl = wobble(RFG, FG_L, 1.5, 24, false);
  fgl.moveTo(-20, 1215);
  for (const q of wl) fgl.lineTo(q[0], q[1]);
  fgl.closePath();
  ink(ctx, fgl, '#24504f', INKC, 2.2);
  ctx.save();
  ctx.clip(fgl);
  brush(ctx, RFG, 0, 970, 240, 240, 60, 'rgba(15,40,50,0.4)', 16, 2.5, -1.3);
  ctx.restore();
  grass(ctx, RFG, 0, 200, (x) => 995 + x * 0.5, 50, 28);

  // flowers in drifts: lupins, daisies, warm cups
  const purples: Array<[string, string]> = [['#7b4fb8', '#a988dc'], ['#9a5cc0', '#c7a4e6'], ['#5e4aa8', '#9089d6'], ['#b0609e', '#de9ac6']];
  const fl: Array<[number, number, number]> = [];
  const drifts: Array<[number, number, number, number, number]> = [
    // cx, cy, rx, ry, count
    [1010, 1110, 60, 70, 9], [1300, 1060, 110, 50, 12], [1480, 1110, 120, 60, 13], [1240, 1170, 140, 30, 10],
    [1560, 1010, 60, 40, 7], [80, 1080, 70, 60, 9], [150, 1170, 70, 30, 6],
  ];
  drifts.forEach(([cx, cy, rx, ry, n], di) => {
    for (let i = 0; i < n; i++) {
      const a = RFG.r(0, TAU), rr = Math.sqrt(RFG());
      fl.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr, di]);
    }
  });
  fl.sort((a, b) => a[1] - b[1]);
  for (const [x, y, di] of fl) {
    if (x > 1080 && x < 1200 && y < 1045) continue; // keep the fox clear
    if (x > 230 && x < 960) continue;
    const k = RFG();
    const sc = 0.75 + (y - 950) / 380;
    if (k < (di % 2 ? 0.55 : 0.4)) {
      const [c, l] = RFG.pick(purples);
      lupin(ctx, RFG, x, y, RFG.r(60, 95) * sc, c, l);
    } else if (k < 0.75) daisy(ctx, RFG, x, y - 20 * sc, 9 * sc);
    else cupFlower(ctx, RFG, x, y - 20 * sc, 10 * sc, RFG.pick(['#f08a5c', '#f2b85b', '#e86a7a']));
  }

  edgeShade(ctx);
  paper(ctx, 20251217, 0.13);
  void R;
}
