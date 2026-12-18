// The play screen: one canvas with board, tray, dragging, snapping, groups and the celebration.

import { sfx } from './audio';
import { CUTE_SHAPES, rng, edgePoints, traceEdge, cutePaths } from './shapes';
import {
  buildPuzzle,
  buildEdges,
  hitPiece,
  CUTE_MARGIN,
  Baker,
  MAX_SPRITE,
  cropFor,
  freeSprite,
  PAD,
  type Crop,
  type PieceGeom,
  type PuzzleGeom,
  type Sprite,
} from './puzzle';

export { cropFor };

export type PuzzleImage = HTMLCanvasElement | ImageBitmap; // max 2048px on the long side

/** Board cells stay meaningful across screen sizes. Loose ids are back-to-front. */
export interface BoardState {
  locked: number[];
  tray: number[];
  loose: { id: number; group: number; x: number; y: number }[];
  /** Optional, zero-based active quadrant. Missing = whole puzzle (legacy saves). */
  section?: number;
}

export interface GameOptions {
  resume?: BoardState;
  onMove?(state: BoardState): void;
  image: PuzzleImage;
  cols: number;
  rows: number;
  seed: number;
  cuteId: string;
  onNearlyDone(): void;
  onCuteFound(name: string): void;
  onComplete(): void;
  onCelebrate?(): void;
  onTrayHeight?(height: number): void;
  onSelectChange?(selected: boolean): void;
  onEdgeFilterChange?(on: boolean): void;
  onProgress?(placed: number, total: number): void;
  onFirstMove?(): void;
  /** board zoom changed (1 = fit); fired when a zoom gesture/animation settles */
  onZoomChange?(zoom: number): void;
}

/** The nearest difficulty tier is 100 or above (gridFor may round the count). */
export function canSplit(cols: number, rows: number) {
  return cols * rows >= (64 + 100) / 2;
}

export interface PuzzleSection {
  id: number;
  x: number; y: number; w: number; h: number; // bounds in board cells
  placed: number; total: number;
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

type Mode = 'none' | 'press' | 'scroll' | 'drag' | 'tapPlace' | 'btn' | 'empty' | 'pan' | 'pinch' | 'idle';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TRAY_GAP = 14; // px between the visible outlines of tray neighbours
const TRAY_EDGE = 22; // px before the first / after the last tray piece
const HOLD_MS = 250; // rest this long on a tray piece and it lifts
const BTN_R = 27; // "back to start" button radius (54 px)
const BTN_PANEL = 2 * BTN_R + 30; // the button sits on its own panel at the tray's left end: no piece under it

const GLIDE_MS = 140;
const HINT_PULSE_S = 12; // the tip outline pulses this long, then just stays
// zoom & pan
const MAX_CELL = 110; // CSS px per cell at the largest zoom
const COMFY_CELL = 90; // CSS px per cell for the double-tap zoom
const ZOOM_MS = 250;
const PINCH_WINDOW_MS = 150; // both fingers within this -> pinch, even if the first one hit a piece
const MB = 1024 * 1024;
const CANVAS_BUDGET = 150 * MB; // all our canvases together (iOS caps total canvas memory at ~224-384 MB)
const MIN_SPRITE_BUDGET = 40 * MB; // never below this for the sprites (fit-scale sprites always get baked)
const BG_SCALE = 0.25; // the background is only soft gradients: cached at quarter resolution, scaled up
const EDGE_PAN = 48;
const RECESS_M = 24; // px around the board bed for its soft edge // px band at the play-area edges that scrolls the zoomed board while dragging
const BG_TOP = '#f7eedc';
const BG_BOTTOM = '#e7d7b8';
const CONFETTI = ['#bd512d', '#f2cc8f', '#739258', '#f4a261', '#e9c46a', '#365336', '#c97c5d', '#fff3e0'];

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
  private activeSection: number | null = null;
  private sections: PuzzleSection[] = [];
  private sectionIds: number[] = [];
  private sectionOutlines: Path2D[] = [];
  private baker = new Baker();
  private sprites: Sprite[] = [];
  /** bake scale (device px per cell) of each sprite, and the scale the plan wants */
  private spriteScale: number[] = [];
  private wantScale: number[] = [];
  private shadowScale: number[] = [];
  private needBaseRepaint = false;
  private lvT = 0;
  private pieces: PieceRT[] = [];
  private groups = new Map<number, number[]>();
  private nextGroup = 1;
  private beforeDrag: BoardState | null = null;
  private z: number[] = []; // loose piece ids, bottom to top
  private tray: number[] = []; // all tray piece ids, in order
  private settling: number[] = [];
  private snapLight: { id: number; start: number } | null = null;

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
  /** board rect while playing (the celebration animates away from it) */
  private home: Rect = { x: 0, y: 0, w: 1, h: 1 };
  /** view: zoom (1 = fit) and the board origin on screen while playing (CSS px) */
  private zoom = 1;
  private viewX = 0;
  private viewY = 0;
  private anim: { t0: number; z0: number; z1: number; c0x: number; c0y: number; c1x: number; c1y: number } | null = null;
  private pinch: { b: number; d0: number; z0: number; acx: number; acy: number } | null = null;
  private p2x = 0;
  private p2y = 0;
  private panBX = 0;
  private panBY = 0;
  private panVX = 0;
  private panVY = 0;
  private lastTapT = 0;
  private lastTapX = 0;
  private lastTapY = 0;
  private settleTimer = 0;
  private reportedZoom = 1;
  private dragStart: [number, number, number][] = [];
  private dragHigh = false;
  private celebFrom: Rect | null = null;
  /** tray: px per cell, bottom safe area, slot centres (content px), content width */
  private trayK = 64;
  private safeB = 0;
  private slotX: number[] = [];
  private trayW = 0;
  private trayDirty = true;
  private btnA = 0;
  private trayScroll = 0;
  private trayVel = 0;
  private trayTarget: number | null = null;

  private bg = document.createElement('canvas');
  private lock = document.createElement('canvas');
  /** the board's recessed bed (fit size, drawn with the view transform) */
  private recess = document.createElement('canvas');
  /** sharp locked layer for the visible part of the board while zoomed (lvRect: its cells and device px per cell) */
  private lv = document.createElement('canvas');
  private lvRect: { x0: number; y0: number; k: number } | null = null;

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
  private downT = 0;
  private holdTimer = 0;
  private liftId = -1;
  private liftT0 = 0;
  /** tray piece under the finger when a press turned into a scroll (-1: none) */
  private pressCand = -1;
  private scrollOrigin = 0;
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
  private firstMoved = false;
  private hintCache: { id: number; cell: number; c: HTMLCanvasElement; x: number; y: number } | null = null;
  private celebT0 = 0;
  private completeFired = false;
  private confetti: Particle[] = [];
  private lastFrame = 0;

  private raf = 0;
  private dirty = false;
  private ro: ResizeObserver;
  private rebakeTimer = 0;
  private bakeQueue: number[] = [];
  private bakeTimer = 0;
  private probe: HTMLDivElement | null = null;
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
    this.ctx = this.canvas.getContext('2d')!;

    for (const g of this.geom.pieces) {
      this.pieces.push({ g, state: 'tray', x: g.bx, y: g.by, group: 0, ox: 0, oy: 0, at0: 0, tx: null, dx: 0, dy: 0 });
    }
    if (canSplit(opts.cols, opts.rows)) this.buildSections();
    // shuffled tray order (seeded)
    const rand = rng((opts.seed ^ 0x5bd1e995) >>> 0);
    const order = this.pieces.map((p) => p.g.id);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    this.tray = order;
    if (opts.resume) this.restore(opts.resume);
    stage.appendChild(this.canvas);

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
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    // iOS sometimes swallows pointerup/pointercancel (app switch, notification, palm): never stay stuck
    document.addEventListener('visibilitychange', this.onAway);
    window.addEventListener('blur', this.onAway);
    window.addEventListener('pagehide', this.onAway);

    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(stage);

