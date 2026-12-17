// Piece geometry and baking (piece sprites + shadow sprites).
// Everything geometric is in cell units: one grid cell = 1 x 1, board = [0,cols] x [0,rows].

import { rng, randomEdge, edgePoints, traceEdge, cutePaths, type EdgeParams, type Pt } from './shapes';

export const PAD = 0.4; // room around a cell for tabs
export const CUTE_MARGIN = 0.25; // margin of the cute shape inside its 2x2 block

export interface PieceGeom {
  id: number;
  col: number;
  row: number;
  isSpecial: boolean;
  isBorder: boolean;
  /** home bounds (sprite area) in cell units */
  bx: number;
  by: number;
  bw: number;
  bh: number;
  /** body centre in cell units (the cell centre, or the centre of the cute shape) */
  cx: number;
  cy: number;
  /** visible bounds of the outline (tabs included), in cell units at home */
  vx0: number;
  vy0: number;
  vx1: number;
  vy1: number;
  /** filled outline; the special piece is the union of several sub-paths */
  paths: Path2D[];
  /** areas cut out of the piece (the cute shape, for the 4 block cells) */
  cutout: Path2D[] | null;
  neighbours: number[];
}

export interface EdgeSet {
  /** h[r][c]: horizontal edge at y=r from x=c to c+1 (r = 1..rows-1); null = flat */
  h: (EdgeParams | null)[][];
  /** v[c][r]: vertical edge at x=c from y=r to r+1 (c = 1..cols-1); null = flat */
  v: (EdgeParams | null)[][];
  bc: number;
  br: number;
}

export interface PuzzleGeom {
  cols: number;
  rows: number;
  pieces: PieceGeom[];
  specialId: number;
  bc: number;
  br: number;
}

/** Deterministic edges for a grid, including the cute 2x2 block (tabs pointing out, flat inside). */
export function buildEdges(cols: number, rows: number, seed: number): EdgeSet {
  const rand = rng(seed);
  // warm up the generator a little so neighbouring seeds diverge
  for (let i = 0; i < 4; i++) rand();
  const bc = 1 + Math.floor(rand() * Math.max(1, cols - 3));
  const br = 1 + Math.floor(rand() * Math.max(1, rows - 3));
  const h: (EdgeParams | null)[][] = [];
  const v: (EdgeParams | null)[][] = [];
  for (let r = 0; r <= rows; r++) {
    h[r] = [];
    for (let c = 0; c < cols; c++) h[r][c] = r === 0 || r === rows ? null : randomEdge(rand);
  }
  for (let c = 0; c <= cols; c++) {
    v[c] = [];
    for (let r = 0; r < rows; r++) v[c][r] = c === 0 || c === cols ? null : randomEdge(rand);
  }
  for (let i = 0; i < 2; i++) {
    // border of the block: tabs point out of the block
    h[br][bc + i]!.flip = true;
    h[br + 2][bc + i]!.flip = false;
    v[bc][br + i]!.flip = true;
    v[bc + 2][br + i]!.flip = false;
    // inside the block: flat
    h[br + 1][bc + i] = null;
    v[bc + 1][br + i] = null;
  }
  return { h, v, bc, br };
}

function rev(pts: Pt[]): Pt[] {
  return pts.slice().reverse();
}

type Box = [number, number, number, number];

/** Grow box `b` by the actual curve of an edge (sampled, tighter than the control hull). */
function growByEdge(b: Box, pts: Pt[]) {
  for (let k = 0; k < 3; k++) {
    const p0 = pts[k * 3];
    const p1 = pts[k * 3 + 1];
    const p2 = pts[k * 3 + 2];
    const p3 = pts[k * 3 + 3];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const u = 1 - t;
      const a = u * u * u;
      const bb = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      const x = a * p0[0] + bb * p1[0] + c * p2[0] + d * p3[0];
      const y = a * p0[1] + bb * p1[1] + c * p2[1] + d * p3[1];
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x;
      if (y > b[3]) b[3] = y;
    }
  }
}

function cellPath(e: EdgeSet, c: number, r: number, box?: Box): Path2D {
  const top = edgePoints(e.h[r][c], c, r, true);
  const right = edgePoints(e.v[c + 1][r], c + 1, r, false);
  const bottom = rev(edgePoints(e.h[r + 1][c], c, r + 1, true));
  const left = rev(edgePoints(e.v[c][r], c, r, false));
  if (box) for (const pts of [top, right, bottom, left]) growByEdge(box, pts);
  const p = new Path2D();
  p.moveTo(top[0][0], top[0][1]);
  traceEdge(p, top);
  traceEdge(p, right);
  traceEdge(p, bottom);
  traceEdge(p, left);
  p.closePath();
  return p;
}

