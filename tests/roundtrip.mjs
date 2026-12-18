// Node 24 + @napi-rs/canvas. Real engine and session, minimal DOM and in-memory write boundary.
// tests/resume.cjs covers the actual browser and IndexedDB.
import { createRequire, registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { setTimeout as wait } from 'node:timers/promises';
const { createCanvas, Path2D, CanvasElement } = createRequire(import.meta.url)('@napi-rs/canvas');
const src = new URL('../src/', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(src) && specifier.startsWith('./')) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(src) || !url.endsWith('.ts')) return next(url, context);
    const source = url === src + 'storage.ts' ? 'export const putSave = globalThis.writeTest;' :
      stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const noop = () => {};
const make = type => Object.assign(type === 'canvas' ? createCanvas(1,1) : {}, {
  style: {}, appendChild: noop, remove: noop, addEventListener: noop,
  removeEventListener: noop, setAttribute: noop,
  getBoundingClientRect: () => ({ top: 0, left: 0, height: 0 }),
});
let persisted, images = 0, busy = false, fail = false;
Object.assign(globalThis, {
  Path2D, HTMLCanvasElement: CanvasElement,
  window: Object.assign(new EventTarget(), { setTimeout }),
  document: Object.assign(new EventTarget(), { createElement: make, body: make('body') }),
  getComputedStyle: () => ({ position: 'relative' }),
  ResizeObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
  async writeTest(record, image) {
    assert.equal(busy, false, 'writes overlap');
    busy = true;
    await wait(5);
    busy = false;
    if (fail) throw new Error('test storage full');
    if (image) { images++; assert.ok(image.size); }
    assert.ok(record.thumb.size);
    persisted = structuredClone(record);
  },
});
const { Game } = await import('../src/game.ts');
const { Session } = await import('../src/session.ts');
const image = createCanvas(640, 480);
image.getContext('2d').fillRect(50, 20, 200, 150);
const info = { title: 'Test', cols: 6, rows: 6, seed: 7777, cuteId: 'kat' };
const stage = Object.assign(make('div'), { clientWidth: 820, clientHeight: 1030 });
let moves = 0, session, failed = false;
const options = { ...info, image, onMove(board) { moves++; session.save(board); },
  onCuteFound: noop, onNearlyDone: noop, onComplete: noop };
const status = value => { failed = value; };
let game = new Game(stage, options);
session = new Session(image, info, game.snapshot(), undefined, status);
function tap([clientX, clientY]) {
  const pointer = { clientX, clientY, pointerId: 1, isPrimary: true, button: 0 };
  game.onDown(pointer);
  game.onUp(pointer);
}
function place(id, dx = 0, dy = 0) {
  tap(game._trayPoint(id));
  assert.equal(game._info().selected, id);
  const [x,y] = game._homePoint(id);
  const k = game._info().cellPx;
  tap([x + dx * k, y + dy * k]);
}
place(3);
place(0, 1, 2);
place(1, 1, 2);
assert.equal(moves, 3);
assert.deepEqual(game.snapshot().locked, [3]);
assert.equal(game.snapshot().loose.length, 2);
assert.equal(game._info().groups.length, 1);
assert.ok(await session.save());
assert.deepEqual(persisted.board, game.snapshot());
assert.equal(images, 1);
assert.equal(persisted.done, false);
document.hidden = true;
document.dispatchEvent(new Event('visibilitychange'));
const paused = session.time();
await wait(15);
assert.equal(session.time(), paused);
session.close();
game.destroy();
document.hidden = false;
console.log('PASS tap placement, joined group, save queue, image encoding, pause');
Object.assign(stage, { clientWidth: 1180, clientHeight: 700 });
game = new Game(stage, { ...options, resume: persisted.board });
assert.deepEqual(game.snapshot(), persisted.board);
assert.equal(moves, 3);
session = new Session(image, info, game.snapshot(), persisted, status);
assert.ok(session.time() >= paused);
assert.ok(await session.save());
fail = true;
game.tidy();
assert.equal(await session.save(), false);
assert.equal(failed, true);
assert.equal(persisted.board.loose.length, 2);
fail = false;
assert.ok(await session.save());
assert.equal(failed, false);
assert.equal(persisted.board.loose.length, 0);
console.log('PASS resume across orientation, failed save preserves old progress, retry');
const stable = game.snapshot();
const [tx, ty] = game._trayPoint(4);
const pointer = { pointerId: 1, isPrimary: true, button: 0, clientX: tx, clientY: ty };
game.onDown(pointer);
game.onMove({ ...pointer, clientY: ty - 50 });
game.onMove({ ...pointer, clientX: 320, clientY: 210 });
assert.equal(game._info().mode, 'drag');
assert.deepEqual(game.snapshot(), stable);
window.dispatchEvent(new Event('blur'));
assert.equal(game._info().mode, 'none');
assert.equal(game.snapshot().loose[0].id, 4);
await wait(15);
assert.deepEqual(persisted.board, game.snapshot());
console.log('PASS stable mid-drag state and automatic save on interrupted drag');
game._solveAllBut(1, [2]);
place(2);
assert.ok(await session.save());
assert.equal(persisted.done, true);
assert.equal(persisted.board.locked.length, 37);
assert.equal(images, 1);
const end = session.time();
await wait(10);
assert.equal(session.time(), end);
assert.throws(() => new Game(stage, { ...options, resume: persisted.board }));
session.close();
game.destroy();
console.log('PASS final placement, 37 pieces, no time drift, completed save rejected for resume');
const big = { ...options, rows: 20, cols: 20, onMove: noop };
game = new Game(stage, big);
place(0);
const snap = game.snapshot();
assert.deepEqual(snap.locked, [0]);
assert.equal(snap.tray.length, 400);
game.destroy();
game = new Game(stage, { ...big, resume: snap });
assert.deepEqual(game.snapshot(), snap);
game.destroy();
snap.tray[1] = snap.tray[0];
assert.throws(() => new Game(stage, { ...big, resume: snap }));
console.log('PASS 401-piece round trip and duplicate-piece rejection');

