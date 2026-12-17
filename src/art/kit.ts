// Shared toolkit for Puzzlepal's built-in puzzle pictures.
// Style: hand-made storybook (gouache / screen-print feel), NOT glossy digital painting.
//   - limited palette per scene (6-8 hues + one warm light colour)
//   - shapes drawn with a small seeded wobble, never perfect circles or ruler lines
//   - flat fills, slightly mis-registered against a thin ink line
//   - paper grain over everything, one focal light, background detail calmer than foreground
// Every picture is deterministic: same seed, same image, no network, no image files.

export const W = 1600;
export const H = 1200;
export const TAU = Math.PI * 2;
export type Ctx = CanvasRenderingContext2D;

export interface Rnd {
  (): number;
  r(a: number, b: number): number;
  i(a: number, b: number): number;
  pick<T>(arr: readonly T[]): T;
  ch(p: number): boolean;
}

export function rng(seed: number): Rnd {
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

export type Pt = [number, number];

/** Subdivide a polyline and nudge every point a little: a hand-drawn line instead of a ruler line. */
export function wobble(R: Rnd, pts: Pt[], amp = 1.6, step = 18, closed = true): Pt[] {
  const out: Pt[] = [];
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      out.push([x0 + (x1 - x0) * t + R.r(-amp, amp), y0 + (y1 - y0) * t + R.r(-amp, amp)]);
    }
  }
  if (!closed) out.push(pts[pts.length - 1]!);
  return out;
}

/** Smooth path through points (quadratic midpoints). */
export function smooth(pts: Pt[], closed = true): Path2D {
  const p = new Path2D();
  if (pts.length < 2) return p;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (closed) {
    const m0 = mid(pts[pts.length - 1]!, pts[0]!);
    p.moveTo(m0[0], m0[1]);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const m = mid(a, pts[(i + 1) % pts.length]!);
      p.quadraticCurveTo(a[0], a[1], m[0], m[1]);
    }
    p.closePath();
  } else {
    p.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const m = mid(pts[i]!, pts[i + 1]!);
      p.quadraticCurveTo(pts[i]![0], pts[i]![1], m[0], m[1]);
    }
    const l = pts[pts.length - 1]!;
    p.lineTo(l[0], l[1]);
  }
  return p;
}

/** Straight-edged shape (buildings, roofs) with a slight hand wobble; corners stay crisp. */
export function poly(R: Rnd, pts: Pt[], amp = 1.2): Path2D {
  const p = new Path2D();
  const w = wobble(R, pts, amp, 22, true);
  p.moveTo(w[0]![0], w[0]![1]);
  for (let i = 1; i < w.length; i++) p.lineTo(w[i]![0], w[i]![1]);
  p.closePath();
  return p;
}

/** Irregular round blob (tree crowns, bushes, moon, clouds). */
export function blob(R: Rnd, cx: number, cy: number, rx: number, ry: number, irregular = 0.08, n = 0): Path2D {
  const k = n || Math.max(10, Math.round((rx + ry) / 7));
  const ph = R.r(0, TAU);
  const pts: Pt[] = [];
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU;
    const f = 1 + Math.sin(a * 3 + ph) * irregular * 0.5 + R.r(-irregular, irregular);
    pts.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]);
  }
  return smooth(pts, true);
}

/** Flat fill plus thin ink line, with the fill shifted a touch (screen-print mis-registration). */
export function ink(ctx: Ctx, path: Path2D, fill: string | CanvasGradient | CanvasPattern, line?: string, lw = 2.2, shift: Pt = [1.5, -1]) {
  ctx.save();
  ctx.translate(shift[0], shift[1]);
  ctx.fillStyle = fill;
  ctx.fill(path);
  ctx.restore();
  if (line) {
    ctx.save();
    ctx.strokeStyle = line;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(path);
    ctx.restore();
  }
}

/** Dry-brush texture inside the current clip: short strokes in a darker/lighter tone. */
export function brush(ctx: Ctx, R: Rnd, x: number, y: number, w: number, h: number, n: number, col: string, len = 14, lw = 2, ang = 0) {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const px = x + R() * w;
    const py = y + R() * h;
    const a = ang + R.r(-0.35, 0.35);
    const l = len * R.r(0.5, 1.2);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    ctx.stroke();
  }
  ctx.restore();
}

/** Soft light pool, used sparingly (one focal light per scene, plus small window glows). */
export function glow(ctx: Ctx, x: number, y: number, r: number, col: string, alpha = 0.5) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

/** Vertical gradient helper. */
export function vgrad(ctx: Ctx, y0: number, y1: number, stops: Array<[number, string]>): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [t, c] of stops) g.addColorStop(t, c);
  return g;
}

/** Paper grain + faint fibres over the whole picture. Call last. */
export function paper(ctx: Ctx, seed: number, amount = 0.09) {
  const R = rng(seed ^ 0x9e3779b9);
  const s = 256;
  const t = document.createElement('canvas');
  t.width = t.height = s;
  const tc = t.getContext('2d')!;
  const img = tc.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    const v = 128 + (R() - 0.5) * 120 + (R() - 0.5) * 40;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  tc.putImageData(img, 0, 0);
  const pat = ctx.createPattern(t, 'repeat')!;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = amount;
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
  t.width = t.height = 0;
  // fibres
  ctx.save();
  ctx.globalAlpha = amount * 0.35;
  ctx.strokeStyle = '#fff8e8';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 260; i++) {
    const x = R() * ctx.canvas.width;
    const y = R() * ctx.canvas.height;
    const a = R() * TAU;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * 6 + R.r(-3, 3), y + Math.sin(a) * 6, x + Math.cos(a) * 14, y + Math.sin(a) * 14);
    ctx.stroke();
  }
  ctx.restore();
}

/** Edge darkening that stays subtle (print-like, not a photo vignette). */
export function edgeShade(ctx: Ctx, col = 'rgba(20,16,40,0.28)') {
  const c = ctx.canvas;
  const g = ctx.createRadialGradient(c.width / 2, c.height / 2, c.height * 0.45, c.width / 2, c.height / 2, c.width * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
}