export function buildPuzzle(cols: number, rows: number, seed: number, cuteId: string): PuzzleGeom {
  const e = buildEdges(cols, rows, seed);
  const { bc, br } = e;
  const M = CUTE_MARGIN;
  const size = 2 - 2 * M;
  const cute = cutePaths(cuteId, bc + M, br + M, size);
  const specialId = cols * rows;
  const inBlock = (c: number, r: number) => c >= bc && c < bc + 2 && r >= br && r < br + 2;
  const pieces: PieceGeom[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = r * cols + c;
      const nb: number[] = [];
      if (r > 0) nb.push(id - cols);
      if (r < rows - 1) nb.push(id + cols);
      if (c > 0) nb.push(id - 1);
      if (c < cols - 1) nb.push(id + 1);
      const block = inBlock(c, r);
      if (block) nb.push(specialId);
      const box: Box = [c, r, c + 1, r + 1];
      const path = cellPath(e, c, r, box);
      pieces.push({
        id,
        col: c,
        row: r,
        isSpecial: false,
        isBorder: r === 0 || c === 0 || r === rows - 1 || c === cols - 1,
        bx: c - PAD,
        by: r - PAD,
        bw: 1 + 2 * PAD,
        bh: 1 + 2 * PAD,
        cx: c + 0.5,
        cy: r + 0.5,
        vx0: box[0],
        vy0: box[1],
        vx1: box[2],
        vy1: box[3],
        paths: [path],
        cutout: block ? cute : null,
        neighbours: nb,
      });
    }
  }
  const sp = 0.06; // a hair of room for antialiasing / bevel
  pieces.push({
    id: specialId,
    col: bc,
    row: br,
    isSpecial: true,
    isBorder: false,
    bx: bc + M - sp,
    by: br + M - sp,
    bw: size + 2 * sp,
    bh: size + 2 * sp,
    cx: bc + 1,
    cy: br + 1,
    vx0: bc + M,
    vy0: br + M,
    vx1: bc + M + size,
    vy1: br + M + size,
    paths: cute,
    cutout: null,
    neighbours: [br * cols + bc, br * cols + bc + 1, (br + 1) * cols + bc, (br + 1) * cols + bc + 1],
  });
  return { cols, rows, pieces, specialId, bc, br };
}

// ---------------------------------------------------------------------------
// Hit testing

let scratch: CanvasRenderingContext2D | null = null;
function scratchCtx() {
  if (!scratch) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    scratch = c.getContext('2d')!;
  }
  return scratch;
}

