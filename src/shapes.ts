// Piece outlines: classic tab edges and the 10 cute special shapes.
// All coordinates are in "cell units": one grid cell = 1 x 1.

export type Pt = [number, number];

/** Small seeded RNG so a puzzle can be rebuilt identically (needed for saving later). */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

export interface EdgeParams {
  flip: boolean;
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
}

const TAB = 0.1; // tab size (tab reaches about 3*TAB into the neighbour)
const JIT = 0.04;

export function randomEdge(rand: () => number, flip?: boolean): EdgeParams {
  const u = () => (rand() * 2 - 1) * JIT;
  return { flip: flip ?? rand() < 0.5, a: u(), b: u(), c: u(), d: u(), e: u() };
}

/**
 * Ten control points of one tab edge, from (x0,y0) going along the axis.
 * Edge maths after Draradech's CC0 jigsaw generator.
 * horizontal: runs left->right at y; tab bulges down when flip=false.
 * vertical: runs top->bottom at x; tab bulges right when flip=false.
 */
export function edgePoints(p: EdgeParams | null, x0: number, y0: number, horizontal: boolean): Pt[] {
  const t = TAB;
  const along = (v: number) => v;
  const pts: [number, number][] = p
    ? (() => {
        const s = p.flip ? -1 : 1;
        const w = (v: number) => v * s;
        const { a, b, c, d, e } = p;
        return [
          [along(0), w(0)],
          [along(0.2), w(a)],
          [along(0.5 + b + d), w(-t + c)],
          [along(0.5 - t + b), w(t + c)],
          [along(0.5 - 2 * t + b - d), w(3 * t + c)],
          [along(0.5 + 2 * t + b - d), w(3 * t + c)],
          [along(0.5 + t + b), w(t + c)],
          [along(0.5 + b + d), w(-t + c)],
          [along(0.8), w(e)],
          [along(1), w(0)],
        ] as [number, number][];
      })()
    : Array.from({ length: 10 }, (_, i) => [i / 9, 0] as [number, number]);
  return pts.map(([l, w]) => (horizontal ? [x0 + l, y0 + w] : [x0 + w, y0 + l]));
}

/** Append an edge (10 points, first already reached) to a path. */
export function traceEdge(path: Path2D, pts: Pt[]) {
  path.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
  path.bezierCurveTo(pts[4][0], pts[4][1], pts[5][0], pts[5][1], pts[6][0], pts[6][1]);
  path.bezierCurveTo(pts[7][0], pts[7][1], pts[8][0], pts[8][1], pts[9][0], pts[9][1]);
}

// ---------------------------------------------------------------------------
// Cute special shapes. Each is drawn in a unit box (0..1) and returned as a
// list of sub-shapes; the special piece is their union.

export interface CuteShape {
  id: string;
  name: string; // Dutch name, shown when she finds it
}

export const CUTE_SHAPES: CuteShape[] = [
  { id: 'kat', name: 'een poesje' },
  { id: 'hart', name: 'een hartje' },
  { id: 'tulp', name: 'een tulp' },
  { id: 'molen', name: 'een molentje' },
  { id: 'konijn', name: 'een konijntje' },
  { id: 'vogel', name: 'een vogeltje' },
  { id: 'ster', name: 'een sterretje' },
  { id: 'paddenstoel', name: 'een paddenstoeltje' },
  { id: 'vis', name: 'een visje' },
  { id: 'beer', name: 'een beertje' },
];

type Mapper = (x: number, y: number) => Pt;

function circle(m: Mapper, k: number, cx: number, cy: number, r: number) {
  const p = new Path2D();
  const [x, y] = m(cx, cy);
  p.moveTo(x + r * k, y);
  p.arc(x, y, r * k, 0, Math.PI * 2);
  p.closePath();
  return p;
}

function ellipse(m: Mapper, k: number, cx: number, cy: number, rx: number, ry: number, rot = 0) {
  const p = new Path2D();
  const [x, y] = m(cx, cy);
  p.ellipse(x, y, rx * k, ry * k, rot, 0, Math.PI * 2);
  p.closePath();
  return p;
}

function poly(m: Mapper, pts: Pt[]) {
  const p = new Path2D();
  pts.forEach(([px, py], i) => {
    const [x, y] = m(px, py);
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  });
  p.closePath();
  return p;
}

/** Rectangle of length len and width wid, rotated by angle around (cx,cy), starting at the centre. */
function arm(m: Mapper, cx: number, cy: number, len: number, wid: number, angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const pts: Pt[] = [
    [0, -wid / 2],
    [len, -wid * 0.7],
    [len, wid * 0.7],
    [0, wid / 2],
  ].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
  return poly(m, pts);
}

