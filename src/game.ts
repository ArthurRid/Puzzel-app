// The play screen: one canvas with board, tray, dragging, snapping, groups and the celebration.

import { sfx } from './audio';
import { CUTE_SHAPES, rng, edgePoints, traceEdge } from './shapes';
import {
  buildPuzzle,
  buildEdges,
  hitPiece,
  Baker,
  capScale,
  cropFor,
  freeSprite,
  PAD,
  type Crop,
  type PieceGeom,
  type PuzzleGeom,
  type Sprite,
} from './puzzle';

export type PuzzleImage = HTMLCanvasElement | ImageBitmap; // max 2048px on the long side

export interface GameOptions {
  image: PuzzleImage;
  cols: number;
  rows: number;
  seed: number;
  cuteId: string;
  onNearlyDone(): void;
  onCuteFound(name: string): void;
  onComplete(): void;
}

type PState = 'tray' | 'loose' | 'locked';

interface PieceRT {
  g: PieceGeom;
  state: PState;
  /** position of the sprite bounds' top-left, in cell units relative to the board origin */
  x: number;
  y: number;
  group: number;
  /** glide: visual offset that decays to 0 */
  ox: number;
  oy: number;
  at0: number;
  /** visual x in the tray content (px), eases to its slot */
  tx: number | null;
  /** offset from the pointer while dragging (cell units) */
  dx: number;
  dy: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  vr: number;
  w: number;
  h: number;
  color: string;
}

type Mode = 'none' | 'press' | 'scroll' | 'drag' | 'tapPlace';

const GLIDE_MS = 140;
const BG_TOP = '#f1e6d4';
const BG_BOTTOM = '#e7d6bd';
const CONFETTI = ['#e07a5f', '#f2cc8f', '#81b29a', '#f4a261', '#e9c46a', '#d4a373', '#c97c5d', '#fff3e0'];

const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const now = () => performance.now();

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.beginPath();
  const rr = Array.isArray(r) ? r : [r, r, r, r];
  if ((ctx as any).roundRect) (ctx as any).roundRect(x, y, w, h, rr);
  else {
    const [a, b, c, d] = rr;
    ctx.moveTo(x + a, y);
    ctx.lineTo(x + w - b, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + b);
    ctx.lineTo(x + w, y + h - c);
    ctx.quadraticCurveTo(x + w, y + h, x + w - c, y + h);
    ctx.lineTo(x + d, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - d);
    ctx.lineTo(x, y + a);
    ctx.quadraticCurveTo(x, y, x + a, y);
    ctx.closePath();
  }
}

export class Game {
  private stage: HTMLElement;
  private opts: GameOptions;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private geom: PuzzleGeom;
  private crop: Crop;
  private baker = new Baker();
  private sprites: Sprite[] = [];
  private bakedScale = 0;
  private pieces: PieceRT[] = [];
  private groups = new Map<number, number[]>();
  private nextGroup = 1;
  private z: number[] = []; // loose piece ids, bottom to top
  private tray: number[] = []; // all tray piece ids, in order
  private settling: number[] = [];

  // layout (CSS px)
  private W = 0;
  private H = 0;
  private dpr = 1;
  private trayH = 120;
  private playH = 0;
  private boardX = 0;
  private boardY = 0;
  private boardW = 0;
  private boardH = 0;
  private cellPx = 1;
  private trayScale = 0.6;
  private spacing = 60;
  private trayScroll = 0;
  private trayVel = 0;
  private trayTarget: number | null = null;

  private bg = document.createElement('canvas');
  private lock = document.createElement('canvas');

  // input
  private pointerId: number | null = null;
  private mode: Mode = 'none';
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private lastT = 0;
  private moved = 0;
  private pressId = -1;
  private scrollStart = 0;
  private dragGroup = -1;
  private dragFromTray = false;
  private selected: number | null = null;

  // flags / effects
  private edgeFilter = false;
  private preview = false;
  private hintId: number | null = null;
  private hintT0 = 0;
  private nearlyFired = false;
  private celebT0 = 0;
  private completeFired = false;
  private confetti: Particle[] = [];
  private lastFrame = 0;

  private raf = 0;
  private dirty = false;
  private ro: ResizeObserver;
  private rebakeTimer = 0;
  private destroyed = false;

  constructor(stage: HTMLElement, opts: GameOptions) {
    this.stage = stage;
    this.opts = opts;
    this.geom = buildPuzzle(opts.cols, opts.rows, opts.seed, opts.cuteId);
    this.crop = cropFor(opts.image, opts.cols, opts.rows);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'game-canvas';
    Object.assign(this.canvas.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: '100%',
      height: '100%',
      display: 'block',
      touchAction: 'none',
      userSelect: 'none',
      webkitUserSelect: 'none',
    } as Partial<CSSStyleDeclaration>);
    (this.canvas.style as any).webkitTouchCallout = 'none';
    if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
    stage.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    for (const g of this.geom.pieces) {
      this.pieces.push({ g, state: 'tray', x: g.bx, y: g.by, group: 0, ox: 0, oy: 0, at0: 0, tx: null, dx: 0, dy: 0 });
    }
    // shuffled tray order (seeded)
    const rand = rng((opts.seed ^ 0x5bd1e995) >>> 0);
    const order = this.pieces.map((p) => p.g.id);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    this.tray = order;