/** Is the point (x,y) (cell units, board coordinates of the piece at home) inside the piece? */
export function hitPiece(p: PieceGeom, x: number, y: number): boolean {
  if (x < p.bx || y < p.by || x > p.bx + p.bw || y > p.by + p.bh) return false;
  const ctx = scratchCtx();
  if (!p.paths.some((path) => ctx.isPointInPath(path, x, y))) return false;
  if (p.cutout && p.cutout.some((path) => ctx.isPointInPath(path, x, y))) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Baking

export interface Sprite {
  canvas: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  /** padding of the shadow sprite around the piece bounds, in cell units */
  shadowPad: number;
}

export type BakeImage = HTMLCanvasElement | ImageBitmap;

/** Part of the image that maps onto the board (centre crop to the grid aspect). */
export interface Crop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function cropFor(image: BakeImage, cols: number, rows: number): Crop {
  const iw = image.width;
  const ih = image.height;
  const ga = cols / rows;
  if (iw / ih > ga) {
    const sw = ih * ga;
    return { sx: (iw - sw) / 2, sy: 0, sw, sh: ih };
  }
  const sh = iw / ga;
  return { sx: 0, sy: (ih - sh) / 2, sw: iw, sh };
}

export const MAX_SPRITE = 512;

/** Largest bake scale (device px per cell) so a sprite stays within MAX_SPRITE. */
export function capScale(geom: PuzzleGeom, scale: number) {
  let maxB = 0;
  for (const p of geom.pieces) maxB = Math.max(maxB, p.bw, p.bh);
  return Math.max(4, Math.min(scale, MAX_SPRITE / maxB));
}

export class Baker {
  private mask = document.createElement('canvas');
  private tmp = document.createElement('canvas');

  private ensure(c: HTMLCanvasElement, w: number, h: number) {
    if (c.width < w || c.height < h) {
      c.width = Math.max(c.width, w);
      c.height = Math.max(c.height, h);
    }
  }

  /**
   * Bake one sprite. `reuse` (old sprite) is recycled to save allocations. With `keepShadow` the
   * reused sprite's shadow is kept as it is (soft anyway; saves the blur and memory when zooming).
   */
  bakePiece(
    geom: PuzzleGeom,
    p: PieceGeom,
    image: BakeImage,
    crop: Crop,
    scale: number,
    reuse?: Sprite,
    keepShadow = false,
  ): Sprite {
    const W = Math.ceil(p.bw * scale);
    const H = Math.ceil(p.bh * scale);
    const toPx = (ctx: CanvasRenderingContext2D) => ctx.setTransform(scale, 0, 0, scale, -p.bx * scale, -p.by * scale);

    // --- mask
    this.ensure(this.mask, W, H);
    const m = this.mask.getContext('2d')!;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, W + 2, H + 2);
    toPx(m);
    m.fillStyle = '#000';
    for (const path of p.paths) m.fill(path);
    if (p.cutout) {
      m.globalCompositeOperation = 'destination-out';
      for (const path of p.cutout) m.fill(path);
      m.globalCompositeOperation = 'source-over';
    }
    m.setTransform(1, 0, 0, 1, 0, 0);

    // --- piece
    const canvas = reuse?.canvas ?? document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    g.drawImage(this.mask, 0, 0, W, H, 0, 0, W, H);
    g.globalCompositeOperation = 'source-in';
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    // only the part of the image under the sprite
    const kx = crop.sw / geom.cols;
    const ky = crop.sh / geom.rows;
    const x0 = Math.max(0, p.bx);
    const y0 = Math.max(0, p.by);
    const x1 = Math.min(geom.cols, p.bx + p.bw);
    const y1 = Math.min(geom.rows, p.by + p.bh);
    if (x1 > x0 && y1 > y0) {
      g.drawImage(
        image,
        crop.sx + x0 * kx,
        crop.sy + y0 * ky,
        (x1 - x0) * kx,
        (y1 - y0) * ky,
        (x0 - p.bx) * scale,
        (y0 - p.by) * scale,
        (x1 - x0) * scale,
        (y1 - y0) * scale,
      );
    }

    // --- bevel (no strokes): dark rim bottom-right, light rim top-left
    const d = Math.max(1, 0.03 * scale);
    this.ensure(this.tmp, W, H);
    const t = this.tmp.getContext('2d')!;
    const rim = (color: string, off: number) => {
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalCompositeOperation = 'source-over';
      t.clearRect(0, 0, W + 2, H + 2);
      t.fillStyle = color;
      t.fillRect(0, 0, W, H);
      t.globalCompositeOperation = 'destination-out';
      t.drawImage(this.mask, 0, 0, W, H, off, off, W, H);
      g.globalCompositeOperation = 'source-atop';
      g.drawImage(this.tmp, 0, 0, W, H, 0, 0, W, H);
    };
    // two widths each: a crisp rim plus a softer wider band
    rim('rgba(40,22,8,0.16)', -d * 2.2);
    rim('rgba(40,22,8,0.24)', -d);
    rim('rgba(255,250,240,0.14)', d * 2.2);
    rim('rgba(255,250,240,0.32)', d);
    g.globalCompositeOperation = 'source-over';

    if (keepShadow && reuse) return { canvas, shadow: reuse.shadow, shadowPad: reuse.shadowPad };

    // --- shadow sprite (half resolution, blurred once here)
    const half = 0.5;
    const blur = Math.max(2, 0.08 * scale * half);
    const padPx = Math.ceil(blur * 1.6);
    const SW = Math.ceil(W * half) + padPx * 2;
    const SH = Math.ceil(H * half) + padPx * 2;
    const shadow = reuse?.shadow ?? document.createElement('canvas');
    shadow.width = SW;
    shadow.height = SH;
    const s = shadow.getContext('2d')!;
    s.clearRect(0, 0, SW, SH);
    const far = SW + SH + 1000;
    s.shadowColor = 'rgba(45,28,12,0.42)';
    s.shadowBlur = blur;
    s.shadowOffsetX = far;
    s.drawImage(this.mask, 0, 0, W, H, padPx - far, padPx, W * half, H * half);
    s.shadowColor = 'transparent';
    s.shadowBlur = 0;
    s.shadowOffsetX = 0;

    return { canvas, shadow, shadowPad: padPx / (scale * half) };
  }

  /** Free the temporary canvases. */
  destroy() {
    this.mask.width = this.mask.height = 0;
    this.tmp.width = this.tmp.height = 0;
  }
}

/** Free a sprite's canvases. */
export function freeSprite(s: Sprite) {
  s.canvas.width = s.canvas.height = 0;
  s.shadow.width = s.shadow.height = 0;
}
