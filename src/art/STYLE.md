# Puzzlepal built-in pictures: style brief

Goal: colourful fairytale pictures that look **hand-made** (storybook gouache / screen print), never AI-made.
The app UI around them is midnight navy `#121A33`, purple `#2B2350`, gold-leaf `#C9A45C`, ivory `#F4ECDA`.
The pictures must stand out against that dark UI and be fun to solve as a 36–400 piece jigsaw.

## Look (do)
- Limited palette per scene: 6–8 hues plus ONE warm light colour (lamp/window amber like `#F2B85B`). Write the palette as constants at the top of the file.
- Time of day: dusk / blue hour / golden evening, so it fits "midnight fantasy" but is NOT a dark navy picture. Sky with clear colour bands (peach, rose, lilac, deep blue), never a flat dark sky.
- One focal point off-centre (rule of thirds), e.g. the lit castle, the harbour lights. Background calmer and simpler than foreground: atmospheric perspective (distant layers lighter, bluer, less detail, no ink line).
- 3–5 overlapping depth layers like a pop-up book.
- Every shape uses the kit: `poly` for buildings (slight wobble), `blob` for trees/bushes/moon/clouds, `ink` for flat fill + thin dark line with mis-registration, `brush` for dry-brush texture, `paper` LAST for grain. No perfect circles, no ruler lines.
- Coherent, believable architecture: windows aligned in floors, doors at ground level, roofs that sit on walls, consistent single light direction (the moon or the sunset side). Repeated items vary (seeded) — no two windows/trees/houses identical.
- Jigsaw-friendly: colour and detail spread over the WHOLE canvas (flowers, lit windows, reflections, boats, lanterns, stars, birds). No large empty uniform areas (a sky has cloud bands, stars, birds, gradient steps).
- Small cosy details reward looking closely: a cat on a windowsill, laundry line, a lantern, a little boat, a fox.

## Don't
- No glossy bloom on everything (max one soft `glow` for the focal light plus small window glows), no lens flares, no sparkle-filler, no neon purple/teal, no gradient-gold text, no airbrushed smoothness, no symmetric dead-centre composition, no photo-realism attempts, no text in the picture.

## Technical contract
- File: `src/art/scenes/<id>.ts`, exporting
  ```ts
  export const meta = { id: '<id>', title: '<Dutch title>', order: <n> };
  export function draw(ctx: CanvasRenderingContext2D): void // canvas is W×H = 1600×1200
  ```
- Import helpers from `../kit` (`W, H, TAU, rng, wobble, smooth, poly, blob, ink, brush, glow, vgrad, paper, edgeShade`). You may add private helpers inside your own file; do NOT edit kit.ts, index.ts or other scenes (other people are working in parallel). If you need a kit change, say so in your report.
- Deterministic: use `rng(<fixed seed>)` only, never Math.random or Date.
- Must draw in under ~600 ms in headless Chromium (render script prints the time). Canvas 2D only, no filters (Safari 15 lacks ctx.filter), no external images or fonts.
- TypeScript strict must pass: `npx tsc --noEmit`.
- Render: dev server already runs on port 5199 (if not: `npx vite --port 5199 --strictPort &`). `node tools/render-art.cjs <id> /tmp/art/<id>.png` then LOOK at the PNG with the Read tool.