/** Build the sub-paths of a cute shape inside the square (ox,oy)-(ox+size,oy+size). */
export function cutePaths(id: string, ox: number, oy: number, size: number): Path2D[] {
  const m: Mapper = (x, y) => [ox + x * size, oy + y * size];
  const k = size;
  switch (id) {
    case 'kat':
      return [
        ellipse(m, k, 0.47, 0.7, 0.27, 0.28),
        circle(m, k, 0.47, 0.32, 0.21),
        poly(m, [[0.28, 0.3], [0.29, 0.04], [0.45, 0.17]]),
        poly(m, [[0.49, 0.17], [0.65, 0.04], [0.66, 0.3]]),
        ellipse(m, k, 0.8, 0.86, 0.17, 0.08, -0.5),
      ];
    case 'hart': {
      const p = new Path2D();
      const P = (x: number, y: number) => m(x, y);
      p.moveTo(...P(0.5, 0.95));
      p.bezierCurveTo(...P(0.2, 0.72), ...P(0.0, 0.5), ...P(0.04, 0.3));
      p.bezierCurveTo(...P(0.08, 0.08), ...P(0.4, 0.02), ...P(0.5, 0.24));
      p.bezierCurveTo(...P(0.6, 0.02), ...P(0.92, 0.08), ...P(0.96, 0.3));
      p.bezierCurveTo(...P(1.0, 0.5), ...P(0.8, 0.72), ...P(0.5, 0.95));
      p.closePath();
      return [p];
    }
    case 'tulp':
      return [
        ellipse(m, k, 0.5, 0.36, 0.24, 0.24),
        poly(m, [[0.26, 0.36], [0.27, 0.05], [0.42, 0.2], [0.5, 0.02], [0.58, 0.2], [0.73, 0.05], [0.74, 0.36]]),
        poly(m, [[0.44, 0.5], [0.56, 0.5], [0.57, 0.98], [0.43, 0.98]]),
        ellipse(m, k, 0.66, 0.78, 0.18, 0.07, -0.7),
        ellipse(m, k, 0.34, 0.84, 0.15, 0.06, 0.6),
      ];
    case 'molen': {
      const ps = [
        poly(m, [[0.38, 0.42], [0.62, 0.42], [0.72, 0.98], [0.28, 0.98]]),
        circle(m, k, 0.5, 0.42, 0.13),
      ];
      for (let i = 0; i < 4; i++) ps.push(arm(m, 0.5, 0.4, 0.4, 0.14, Math.PI / 4 + (i * Math.PI) / 2));
      return ps;
    }
    case 'konijn':
      return [
        circle(m, k, 0.5, 0.66, 0.27),
        ellipse(m, k, 0.37, 0.26, 0.09, 0.24, -0.15),
        ellipse(m, k, 0.63, 0.26, 0.09, 0.24, 0.15),
        ellipse(m, k, 0.5, 0.88, 0.32, 0.1),
      ];
    case 'vogel':
      return [
        ellipse(m, k, 0.47, 0.6, 0.32, 0.25),
        circle(m, k, 0.7, 0.36, 0.17),
        poly(m, [[0.84, 0.31], [0.99, 0.38], [0.84, 0.43]]),
        poly(m, [[0.2, 0.52], [0.0, 0.32], [0.04, 0.62], [0.22, 0.7]]),
        ellipse(m, k, 0.42, 0.55, 0.2, 0.12, -0.4),
      ];
    case 'ster': {
      const pts: Pt[] = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 0.5 : 0.24;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push([0.5 + r * Math.cos(a), 0.54 + r * Math.sin(a)]);
      }
      return [poly(m, pts), circle(m, k, 0.5, 0.54, 0.26)];
    }
    case 'paddenstoel': {
      const cap = new Path2D();
      const P = (x: number, y: number) => m(x, y);
      cap.moveTo(...P(0.02, 0.52));
      cap.bezierCurveTo(...P(0.02, 0.1), ...P(0.98, 0.1), ...P(0.98, 0.52));
      cap.bezierCurveTo(...P(0.8, 0.6), ...P(0.2, 0.6), ...P(0.02, 0.52));
      cap.closePath();
      return [cap, poly(m, [[0.36, 0.5], [0.64, 0.5], [0.68, 0.96], [0.32, 0.96]])];
    }
    case 'vis':
      return [
        ellipse(m, k, 0.42, 0.5, 0.34, 0.24),
        poly(m, [[0.68, 0.5], [0.98, 0.26], [0.92, 0.5], [0.98, 0.74]]),
        poly(m, [[0.3, 0.3], [0.45, 0.14], [0.55, 0.3]]),
      ];
    case 'beer':
    default:
      return [
        circle(m, k, 0.5, 0.56, 0.34),
        circle(m, k, 0.22, 0.26, 0.14),
        circle(m, k, 0.78, 0.26, 0.14),
        ellipse(m, k, 0.5, 0.74, 0.18, 0.14),
      ];
  }
}
