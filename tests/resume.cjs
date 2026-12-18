// Run against a development build with Playwright available.
// BASE_URL=http://localhost:5173 node tests/resume.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const el = s => page.locator(s);
  const tap = s => el(s).first().tap();
  async function play(selector) {
    await tap(selector);
    await el('.game-canvas').waitFor();
    await el('.preparing').waitFor({ state: 'detached' });
    await page.waitForFunction(() => window.__puzzel?.game()?.snapshot);
  }
  const state = () => page.evaluate(() => {
    const g = window.__puzzel.game();
    return { board: g.snapshot(), seed: g.opts.seed, cute: g.opts.cuteId, total: g._info().states.length };
  });
  async function place(id, dx = 0, dy = 0) {
    // Let pieces settle into their new tray slots after a removal.
    await page.waitForFunction(() => {
      const g = window.__puzzel.game();
      const { tray, slots } = g._info();
      return tray.every((id, i) => g.pieces[id].tx === null ||
        Math.abs(g.pieces[id].tx - (slots[i][0] + slots[i][1]) / 2) < 1);
    });
    const [tray, dest] = await page.evaluate(({ id, dx, dy }) => {
      const g = window.__puzzel.game();
      const { left, top } = document.querySelector('.game-canvas').getBoundingClientRect();
      const size = g._info().cellPx;
      const [x, y] = g._trayPoint(id);
      const [u, v] = g._homePoint(id);
      return [[left + x, top + y], [left + u + dx * size, top + v + dy * size]];
    }, { id, dx, dy });
    await page.touchscreen.tap(...tray);
    assert.equal(await page.evaluate(() => window.__puzzel.game()._info().selected), id);
    await page.touchscreen.tap(...dest);
  }

  await page.goto(process.env.BASE_URL || 'http://localhost:4173');
  assert.equal(await el('.art-tile').count(), 46);
  await tap('.nav-sets');
  assert.equal(await el('.set-card').count(), 12);
  for (const [i, count] of [14,10,10,12,12,8,8,8,8,8,4,6].entries()) {
    await el('.set-card').nth(i).tap();
    assert.equal(await el('.art-tile').count(), count);
    await tap('.set-back');
  }
  await tap('.set-feature');
  await tap('.art-tile');
  await play('.start-btn');
  await place(3);
  await place(0, 1, 2);
  await place(1, 1, 2);
  const saved = await state();
  assert.deepEqual(saved.board.locked, [3]);
  assert.equal(saved.board.loose.length, 2);
  assert.equal(saved.board.loose[0].group, saved.board.loose[1].group);
  await tap('.tool.back');
  await el('.resume-card').waitFor();
  assert.match(await el('.resume-card').innerText(), /[1-9]\d?%/);
  await page.reload();
  await page.setViewportSize({ width: 1180, height: 820 });
  await play('.resume-card');
  assert.deepEqual(await state(), saved);
  console.log('PASS Back, reload, orientation change, seed, shape, group, positions and tray order');

  await page.getByText('Opruimen', { exact: true }).tap();
  const tidy = await state();
  assert.equal(tidy.board.loose.length, 0);
  assert.equal(tidy.board.tray.length, tidy.total - 1);
  // Wait for the autonomous write, then reload without tapping Back.
  await page.waitForFunction(expected => new Promise((resolve, reject) => {
    const request = indexedDB.open('puzzeltijd');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const all = db.transaction('saves').objectStore('saves').getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => resolve(all.result.some(save =>
        save.seed === expected.seed && save.board.loose.length === 0 && save.board.locked.length === 1));
      db.close();
    };
  }), tidy, { polling: 100 });
  await page.reload();
  await tap('.nav-library');
  await play('.puzzle-tile');
  assert.deepEqual(await state(), tidy);
  console.log('PASS autosave without Back, Mijn puzzels resume');

  // Use the existing dev shortcut for setup only. Place the last piece by touch.
  await page.evaluate(() => window.__puzzel.game()._solveAllBut(1, [2]));
  await place(2);
  await el('.overlay.complete').waitFor();
  await page.reload();
  await tap('.nav-library');
  await tap('.tab-done');
  await el('.puzzle-tile').waitFor();
  assert.equal(await el('.puzzle-tile').count(), 1);
  const library = await el('body').innerText();
  assert.ok(library.includes(String(saved.total)), library);
  assert.match(library, /\d+:\d\d|\d+\s*(sec|min|uur)/i);
  await page.reload();
  await el('.art-tile img').first().waitFor();
  assert.equal(await el('.resume-card').count(), 0);
  console.log('PASS last piece, Voltooid, duration and actual piece count');

  // A local, generated image keeps this test independent of personal files.
  const buffer = await el('.art-tile img').first().screenshot();
  await el('input[type=file]').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer });
  await el('.count').last().click();
  await play('.start-btn');
  await place(0);
  const large = await state();
  assert.ok(large.total >= 350);
  assert.deepEqual(large.board.locked, [0]);
  await tap('.tool.back');
  await el('.resume-card').waitFor();
  await page.reload();
  await play('.resume-card');
  assert.deepEqual(await state(), large);
  console.log('PASS imported image and largest grid (' + large.total + ' pieces)');
  await tap('.tool.back');
  await tap('.nav-library');
  await tap('.manage-saves');
  await tap('.delete-save');
  await page.getByRole('button', { name: 'Annuleren' }).tap();
  await el('.overlay').waitFor({ state: 'detached' });
  assert.equal(await el('.puzzle-tile').count(), 1);
  await tap('.delete-save');
  await page.getByRole('button', { name: 'Verwijderen', exact: true }).tap();
  await el('.puzzle-tile').waitFor({ state: 'detached' });
  await tap('.tab-done');
  await el('.puzzle-tile').waitFor();
  assert.equal(await el('.puzzle-tile').count(), 1);
  console.log('PASS cancel and confirm deletion without removing a completed puzzle');
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
  });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
