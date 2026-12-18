# Puzzeltijd: architecture and module contracts

A cozy jigsaw puzzle web app (PWA) for an elderly Dutch grandma on an iPad. All UI text is Dutch.
Mechanics are like cozy jigsaw apps; the look, name and art are our own.

Stack: Vite + TypeScript, no UI framework. `npm run build` (tsc + vite). `npm run build:single` makes one self-contained HTML in `dist-single/` for the preview link, so do not rely on separate asset files at runtime (inline small SVG icons, no external fonts, no network).

## Files and owners

| File | What |
|---|---|
| `src/audio.ts` | Done. `unlockAudio()`, `sfx.{tick,carousel,pickup,snap,join,plop,special,shimmer,complete}()`, `soundEnabled()`, `setSoundEnabled(on)`. |
| `src/shapes.ts` | Done. `rng(seed)`, `randomEdge`, `edgePoints`, `traceEdge`, `CUTE_SHAPES` (10), `cutePaths(id, ox, oy, size): Path2D[]` (union of sub-paths). |
| `src/puzzle.ts` | Core worker: piece geometry and baking. |
| `src/game.ts` | Core worker: the play screen canvas (board, tray, drag, snap, groups, celebration). |
| `src/samples.ts` | Samples worker: procedural built-in pictures. |
| `index.html`, `src/main.ts`, `src/style.css`, `public/` | UI worker: screens, carousel, photo input, toolbar, overlays, manifest. |

## Contracts

### `src/samples.ts`
```ts
export interface Sample { id: string; title: string }   // title in Dutch
export const SAMPLES: Sample[];                          // 5 or 6 pictures
export function drawSample(id: string): HTMLCanvasElement; // 1600x1200, deterministic
export function sampleThumb(id: string, w: number): HTMLCanvasElement; // small version for the menu
```

### `src/game.ts`
```ts
export type PuzzleImage = HTMLCanvasElement | ImageBitmap; // max 2048px on the long side
export interface GameOptions {
  image: PuzzleImage;
  cols: number; rows: number;
  seed: number;
  cuteId: string;               // one of CUTE_SHAPES ids, chosen at random by the caller
  onNearlyDone(): void;          // fired once when 3 pieces are left -> UI shows "Bijna klaar!"
  onCuteFound(name: string): void; // special piece locked -> UI shows e.g. "Je hebt een poesje gevonden!"
  onComplete(): void;            // after the in-canvas celebration (~3 s) -> UI shows the Gefeliciteerd overlay
  // added in round 2 (all optional):
  onCelebrate?(): void;                       // celebration starts -> UI hides toolbar/toasts
  onSelectChange?(selected: boolean): void;   // a tray piece became (un)selected -> UI shows "Tik nu op de plek waar het stukje moet"
  onEdgeFilterChange?(on: boolean): void;     // game changed the filter itself (e.g. hint) -> UI syncs the Randjes button
  onProgress?(placed: number, total: number): void; // after every lock and once at start
  onFirstMove?(): void;                       // first piece pulled out of the tray -> UI hides the first-time coach line
  // added in round 3 (optional):
  onZoomChange?(zoom: number): void;          // board zoom settled at a new value (1 = fit) -> UI may show a "Passend" button while zoom > 1
}
export class Game {
  constructor(stage: HTMLElement, opts: GameOptions); // creates and owns a <canvas> filling `stage`
  setPreview(on: boolean): void;   // show the whole picture large over the board until turned off
  setEdgeFilter(on: boolean): void;// tray shows only border pieces (+ the special piece)
  hint(): void;                    // pulse the home spot of the selected tray piece (or a random tray piece, which gets selected)
  tidy(): void;                    // all loose (not locked) pieces go back into the tray
  zoomTo(scale: number): void;     // animate the board zoom (1 = fit .. a cell of ~110 CSS px), keeping the middle in place
  resetZoom(): void;               // animate back to fit (same as zoomTo(1))
  piecesLeft(): number;
  destroy(): void;                 // remove listeners, free canvases (set width/height = 0)
}
export function cropFor(image: PuzzleImage, cols: number, rows: number): { sx: number; sy: number; sw: number; sh: number }; // centre crop the game uses
export function gridFor(count: number, aspect: number): { cols: number; rows: number }; // aspect = w/h; cols*rows ≈ count, cells ≈ square, min 4x4
export function previewLines(ctx: CanvasRenderingContext2D, cols: number, rows: number, w: number, h: number, seed: number, cuteId?: string): void; // draws faint cut lines (for the picker preview); with cuteId also the special piece's outline in its 2x2 block, exactly as the game cuts it with that seed (no seams inside it)
```
The Game listens to its own `resize` (ResizeObserver on stage) and re-lays out (keeping the zoom and the middle of the view).