    if (import.meta.env?.DEV) (window as any).__game = this;
    this.invalidate();
    queueMicrotask(() => {
      if (this.destroyed) return;
      this.reportProgress();
      if (this.tray.length < this.pieces.length) this.firstMove();
    });
  }

  // -------------------------------------------------------------------------
  // public API

  /** Keep transient finger positions, canvas resources and animations out of saves. */
  snapshot(): BoardState {
    if (this.beforeDrag) {
      const { locked, tray, loose, section } = this.beforeDrag;
      return { locked: locked.slice(), tray: tray.slice(), loose: loose.map(p => ({ ...p })), ...(section !== undefined ? { section } : {}) };
    }
    return {
      ...(this.activeSection !== null ? { section: this.activeSection } : {}),
      locked: this.pieces.filter(p => p.state === 'locked').map(p => p.g.id),
      tray: this.tray.slice(),
      loose: this.z.map(id => {
        const { group, x, y } = this.pieces[id];
        return { id, group, x, y };
      }),
    };
  }

  private commitMove() {
    this.beforeDrag = null;
    this.opts.onMove?.(this.snapshot());
  }

  /** Reconstruct without playing sounds or firing placement and completion events. */
  private restore({ locked, tray, loose, section }: BoardState) {
    const n = this.pieces.length;
    if (!Array.isArray(locked) || !Array.isArray(tray) || !Array.isArray(loose) ||
        locked.length + tray.length + loose.length !== n || locked.length === n) {
      throw new Error('Invalid puzzle size or completed puzzle');
    }
    const seen = new Set<number>();
    const take = (id: number) => {
      if (!Number.isInteger(id) || id < 0 || id >= n || seen.has(id)) throw new Error('Invalid piece id');
      seen.add(id);
      return this.pieces[id];
    };
    for (const id of tray) take(id);
    this.tray = tray.slice();
    for (const id of locked) take(id).state = 'locked';
    for (const { id, group, x, y } of loose) {
      const p = take(id);
      if (!Number.isInteger(group) || group <= 0 || group > 0x7fffffff ||
          !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 10000 || Math.abs(y) > 10000) {
        throw new Error('Invalid piece position or group');
      }
      const members = this.groups.get(group) ?? [];
      if (members.length) {
        const first = this.pieces[members[0]];
        const dx = x - p.g.bx - (first.x - first.g.bx);
        const dy = y - p.g.by - (first.y - first.g.by);
        if (Math.hypot(dx, dy) > 0.0001) throw new Error('Misaligned piece group');
      }
      p.state = 'loose';
      p.group = group;
      p.x = x;
      p.y = y;
      members.push(id);
      this.groups.set(group, members);
      this.nextGroup = Math.max(this.nextGroup, group + 1);
      this.z.push(id);
    }
    this.nearlyFired = n - locked.length <= 3;
    if (section !== undefined && this.sections.some(s => s.id === section)) this.activeSection = section;
  }

  /** Divide the original grid, without ever cutting the special 2x2 shape. */
  private buildSections() {
    const { cols, rows, bc, br } = this.geom;
    const midpoint = (n: number, block: number) => {
      const m = Math.floor(n / 2);
      return m === block + 1 ? m + 1 : m;
    };
    const x = midpoint(cols, bc), y = midpoint(rows, br);
    this.sections = [
      { id: 0, x: 0, y: 0, w: x, h: y, placed: 0, total: 0 },
      { id: 1, x, y: 0, w: cols-x, h: y, placed: 0, total: 0 },
      { id: 2, x: 0, y, w: x, h: rows-y, placed: 0, total: 0 },
      { id: 3, x, y, w: cols-x, h: rows-y, placed: 0, total: 0 },
    ];
    this.sectionIds = this.pieces.map(({ g }) => (g.col >= x ? 1 : 0) + (g.row >= y ? 2 : 0));
    // Follow the real interlocking grid edges rather than painting straight lines over tabs.
    const e = buildEdges(cols, rows, this.opts.seed);
    this.sectionOutlines = this.sections.map(s => {
      const p = new Path2D();
      const x1 = s.x + s.w, y1 = s.y + s.h;
      p.moveTo(s.x, s.y);
      for (let c = s.x; c < x1; c++) traceEdge(p, edgePoints(e.h[s.y][c], c, s.y, true));
      for (let r = s.y; r < y1; r++) traceEdge(p, edgePoints(e.v[x1][r], x1, r, false));
      for (let c = x1 - 1; c >= s.x; c--) traceEdge(p, edgePoints(e.h[y1][c], c, y1, true).slice().reverse());
      for (let r = y1 - 1; r >= s.y; r--) traceEdge(p, edgePoints(e.v[s.x][r], s.x, r, false).slice().reverse());
      p.closePath();
      return p;
    });
  }

  sectionState(): { active: number | null; sections: PuzzleSection[] } {
    const sections = this.sections.map(s => ({ ...s, placed: 0, total: 0 }));
    if (sections.length) for (const p of this.pieces) {
      const s = sections[this.sectionIds[p.g.id]];
      s.total++;
      if (p.state === 'locked') s.placed++;
    }
    return { active: this.activeSection, sections };
  }

  /** Keep original positions and joined groups; a group spanning sections is accessible in both. */
  private inSection(id: number) {
    return this.activeSection === null || this.sectionIds[id] === this.activeSection;
  }

  private groupVisible(group: number) {
    return this.activeSection === null || !!this.groups.get(group)?.some(id => this.inSection(id));
  }

  setSection(id: number | null) {
    if (this.celebT0 || this.destroyed || (id !== null && !this.sections.some(s => s.id === id))) return;
    this.resetPointer();
    this.activeSection = id;
    this.setSelected(null);
    this.hintId = null;
    this.trayChanged();
    this.trayScroll = this.trayVel = 0;
    this.trayTarget = null;
    for (const tid of this.tray) this.pieces[tid].tx = null;
    this.focusSection(true);
    this.commitMove();
    this.invalidate();
  }

  private focusSection(animate: boolean) {
    const s = this.activeSection === null ? null : this.sections[this.activeSection];
    const z = s ? clamp(Math.min(this.W * 0.84 / s.w, this.playH * 0.84 / s.h) / this.baseCell(), 1, this.maxZoom()) : 1;
    const cx = s ? s.x + s.w / 2 : this.geom.cols / 2;
    const cy = s ? s.y + s.h / 2 : this.geom.rows / 2;
    if (animate) this.animateView(z, cx, cy);
    else {
      this.anim = null;
      const k = this.baseCell() * z;
      this.setView(z, this.W / 2 - cx * k, this.playH / 2 - cy * k);
    }
  }

  setPreview(on: boolean) {
    this.preview = on;
    this.invalidate();
  }

  setEdgeFilter(on: boolean) {
    if (on === this.edgeFilter) return;
    this.edgeFilter = on;
    this.trayChanged();
    if (this.selected !== null && !this.visibleTray().includes(this.selected)) this.setSelected(null);
    for (const id of this.tray) this.pieces[id].tx = null;
    this.trayScroll = clamp(this.trayScroll, 0, this.maxScroll());
    this.trayTarget = null;
    this.invalidate();
  }

  hint() {
    if (this.celebT0) return;
    let id: number | null = null;
    const vis = this.visibleTray();
    if (this.selected !== null && this.pieces[this.selected].state === 'tray') id = this.selected;
    else if (vis.length) id = vis[Math.floor(Math.random() * vis.length)];
    else {
      const tray = this.tray.filter(id => this.inSection(id));
      if (tray.length) {
        this.setEdgeFilter(false);
        this.opts.onEdgeFilterChange?.(false);
        id = tray[Math.floor(Math.random() * tray.length)];
      } else {
        const loose = this.pieces.filter(p => p.state === 'loose' && this.inSection(p.g.id));
        if (loose.length) id = loose[Math.floor(Math.random() * loose.length)].g.id;
      }
    }
    if (id === null) return;
    if (this.pieces[id].state === 'tray') {
      this.setSelected(id);
      const i = this.visibleTray().indexOf(id);
      this.trayTarget = clamp(this.trayContentX(i) - this.W / 2, 0, this.maxScroll());
      this.trayVel = 0;
    }
    this.hintId = id;
    this.hintT0 = now();
    // zoomed in and the home spot is off-screen: glide the board so she can see it
    if (this.zoom > 1.01) {
      const g = this.pieces[id].g;
      const sx = this.boardX + g.cx * this.cellPx;
      const sy = this.boardY + g.cy * this.cellPx;
      const m = this.cellPx;
      if (sx < m || sx > this.W - m || sy < m || sy > this.playH - m) this.animateView(this.zoom, g.cx, g.cy);
    }
    sfx.tick();
    this.invalidate();
  }

  inventoryIds() {
    return this.visibleTray().slice();
  }

  inventoryThumb(id: number, canvas: HTMLCanvasElement) {
    const g = this.pieces[id].g;
    const c = canvas.getContext('2d')!;
    const size = canvas.width;
    const k = size * 0.94 / Math.max(g.vx1 - g.vx0, g.vy1 - g.vy0);
    c.clearRect(0, 0, size, size);
    c.drawImage(this.sprites[id].canvas,
      size / 2 - ((g.vx0 + g.vx1) / 2 - g.bx) * k,
      size / 2 - ((g.vy0 + g.vy1) / 2 - g.by) * k, g.bw * k, g.bh * k);
    return canvas.toDataURL();
  }

  // One transaction. Pieces stay independent until the player moves them.
  sendToBoard(selected: ReadonlySet<number>) {
    if (this.destroyed || this.celebT0 || this.mode !== 'none') return;
    const ids = this.visibleTray().filter(id => selected.has(id));
    if (!ids.length) return;
    this.anim = null;
    this.panVX = this.panVY = this.trayVel = 0;
    this.trayTarget = null;
    this.setSelected(null);
    this.hintId = null;
    const sent = new Set(ids);
    this.tray = this.tray.filter(id => !sent.has(id));
    this.trayChanged();
    this.trayScroll = Math.min(this.trayScroll, this.maxScroll());
    for (const id of this.tray) this.pieces[id].tx = null;

    // Fill the visible board in rows. Prefer spaces clear of existing groups.
    // When zoomed, the player may be looking entirely at the parking area.
    const zoomed = this.zoom > 1;
    const left = zoomed ? 0 : this.boardX, top = zoomed ? 0 : this.boardY;
    const w = zoomed ? this.W : this.boardW;
    const h = zoomed ? this.playH : this.boardH;
    const cols = Math.max(1, Math.round(w / this.cellPx), Math.ceil(Math.sqrt(ids.length * w / h)));
    const rows = Math.max(1, Math.round(h / this.cellPx), Math.ceil(ids.length / cols));
    const slots = Array.from({ length: cols * rows }, (_, i) =>
      this.toCell(left + (i % cols + 0.5) * w / cols, top + (Math.floor(i / cols) + 0.5) * h / rows));
    const occupied = this.z.map(id => this.pieces[id]).filter(p => this.groupVisible(p.group));
    const free = slots.filter(([x,y]) => !occupied.some(p =>
      Math.hypot(p.x + p.g.cx - p.g.bx - x, p.y + p.g.cy - p.g.by - y) < 0.85));
    const spots = free.length >= ids.length ? free : slots;
    ids.forEach((id, i) => {
      const p = this.pieces[id];
      const [x,y] = spots[i];
      p.state = 'loose';
      p.tx = null;
      p.ox = p.oy = p.at0 = 0;
      p.x = x - (p.g.cx - p.g.bx);
      p.y = y - (p.g.cy - p.g.by);
      this.z.push(id);
      this.clampGroup(this.newGroup([id]), false, true);
    });
    this.firstMove();
    this.commitMove();
    this.invalidate();
  }

  tidy() {
    if (this.celebT0) return;
    if (this.mode === 'drag') this.endPointer();
    const loose = this.z.filter(id => this.groupVisible(this.pieces[id].group));
    if (!loose.length) return;
    for (const id of loose) {
      const p = this.pieces[id];
      this.groups.delete(p.group);
      p.state = 'tray';
      p.group = 0;
      p.tx = null;
      p.ox = p.oy = 0;
      this.tray.push(id);
    }
    this.trayChanged();
    const returned = new Set(loose);
    this.z = this.z.filter(id => !returned.has(id));
    this.commitMove();
    this.invalidate();
  }

  /** Zoom the board to `scale` (1 = fit), keeping the middle of the play area in place. */
  zoomTo(scale: number) {
    if (this.celebT0) return;
    const [cx, cy] = this.toCell(this.W / 2, this.playH / 2);
    this.animateView(scale, cx, cy);
  }

  /** Back to the whole board (fit). */
  resetZoom() {
    this.zoomTo(1);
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
    clearTimeout(this.bakeTimer);
    clearTimeout(this.holdTimer);
    this.bakeQueue = [];
    if (this.bakeChan) {
      this.bakeChan.port1.onmessage = null;
      this.bakeChan.port1.close();
      this.bakeChan = null;
    }
    document.removeEventListener('visibilitychange', this.onAway);
    window.removeEventListener('blur', this.onAway);
    window.removeEventListener('pagehide', this.onAway);
    this.probe?.remove();
    this.probe = null;
    if (this.hintCache) this.hintCache.c.width = this.hintCache.c.height = 0;
    this.hintCache = null;
    this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.canvas.removeEventListener('lostpointercapture', this.onLost);
    this.canvas.removeEventListener('touchstart', this.prevent);
    this.canvas.removeEventListener('touchmove', this.prevent);
    this.canvas.removeEventListener('contextmenu', this.prevent);
    this.canvas.removeEventListener('wheel', this.onWheel);
    clearTimeout(this.settleTimer);
    for (const s of this.sprites) freeSprite(s);
    this.sprites = [];
    this.baker.destroy();
    this.bg.width = this.bg.height = 0;
    this.lock.width = this.lock.height = 0;
    this.recess.width = this.recess.height = 0;
    this.lv.width = this.lv.height = 0;
    this.lvRect = null;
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
    if (w === this.W && h === this.H && this.dpr === Math.min(3, window.devicePixelRatio || 1)) return;
    this.layout();
    this.repaintLocked();
    this.needBaseRepaint = true;
    // draw right now: the canvas was just cleared by the resize, never show a blank frame
    this.dirty = false;
    if (this.draw(now(), 16)) this.invalidate();
    clearTimeout(this.rebakeTimer);
    this.rebakeTimer = window.setTimeout(() => this.planBake(), 120);
  }

  /** Bottom safe area (home indicator) that overlaps the stage, in CSS px. */
  private safeBottom() {
    if (!this.probe) {
      const d = document.createElement('div');
      d.setAttribute('aria-hidden', 'true');
      Object.assign(d.style, {
        position: 'fixed',
        left: '0',
        bottom: '0',
        width: '1px',
        visibility: 'hidden',
        pointerEvents: 'none',
        height: 'var(--sab, env(safe-area-inset-bottom, 0px))',
      } as Partial<CSSStyleDeclaration>);
      document.body.appendChild(d);
      this.probe = d;
    }
    const sab = this.probe.getBoundingClientRect().height || 0;
    if (!sab) return 0;
    const below = Math.max(0, window.innerHeight - this.stage.getBoundingClientRect().bottom);
    return Math.max(0, Math.round(sab - below));
  }

  private layout() {
    // zoomed in: remember the zoom and the cell in the middle of the play area
    let keep: { z: number; cx: number; cy: number } | null = null;
    // turned the iPad (portrait <-> landscape): back to the whole board, never a view of empty board
    const turned = this.W > 1 && this.H > 1 && this.W > this.H !== this.stage.clientWidth > this.stage.clientHeight;
    if (this.zoom > 1.01 && !this.celebT0 && !turned) {
      const [cx, cy] = this.toCell(this.W / 2, this.playH / 2);
      keep = { z: this.anim ? this.anim.z1 : this.zoom, cx, cy };
    }
    const W = Math.max(1, this.stage.clientWidth);
    const H = Math.max(1, this.stage.clientHeight);
    this.W = W;
    this.H = H;
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);

    // tray: big enough for 64-84 px pieces (body), above the home indicator
    this.safeB = this.safeBottom();
    let visH = 1;
    for (const p of this.geom.pieces) if (!p.isSpecial) visH = Math.max(visH, p.vy1 - p.vy0);
    this.trayK = clamp(Math.round(Math.min(W, H) * 0.09), 64, 84);

    // board: ~91% of the play area in the tight direction, parking room on the long side
    const { cols, rows } = this.geom;
    const aspect = cols / rows;
    const fitBoard = (playH: number): [number, number] => {
      let bw = Math.min(W * 0.91, playH * 0.91 * aspect);
      let bh = bw / aspect;
      // keep parking room on the long side: about 1.4 pieces, at most 30% of that side
      const longW = W - bw >= playH - bh;
      for (let i = 0; i < 30; i++) {
        const L = longW ? W : playH;
        const room = L - (longW ? bw : bh);
        const need = Math.min(0.3 * L, 1.4 * (bw / cols) * 2);
        if (room >= need) break;
        bw *= 0.97;
        bh *= 0.97;
      }
      return [bw, bh];
    };

    // One horizontal strip. The expanded inventory provides the full grid.
    const inner = Math.round(this.trayK * visH + 22);
    this.trayH = Math.min(Math.round(H * 0.4), inner + this.safeB);
    if (this.trayH < inner + this.safeB) this.trayK = Math.max(40, (this.trayH - this.safeB - 22) / visH);
    this.playH = H - this.trayH;
    this.opts.onTrayHeight?.(this.trayH);

    const [bw, bh] = fitBoard(this.playH);
    this.home = { x: (W - bw) / 2, y: (this.playH - bh) / 2, w: bw, h: bh };
    this.anim = null;
    this.panVX = this.panVY = 0;
    if (this.celebT0) {
      this.celebFrom = null;
      this.setBoard(this.home);
    } else if (keep) {
      // rotated while zoomed: keep the zoom and what was in the middle
      const z = Math.min(keep.z, this.maxZoom());
      const k = this.baseCell() * z;
      this.setView(z, W / 2 - keep.cx * k, this.playH / 2 - keep.cy * k);
    } else if (this.activeSection !== null) this.focusSection(false);
    else this.setView(1, this.home.x, this.home.y);
    this.trayScroll = clamp(this.trayScroll, 0, this.maxScroll());
    this.trayChanged();
    for (const id of this.tray) this.pieces[id].tx = null;

    this.paintBg();
    this.paintRecess();

    // locked layer (fit resolution, always complete) + the sharp zoomed view of it (re-rendered when settled)
    this.lock.width = Math.max(1, Math.round(this.home.w * this.dpr));
    this.lock.height = Math.max(1, Math.round(this.home.h * this.dpr));
    this.freeLockView();

    // keep loose pieces reachable
    for (const gid of this.groups.keys()) this.clampGroup(gid, false);
  }

  private setBoard(r: Rect) {
    this.boardX = r.x;
    this.boardY = r.y;
    this.boardW = r.w;
    this.boardH = r.h;
    this.cellPx = r.w / this.geom.cols;
  }

  // -------------------------------------------------------------------------
  // zoom & pan

  /** CSS px per cell at zoom 1 (fit). */
  private baseCell() {
    return this.home.w / this.geom.cols;
  }

  private maxZoom() {
    return Math.max(1, MAX_CELL / this.baseCell());
  }

  /** The reachable world in cell units: the whole play area at fit (board + parking room). */
  private world(): [number, number, number, number] {
    const bc = this.baseCell();
    const { x, y } = this.home;
    return [-x / bc, -y / bc, (this.W - x) / bc, (this.playH - y) / bc];
  }

  /** Board origin for zoom z, clamped so the view never leaves the world (fit play area). */
  private clampView(z: number, x: number, y: number): [number, number] {
    const { home, W, playH } = this;
    return [clamp(x, W - (W - home.x) * z, home.x * z), clamp(y, playH - (playH - home.y) * z, home.y * z)];
  }

  private setView(z: number, x: number, y: number) {
    z = clamp(z, 1, this.maxZoom());
    [x, y] = this.clampView(z, x, y);
    this.zoom = z;
    this.viewX = x;
    this.viewY = y;
    if (!this.celebT0) this.setBoard({ x, y, w: this.home.w * z, h: this.home.h * z });
    this.viewChanged();
  }

  private viewChanged() {
    this.invalidate();
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(this.onViewSettled, 160);
  }

  private onViewSettled = () => {
    if (this.destroyed || this.celebT0) return;
    if (this.anim || this.mode === 'pinch') {
      this.settleTimer = window.setTimeout(this.onViewSettled, 160);
      return;
    }
    this.reportZoom();
    this.planBake();
  };

  private reportZoom() {
    if (Math.abs(this.zoom - this.reportedZoom) < 0.005) return;
    this.reportedZoom = this.zoom;
    this.opts.onZoomChange?.(this.zoom);
  }

  /** Glide to zoom z1 with cell point (cx, cy) in the middle of the play area. */
  private animateView(z1: number, cx: number, cy: number) {
    z1 = clamp(z1, 1, this.maxZoom());
    const k1 = this.baseCell() * z1;
    const [x1, y1] = this.clampView(z1, this.W / 2 - cx * k1, this.playH / 2 - cy * k1);
    const [c0x, c0y] = this.toCell(this.W / 2, this.playH / 2);
    this.panVX = this.panVY = 0;
    this.anim = {
      t0: now(),
      z0: this.zoom,
      z1,
      c0x,
      c0y,
      c1x: (this.W / 2 - x1) / k1,
      c1y: (this.playH / 2 - y1) / k1,
    };
    this.invalidate();
  }

  /** Double tap on the empty play area: fit <-> comfortable zoom centred on the tap. */
  private toggleZoom(x: number, y: number) {
    if (this.zoom > 1.05) {
      const [cx, cy] = this.toCell(this.W / 2, this.playH / 2);
      this.animateView(1, cx, cy);
      return;
    }
    const z = clamp(COMFY_CELL / this.baseCell(), 1, this.maxZoom());
    if (z <= 1.01) return;
    const [cx, cy] = this.toCell(x, y);
    this.animateView(z, cx, cy);
  }

  /** Per-frame view motion (zoom animation, pan fling, edge scrolling while dragging); true while moving. */
  private stepView(t: number, dt: number): boolean {
    if (this.celebT0) return false;
    let busy = false;
    if (this.anim) {
      const a = this.anim;
      const k = clamp((t - a.t0) / ZOOM_MS, 0, 1);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const z = a.z0 * Math.pow(a.z1 / a.z0, e);
      const cx = a.c0x + (a.c1x - a.c0x) * e;
      const cy = a.c0y + (a.c1y - a.c0y) * e;
      const kk = this.baseCell() * z;
      if (k >= 1) this.anim = null;
      this.setView(z, this.W / 2 - cx * kk, this.playH / 2 - cy * kk);
      // a piece in her hand stays under her finger while the board glides
      if (this.mode === 'drag') this.moveDragged(this.lastX, this.lastY);
      if (!this.anim) this.reportZoom();
      busy = true;
    } else if (this.mode !== 'pan' && (Math.abs(this.panVX) > 0.02 || Math.abs(this.panVY) > 0.02)) {
      const bx = this.viewX;
      const by = this.viewY;
      this.setView(this.zoom, bx + this.panVX * dt, by + this.panVY * dt);
      const f = Math.pow(0.93, dt / 16);
      this.panVX = this.viewX === bx + this.panVX * dt ? this.panVX * f : 0;
      this.panVY = this.viewY === by + this.panVY * dt ? this.panVY * f : 0;
      if (this.mode === 'drag') this.moveDragged(this.lastX, this.lastY);
      busy = true;
    }
    if (this.mode === 'drag' && this.zoom > 1.01) {
      // dragging a piece near the edge of the zoomed play area scrolls the board along
      const x = this.lastX;
      const y = this.lastY;
      const E = EDGE_PAN;
      let vx = 0;
      let vy = 0;
      if (x < E) vx = (E - x) / E;
      else if (x > this.W - E) vx = -(x - (this.W - E)) / E;
      if (y < E) vy = (E - y) / E;
      else if (this.dragHigh && y > this.playH - E && y < this.trayTop() - 4) vy = -(y - (this.playH - E)) / E;
      if (vx || vy) {
        const sp = 0.8 * Math.min(dt, 32);
        const bx = this.viewX;
        const by = this.viewY;
        this.setView(this.zoom, bx + vx * sp, by + vy * sp);
        if (this.viewX !== bx || this.viewY !== by) {
          this.moveDragged(x, y);
          busy = true;
        }
      }
    }
    return busy;
  }

  private moveDragged(x: number, y: number) {
    const [cx, cy] = this.toCell(x, y);
    for (const id of this.groups.get(this.dragGroup) ?? []) {
      const p = this.pieces[id];
      p.x = cx + p.dx;
      p.y = cy + p.dy;
    }
  }

  private onWheel = (e: WheelEvent) => {
    if (this.celebT0 || this.preview || this.mode === 'pinch') return;
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (y >= this.trayTop()) return;
    if (e.cancelable) e.preventDefault();
    this.anim = null;
    if (e.ctrlKey) {
      // trackpad pinch / ctrl+wheel: zoom around the cursor
      const z = clamp(this.zoom * Math.exp(-e.deltaY * 0.01), 1, this.maxZoom());
      const [ax, ay] = this.toCell(x, y);
      const k = this.baseCell() * z;
      this.setView(z, x - ax * k, y - ay * k);
    } else if (this.zoom > 1.01) this.setView(this.zoom, this.viewX - e.deltaX, this.viewY - e.deltaY);
    if (this.mode === 'drag') this.moveDragged(this.lastX, this.lastY);
  };

  /** Board rect for the celebration: centred on the whole stage, as large as fits with the frame. */
  private celebRect() {
    const aspect = this.geom.cols / this.geom.rows;
    const w = Math.min(this.W * 0.86, this.H * 0.84 * aspect);
    const h = w / aspect;
    return { x: (this.W - w) / 2, y: (this.H - h) / 2, w, h };
  }

  /** Background gradient + vignette, cached small in `bg` and scaled up (the board bed is separate: it moves with the zoom). */
  private paintBg() {
    const { W, H } = this;
    const s = this.dpr * BG_SCALE;
    this.bg.width = Math.max(1, Math.ceil(W * s));
    this.bg.height = Math.max(1, Math.ceil(H * s));
    const b = this.bg.getContext('2d')!;
    b.setTransform(s, 0, 0, s, 0, 0);
    const grad = b.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, BG_TOP);
    grad.addColorStop(1, BG_BOTTOM);
    b.fillStyle = grad;
    b.fillRect(0, 0, W, H);
    // soft vignette
    const cy = this.celebT0 ? H / 2 : this.playH / 2;
    const vg = b.createRadialGradient(W / 2, cy, Math.min(W, H) * 0.3, W / 2, cy, Math.max(W, H) * 0.8);
    vg.addColorStop(0, 'rgba(255,250,240,0.35)');
    vg.addColorStop(1, 'rgba(120,80,40,0.10)');
    b.fillStyle = vg;
    b.fillRect(0, 0, W, H);
  }

  /** The recessed board bed at fit size, with RECESS_M px around it for the soft edges. */
  private paintRecess() {
    const { dpr } = this;
    const { w, h } = this.home;
    const M = RECESS_M;
    this.recess.width = Math.max(1, Math.round((w + 2 * M) * dpr));
    this.recess.height = Math.max(1, Math.round((h + 2 * M) * dpr));
    const b = this.recess.getContext('2d')!;
    b.setTransform(dpr, 0, 0, dpr, M * dpr, M * dpr);
    b.save();
    b.shadowColor = 'rgba(255,255,255,0.7)';
    b.shadowOffsetY = 1.5;
    b.shadowBlur = 0;
    roundRect(b, 0, 0, w, h, 6);
    b.fillStyle = '#f8f0e2';
    b.fill();
    b.restore();
    b.save();
    roundRect(b, 0, 0, w, h, 6);
    b.clip();
    b.shadowColor = 'rgba(110,70,30,0.30)';
    b.shadowBlur = 14;
    b.shadowOffsetY = 3;
    b.lineWidth = 20;
    b.strokeStyle = 'rgba(0,0,0,1)';
    roundRect(b, -10, -10, w + 20, h + 20, 14);
    b.stroke();
    b.restore();
  }

  /** Bake scale (device px per cell) a sprite of this piece may have: MAX_SPRITE px on its long side. */
  private capFor(g: PieceGeom) {
    return Math.max(4, MAX_SPRITE / Math.max(g.bw, g.bh));
  }

  /** Estimated bytes of a piece's sprite canvas at bake scale s (+ its shadow canvas, which stays at the fit scale). */
  private spriteBytes(g: PieceGeom, s: number, withShadow = false) {
    const w = Math.ceil(g.bw * s);
    const h = Math.ceil(g.bh * s);
    const pad = Math.ceil(Math.max(2, 0.04 * s) * 1.6);
    return 4 * (w * h + (withShadow ? (Math.ceil(w / 2) + 2 * pad) * (Math.ceil(h / 2) + 2 * pad) : 0));
  }

  private bake() {
    const base = this.baseCell() * this.dpr;
    this.bakeQueue = [];
    this.bakeActive = false;
    const old = this.sprites;
    this.spriteScale = this.geom.pieces.map((g) => Math.min(base, this.capFor(g)));
    this.shadowScale = this.spriteScale.slice();
    this.wantScale = this.spriteScale.slice();
    this.sprites = this.geom.pieces.map((p, i) =>
      this.baker.bakePiece(this.geom, p, this.opts.image, this.crop, this.spriteScale[i], old[i]),
    );
    this.repaintLocked();
  }

  /**
   * Decide each piece's bake scale for the current view and re-bake what differs, in small time
   * slices so zooming or a rotation never freezes the screen. Old sprites keep being drawn (scaled)
   * until their turn. Every piece gets the fit scale; while zoomed, the pieces in view (loose first,
   * then locked) get the zoomed scale until the memory budget is used up. `front` goes first.
   */
  private planBake(front: number[] = []) {
    if (this.destroyed || this.celebT0 || !this.sprites.length) return;
    const geo = this.geom.pieces;
    const base = this.baseCell() * this.dpr;
    const z = this.anim ? this.anim.z1 : this.zoom;
    const want = geo.map((g) => Math.min(base, this.capFor(g)));
    let total = 0;
    const budget = this.spriteBudget();
    for (const g of geo) total += this.spriteBytes(g, want[g.id], true);
    const hiIds: number[] = [];
    if (z > 1.02) {
      const hi = base * z;
      // the visible cells, with a little margin for panning
      const [vx0, vy0] = this.toCell(-this.cellPx, -this.cellPx);
      const [vx1, vy1] = this.toCell(this.W + this.cellPx, this.trayTop() + this.cellPx);
      const inView = (p: PieceRT) => {
        const x = p.state === 'locked' ? p.g.bx : p.x;
        const y = p.state === 'locked' ? p.g.by : p.y;
        return x + p.g.bw > vx0 && x < vx1 && y + p.g.bh > vy0 && y < vy1;
      };
      const cand: number[] = [...front];
      for (let i = this.z.length - 1; i >= 0; i--) if (inView(this.pieces[this.z[i]])) cand.push(this.z[i]);
      // locked pieces from the middle of the view outwards, so the centre sharpens first
      const [mx, my] = this.toCell(this.W / 2, this.playH / 2);
      const locked = this.pieces.filter((p) => p.state === 'locked' && inView(p));
      const dist = (p: PieceRT) => Math.hypot(p.g.cx - mx, p.g.cy - my);
      locked.sort((a, b) => dist(a) - dist(b));
      for (const p of locked) cand.push(p.g.id);
      const seen = new Set<number>();
      for (const id of cand) {
        if (seen.has(id)) continue;
        seen.add(id);
        const g = geo[id];
        const s = Math.min(hi, this.capFor(g));
        const inc = this.spriteBytes(g, s) - this.spriteBytes(g, want[id]);
        if (total + inc > budget) continue;
        total += inc;
        want[id] = s;
        hiIds.push(id);
      }
    }
    this.wantScale = want;
    const off = (id: number) =>
      Math.abs(this.spriteScale[id] - want[id]) > 0.04 * want[id] ||
      Math.abs(this.shadowScale[id] - Math.min(base, this.capFor(geo[id]))) > 0.04 * want[id];
    const q = hiIds.filter(off);
    const qs = new Set(q);
    for (const g of geo) if (!qs.has(g.id) && off(g.id)) q.push(g.id);
    this.bakeQueue = q;
    this.bakeActive = true;
    this.lvT = now();
    this.yieldBake();
  }

  private pumpBake = () => {
    // one bake loop at a time: the posted message (or the timer) that brought us here is used up
    this.bakePosted = false;
    clearTimeout(this.bakeTimer);
    this.bakeTimer = 0;
    if (this.destroyed || !this.bakeActive) return;
    if ((this.mode === 'pinch' || this.anim) && this.bakeQueue.length) {
      // never bake during a pinch or zoom glide: it would cost frames; carry on when it settles
      this.bakeTimer = window.setTimeout(this.pumpBake, 60);
      return;
    }
    const t0 = now();
    let any = false;
    let lockedUp = false;
    // shorter slices while a finger is moving the view, so the gesture stays smooth
    const slice = this.mode === 'pan' || this.mode === 'drag' ? 5 : 9;
    while (this.bakeQueue.length && now() - t0 < slice) {
      const id = this.bakeQueue.shift()!;
      const s = this.wantScale[id];
      if (s > this.spriteScale[id] && this.pieces[id].state === 'locked') lockedUp = true;
      // the shadow stays at the fit scale (it is soft anyway): re-blur it only when that scale changed
      const g = this.geom.pieces[id];
      const sh = Math.min(this.baseCell() * this.dpr, this.capFor(g));
      const keep = Math.abs(this.shadowScale[id] - sh) <= 0.04 * sh;
      this.sprites[id] = this.baker.bakePiece(this.geom, g, this.opts.image, this.crop, keep ? s : sh, this.sprites[id], keep);
      if (!keep) {
        this.shadowScale[id] = sh;
        // baked at the shadow's scale: do the zoomed scale next round
        if (Math.abs(s - sh) > 0.04 * s) this.bakeQueue.unshift(id);
        this.spriteScale[id] = sh;
      } else this.spriteScale[id] = s;
      any = true;
    }
    if (this.bakeQueue.length) {
      this.yieldBake();
      // show the sharper locked pieces as they come, a few times a second
      if (lockedUp && now() - this.lvT > 250 && this.mode !== 'pinch' && !this.anim) {
        this.lvT = now();
        this.renderLockView();
      }
    } else this.finishBake();
    if (any) this.invalidate();
  };

  /** Next bake slice as soon as the browser had a turn (a message, not setTimeout's 4 ms clamp). */
  private bakeChan: MessageChannel | null = null;
  /** a pumpBake message is on its way (never more than one: one bake loop at a time) */
  private bakePosted = false;
  /** a planned bake has not finished yet (finishBake runs once per plan) */
  private bakeActive = false;
  /** dev: how many times finishBake ran */
  private bakeFinishes = 0;
  private yieldBake() {
    clearTimeout(this.bakeTimer);
    this.bakeTimer = 0;
    if (this.bakePosted) return;
    this.bakePosted = true;
    if (!this.bakeChan) {
      this.bakeChan = new MessageChannel();
      this.bakeChan.port1.onmessage = () => this.pumpBake();
    }
    this.bakeChan.port2.postMessage(0);
  }

  private finishBake() {
    this.bakeActive = false;
    this.bakeFinishes++;
    if (this.needBaseRepaint) {
      this.needBaseRepaint = false;
      this.repaintLocked();
    } else this.renderLockView();
    if (import.meta.env?.DEV) {
      const m = this.memory();
      console.log(`[zoom] zoom ${this.zoom.toFixed(2)} canvas memory ~${m.total.toFixed(1)} MB (sprites ${m.sprites.toFixed(1)} MB)`);
    }
  }

  /**
   * Bytes the piece sprites may use: what is left of CANVAS_BUDGET after the screen-sized canvases
   * at their largest (stage canvas, background, locked layer, the sharp zoomed locked view, board bed,
   * hint outline, baker scratch), so the total stays under CANVAS_BUDGET on any screen.
   */
  private spriteBudget() {
    const d2 = this.dpr * this.dpr * 4;
    const fixed =
      this.W * this.H * d2 + // stage canvas
      Math.ceil(this.W * this.dpr * BG_SCALE) * Math.ceil(this.H * this.dpr * BG_SCALE) * 4 +
      this.home.w * this.home.h * d2 + // locked layer (fit)
      this.W * (this.playH + 24) * d2 + // sharp locked view (at most the play area)
      this.recess.width * this.recess.height * 4 +
      (MAX_CELL * 2.2 * this.dpr + 40 * this.dpr) ** 2 * 4 + // hint outline at max zoom (special piece)
      2 * MAX_SPRITE * MAX_SPRITE * 4; // baker scratch
    return Math.max(MIN_SPRITE_BUDGET, CANVAS_BUDGET - fixed);
  }

  /** Estimated canvas memory in MB (4 bytes per pixel): now, and the budgeted worst case. */
  private memory() {
    const px = (c: { width: number; height: number }) => c.width * c.height * 4;
    let sp = 0;
    for (const s of this.sprites) sp += px(s.canvas) + px(s.shadow);
    let other = px(this.canvas) + px(this.bg) + px(this.lock) + px(this.lv) + px(this.recess);
    if (this.hintCache) other += px(this.hintCache.c);
    other += 2 * MAX_SPRITE * MAX_SPRITE * 4; // baker scratch canvases (at most)
    const budget = this.spriteBudget();
    const d2 = this.dpr * this.dpr * 4;
    const worst =
      budget +
      this.W * this.H * d2 +
      px(this.bg) +
      px(this.lock) +
      this.W * (this.playH + 24) * d2 +
      px(this.recess) +
      (MAX_CELL * 2.2 * this.dpr + 40 * this.dpr) ** 2 * 4 +
      2 * MAX_SPRITE * MAX_SPRITE * 4;
    return { sprites: sp / MB, total: (sp + other) / MB, spriteBudget: budget / MB, worstCase: worst / MB };
  }

  private repaintLocked() {
    const c = this.lock.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.lock.width, this.lock.height);
    if (this.sprites.length) {
      const k = this.lock.width / this.geom.cols;
      c.setTransform(k, 0, 0, this.lock.height / this.geom.rows, 0, 0);
      for (const p of this.pieces) {
        if (p.state === 'locked' && !this.settling.includes(p.g.id)) this.paintLocked(p, c);
      }
    }
    this.renderLockView();
  }

  private freeLockView() {
    this.lvRect = null;
    this.lv.width = this.lv.height = 0;
  }

  /**
   * While zoomed: render the locked pieces in view, at screen resolution and pixel-aligned,
   * into `lv`. While the view moves it is drawn scaled; the fit-resolution `lock` fills the rest.
   */
  private renderLockView() {
    if (this.celebT0 || this.zoom <= 1.02 || !this.sprites.length) {
      if (this.lvRect) this.freeLockView();
      return;
    }
    const { dpr } = this;
    const dx0 = Math.floor(Math.max(this.boardX, 0) * dpr);
    const dy0 = Math.floor(Math.max(this.boardY, 0) * dpr);
    const dx1 = Math.ceil(Math.min(this.boardX + this.boardW, this.W) * dpr);
    const dy1 = Math.ceil(Math.min(this.boardY + this.boardH, this.trayTop() + 24) * dpr);
    if (dx1 - dx0 < 2 || dy1 - dy0 < 2) {
      this.freeLockView();
      return;
    }
    const k = this.cellPx * dpr;
    const x0 = (dx0 / dpr - this.boardX) / this.cellPx;
    const y0 = (dy0 / dpr - this.boardY) / this.cellPx;
    const w = dx1 - dx0;
    const h = dy1 - dy0;
    if (this.lv.width !== w || this.lv.height !== h) {
      this.lv.width = w;
      this.lv.height = h;
    }
    const c = this.lv.getContext('2d')!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    this.lvRect = { x0, y0, k };
    const x1 = x0 + w / k;
    const y1 = y0 + h / k;
    c.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    for (const p of this.pieces) {
      if (p.state !== 'locked' || this.settling.includes(p.g.id)) continue;
      const g = p.g;
      if (g.bx + g.bw < x0 || g.bx > x1 || g.by + g.bh < y0 || g.by > y1) continue;
      c.drawImage(this.sprites[g.id].canvas, g.bx, g.by, g.bw, g.bh);
    }
    this.invalidate();
  }

  private paintLocked(p: PieceRT, c?: CanvasRenderingContext2D) {
    const g = p.g;
    if (!c) {
      c = this.lock.getContext('2d')!;
      c.setTransform(this.lock.width / this.geom.cols, 0, 0, this.lock.height / this.geom.rows, 0, 0);
      const r = this.lvRect;
      if (r) {
        const v = this.lv.getContext('2d')!;
        v.setTransform(r.k, 0, 0, r.k, -r.x0 * r.k, -r.y0 * r.k);
        v.drawImage(this.sprites[g.id].canvas, g.bx, g.by, g.bw, g.bh);
      }
    }
    c.drawImage(this.sprites[g.id].canvas, g.bx, g.by, g.bw, g.bh);
  }

  /** The locked layer at the current view: the sharp zoomed part where we have it, the fit layer elsewhere. */
  private drawLocked() {
    const ctx = this.ctx;
    const { boardX: x, boardY: y, boardW: w, boardH: h, cellPx: cp } = this;
    const r = this.lvRect;
    if (!r || this.celebT0) {
      ctx.drawImage(this.lock, x, y, w, h);
      return;
    }
    const lx = x + r.x0 * cp;
    const ly = y + r.y0 * cp;
    const lw = (this.lv.width / r.k) * cp;
    const lh = (this.lv.height / r.k) * cp;
    const vx0 = Math.max(x, 0);
    const vy0 = Math.max(y, 0);
    const vx1 = Math.min(x + w, this.W);
    const vy1 = Math.min(y + h, this.trayTop() + 20);
    const covers = lx <= vx0 + 0.5 && ly <= vy0 + 0.5 && lx + lw >= vx1 - 0.5 && ly + lh >= vy1 - 0.5;
    if (!covers) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.rect(lx, ly, lw, lh);
      ctx.clip('evenodd');
      ctx.drawImage(this.lock, x, y, w, h);
      ctx.restore();
    }
    ctx.drawImage(this.lv, lx, ly, lw, lh);
  }

  // -------------------------------------------------------------------------
  // tray helpers

  private visibleTray() {
    if (!this.edgeFilter && this.activeSection === null) return this.tray;
    return this.tray.filter(id => this.inSection(id) &&
      (!this.edgeFilter || this.pieces[id].g.isBorder || this.pieces[id].g.isSpecial));
  }

  private trayChanged() {
    this.trayDirty = true;
  }

  /** Slots sized by each piece's visible width, so neighbouring tabs never overlap. */
  private ensureSlots() {
    if (!this.trayDirty) return;
    this.trayDirty = false;
    const vis = this.visibleTray();
    const k = this.trayK;
    let x = TRAY_EDGE;
    this.slotX = vis.map(id => {
      const g = this.pieces[id].g;
      const w = (g.vx1 - g.vx0) * k;
      const centre = x + w / 2;
      x += w + TRAY_GAP;
      return centre;
    });
    this.trayW = x - TRAY_GAP + TRAY_EDGE;
  }

  private trayTop() {
    let off = 0;
    if (this.celebT0) off = easeOut(clamp((now() - this.celebT0) / 500, 0, 1)) * (this.trayH + 20);
    return this.H - this.trayH + off;
  }

  /** y of the middle of the tray's usable band (above the home indicator) */
  private trayMid() {
    return this.trayTop() + (this.trayH - this.safeB) / 2;
  }

  /** content x of the visible centre of the i-th visible tray piece */
  private trayContentX(i: number) {
    this.ensureSlots();
    return this.slotX[i] ?? TRAY_EDGE;
  }

  private maxScroll() {
    this.ensureSlots();
    return Math.max(0, this.trayW - this.W);
  }

  private setSelected(id: number | null) {
    // another piece chosen: the tip outline of the previous one goes away
    if (id !== null && this.hintId !== null && id !== this.hintId) this.hintId = null;
    const was = this.selected !== null;
    this.selected = id;
    if (was !== (id !== null)) this.opts.onSelectChange?.(id !== null);
  }

  private reportProgress() {
    let placed = 0;
    for (const p of this.pieces) if (p.state === 'locked') placed++;
    this.opts.onProgress?.(placed, this.pieces.length);
  }

  private firstMove() {
    if (this.firstMoved) return;
    this.firstMoved = true;
    this.opts.onFirstMove?.();
  }

  /** index into visibleTray under x, or -1 */
  private trayHitIndex(x: number) {
    const vis = this.visibleTray();
    this.ensureSlots();
    const cx = x + this.trayScroll;
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < vis.length; i++) {
      const p = this.pieces[vis[i]];
      const px = p.tx ?? this.slotX[i];
      const half = ((p.g.vx1 - p.g.vx0) * this.trayK + TRAY_GAP) / 2;
      const d = Math.abs(px - cx) - half;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return bd <= 2 ? best : -1;
  }

  private trayInsertIndex(x: number) {
    const vis = this.visibleTray();
    this.ensureSlots();
    const cx = x + this.trayScroll;
    let i = 0;
    while (i < vis.length && this.slotX[i] < cx) i++;
    // map to an index into the full tray list
    if (i >= vis.length) return this.tray.length;
    return this.tray.indexOf(vis[i]);
  }

  private btnHit(x: number, y: number) {
    return this.btnA > 0.5 && x < BTN_PANEL && y >= this.trayTop();
  }

  private btnCX() {
    return BTN_PANEL / 2;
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
      if (!this.groupVisible(p.group)) continue;
      if (hitPiece(p.g, cx - p.x + p.g.bx, cy - p.y + p.g.by)) return p.g.id;
    }
    // forgiving second pass: the piece body within a small margin
    const m = Math.max(0.12, 10 / this.cellPx);
    for (let i = this.z.length - 1; i >= 0; i--) {
      const p = this.pieces[this.z[i]];
      if (!this.groupVisible(p.group)) continue;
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

  /**
   * Keep a group reachable: inside the fit play area (the world). With `inView` (a drop) it also has
   * to sit inside what she sees now, so a piece never ends up half off-screen while zoomed in
   * (bodies fully inside, give or take a few px; a group larger than the view only stays in the world).
   */
  private clampGroup(gid: number, glide: boolean, inView = false) {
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
    // the whole fit play area stays reachable (also while zoomed in: she can pan there)
    const m = 6 / this.baseCell();
    let [ax0, ay0, ax1, ay1] = this.world();
    const fit = (lo: number, hi: number, a: number, b: number, mm: number) => {
      if (hi - lo > b - a - 2 * mm) return (a + b) / 2 - (lo + hi) / 2;
      if (lo < a + mm) return a + mm - lo;
      if (hi > b - mm) return b - mm - hi;
      return 0;
    };
    let dx = fit(x0, x1, ax0, ax1, m);
    let dy = fit(y0, y1, ay0, ay1, m);
    if (inView && !this.celebT0) {
      const mv = 6 / this.cellPx;
      const [vx0, vy0] = this.toCell(0, 0);
      const [vx1, vy1] = this.toCell(this.W, this.playH);
      ax0 = Math.max(ax0, vx0);
      ay0 = Math.max(ay0, vy0);
      ax1 = Math.min(ax1, vx1);
      ay1 = Math.min(ay1, vy1);
      if (x1 - x0 <= ax1 - ax0 - 2 * mv) dx = fit(x0, x1, ax0, ax1, mv);
      if (y1 - y0 <= ay1 - ay0 - 2 * mv) dy = fit(y0, y1, ay0, ay1, mv);
    }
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
    if (this.pointerId !== null) {
      // a second finger: a pinch on the play area, otherwise ignored (palm)
      if (e.pointerId !== this.pointerId && !e.isPrimary && this.tryPinch(e)) return;
      // a new primary pointer while one is "active", or the same id coming down again, means we
      // missed its pointerup: drop the stale one and start fresh
      if (e.isPrimary || e.pointerId === this.pointerId || e.pointerId === this.pinch?.b) this.resetPointer();
      else return;
    }
    if (this.celebT0 || this.preview) return;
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
    this.downT = this.lastT = now();
    this.moved = 0;
    this.trayVel = 0;
    this.trayTarget = null;
    this.pressCand = -1;
    this.liftId = -1;
    if (y >= this.trayTop()) {
      const i = this.btnHit(x, y) ? -2 : this.trayHitIndex(x);
      this.scrollOrigin = this.trayScroll;
      if (i === -2) {
        this.mode = 'btn';
      } else if (i >= 0) {
        this.mode = 'press';
        this.pressId = this.visibleTray()[i];
        const pid = this.pressId;
        clearTimeout(this.holdTimer);
        this.holdTimer = window.setTimeout(() => {
          if (this.mode === 'press' && this.pressId === pid && this.moved < 10) {
            this.liftId = pid;
            this.liftT0 = now();
            this.invalidate();
          }
        }, HOLD_MS);
      } else {
        this.mode = 'scroll';
        this.scrollStart = this.trayScroll;
      }
    } else {
      // a finger on the board stops a zoom glide or a pan fling where it is
      this.anim = null;
      this.panVX = this.panVY = 0;
      const id = this.hitLoose(x, y);
      if (id !== null) {
        this.beforeDrag = this.snapshot();
        this.startDrag(this.pieces[id].group, x, y, false);
      } else {
        this.mode = this.selected !== null ? 'tapPlace' : 'empty';
      }
    }
    this.invalidate();
  };

  /**
   * Second finger down. Pinch when both fingers are on the play area and the first one is on the
   * empty board (or panning), or grabbed a piece less than PINCH_WINDOW_MS ago without really moving
   * it (then the piece is put back). A finger landing during a real drag stays ignored (palm).
   */
  private tryPinch(e: PointerEvent): boolean {
    if (e.pointerType === 'mouse' || this.celebT0 || this.preview || this.pinch) return false;
    const [x, y] = this.local(e);
    const top = this.trayTop();
    if (y >= top || this.downY >= top || this.lastY >= top) return false;
    if (this.maxZoom() <= 1.01) return false;
    if (this.mode === 'drag') {
      if (this.dragFromTray || now() - this.downT > PINCH_WINDOW_MS || this.moved > 24) return false;
      // undo the grab: the pieces go back where they were, no drop, no sound
      for (const [id, px, py] of this.dragStart) {
        const p = this.pieces[id];
        p.x = px;
        p.y = py;
      }
      this.beforeDrag = null;
      this.dragGroup = -1;
      this.dragFromTray = false;
    } else if (this.mode !== 'empty' && this.mode !== 'tapPlace' && this.mode !== 'pan') return false;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.p2x = x;
    this.p2y = y;
    const mx = (this.lastX + x) / 2;
    const my = (this.lastY + y) / 2;
    const [acx, acy] = this.toCell(mx, my);
    this.pinch = { b: e.pointerId, d0: Math.max(20, Math.hypot(x - this.lastX, y - this.lastY)), z0: this.zoom, acx, acy };
    this.mode = 'pinch';
    this.moved = 999;
    this.anim = null;
    this.panVX = this.panVY = 0;
    clearTimeout(this.holdTimer);
    this.invalidate();
    return true;
  }

  private pinchMove() {
    const pz = this.pinch!;
    const d = Math.max(1, Math.hypot(this.p2x - this.lastX, this.p2y - this.lastY));
    const z = clamp((pz.z0 * d) / pz.d0, 1, this.maxZoom());
    const mx = (this.lastX + this.p2x) / 2;
    const my = (this.lastY + this.p2y) / 2;
    const k = this.baseCell() * z;
    this.setView(z, mx - pz.acx * k, my - pz.acy * k);
  }

  /** One pinch finger lifted: the other one keeps panning (or is ignored at fit). */
  private endPinch(liftedId: number) {
    const pz = this.pinch!;
    this.pinch = null;
    try {
      this.canvas.releasePointerCapture(liftedId);
    } catch {
      /* ignore */
    }
    if (liftedId === this.pointerId) {
      this.pointerId = pz.b;
      this.lastX = this.p2x;
      this.lastY = this.p2y;
    }
    this.downX = this.lastX;
    this.downY = this.lastY;
    this.lastT = now();
    this.moved = 999; // never a tap
    this.panBX = this.viewX;
    this.panBY = this.viewY;
    this.panVX = this.panVY = 0;
    // hardly zoomed: settle back to fit (the remaining finger then just rests: no pan fighting the glide)
    if (this.zoom > 1 && this.zoom < 1.06) {
      this.mode = 'idle';
      this.resetZoom();
    } else this.mode = this.zoom > 1.01 ? 'pan' : 'idle';
    this.viewChanged();
  }

  private startDrag(gid: number, x: number, y: number, fromTray: boolean) {
    this.mode = 'drag';
    this.dragGroup = gid;
    this.dragFromTray = fromTray;
    this.dragHigh = false;
    this.dragStart = [];
    const [cx, cy] = this.toCell(x, y);
    // A just-joined group can have different animation offsets per piece.
    // Keep it rigid even if picked up mid-glide.
    const members = this.groups.get(gid)!;
    const anchor = this.pieces[members[0]];
    const [vx, vy] = this.visual(anchor, now());
    const shiftX = vx - anchor.x;
    const shiftY = vy - anchor.y;
    for (const id of members) {
      const p = this.pieces[id];
      p.x += shiftX;
      p.y += shiftY;
      p.at0 = 0;
      p.ox = p.oy = 0;
      p.dx = p.x - cx;
      p.dy = p.y - cy;
      this.dragStart.push([id, p.x, p.y]);
    }
    this.raise(gid);
  }

  private onMove = (e: PointerEvent) => {
    if (this.mode === 'pinch' && this.pinch) {
      const [x, y] = this.local(e);
      if (e.pointerId === this.pinch.b) {
        this.p2x = x;
        this.p2y = y;
      } else if (e.pointerId === this.pointerId) {
        this.lastX = x;
        this.lastY = y;
      } else return;
      this.pinchMove();
      return;
    }
    if (e.pointerId !== this.pointerId) return;
    const [x, y] = this.local(e);
    const t = now();
    this.moved = Math.max(this.moved, Math.hypot(x - this.downX, y - this.downY));
    switch (this.mode) {
      case 'press': {
        const dx = x - this.downX;
        const up = this.downY - y; // > 0: towards the board
        const ax = Math.abs(dx);
        if (this.liftId === this.pressId && this.moved > 6) {
          // she rested on the piece first: any direction takes it out
          this.pullOut(this.pressId, x, y);
        } else if (up > 12 && ax < 2.1 * up) {
          // upwards, steeper than ~25 degrees from horizontal
          this.pullOut(this.pressId, x, y);
        } else if (ax > 12 && ax >= 2.1 * Math.max(0, up)) {
          // clearly sideways: scroll the tray (remember the piece, she may still turn upwards)
          clearTimeout(this.holdTimer);
          this.pressCand = this.pressId;
          this.mode = 'scroll';
          this.scrollStart = this.trayScroll + dx;
        }
        break;
      }
      case 'scroll': {
        const ddx = x - this.downX;
        const up = this.downY - y;
        if (
          this.pressCand >= 0 &&
          t - this.downT < 800 &&
          Math.abs(ddx) < 36 &&
          up > 22 &&
          up > 0.8 * Math.abs(ddx) &&
          this.pieces[this.pressCand].state === 'tray'
        ) {
          // started sideways but turned up sharply before any real scrolling: take the piece after all
          this.trayScroll = clamp(this.scrollOrigin, 0, this.maxScroll());
          this.trayVel = 0;
          this.pullOut(this.pressCand, x, y);
          break;
        }
        const ns = clamp(this.scrollStart - ddx, 0, this.maxScroll());
        const dt = Math.max(1, t - this.lastT);
        this.trayVel = ((ns - this.trayScroll) / dt) * 0.7 + this.trayVel * 0.3;
        this.trayScroll = ns;
        if (Math.abs(ddx) >= 36) this.pressCand = -1;
        break;
      }
      case 'drag': {
        this.moveDragged(x, y);
        if (y < this.trayTop() - 80) this.dragHigh = true;
        break;
      }
      case 'empty':
      case 'tapPlace': {
        // one finger on the empty board of a zoomed puzzle: pan (at fit, a tap still places)
        if (this.moved > 12 && this.zoom > 1.01) {
          this.mode = 'pan';
          this.panBX = this.viewX;
          this.panBY = this.viewY;
          this.panVX = this.panVY = 0;
          this.setView(this.zoom, this.panBX + x - this.downX, this.panBY + y - this.downY);
        }
        break;
      }
      case 'pan': {
        const bx = this.viewX;
        const by = this.viewY;
        this.setView(this.zoom, this.panBX + x - this.downX, this.panBY + y - this.downY);
        const dt = Math.max(1, t - this.lastT);
        this.panVX = ((this.viewX - bx) / dt) * 0.7 + this.panVX * 0.3;
        this.panVY = ((this.viewY - by) / dt) * 0.7 + this.panVY * 0.3;
        break;
      }
    }
    this.lastX = x;
    this.lastY = y;
    this.lastT = t;
    this.invalidate();
  };

  private pullOut(id: number, x: number, y: number) {
    this.beforeDrag = this.snapshot();
    clearTimeout(this.holdTimer);
    // the board stops where it is: she is aiming now
    this.anim = null;
    this.panVX = this.panVY = 0;
    this.liftId = -1;
    this.pressCand = -1;
    const p = this.pieces[id];
    this.tray = this.tray.filter((t) => t !== id);
    this.trayChanged();
    if (this.selected === id) this.setSelected(null);
    p.state = 'loose';
    p.tx = null;
    const [cx, cy] = this.toCell(x, y);
    p.x = cx - (p.g.cx - p.g.bx);
    p.y = cy - (p.g.cy - p.g.by);
    p.at0 = 0;
    const gid = this.newGroup([id]);
    this.z.push(id);
    this.startDrag(gid, x, y, true);
    this.firstMove();
    // zoomed in: bake this piece sharp at the zoomed size right away
    if (this.zoom > 1.02) this.planBake([id]);
  }

  private onUp = (e: PointerEvent) => {
    if (this.mode === 'pinch' && this.pinch && (e.pointerId === this.pinch.b || e.pointerId === this.pointerId)) {
      this.endPinch(e.pointerId);
      return;
    }
    if (e.pointerId !== this.pointerId) return;
    const [x, y] = this.local(e);
    // A quick release can be ahead of the last delivered pointermove.
    if ((this.mode === 'drag' || this.mode === 'press') && (x !== this.lastX || y !== this.lastY)) {
      this.onMove(e);
    }
    const tap = this.moved < 12;
    switch (this.mode) {
      case 'press':
        if (tap) {
          this.setSelected(this.selected === this.pressId ? null : this.pressId);
          sfx.tick();
        }
        break;
      case 'btn':
        if (tap) {
          this.trayTarget = 0;
          this.trayVel = 0;
          sfx.tick();
        }
        break;
      case 'scroll':
        if (tap && this.selected !== null) this.setSelected(null);
        if (now() - this.lastT > 80) this.trayVel = 0;
        break;
      case 'drag':
        if (tap && this.selected !== null && !this.dragFromTray) {
          this.placeSelected(x, y);
        } else this.drop(this.dragGroup, x, y);
        this.lastTapT = 0;
        break;
      case 'tapPlace':
        if (tap && this.selected !== null) this.placeSelected(x, y);
        this.lastTapT = 0;
        break;
      case 'empty':
        if (tap) {
          const t = now();
          if (t - this.lastTapT < 400 && Math.hypot(x - this.lastTapX, y - this.lastTapY) < 44) {
            this.lastTapT = 0;
            this.toggleZoom(x, y);
          } else {
            this.lastTapT = t;
            this.lastTapX = x;
            this.lastTapY = y;
          }
        }
        break;
      case 'pan':
        // let it glide on a little when flicked
        if (now() - this.lastT > 60) this.panVX = this.panVY = 0;
        else {
          const v = Math.hypot(this.panVX, this.panVY);
          if (v < 0.15) this.panVX = this.panVY = 0;
          else if (v > 3) {
            this.panVX *= 3 / v;
            this.panVY *= 3 / v;
          }
        }
        break;
    }
    this.endPointer();
  };

  private onCancel = (e: PointerEvent) => {
    if (this.mode === 'pinch' && this.pinch && (e.pointerId === this.pinch.b || e.pointerId === this.pointerId)) {
      this.endPinch(e.pointerId);
      return;
    }
    if (e.pointerId !== this.pointerId) return;
    this.lastX = this.local(e)[0];
    this.lastY = this.local(e)[1];
    this.resetPointer();
  };

  private onLost = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId || (this.pinch && e.pointerId === this.pinch.b)) this.onCancel(e);
  };

  /** Page hidden / window blurred: the finger is gone even if iOS never told us. */
  private onAway = () => {
    this.resetPointer();
  };

  /** Abandon the active pointer safely: a dragged group stays where it was (or returns to the tray). */
  private resetPointer() {
    if (this.pointerId === null) return;
    if (this.mode === 'drag' && this.groups.has(this.dragGroup)) {
      if (this.dragFromTray && this.lastY >= this.trayTop()) this.toTray(this.dragGroup, this.lastX);
      else {
        this.clampGroup(this.dragGroup, true, true);
        this.commitMove();
      }
    }
    this.trayVel = 0;
    this.panVX = this.panVY = 0;
    this.endPointer();
  }

  private endPointer() {
    if (this.pointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.pointerId);
      } catch {
        /* ignore */
      }
    }
    if (this.pinch) {
      try {
        this.canvas.releasePointerCapture(this.pinch.b);
      } catch {
        /* ignore */
      }
      this.pinch = null;
      this.viewChanged();
    }
    clearTimeout(this.holdTimer);
    this.liftId = -1;
    this.pressCand = -1;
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
    const fromY = this.trayMid();
    this.tray = this.tray.filter((t) => t !== id);
    this.trayChanged();
    this.setSelected(null);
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
    this.firstMove();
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
    this.trayChanged();
    this.groups.delete(gid);
    this.commitMove();
  }

  private drop(gid: number, x: number, y: number) {
    if (y >= this.trayTop() - 4) {
      this.toTray(gid, x);
      return;
    }
    // world only here: the view clamp comes after the snap test (a home spot at the edge of a
    // zoomed view must still catch the piece)
    this.clampGroup(gid, true);
    this.settle(gid);
  }

  /** Snap a group to the board or to neighbours, repeatedly, until nothing changes. */
  private settle(gid: number) {
    // Keep an easy target without reaching into the next cell on dense puzzles.
    const tol = clamp(30 / this.cellPx, 0.4, 0.5);
    let joinedAny = false;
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
          if (q.state !== 'loose' || q.group === gid || !this.groupVisible(q.group)) continue;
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
            joinedAny = true;
            joined = true;
            break outer;
          }
        }
      }
      if (!joined) {
        this.clampGroup(gid, true, true);
        break;
      }
    }
    if (joinedAny) sfx.join();
    this.commitMove();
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
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.snapLight = { id: members[0], start: now() };
    }
    if (members.length >= 3 && this.piecesLeft() > 0) sfx.reward();
    else sfx.snap();
    if (special) {
      const shape = CUTE_SHAPES.find((s) => s.id === this.opts.cuteId);
      this.opts.onCuteFound(shape ? shape.name : 'een verrassing');
    }
    this.afterLock();
  }

  private afterLock() {
    this.commitMove();
    const left = this.piecesLeft();
    this.reportProgress();
    if (left <= 3 && left > 0 && !this.nearlyFired) {
      this.nearlyFired = true;
      this.opts.onNearlyDone();
    }
    if (left === 0 && !this.celebT0) this.startCelebration();
  }

  // -------------------------------------------------------------------------
  // celebration

  private startCelebration() {
    if (this.mode !== 'none') this.resetPointer();
    // zoom back to fit first: the board glides from where it is now to its celebration place
    this.celebFrom = { x: this.boardX, y: this.boardY, w: this.boardW, h: this.boardH };
    this.anim = null;
    this.panVX = this.panVY = 0;
    this.zoom = 1;
    this.viewX = this.home.x;
    this.viewY = this.home.y;
    clearTimeout(this.settleTimer);
    this.bakeQueue = [];
    this.bakeActive = false;
    clearTimeout(this.bakeTimer);
    this.celebT0 = now();
    this.freeLockView();
    this.reportZoom();
    this.setSelected(null);
    this.hintId = null;
    this.paintBg();
    this.opts.onCelebrate?.();
    setTimeout(() => {
      if (!this.destroyed) sfx.complete();
    }, 530);
    const { x: boardX, y: boardY, w: boardW, h: boardH } = this.celebRect();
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
    // celebration: the board glides to the middle of the (now tray-less) stage and grows
    if (this.celebT0) {
      const k = clamp((t - this.celebT0 - 250) / 950, 0, 1);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const a = this.celebFrom ?? this.home;
      const b = this.celebRect();
      this.setBoard({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: a.w + (b.w - a.w) * e, h: a.h + (b.h - a.h) * e });
      if (k < 1) busy = true;
    }
    // zoom glide, pan fling, edge scrolling while dragging
    if (this.stepView(t, dt)) busy = true;
    const cp = this.cellPx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.bg, 0, 0, this.bg.width, this.bg.height, 0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.celebT0) {
      // the board bed, at the view's zoom
      const M = RECESS_M * this.zoom;
      ctx.drawImage(this.recess, this.boardX - M, this.boardY - M, this.boardW + 2 * M, this.boardH + 2 * M);
      if (this.activeSection !== null) {
        const outline = this.sectionOutlines[this.activeSection];
        ctx.save();
        ctx.translate(this.boardX, this.boardY);
        ctx.scale(cp, cp);
        const inactive = new Path2D();
        inactive.rect(0, 0, this.geom.cols, this.geom.rows);
        inactive.addPath(outline);
        ctx.fillStyle = 'rgba(86,75,60,0.24)';
        ctx.fill(inactive, 'evenodd');
        ctx.fillStyle = 'rgba(91,124,69,0.16)';
        ctx.fill(outline);
        ctx.strokeStyle = '#718757';
        ctx.lineWidth = 2 / cp;
        ctx.stroke(outline);
        ctx.restore();
      }
    }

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
    this.drawLocked();

    // celebration: seams fade, sweep, frame
    const ct = this.celebT0 ? (t - this.celebT0) / 1000 : -1;
    if (ct >= 0) busy = this.drawCelebrationBoard(ct) || busy;

    // loose pieces
    const dragSet = this.mode === 'drag' ? new Set(this.groups.get(this.dragGroup)) : null;
    for (const id of this.z) {
      if (dragSet?.has(id)) continue;
      const p = this.pieces[id];
      if (!this.groupVisible(p.group)) continue;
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
        this.drawLocked();
      }
    }

    if (this.snapLight) {
      const elapsed = t - this.snapLight.start;
      if (elapsed >= 360) this.snapLight = null;
      else {
        const g = this.pieces[this.snapLight.id].g;
        ctx.save();
        ctx.translate(this.boardX + g.cx * cp, this.boardY + g.cy * cp);
        ctx.fillStyle = '#fffbe3';
        ctx.shadowColor = '#ffc04b';
        ctx.shadowBlur = 6;
        for (const [x, y, delay] of [[0, 0, 0], [-0.29, -0.22, 38], [0.26, 0.24, 70]]) {
          const phase = clamp((elapsed - delay) / 290, 0, 1);
          const light = Math.sin(Math.PI * phase);
          const r = Math.min(16, cp * 0.18) * light;
          ctx.globalAlpha = light;
          ctx.beginPath();
          const cx = x * cp, cy = y * cp;
          ctx.moveTo(cx, cy - r);
          ctx.quadraticCurveTo(cx, cy, cx + r, cy);
          ctx.quadraticCurveTo(cx, cy, cx, cy + r);
          ctx.quadraticCurveTo(cx, cy, cx - r, cy);
          ctx.quadraticCurveTo(cx, cy, cx, cy - r);
          ctx.fill();
        }
        ctx.restore();
        busy = true;
      }
    }

    // tip: the home spot stays outlined until the piece is placed, another piece is chosen or
    // the tip is pressed again; it fades in, pulses gently for a while, then stays (no endless redraws)
    if (this.hintId !== null) {
      const s = (t - this.hintT0) / 1000;
      let a = 1;
      if (s < 0.25) a = easeOut(s / 0.25);
      else if (s < HINT_PULSE_S) a = 0.72 + 0.28 * (0.5 + 0.5 * Math.cos((s - 0.25) * Math.PI * 2 * 0.8));
      if (s < HINT_PULSE_S + 0.1) busy = true;
      this.drawOutline(this.pieces[this.hintId].g, a);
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
    // off-screen (zoomed in): skip
    if (sx > this.W + 30 || sy > this.H + 30 || sx + p.g.bw * k < -30 || sy + p.g.bh * k < -30) return;
    if (!noShadow) {
      const pad = s.shadowPad * k;
      ctx.drawImage(s.shadow, sx - pad + shx, sy - pad + shy, p.g.bw * k + 2 * pad, p.g.bh * k + 2 * pad);
    }
    if (!shadowOnly) ctx.drawImage(s.canvas, sx, sy, p.g.bw * k, p.g.bh * k);
  }

  /**
   * Glowing outline of a piece's home spot. Rendered once into a small canvas so the cute
   * cut-out (for the 4 block cells) stays open and the cute piece shows no inner seams.
   */
  private drawOutline(g: PieceGeom, a: number) {
    const ctx = this.ctx;
    const dpr = this.dpr;
    const k = this.cellPx * dpr;
    let hc = this.hintCache;
    if (!hc || hc.id !== g.id || Math.abs(hc.cell - k) > 0.15 * k || (!this.anim && !this.pinch && Math.abs(hc.cell - k) > 0.5)) {
      const m = Math.ceil(22 * dpr); // room for the outer stroke and its glow
      const c = hc?.c ?? document.createElement('canvas');
      c.width = Math.ceil(g.bw * k) + 2 * m;
      c.height = Math.ceil(g.bh * k) + 2 * m;
      const o = c.getContext('2d')!;
      const base = () => o.setTransform(k, 0, 0, k, m - g.bx * k, m - g.by * k);
      o.clearRect(0, 0, c.width, c.height);
      o.lineJoin = 'round';
      // (stroke widths are doubled: the inner half gets erased) soft gold glow, a strong
      // terracotta line of ~4 px, a thin light rim right at the edge
      const cp = this.cellPx;
      const strokes = (paths: Path2D[]) => {
        o.save();
        o.shadowColor = 'rgba(255,170,60,0.9)';
        o.shadowBlur = 10 * dpr;
        o.lineWidth = 20 / cp;
        o.strokeStyle = 'rgba(246,190,96,0.55)';
        for (const p of paths) o.stroke(p);
        o.restore();
        o.lineWidth = 9 / cp;
        o.strokeStyle = '#c4512f';
        for (const p of paths) o.stroke(p);
        o.lineWidth = 3 / cp;
        o.strokeStyle = '#ffe9b8';
        for (const p of paths) o.stroke(p);
      };
      base();
      // outer outline: draw doubled strokes, then erase the inside -> only the outer half stays
      strokes(g.paths);
      o.globalCompositeOperation = 'destination-out';
      o.fillStyle = '#000';
      for (const p of g.paths) o.fill(p);
      o.globalCompositeOperation = 'source-over';
      if (g.cutout) {
        // the cute hole's rim, kept only inside the piece and outside the hole
        o.save();
        for (const p of g.paths) o.clip(p);
        strokes(g.cutout);
        o.restore();
        o.globalCompositeOperation = 'destination-out';
        for (const p of g.cutout) o.fill(p);
      }
      // soft fill underneath the rims: rendered opaque (sub-paths may overlap), then faded as a whole
      const f = document.createElement('canvas');
      f.width = c.width;
      f.height = c.height;
      const fo = f.getContext('2d')!;
      fo.setTransform(k, 0, 0, k, m - g.bx * k, m - g.by * k);
      fo.fillStyle = 'rgb(255,214,140)';
      for (const p of g.paths) fo.fill(p);
      fo.globalCompositeOperation = 'destination-out';
      fo.fillStyle = '#000';
      if (g.cutout) for (const p of g.cutout) fo.fill(p);
      fo.globalCompositeOperation = 'destination-in';
      fo.setTransform(1, 0, 0, 1, 0, 0);
      fo.fillStyle = 'rgba(0,0,0,0.5)';
      fo.fillRect(0, 0, f.width, f.height);
      o.setTransform(1, 0, 0, 1, 0, 0);
      o.globalCompositeOperation = 'destination-over';
      o.drawImage(f, 0, 0);
      o.globalCompositeOperation = 'source-over';
      f.width = f.height = 0;
      hc = this.hintCache = { id: g.id, cell: k, c, x: g.bx * k - m, y: g.by * k - m };
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a;
    const r = k / hc.cell;
    if (Math.abs(r - 1) < 1e-3) ctx.drawImage(hc.c, Math.round(this.boardX * dpr + hc.x), Math.round(this.boardY * dpr + hc.y));
    else ctx.drawImage(hc.c, this.boardX * dpr + hc.x * r, this.boardY * dpr + hc.y * r, hc.c.width * r, hc.c.height * r);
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
    if (!vis.length && this.activeSection !== null) {
      const active = this.sectionState().sections[this.activeSection];
      ctx.fillStyle = '#536444';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(active.placed === active.total ? 'Deel klaar! Kies een ander deel.' :
        this.edgeFilter ? 'Geen randstukjes in dit deel.' : 'Alle stukjes van dit deel liggen op het bord.',
        W / 2, this.trayMid(), W - 20);
    }
    this.ensureSlots();
    const k = this.trayK;
    const cy = this.trayMid();
    const ease = Math.min(1, dt * 0.014);
    const t = now();
    let lifted: [PieceGeom, number, number] | null = null;
    for (let i = 0; i < vis.length; i++) {
      const p = this.pieces[vis[i]];
      const target = this.slotX[i];
      if (p.tx === null) p.tx = target;
      else if (Math.abs(p.tx - target) > 0.5) {
        p.tx += (target - p.tx) * ease;
        busy = true;
      } else p.tx = target;
      const x = p.tx - this.trayScroll;
      const y = cy;
      const g = p.g;
      const half = ((g.vx1 - g.vx0) * k) / 2;
      if (x < -half - 20 || x > W + half + 20) continue;
      if (g.id === this.liftId) {
        lifted = [g, x, y];
        continue;
      }
      if (this.selected === g.id) {
        const r = k * (g.isSpecial ? 0.95 : 0.8);
        const rg = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 1.2);
        rg.addColorStop(0, 'rgba(255,196,110,0.85)');
        rg.addColorStop(0.6, 'rgba(255,170,80,0.35)');
        rg.addColorStop(1, 'rgba(255,170,80,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226,132,58,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.drawTrayPiece(g, x, y, k, 1.5, 3);
    }
    if (lifted) {
      // held piece: lifts a little, grows and glows (feedback for "now you can pull it out")
      const [g, x, y] = lifted;
      const e = easeOut(clamp((t - this.liftT0) / 140, 0, 1));
      if (e < 1) busy = true;
      const s = k * (1 + 0.1 * e);
      const yy = y - 5 * e;
      const r = s * (g.isSpecial ? 0.95 : 0.85);
      const rg = ctx.createRadialGradient(x, yy, r * 0.2, x, yy, r * 1.15);
      rg.addColorStop(0, `rgba(255,214,140,${0.75 * e})`);
      rg.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, yy, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      this.drawTrayPiece(g, x, yy, s, 3 + 3 * e, 6 + 6 * e);
    }

    // "back to start" button, appears once the tray is scrolled
    const want = this.trayScroll > 40 && !this.celebT0 ? 1 : 0;
    if (Math.abs(this.btnA - want) > 0.01) {
      this.btnA += (want - this.btnA) * Math.min(1, dt * 0.012);
      busy = true;
    } else this.btnA = want;
    if (this.btnA > 0.01) {
      // its own panel at the left end: the pieces slide under it, so none is ever hidden behind the button
      ctx.save();
      ctx.globalAlpha = this.btnA;
      const pg = ctx.createLinearGradient(0, top, 0, this.H);
      pg.addColorStop(0, '#fbf3e3');
      pg.addColorStop(1, '#f1e3c9');
      ctx.fillStyle = pg;
      ctx.fillRect(0, top, BTN_PANEL, h);
      const sg = ctx.createLinearGradient(BTN_PANEL, 0, BTN_PANEL + 14, 0);
      sg.addColorStop(0, 'rgba(110,70,30,0.16)');
      sg.addColorStop(1, 'rgba(110,70,30,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(BTN_PANEL, top, 14, h);
      ctx.strokeStyle = 'rgba(170,120,70,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(BTN_PANEL, top + 10);
      ctx.lineTo(BTN_PANEL, this.H - this.safeB - 10);
      ctx.stroke();
      ctx.restore();
      this.drawBackButton(this.btnCX(), cy, this.btnA);
    }
    ctx.restore();
    return busy;
  }

  private drawTrayPiece(g: PieceGeom, x: number, y: number, k: number, shx: number, shy: number) {
    const ctx = this.ctx;
    // (x, y) is the centre of the visible outline
    const sx = x - ((g.vx0 + g.vx1) / 2 - g.bx) * k;
    const sy = y - ((g.vy0 + g.vy1) / 2 - g.by) * k;
    const s = this.sprites[g.id];
    const pad = s.shadowPad * k;
    ctx.drawImage(s.shadow, sx - pad + shx, sy - pad + shy, g.bw * k + 2 * pad, g.bh * k + 2 * pad);
    ctx.drawImage(s.canvas, sx, sy, g.bw * k, g.bh * k);
  }

  private drawBackButton(x: number, y: number, a: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = a;
    // soft halo so it reads on top of pieces
    const halo = ctx.createRadialGradient(x, y, BTN_R * 0.8, x, y, BTN_R + 14);
    halo.addColorStop(0, 'rgba(251,243,227,0.9)');
    halo.addColorStop(1, 'rgba(251,243,227,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, BTN_R + 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'rgba(90,55,20,0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.beginPath();
    ctx.arc(x, y, BTN_R, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(0, y - BTN_R, 0, y + BTN_R);
    g.addColorStop(0, '#fffaf0');
    g.addColorStop(1, '#f3e2c4');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(176,96,60,0.55)';
    ctx.stroke();
    // double chevron pointing left
    ctx.strokeStyle = '#b4583a';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const o of [-6, 6]) {
      ctx.moveTo(x + o + 5, y - 10);
      ctx.lineTo(x + o - 5, y);
      ctx.lineTo(x + o + 5, y + 10);
    }
    ctx.stroke();
    ctx.restore();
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
      if (p.state === 'tray') {
        this.tray = this.tray.filter((t) => t !== p.g.id);
        this.trayChanged();
      }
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
      if (this.hintId === p.g.id) this.hintId = null;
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
      sections: this.sectionState(),
      tray: this.visibleTray().slice(),
      specialId: this.geom.specialId,
      block: { bc: this.geom.bc, br: this.geom.br },
      selected: this.selected,
      trayH: this.trayH,
      trayK: this.trayK,
      trayRows: 1,
      bakeFinishes: this.bakeFinishes,
      hintId: this.hintId,
      safeB: this.safeB,
      trayScroll: this.trayScroll,
      maxScroll: this.maxScroll(),
      slots: this.visibleTray().map((id, i) => {
        const g = this.pieces[id].g;
        const w = (g.vx1 - g.vx0) * this.trayK;
        return [this.trayContentX(i) - w / 2, this.trayContentX(i) + w / 2];
      }),
      liftId: this.liftId,
      mode: this.mode,
      pointerId: this.pointerId,
      left: this.piecesLeft(),
      groups: [...this.groups.values()].map((m) => m.slice()),
      states: this.pieces.map((p) => p.state),
      zoom: this.zoom,
      maxZoom: this.maxZoom(),
      view: { x: this.viewX, y: this.viewY },
      bakeQueue: this.bakeQueue.length,
      mem: this.memory(),
      lv: this.lvRect ? { ...this.lvRect, w: this.lv.width, h: this.lv.height } : null,
      spriteScale: this.spriteScale.slice(),
    };
  }

  /** Dev hook: the current board zoom (1 = fit). */
  _zoom() {
    return this.zoom;
  }

  /** Screen (CSS px) centre of a piece in the tray, scrolling it into view first. */
  _trayPoint(id: number): [number, number] | null {
    const vis = this.visibleTray();
    const i = vis.indexOf(id);
    if (i < 0) return null;
    const x = this.trayContentX(i);
    if (x - this.trayScroll < BTN_PANEL + 40 || x - this.trayScroll > this.W - 40) {
      this.trayScroll = clamp(x - this.W / 2, 0, this.maxScroll());
      this.invalidate();
    }
    this.pieces[id].tx = x;
    return [x - this.trayScroll, this.trayMid()];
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

/**
 * Grid for about `count` pieces on a picture of aspect w/h. Cells are square (the game
 * centre-crops the picture to cols/rows), at least 4x4. We trade the piece-count error
 * against how much of the picture the crop cuts away, preferring an exact count.
 */
export function gridFor(count: number, aspect: number): { cols: number; rows: number } {
  const a = aspect > 0 && isFinite(aspect) ? aspect : 4 / 3;
  const n = Math.max(16, Math.round(count));
  let best = { cols: 4, rows: 4 };
  let bestScore = Infinity;
  for (let rows = 4; rows <= 60; rows++) {
    for (let cols = 4; cols <= 60; cols++) {
      const g = cols / rows;
      const cut = 1 - Math.min(g, a) / Math.max(g, a); // share of the picture cropped away
      const err = Math.abs(cols * rows - n) / n;
      const score = err * 2 + cut + Math.max(0, cut - 0.25) * 4;
      if (score < bestScore - 1e-9) {
        bestScore = score;
        best = { cols, rows };
      }
    }
  }
  return best;
}

/**
 * Faint cut lines over a w x h preview of the picture. With `cuteId` the special piece is drawn
 * exactly as the game cuts it (same seed: same 2x2 block, edges and shape): its outline, and no
 * seams inside it.
 */
export function previewLines(
  ctx: CanvasRenderingContext2D,
  cols: number,
  rows: number,
  w: number,
  h: number,
  seed: number,
  cuteId?: string,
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
  const sx = w / cols;
  const sy = h / rows;
  const m = new DOMMatrix([sx, 0, 0, sy, 0, 0]);
  const lines = new Path2D();
  lines.addPath(p, m);
  const lw1 = Math.max(1, Math.min(w, h) / 400);
  const lw2 = Math.max(0.75, Math.min(w, h) / 600);
  const stroke = (c: CanvasRenderingContext2D, path: Path2D, k: number) => {
    c.lineJoin = 'round';
    c.lineWidth = lw1 * k;
    c.strokeStyle = 'rgba(60,40,20,0.35)';
    c.stroke(path);
    c.lineWidth = lw2 * k;
    c.strokeStyle = 'rgba(255,255,255,0.7)';
    c.stroke(path);
  };
  const shape = cuteId ? CUTE_SHAPES.find((s) => s.id === cuteId) : undefined;
  ctx.save();
  if (!shape) {
    stroke(ctx, lines, 1);
    ctx.restore();
    return;
  }
  // the cute piece: same shape and place as buildPuzzle (union of sub-paths; drawn on a layer so the
  // seams inside it and the overlaps of its sub-paths can be erased, keeping only its outer rim)
  const cute = cutePaths(shape.id, e.bc + CUTE_MARGIN, e.br + CUTE_MARGIN, 2 - 2 * CUTE_MARGIN).map((cp) => {
    const q = new Path2D();
    q.addPath(cp, m);
    return q;
  });
  const t = ctx.getTransform();
  const k = Math.max(0.25, Math.sqrt(Math.abs(t.a * t.d - t.b * t.c))) || 1;
  const L = document.createElement('canvas');
  L.width = Math.max(1, Math.ceil(w * k));
  L.height = Math.max(1, Math.ceil(h * k));
  const o = L.getContext('2d')!;
  o.setTransform(k, 0, 0, k, 0, 0);
  stroke(o, lines, 1);
  // the rim twice as wide: its inner half goes with the erase below
  stroke(o, cute.reduce((a, q) => (a.addPath(q), a), new Path2D()), 2);
  o.globalCompositeOperation = 'destination-out';
  o.fillStyle = '#000';
  for (const q of cute) o.fill(q);
  ctx.drawImage(L, 0, 0, w, h);
  L.width = L.height = 0;
  ctx.restore();
}