let batches = 0;
game = new Game(stage, { ...options, onMove() { batches++; } });
const before = game.snapshot();
const sent = game.inventoryIds().slice(0, 10);
assert.match(game.inventoryThumb(sent[0], createCanvas(120,120)), /^data:image\/png/);
game.sendToBoard(new Set());
assert.equal(batches, 0);
game.sendToBoard(new Set(sent));
const batch = game.snapshot();
assert.equal(batches, 1);
assert.deepEqual(batch.tray, before.tray.slice(10));
assert.deepEqual(batch.loose.map(p => p.id), sent);
assert.equal(new Set(batch.loose.map(p => p.group)).size, 10);
assert.equal(batch.locked.length, 0);
game.sendToBoard(new Set(sent));
assert.equal(batches, 1);
game.destroy();
game = new Game(stage, { ...options, resume: batch, onMove: noop });
assert.deepEqual(game.snapshot(), batch);
game.tidy();
game.setEdgeFilter(true);
const edgeIds = game.inventoryIds();
assert.ok(edgeIds.length && edgeIds.length < before.tray.length);
game.sendToBoard(new Set(before.tray));
assert.deepEqual(game.snapshot().loose.map(p => p.id), edgeIds);
assert.equal(game.inventoryIds().length, 0);
game.setEdgeFilter(false);
assert.equal(game.inventoryIds().length, before.tray.length - edgeIds.length);
game.destroy();
console.log('PASS batch selection, stale IDs, resume, tidy and edge filtering');

Object.assign(stage, { clientWidth: 390, clientHeight: 690 });
game = new Game(stage, big);
place(0, 1, 0);
assert.deepEqual(game.snapshot().locked, [], 'adjacent cell must not snap');
game.tidy();
const [sx, sy] = game._trayPoint(3);
const [hx, hy] = game._homePoint(3);
game.onDown({ ...pointer, clientX: sx, clientY: sy });
game.onMove({ ...pointer, clientX: sx, clientY: sy - 60 });
game.onUp({ ...pointer, clientX: hx, clientY: hy });
assert.deepEqual(game.snapshot().locked, [3]);
game.draw(performance.now() + 140, 16);
game.draw(performance.now() + 400, 16);
assert.equal(game.snapLight, null);
game.destroy();
console.log('PASS dense-board snap distance, final release coordinates and snap feedback');