Board zoom & pan (play area only, never the tray): two-finger pinch zooms around the fingers and moves with them; one finger on the empty board pans when zoomed (at fit a tap still places the selected tray piece); double tap on the empty board toggles fit <-> a comfortable zoom (cell ~90 CSS px) centred on the tap. A second finger during a piece drag is still ignored (palm), unless both fingers landed on the play area within ~150 ms. Dragging a piece to the edge of the zoomed view scrolls along. Pan is limited to the fit play area (board + parking room). The celebration returns to fit. Zoomed sprites are re-baked sharp in time slices within a canvas-memory budget (dev builds log the estimate as `[zoom] ... canvas memory`). Canvas memory: the sprite budget is derived from the screen size so that all canvases together stay under ~150 MB (`_info().mem.worstCase`; 400 pieces on 1366x1024@2x at max zoom measured ~149 MB); the background is cached at quarter resolution. Rotating the iPad (portrait <-> landscape) while zoomed returns to fit. A dropped piece always ends fully inside the visible play area, also while zoomed. Dev hooks: `__g._zoom()`, `__g._info().zoom/mem`.

Tip (`hint()`): the home spot gets a terracotta outline with a soft gold glow that stays (pulsing ~12 s, then steady) until that piece is placed, another piece is selected, or Tip is pressed again; while zoomed the view glides to it. Tray: in portrait with many pieces the tray shows two rows (pieces stay 74 px per cell); once scrolled, the back-to-start button sits on its own panel at the tray's left end (pieces slide under it).

### `src/main.ts` (UI)
Screens: home (photo picker + sample grid) → picker (preview with cut lines, swipe carousel of piece counts 16/36/64/100/144/225/400 with Dutch level labels, big Start) → "Even voorbereiden…" → game (toolbar + stage) → Gefeliciteerd overlay (Nog een keer / Andere foto).
Toolbar buttons (big, icon + Dutch word): Terug, Voorbeeld (hold-or-toggle), Randjes (toggle), Tip, Opruimen, Geluid aan/uit. Calls `unlockAudio()` in the first tap handler (on `pointerup`/`click`, not `pointerdown`). Chooses `cuteId` at random from `CUTE_SHAPES` and `seed` from `Date.now()`.

## Design rules (from research)
- Big targets: buttons at least 60 px, tray pieces at least 60 px tall.
- Snap tolerance generous: 40% of a cell, at least 30 CSS px.
- Tap-to-select then tap-to-place is first-class, besides dragging.
- `touch-action: none`, `-webkit-user-select:none`, `-webkit-touch-callout:none`, non-passive `preventDefault` on touchstart/touchmove of the stage, block `contextmenu`, `setPointerCapture`, handle `pointercancel`, ignore second touches (palm).
- Canvas memory on iOS is capped (~224–384 MB total): keep per-piece canvases small, bake shadows (no live shadowBlur except on the dragged group), free canvases on destroy.
- Safe areas: `viewport-fit=cover`, `env(safe-area-inset-*)`. Re-layout on rotation.
- Colors: warm, cozy, original (cream/wood/sage/terracotta), not purple gradients.

### Optional puzzle sections (100-piece difficulty and above)

`canSplit(cols, rows)` is based on the nearest difficulty tier because `gridFor` may round piece counts. `Game.sectionState()` returns the active zero-based section (or null for the full puzzle), its four cell rectangles, and locked/total counts. `Game.setSection(id | null)` changes the visible tray and loose-group filter, focuses the camera, and commits a save. The board remains a single deterministic grid; the special 2x2 block is never split by a boundary, and already joined groups remain accessible in every section they touch. The edge filter and hints operate within the active section. Whole-puzzle progress and final celebration remain unchanged. `BoardState.section` is optional, so older saves open in whole-puzzle mode without a schema migration.