    this.layout();
    this.bake();

    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onCancel);
    this.canvas.addEventListener('lostpointercapture', this.onLost);
    this.canvas.addEventListener('touchstart', this.prevent, { passive: false });
    this.canvas.addEventListener('touchmove', this.prevent, { passive: false });
    this.canvas.addEventListener('contextmenu', this.prevent);

    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(stage);

    if (import.meta.env?.DEV) (window as any).__game = this;
    this.invalidate();
  }

  // -------------------------------------------------------------------------
  // public API

  setPreview(on: boolean) {
    this.preview = on;
    this.invalidate();
  }

  setEdgeFilter(on: boolean) {
    this.edgeFilter = on;
    if (this.selected !== null && !this.visibleTray().includes(this.selected)) this.selected = null;
    for (const id of this.tray) this.pieces[id].tx = null;
    this.trayScroll = clamp(this.trayScroll, 0, this.maxScroll());
    this.invalidate();
  }

  hint() {
    if (this.celebT0) return;
    let id: number | null = null;
    const vis = this.visibleTray();
    if (this.selected !== null && this.pieces[this.selected].state === 'tray') id = this.selected;
    else if (vis.length) id = vis[Math.floor(Math.random() * vis.length)];
    else if (this.tray.length) {
      this.setEdgeFilter(false);
      id = this.tray[Math.floor(Math.random() * this.tray.length)];
    } else {
      const loose = this.pieces.filter((p) => p.state === 'loose');
      if (loose.length) id = loose[Math.floor(Math.random() * loose.length)].g.id;
    }
    if (id === null) return;
    if (this.pieces[id].state === 'tray') {
      this.selected = id;
      const i = this.visibleTray().indexOf(id);
      this.trayTarget = clamp(this.trayContentX(i) - this.W / 2, 0, this.maxScroll());
      this.trayVel = 0;
    }
    this.hintId = id;
    this.hintT0 = now();
    sfx.tick();
    this.invalidate();
  }

  tidy() {
    if (this.celebT0) return;
    if (this.mode === 'drag') this.endPointer();
    const loose = this.z.slice();
    if (!loose.length) return;
    for (const id of loose) {
      const p = this.pieces[id];
      p.state = 'tray';
      p.group = 0;
      p.tx = null;
      p.ox = p.oy = 0;
      this.tray.push(id);
    }
    this.z = [];
    this.groups.clear();
    sfx.plop();
    this.invalidate();
  }

  piecesLeft() {
    let n = 0;
    for (const p of this.pieces) if (p.state !== 'locked') n++;
    return n;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.rebakeTimer);
    this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.canvas.removeEventListener('lostpointercapture', this.onLost);
    this.canvas.removeEventListener('touchstart', this.prevent);
    this.canvas.removeEventListener('touchmove', this.prevent);
    this.canvas.removeEventListener('contextmenu', this.prevent);
    for (const s of this.sprites) freeSprite(s);
    this.sprites = [];
    this.baker.destroy();
    this.bg.width = this.bg.height = 0;
    this.lock.width = this.lock.height = 0;
    this.canvas.width = this.canvas.height = 0;
    this.canvas.remove();
    if ((window as any).__game === this) (window as any).__game = undefined;
  }

  // -------------------------------------------------------------------------
  // layout & baking

  private onResize() {
    if (this.destroyed) return;
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    if (w === this.W && h === this.H && this.dpr === (window.devicePixelRatio || 1)) return;
    this.layout();
    this.repaintLocked();
    this.invalidate();
    clearTimeout(this.rebakeTimer);
    this.rebakeTimer = window.setTimeout(() => {
      if (this.destroyed) return;
      const s = this.targetScale();
      if (Math.abs(s - this.bakedScale) / this.bakedScale > 0.01) {
        this.bake();
        this.invalidate();
      }
    }, 150);
  }

  private layout() {
    const W = Math.max(1, this.stage.clientWidth);
    const H = Math.max(1, this.stage.clientHeight);
    this.W = W;
    this.H = H;
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.trayH = Math.round(Math.min(H * 0.35, Math.max(120, H * 0.18)));
    this.playH = H - this.trayH;
    const { cols, rows } = this.geom;
    const aspect = cols / rows;
    const maxW = W * 0.82;
    const maxH = this.playH * 0.82;
    const bw = Math.min(maxW, maxH * aspect);
    this.boardW = bw;
    this.boardH = bw / aspect;
    this.boardX = (W - this.boardW) / 2;
    this.boardY = (this.playH - this.boardH) / 2;
    this.cellPx = this.boardW / cols;
    const pieceH = (1 + 2 * PAD) * this.cellPx;
    const wanted = Math.min(this.trayH - 24, Math.max(pieceH * 0.8, 100));
    this.trayScale = wanted / pieceH;
    this.spacing = 0.8 * (1 + 2 * PAD) * this.cellPx * this.trayScale;
    this.trayScroll = clamp(this.trayScroll, 0, this.maxScroll());
    for (const id of this.tray) this.pieces[id].tx = null;

    // background + board (cached)
    const dpr = this.dpr;
    this.bg.width = this.canvas.width;
    this.bg.height = this.canvas.height;
    const b = this.bg.getContext('2d')!;
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    const grad = b.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, BG_TOP);
    grad.addColorStop(1, BG_BOTTOM);
    b.fillStyle = grad;
    b.fillRect(0, 0, W, H);
    // soft vignette
    const vg = b.createRadialGradient(W / 2, this.playH / 2, Math.min(W, H) * 0.3, W / 2, this.playH / 2, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(255,250,240,0.35)');
    vg.addColorStop(1, 'rgba(120,80,40,0.10)');
    b.fillStyle = vg;
    b.fillRect(0, 0, W, H);
    // board
    const { boardX: x, boardY: y, boardW: w, boardH: h } = this;
    b.save();
    b.shadowColor = 'rgba(255,255,255,0.7)';
    b.shadowOffsetY = 1.5;
    b.shadowBlur = 0;
    roundRect(b, x, y, w, h, 6);
    b.fillStyle = '#f8f0e2';
    b.fill();
    b.restore();
    b.save();
    roundRect(b, x, y, w, h, 6);
    b.clip();
    b.shadowColor = 'rgba(110,70,30,0.30)';
    b.shadowBlur = 14;
    b.shadowOffsetY = 3;
    b.lineWidth = 20;
    b.strokeStyle = 'rgba(0,0,0,1)';
    roundRect(b, x - 10, y - 10, w + 20, h + 20, 14);
    b.stroke();
    b.restore();

    // locked layer
    this.lock.width = Math.max(1, Math.round(this.boardW * dpr));
    this.lock.height = Math.max(1, Math.round(this.boardH * dpr));

    // keep loose pieces reachable
    for (const gid of this.groups.keys()) this.clampGroup(gid, false);
  }

  private targetScale() {
    return capScale(this.geom, this.cellPx * this.dpr);
  }

  private bake() {
    const scale = this.targetScale();
    this.bakedScale = scale;
    const old = this.sprites;
    this.sprites = this.geom.pieces.map((p, i) => this.baker.bakePiece(this.geom, p, this.opts.image, this.crop, scale, old[i]));
    this.repaintLocked();
  }

  private repaintLocked() {
    const c = this.lock.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.lock.width, this.lock.height);
    if (!this.sprites.length) return;
    const k = this.lock.width / this.geom.cols;
    c.setTransform(k, 0, 0, this.lock.height / this.geom.rows, 0, 0);
    for (const p of this.pieces) {
      if (p.state === 'locked' && !this.settling.includes(p.g.id)) this.paintLocked(p, c);
    }
  }

  private paintLocked(p: PieceRT, c?: CanvasRenderingContext2D) {
    if (!c) {
      c = this.lock.getContext('2d')!;
      c.setTransform(this.lock.width / this.geom.cols, 0, 0, this.lock.height / this.geom.rows, 0, 0);
    }
    const g = p.g;
    c.drawImage(this.sprites[g.id].canvas, g.bx, g.by, g.bw, g.bh);
  }

  // -------------------------------------------------------------------------
  // tray helpers

  private visibleTray() {
    if (!this.edgeFilter) return this.tray;
    return this.tray.filter((id) => this.pieces[id].g.isBorder || this.pieces[id].g.isSpecial);
  }

  private trayTop() {
    let off = 0;
    if (this.celebT0) off = easeOut(clamp((now() - this.celebT0) / 500, 0, 1)) * (this.trayH + 20);
    return this.H - this.trayH + off;
  }

  private trayContentX(i: number) {
    return 20 + i * this.spacing + this.spacing / 2;
  }

  private maxScroll() {
    const n = this.visibleTray().length;
    return Math.max(0, 40 + n * this.spacing - this.W);
  }

  /** index into visibleTray under x, or -1 */
  private trayHitIndex(x: number) {
    const vis = this.visibleTray();
    const cx = x + this.trayScroll;
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < vis.length; i++) {
      const p = this.pieces[vis[i]];
      const px = p.tx ?? this.trayContentX(i);
      const d = Math.abs(px - cx);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return bd <= this.spacing * 0.6 ? best : -1;
  }

  private trayInsertIndex(x: number) {
    const vis = this.visibleTray();
    const i = clamp(Math.round((x + this.trayScroll - 20) / this.spacing), 0, vis.length);
    // map to an index into the full tray list
    if (i >= vis.length) return this.tray.length;
    return this.tray.indexOf(vis[i]);
  }

  // -------------------------------------------------------------------------
  // piece helpers

  private visual(p: PieceRT, t: number): [number, number] {
    if (!p.at0) return [p.x, p.y];
    const k = (t - p.at0) / GLIDE_MS;
    if (k >= 1) {
      p.at0 = 0;
      p.ox = p.oy = 0;
      return [p.x, p.y];
    }
    const f = Math.pow(1 - k, 3);
    return [p.x + p.ox * f, p.y + p.oy * f];
  }

  /** Move a piece; with glide the visual position tweens from where it is now. */
  private moveTo(p: PieceRT, x: number, y: number, glide: boolean) {
    if (glide) {
      const [vx, vy] = this.visual(p, now());
      p.ox = vx - x;
      p.oy = vy - y;
      p.at0 = Math.abs(p.ox) + Math.abs(p.oy) > 1e-4 ? now() : 0;
    } else {
      p.at0 = 0;
      p.ox = p.oy = 0;
    }
    p.x = x;
    p.y = y;
  }

  private toCell(x: number, y: number): [number, number] {
    return [(x - this.boardX) / this.cellPx, (y - this.boardY) / this.cellPx];
  }

  private hitLoose(x: number, y: number): number | null {
    const [cx, cy] = this.toCell(x, y);
    for (let i = this.z.length - 1; i >= 0; i--) {
      const p = this.pieces[this.z[i]];
      if (hitPiece(p.g, cx - p.x + p.g.bx, cy - p.y + p.g.by)) return p.g.id;
    }
    // forgiving second pass: the piece body within a small margin
    const m = Math.max(0.12, 10 / this.cellPx);
    for (let i = this.z.length - 1; i >= 0; i--) {
      const p = this.pieces[this.z[i]];
      const half = p.g.isSpecial ? (p.g.bw - 0.12) / 2 : 0.5;
      const bx = p.x + p.g.cx - p.g.bx;
      const by = p.y + p.g.cy - p.g.by;
      if (Math.abs(cx - bx) < half + m && Math.abs(cy - by) < half + m) return p.g.id;
    }
    return null;
  }

  private newGroup(ids: number[]) {
    const gid = this.nextGroup++;
    this.groups.set(gid, ids.slice());
    for (const id of ids) this.pieces[id].group = gid;
    return gid;
  }

  private raise(gid: number) {
    const members = this.groups.get(gid)!;
    const set = new Set(members);
    this.z = this.z.filter((id) => !set.has(id));
    this.z.push(...members);
  }

  private clampGroup(gid: number, glide: boolean) {
    const members = this.groups.get(gid);
    if (!members) return;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const id of members) {
      const p = this.pieces[id];
      const half = p.g.isSpecial ? 0.75 : 0.5;
      const cx = p.x + p.g.cx - p.g.bx;
      const cy = p.y + p.g.cy - p.g.by;
      x0 = Math.min(x0, cx - half);
      x1 = Math.max(x1, cx + half);
      y0 = Math.min(y0, cy - half);
      y1 = Math.max(y1, cy + half);
    }
    const m = 6 / this.cellPx;
    const [ax0, ay0] = this.toCell(0, 0);
    const [ax1, ay1] = this.toCell(this.W, this.playH);
    const fit = (lo: number, hi: number, a: number, b: number) => {
      if (hi - lo > b - a - 2 * m) return (a + b) / 2 - (lo + hi) / 2;
      if (lo < a + m) return a + m - lo;
      if (hi > b - m) return b - m - hi;
      return 0;
    };
    const dx = fit(x0, x1, ax0, ax1);
    const dy = fit(y0, y1, ay0, ay1);
    if (dx || dy) for (const id of members) this.moveTo(this.pieces[id], this.pieces[id].x + dx, this.pieces[id].y + dy, glide);
  }

  // -------------------------------------------------------------------------
  // input

  private prevent = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };

  private local(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private onDown = (e: PointerEvent) => {
    if (this.pointerId !== null || this.celebT0 || this.preview) return;
    if (e.button !== undefined && e.button > 0) return;
    this.pointerId = e.pointerId;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const [x, y] = this.local(e);
    this.downX = this.lastX = x;
    this.downY = this.lastY = y;
    this.lastT = now();
    this.moved = 0;
    this.trayVel = 0;
    this.trayTarget = null;
    if (y >= this.trayTop()) {
      const i = this.trayHitIndex(x);
      if (i >= 0) {
        this.mode = 'press';
        this.pressId = this.visibleTray()[i];
      } else {
        this.mode = 'scroll';
        this.scrollStart = this.trayScroll;
      }
    } else {
      const id = this.hitLoose(x, y);
      if (id !== null) {
        this.startDrag(this.pieces[id].group, x, y, false);
      } else {
        this.mode = this.selected !== null ? 'tapPlace' : 'none';
      }
    }
    this.invalidate();
  };

  private startDrag(gid: number, x: number, y: number, fromTray: boolean) {
    this.mode = 'drag';
    this.dragGroup = gid;
    this.dragFromTray = fromTray;
    const [cx, cy] = this.toCell(x, y);
    for (const id of this.groups.get(gid)!) {
      const p = this.pieces[id];
      const [vx, vy] = this.visual(p, now());
      p.x = vx;
      p.y = vy;
      p.at0 = 0;
      p.ox = p.oy = 0;
      p.dx = p.x - cx;
      p.dy = p.y - cy;
    }
    this.raise(gid);
    if (this.hintId !== null && this.groups.get(gid)!.includes(this.hintId)) this.hintId = null;
  }

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    const [x, y] = this.local(e);
    const t = now();
    this.moved = Math.max(this.moved, Math.hypot(x - this.downX, y - this.downY));
    switch (this.mode) {
      case 'press': {
        const dx = x - this.downX;
        const dy = y - this.downY;
        if (-dy > 15 && Math.abs(dy) > Math.abs(dx)) this.pullOut(this.pressId, x, y);
        else if (Math.abs(dx) > 10) {
          this.mode = 'scroll';
          this.scrollStart = this.trayScroll + dx;
        }
        break;
      }
      case 'scroll': {
        const ns = clamp(this.scrollStart - (x - this.downX), 0, this.maxScroll());
        const dt = Math.max(1, t - this.lastT);
        this.trayVel = ((ns - this.trayScroll) / dt) * 0.7 + this.trayVel * 0.3;
        this.trayScroll = ns;
        break;
      }
      case 'drag': {
        const [cx, cy] = this.toCell(x, y);
        for (const id of this.groups.get(this.dragGroup)!) {
          const p = this.pieces[id];
          p.x = cx + p.dx;
          p.y = cy + p.dy;
        }
        break;
      }
    }
    this.lastX = x;
    this.lastY = y;
    this.lastT = t;
    this.invalidate();
  };

  private pullOut(id: number, x: number, y: number) {
    const p = this.pieces[id];
    this.tray = this.tray.filter((t) => t !== id);
    if (this.selected === id) this.selected = null;
    p.state = 'loose';
    p.tx = null;
    const [cx, cy] = this.toCell(x, y);
    p.x = cx - (p.g.cx - p.g.bx);
    p.y = cy - (p.g.cy - p.g.by);
    p.at0 = 0;
    const gid = this.newGroup([id]);
    this.z.push(id);
    this.startDrag(gid, x, y, true);
    sfx.pickup();
  }

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    const [x, y] = this.local(e);
    const tap = this.moved < 12;
    switch (this.mode) {
      case 'press':
        if (tap) {
          this.selected = this.selected === this.pressId ? null : this.pressId;
          sfx.tick();
        }
        break;
      case 'scroll':
        if (tap && this.selected !== null) this.selected = null;
        if (now() - this.lastT > 80) this.trayVel = 0;
        break;
      case 'drag':
        if (tap && this.selected !== null && !this.dragFromTray) {
          this.placeSelected(x, y);
        } else this.drop(this.dragGroup, x, y);
        break;
      case 'tapPlace':
        if (tap && this.selected !== null) this.placeSelected(x, y);
        break;
    }
    this.endPointer();
  };

  private onCancel = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    if (this.mode === 'drag') {
      const [, y] = this.local(e);
      if (this.dragFromTray && y >= this.trayTop()) this.toTray(this.dragGroup, this.lastX);
      else this.clampGroup(this.dragGroup, true);
    }
    this.trayVel = 0;
    this.endPointer();
  };

  private onLost = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId) this.onCancel(e);
  };

  private endPointer() {
    if (this.pointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.pointerId);
      } catch {
        /* ignore */
      }
    }
    this.pointerId = null;
    this.mode = 'none';
    this.dragGroup = -1;
    this.dragFromTray = false;
    this.invalidate();
  }

  private placeSelected(x: number, y: number) {
    const id = this.selected!;
    const p = this.pieces[id];
    const vis = this.visibleTray();
    const i = vis.indexOf(id);
    // glide from its tray spot
    const fromX = i >= 0 ? (p.tx ?? this.trayContentX(i)) - this.trayScroll : x;
    const fromY = this.trayTop() + this.trayH / 2;
    this.tray = this.tray.filter((t) => t !== id);
    this.selected = null;
    p.state = 'loose';
    p.tx = null;
    const [fx, fy] = this.toCell(fromX, fromY);
    p.x = fx - (p.g.cx - p.g.bx);
    p.y = fy - (p.g.cy - p.g.by);
    p.at0 = 0;
    const [cx, cy] = this.toCell(x, y);
    this.moveTo(p, cx - (p.g.cx - p.g.bx), cy - (p.g.cy - p.g.by), true);
    p.at0 = now();
    const gid = this.newGroup([id]);
    this.z.push(id);
    sfx.pickup();
    this.settle(gid);
  }

  private toTray(gid: number, x: number) {
    const members = (this.groups.get(gid) ?? []).slice().sort((a, b) => a - b);
    let at = this.trayInsertIndex(x);
    const set = new Set(members);
    this.z = this.z.filter((id) => !set.has(id));
    for (const id of members) {
      const p = this.pieces[id];
      p.state = 'tray';
      p.group = 0;
      p.at0 = 0;
      p.tx = x + this.trayScroll;
      this.tray.splice(at++, 0, id);
    }
    this.groups.delete(gid);
    sfx.plop();
  }

  private drop(gid: number, x: number, y: number) {
    if (y >= this.trayTop() - 4) {
      this.toTray(gid, x);
      return;
    }
    this.clampGroup(gid, true);
    this.settle(gid);
  }

  /** Snap a group to the board or to neighbours, repeatedly, until nothing changes. */
  private settle(gid: number) {
    const tol = Math.max(0.4, 30 / this.cellPx);
    for (let guard = 0; guard < 50; guard++) {
      const members = this.groups.get(gid);
      if (!members) return;
      // (1) board snap
      const p0 = this.pieces[members[0]];
      if (Math.hypot(p0.x - p0.g.bx, p0.y - p0.g.by) < tol) {
        this.lockGroup(gid);
        return;
      }
      // (2) neighbour join
      let joined = false;
      outer: for (const id of members) {
        const p = this.pieces[id];
        for (const qid of p.g.neighbours) {
          const q = this.pieces[qid];
          if (q.state !== 'loose' || q.group === gid) continue;
          const ddx = q.x - p.x - (q.g.bx - p.g.bx);
          const ddy = q.y - p.y - (q.g.by - p.g.by);
          if (Math.hypot(ddx, ddy) < tol) {
            for (const mid of members) {
              const m = this.pieces[mid];
              this.moveTo(m, m.x + ddx, m.y + ddy, true);
            }
            const other = this.groups.get(q.group)!;
            this.groups.delete(q.group);
            members.push(...other);
            for (const oid of other) this.pieces[oid].group = gid;
            this.raise(gid);
            sfx.join();
            joined = true;
            break outer;
          }
        }
      }
      if (!joined) {
        this.clampGroup(gid, true);
        return;
      }
    }
  }

  private lockGroup(gid: number) {
    const members = this.groups.get(gid)!;
    this.groups.delete(gid);
    const set = new Set(members);
    this.z = this.z.filter((id) => !set.has(id));
    let special = false;
    for (const id of members) {
      const p = this.pieces[id];
      this.moveTo(p, p.g.bx, p.g.by, true);
      p.state = 'locked';
      p.group = 0;
      if (p.at0) this.settling.push(id);
      else this.paintLocked(p);
      if (p.g.isSpecial) special = true;
      if (this.hintId === id) this.hintId = null;
    }
    sfx.snap();
    if (special) {
      setTimeout(() => sfx.special(), 120);
      const shape = CUTE_SHAPES.find((s) => s.id === this.opts.cuteId);
      this.opts.onCuteFound(shape ? shape.name : 'een verrassing');
    }
    this.afterLock();
  }

  private afterLock() {
    const left = this.piecesLeft();
    if (left === 3 && !this.nearlyFired) {
      this.nearlyFired = true;
      this.opts.onNearlyDone();
    }
    if (left === 0 && !this.celebT0) this.startCelebration();
  }

  // -------------------------------------------------------------------------
  // celebration

  private startCelebration() {
    this.celebT0 = now();
    this.selected = null;
    this.hintId = null;
    setTimeout(() => {
      if (!this.destroyed) sfx.complete();
    }, 250);
    const { boardX, boardY, boardW, boardH } = this;
    for (let i = 0; i < 160; i++) {
      const fromTop = i < 90;
      const a = Math.random() * Math.PI * 2;
      const sp = 0.25 + Math.random() * 0.55;
      this.confetti.push({
        x: fromTop ? boardX + Math.random() * boardW : boardX + boardW / 2,
        y: fromTop ? boardY - 20 - Math.random() * 160 : boardY + boardH / 2,
        vx: fromTop ? (Math.random() - 0.5) * 0.08 : Math.cos(a) * sp,
        vy: fromTop ? 0.05 + Math.random() * 0.12 : Math.sin(a) * sp - 0.3,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.02,
        w: 6 + Math.random() * 6,
        h: 3 + Math.random() * 4,
        color: CONFETTI[i % CONFETTI.length],
      });
    }
  }

  // -------------------------------------------------------------------------
  // rendering

  private invalidate() {
    if (this.destroyed) return;
    this.dirty = true;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (t: number) => {
    this.raf = 0;
    if (this.destroyed || !this.dirty) return;
    this.dirty = false;
    const dt = this.lastFrame ? Math.min(50, t - this.lastFrame) : 16;
    this.lastFrame = t;
    const busy = this.draw(now(), dt);
    if (busy) this.invalidate();
    else this.lastFrame = 0;
  };

  /** Draw everything; returns true when something is still animating. */
  private draw(t: number, dt: number): boolean {
    let busy = false;
    const ctx = this.ctx;
    const dpr = this.dpr;
    const cp = this.cellPx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // tray scrolling physics
    if (this.mode !== 'scroll') {
      if (this.trayTarget !== null) {
        const d = this.trayTarget - this.trayScroll;
        this.trayScroll += d * Math.min(1, dt * 0.012);
        if (Math.abs(d) < 0.5) {
          this.trayScroll = this.trayTarget;
          this.trayTarget = null;
        } else busy = true;
      } else if (Math.abs(this.trayVel) > 0.02) {
        this.trayScroll = clamp(this.trayScroll + this.trayVel * dt, 0, this.maxScroll());
        this.trayVel *= Math.pow(0.94, dt / 16);
        busy = true;
      } else this.trayVel = 0;
    }

    // locked layer
    ctx.drawImage(this.lock, this.boardX, this.boardY, this.boardW, this.boardH);

    // celebration: seams fade, sweep, frame
    const ct = this.celebT0 ? (t - this.celebT0) / 1000 : -1;
    if (ct >= 0) busy = this.drawCelebrationBoard(ct) || busy;

    // loose pieces
    const dragSet = this.mode === 'drag' ? new Set(this.groups.get(this.dragGroup)) : null;
    for (const id of this.z) {
      if (dragSet?.has(id)) continue;
      const p = this.pieces[id];
      const [vx, vy] = this.visual(p, t);
      if (p.at0) busy = true;
      this.drawPiece(p, vx, vy, 1, 2 + cp * 0.03, 3 + cp * 0.05);
    }

    // settling locked pieces
    if (this.settling.length) {
      const still: number[] = [];
      for (const id of this.settling) {
        const p = this.pieces[id];
        const [vx, vy] = this.visual(p, t);
        if (p.at0) {
          still.push(id);
          this.drawPiece(p, vx, vy, 1, 0, 0, true);
        } else this.paintLocked(p);
      }
      this.settling = still;
      if (still.length) busy = true;
      else {
        // painted into the lock layer just now; draw it again so this frame is right
        ctx.drawImage(this.lock, this.boardX, this.boardY, this.boardW, this.boardH);
      }
    }

    // hint pulse
    if (this.hintId !== null) {
      const k = (t - this.hintT0) / 2200;
      if (k >= 1) this.hintId = null;
      else {
        busy = true;
        const a = (0.5 - 0.5 * Math.cos(k * Math.PI * 2 * 3)) * (1 - Math.pow(k, 4));
        this.drawOutline(this.pieces[this.hintId].g, a);
      }
    }

    // tray
    busy = this.drawTray(dt, dragSet !== null && this.lastY >= this.trayTop()) || busy;

    // dragged group on top
    if (dragSet) {
      for (const id of this.z) {
        if (!dragSet.has(id)) continue;
        const p = this.pieces[id];
        this.drawPiece(p, p.x, p.y, 1, 6 + cp * 0.05, 10 + cp * 0.08, false, true);
      }
      for (const id of this.z) {
        if (!dragSet.has(id)) continue;
        const p = this.pieces[id];
        this.drawPiece(p, p.x, p.y, 1, 0, 0, true);
      }
    }

    // confetti
    if (ct >= 0) busy = this.drawConfetti(ct, dt) || busy;

    // preview overlay
    if (this.preview) this.drawPreview();

    return busy;
  }

  private drawPiece(
    p: PieceRT,
    x: number,
    y: number,
    scale: number,
    shx: number,
    shy: number,
    noShadow = false,
    shadowOnly = false,
  ) {
    const ctx = this.ctx;
    const s = this.sprites[p.g.id];
    const k = this.cellPx * scale;
    const sx = this.boardX + x * this.cellPx;
    const sy = this.boardY + y * this.cellPx;
    if (!noShadow) {
      const pad = s.shadowPad * k;
      ctx.drawImage(s.shadow, sx - pad + shx, sy - pad + shy, p.g.bw * k + 2 * pad, p.g.bh * k + 2 * pad);
    }
    if (!shadowOnly) ctx.drawImage(s.canvas, sx, sy, p.g.bw * k, p.g.bh * k);
  }

  private drawOutline(g: PieceGeom, a: number) {
    const ctx = this.ctx;
    const dpr = this.dpr;
    const k = this.cellPx * dpr;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, this.boardX * dpr, this.boardY * dpr);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(255,214,140,0.45)';
    for (const path of g.paths) ctx.fill(path);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6 / this.cellPx;
    ctx.strokeStyle = 'rgba(214,120,50,0.55)';
    for (const path of g.paths) ctx.stroke(path);
    ctx.lineWidth = 2.5 / this.cellPx;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    for (const path of g.paths) ctx.stroke(path);
    ctx.restore();
  }

  private drawTray(dt: number, hover: boolean): boolean {
    let busy = false;
    const ctx = this.ctx;
    const top = this.trayTop();
    if (top >= this.H) return this.celebT0 ? false : busy;
    if (this.celebT0 && top < this.H) busy = true;
    const W = this.W;
    const h = this.H - top;
    ctx.save();
    // strip
    ctx.shadowColor = 'rgba(90,55,20,0.18)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = -2;
    roundRect(ctx, 0, top, W, h + 20, [22, 22, 0, 0]);
    const grad = ctx.createLinearGradient(0, top, 0, this.H);
    grad.addColorStop(0, hover ? '#fff7e6' : '#fbf3e3');
    grad.addColorStop(1, hover ? '#f6e6c8' : '#f1e3c9');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = hover ? 'rgba(214,140,70,0.6)' : 'rgba(170,120,70,0.25)';
    ctx.lineWidth = hover ? 3 : 1.5;
    ctx.stroke();
    ctx.clip();

    const vis = this.visibleTray();
    const ts = this.trayScale;
    const cp = this.cellPx;
    const cy = top + this.trayH / 2;
    const ease = Math.min(1, dt * 0.014);
    for (let i = 0; i < vis.length; i++) {
      const p = this.pieces[vis[i]];
      const target = this.trayContentX(i);
      if (p.tx === null) p.tx = target;
      else if (Math.abs(p.tx - target) > 0.5) {
        p.tx += (target - p.tx) * ease;
        busy = true;
      } else p.tx = target;
      const x = p.tx - this.trayScroll;
      const k = cp * ts;
      if (x < -k * 2 || x > W + k * 2) continue;
      const g = p.g;
      const sx = x - (g.cx - g.bx) * k;
      const sy = cy - (g.cy - g.by) * k;
      if (this.selected === g.id) {
        const r = k * (g.isSpecial ? 1.0 : 0.8);
        const rg = ctx.createRadialGradient(x, cy, r * 0.3, x, cy, r * 1.25);
        rg.addColorStop(0, 'rgba(255,196,110,0.85)');
        rg.addColorStop(0.6, 'rgba(255,170,80,0.35)');
        rg.addColorStop(1, 'rgba(255,170,80,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, cy, r * 1.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226,132,58,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      const s = this.sprites[g.id];
      const pad = s.shadowPad * k;
      ctx.drawImage(s.shadow, sx - pad + 1.5, sy - pad + 3, g.bw * k + 2 * pad, g.bh * k + 2 * pad);
      ctx.drawImage(s.canvas, sx, sy, g.bw * k, g.bh * k);
    }
    ctx.restore();
    return busy;
  }

  private drawCelebrationBoard(ct: number): boolean {
    const ctx = this.ctx;
    const { boardX: x, boardY: y, boardW: w, boardH: h } = this;
    // seams fade: the whole picture over the locked layer
    const fa = clamp((ct - 0.3) / 1.0, 0, 1);
    if (fa > 0) {
      ctx.globalAlpha = fa;
      const c = this.crop;
      ctx.drawImage(this.opts.image, c.sx, c.sy, c.sw, c.sh, x, y, w, h);
      ctx.globalAlpha = 1;
    }
    // light sweep
    const sk = (ct - 0.1) / 0.6;
    if (sk > 0 && sk < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      const band = Math.max(w, h) * 0.35;
      const bx = x - band + (w + band * 2) * easeOut(sk);
      const g = ctx.createLinearGradient(bx - band, y, bx + band, y + h * 0.3);
      g.addColorStop(0, 'rgba(255,248,225,0)');
      g.addColorStop(0.5, 'rgba(255,248,225,0.55)');
      g.addColorStop(1, 'rgba(255,248,225,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    }
    // wooden frame
    const fk = clamp((ct - 0.7) / 0.6, 0, 1);
    if (fk > 0) {
      const fw = Math.max(10, Math.min(w, h) * 0.04);
      ctx.save();
      ctx.globalAlpha = easeOut(fk);
      ctx.shadowColor = 'rgba(70,40,15,0.35)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.beginPath();
      ctx.rect(x - fw, y - fw, w + fw * 2, h + fw * 2);
      ctx.rect(x, y, w, h);
      const wood = ctx.createLinearGradient(x - fw, y - fw, x + w + fw, y + h + fw);
      wood.addColorStop(0, '#d9b384');
      wood.addColorStop(0.5, '#c79a66');
      wood.addColorStop(1, '#b0814f');
      ctx.fillStyle = wood;
      ctx.fill('evenodd');
      ctx.shadowColor = 'transparent';
      // grain
      ctx.save();
      ctx.clip('evenodd');
      ctx.strokeStyle = 'rgba(120,80,40,0.18)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const o = (fw * i) / 4;
        ctx.strokeRect(x - fw + o, y - fw + o, w + 2 * fw - 2 * o, h + 2 * fw - 2 * o);
      }
      ctx.restore();
      // bevel lines
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,240,215,0.7)';
      ctx.strokeRect(x - fw + 0.75, y - fw + 0.75, w + 2 * fw - 1.5, h + 2 * fw - 1.5);
      ctx.strokeStyle = 'rgba(90,55,25,0.5)';
      ctx.strokeRect(x - 0.75, y - 0.75, w + 1.5, h + 1.5);
      // mitred corners
      ctx.strokeStyle = 'rgba(110,70,35,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - fw, y - fw);
      ctx.lineTo(x, y);
      ctx.moveTo(x + w + fw, y - fw);
      ctx.lineTo(x + w, y);
      ctx.moveTo(x - fw, y + h + fw);
      ctx.lineTo(x, y + h);
      ctx.moveTo(x + w + fw, y + h + fw);
      ctx.lineTo(x + w, y + h);
      ctx.stroke();
      ctx.restore();
    }
    return ct < 1.4;
  }

  private drawConfetti(ct: number, dt: number): boolean {
    const ctx = this.ctx;
    if (ct >= 3.0 && !this.completeFired) {
      this.completeFired = true;
      setTimeout(() => {
        if (!this.destroyed) this.opts.onComplete();
      }, 0);
    }
    if (ct < 0.5) return true;
    if (ct > 3.1 || !this.confetti.length) {
      this.confetti = [];
      return !this.completeFired;
    }
    const fade = clamp((3.1 - ct) / 0.6, 0, 1);
    ctx.save();
    for (const c of this.confetti) {
      c.vy += 0.0006 * dt;
      c.vx *= Math.pow(0.995, dt / 16);
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.r += c.vr * dt;
      ctx.globalAlpha = fade;
      ctx.fillStyle = c.color;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, this.dpr * c.x, this.dpr * c.y);
      ctx.rotate(c.r);
      ctx.scale(1, Math.cos(c.r * 2.3));
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    }
    ctx.restore();
    return true;
  }

  private drawPreview() {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(52,36,22,0.55)';
    ctx.fillRect(0, 0, this.W, this.H);
    const c = this.crop;
    const a = c.sw / c.sh;
    const w = Math.min(this.W * 0.9, this.H * 0.9 * a);
    const h = w / a;
    const x = (this.W - w) / 2;
    const y = (this.H - h) / 2;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    roundRect(ctx, x - 8, y - 8, w + 16, h + 16, 14);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.drawImage(this.opts.image, c.sx, c.sy, c.sw, c.sh, x, y, w, h);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // test hooks (used by the dev test harness only)

  /** Lock every piece except `keep` (ids) or except `n` random-ish ones. */
  _solveAllBut(n: number, keep?: number[]) {
    const keepSet = new Set(keep ?? []);
    const candidates = this.pieces.filter((p) => p.state !== 'locked' && !keepSet.has(p.g.id));
    const need = Math.max(0, this.piecesLeft() - Math.max(n, keepSet.size));
    for (const p of candidates.slice(0, need)) {
      if (p.state === 'tray') this.tray = this.tray.filter((t) => t !== p.g.id);
      if (p.state === 'loose') {
        const gid = p.group;
        const m = this.groups.get(gid);
        if (m) {
          const rest = m.filter((id) => id !== p.g.id);
          if (rest.length) this.groups.set(gid, rest);
          else this.groups.delete(gid);
        }
        this.z = this.z.filter((id) => id !== p.g.id);
      }
      p.state = 'locked';
      p.group = 0;
      p.x = p.g.bx;
      p.y = p.g.by;
      p.at0 = 0;
      this.paintLocked(p);
    }
    this.afterLock();
    this.invalidate();
  }

  _info() {
    return {
      W: this.W,
      H: this.H,
      cellPx: this.cellPx,
      board: { x: this.boardX, y: this.boardY, w: this.boardW, h: this.boardH },
      trayTop: this.trayTop(),
      tray: this.visibleTray().slice(),
      specialId: this.geom.specialId,
      block: { bc: this.geom.bc, br: this.geom.br },
      selected: this.selected,
      left: this.piecesLeft(),
      groups: [...this.groups.values()].map((m) => m.slice()),
      states: this.pieces.map((p) => p.state),
    };
  }

  /** Screen (CSS px) centre of a piece in the tray, scrolling it into view first. */
  _trayPoint(id: number): [number, number] | null {
    const vis = this.visibleTray();
    const i = vis.indexOf(id);
    if (i < 0) return null;
    const x = this.trayContentX(i);
    if (x - this.trayScroll < 40 || x - this.trayScroll > this.W - 40) {
      this.trayScroll = clamp(x - this.W / 2, 0, this.maxScroll());
      this.invalidate();
    }
    this.pieces[id].tx = x;
    return [x - this.trayScroll, this.trayTop() + this.trayH / 2];
  }

  /** Screen (CSS px) of the body centre of a piece at its home spot. */
  _homePoint(id: number): [number, number] {
    const g = this.pieces[id].g;
    return [this.boardX + g.cx * this.cellPx, this.boardY + g.cy * this.cellPx];
  }

  /** Screen (CSS px) of the body centre of a piece where it is now. */
  _piecePoint(id: number): [number, number] {
    const p = this.pieces[id];
    return [this.boardX + (p.x + p.g.cx - p.g.bx) * this.cellPx, this.boardY + (p.y + p.g.cy - p.g.by) * this.cellPx];
  }
}

// ---------------------------------------------------------------------------

export function gridFor(count: number, aspect: number): { cols: number; rows: number } {
  const cols = Math.max(4, Math.round(Math.sqrt(count * aspect)));
  const rows = Math.max(4, Math.round(count / cols));
  return { cols, rows };
}

/** Faint cut lines over a w x h preview of the picture. */
export function previewLines(
  ctx: CanvasRenderingContext2D,
  cols: number,
  rows: number,
  w: number,
  h: number,
  seed: number,
): void {
  const e = buildEdges(cols, rows, seed);
  const p = new Path2D();
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const pts = edgePoints(e.h[r][c], c, r, true);
      p.moveTo(pts[0][0], pts[0][1]);
      traceEdge(p, pts);
    }
  }
  for (let c = 1; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const pts = edgePoints(e.v[c][r], c, r, false);
      p.moveTo(pts[0][0], pts[0][1]);
      traceEdge(p, pts);
    }
  }
  ctx.save();
  const sx = w / cols;
  const sy = h / rows;
  const base = ctx.getTransform();
  ctx.transform(sx, 0, 0, sy, 0, 0);
  ctx.lineJoin = 'round';
  // stroke in screen units: reset to the base transform after building the path in cell units
  const m = new DOMMatrix([sx, 0, 0, sy, 0, 0]);
  const screen = new Path2D();
  screen.addPath(p, m);
  ctx.setTransform(base);
  ctx.lineWidth = Math.max(1, Math.min(w, h) / 400);
  ctx.strokeStyle = 'rgba(60,40,20,0.35)';
  ctx.stroke(screen);
  ctx.lineWidth = Math.max(0.75, Math.min(w, h) / 600);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.stroke(screen);
  ctx.restore();
}