// Section mode: preserve every real piece and all original positions/state, including older saves.
Object.assign(stage, { clientWidth: 820, clientHeight: 1030 });
const { canSplit, gridFor } = await import('../src/game.ts');
for (const aspect of [0.4, 0.75, 1, 1.33, 2.5]) {
  const small = gridFor(64, aspect), medium = gridFor(100, aspect);
  assert.equal(canSplit(small.cols, small.rows), false);
  assert.equal(canSplit(medium.cols, medium.rows), true);
}
game = new Game(stage, { ...options, cols: 11, rows: 9, onMove: noop });
assert.equal(game.sectionState().active, null);
assert.equal(game.sectionState().sections.length, 4);
const allSections = [];
const initial = game.snapshot();
const finishView = () => game.draw(performance.now() + 400,16);
for (let i=0; i<4; i++) {
  game.setSection(i);
  finishView();
  assert.ok(game._zoom() > 1);
  const vis = game.inventoryIds();
  assert.equal(vis.length, game.sectionState().sections[i].total);
  allSections.push(vis);
}
assert.equal(new Set(allSections.flat()).size, initial.tray.length);
const special = game.geom.specialId;
const specialRegion = allSections.findIndex(ids => ids.includes(special));
for (const id of game.pieces[special].g.neighbours) assert.ok(allSections[specialRegion].includes(id));
game.setSection(0);
finishView();
const first = allSections[0][0];
game.sendToBoard(new Set([first, ...allSections[1]]));
assert.deepEqual(game.snapshot().loose.map(p=>p.id), [first]);
const loose = game.snapshot().loose;
game.setSection(1);
finishView();
assert.deepEqual(game.snapshot().loose, loose);
assert.equal(game.hitLoose(...game._piecePoint(first)), null);
game.tidy();
assert.deepEqual(game.snapshot().loose, loose);
game.setEdgeFilter(true);
assert.ok(game.inventoryIds().every(id=>allSections[1].includes(id) && (game.pieces[id].g.isBorder || game.pieces[id].g.isSpecial)));
game.hint();
assert.ok(allSections[1].includes(game._info().hintId));
game.setEdgeFilter(false);
game.setSection(0);
finishView();
const next = allSections[0].find(id=>id!==first);
// Move loose piece out of the way, but preserve it for the save.
game.pieces[first].x = 1; game.pieces[first].y = 7;
game.clampGroup(game.pieces[first].group,false);
place(next);
assert.ok(game.snapshot().locked.includes(next));
const sectionSave = game.snapshot();
assert.equal(sectionSave.section, 0);
game.destroy();
game = new Game(stage, { ...options, cols:11, rows:9, resume:sectionSave, onMove:noop });
assert.deepEqual(game.snapshot(), sectionSave);
assert.equal(game.sectionState().active, 0);
assert.ok(game._zoom() > 1);
game.setSection(null);
finishView();
assert.equal(game._zoom(),1);
assert.ok(!('section' in game.snapshot()));
assert.equal(game.inventoryIds().length, initial.tray.length-2);
assert.deepEqual(game.snapshot().loose, sectionSave.loose);
game.setSection(0);
finishView();
const last=allSections[3][0];
game._solveAllBut(1,[last]);
assert.equal(game.sectionState().sections[0].placed,game.sectionState().sections[0].total);
assert.equal(game.celebT0,0);
game.draw(performance.now()+500, 16);
game.setSection(3);
finishView();
place(last);
assert.equal(game.piecesLeft(),0);
assert.ok(game.celebT0);
game.destroy();
console.log('PASS section thresholds, all four sections, special shape, filtered inventory/hint, local tidy, saved selection, whole mode and completion');

// A group joined before enabling sections must stay whole and accessible from either region.
const joinedOpts={ ...options, cols:10, rows:10, onMove:noop };
game=new Game(stage, joinedOpts);
const a=game.sections[0].w-1, b=a+1;
place(a,0,2); place(b,0,2);
assert.equal(game.snapshot().loose.length,2);
assert.equal(game.snapshot().loose[0].group,game.snapshot().loose[1].group);
const together=game.snapshot();
game.setSection(0); finishView();
assert.ok(game.groupVisible(game.pieces[a].group));
game.setSection(1); finishView();
assert.ok(game.groupVisible(game.pieces[a].group));
assert.deepEqual(game.snapshot().loose,together.loose);
game.setSection(2); finishView();
assert.ok(!game.groupVisible(game.pieces[a].group));
game.destroy();
console.log('PASS switching preserves connected groups that straddle the section boundary');
