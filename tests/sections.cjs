// Run against a dev preview: node tools/preview.mjs --dev, then serve dist-single.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const el = s => page.locator(s);
  const tap = s => el(s).first().tap();
  async function ready() {
    await el('.game-canvas').waitFor();
    await el('.preparing').waitFor({ state: 'detached' });
  }
  async function start(index) {
    await tap('.art-tile');
    await el('.count').nth(index).click();
    await tap('.start-btn');
    await ready();
  }
  const state = () => page.evaluate(() => {
    const g = window.__puzzel.game();
    return { board: g.snapshot(), visible: g.inventoryIds(), parts: g.sectionState(), zoom: g._zoom(),
      cols:g.opts.cols, rows:g.opts.rows, special:g.geom.specialId, block:{bc:g.geom.bc,br:g.geom.br} };
  });
  async function section(id) {
    await tap('.section-tool');
    await el('.section-dialog[open]').waitFor();
    if (id === null) await tap('.section-whole');
    else await el('.section-tile').nth(id).tap();
    await el('.section-dialog').waitFor({state:'hidden'});
    await page.waitForTimeout(360);
  }
  async function place(id) {
    const [tray, dest] = await page.evaluate(id => {
      const g = window.__puzzel.game(), r = document.querySelector('.game-canvas').getBoundingClientRect();
      return [g._trayPoint(id), g._homePoint(id)].map(([x,y])=>[x+r.left,y+r.top]);
    },id);
    await page.touchscreen.tap(...tray);
    assert.equal(await page.evaluate(() => window.__puzzel.game()._info().selected),id);
    await page.touchscreen.tap(...dest);
  }

  try {
    await page.goto(process.env.BASE_URL || 'http://localhost:8765');
    await start(2); // 64-pieces tier
    assert.equal(await el('.section-tool').count(),0);
    await tap('.tool.back');
    await el('.art-tile').first().waitFor();
    await start(3); // 100-piece tier
    const initial = await state();
    assert.equal(initial.parts.sections.length,4);
    assert.equal(initial.visible.length,initial.cols*initial.rows+1);
    assert.equal(initial.parts.active,null);

    const union = new Set(), bySection = [];
    for (let id=0;id<4;id++) {
      await section(id);
      const s = await state();
      assert.equal(s.parts.active,id);
      assert.ok(s.zoom > 1);
      assert.equal(s.visible.length,s.parts.sections[id].total);
      for (const piece of s.visible) {
        assert.ok(!union.has(piece),'piece occurs in more than one section');
        union.add(piece);
      }
      bySection[id]=s.visible;
    }
    assert.equal(union.size,initial.visible.length);
    const specialPart=bySection.findIndex(ids=>ids.includes(initial.special));
    for (const row of [initial.block.br, initial.block.br+1]) for (const col of [initial.block.bc,initial.block.bc+1]) {
      assert.ok(bySection[specialPart].includes(row*initial.cols+col));
    }
    console.log('PASS 64/100 thresholds, all four sections, special shape stays with all four neighbors, zoom');

    await section(0);
    await tap('.tray-handle');
    assert.equal(await el('.inventory-item').count(),bySection[0].length);
    await el('.inventory-item').first().tap();
    const sent=bySection[0][0];
    await tap('.inventory-send');
    assert.ok((await state()).board.loose.some(p=>p.id===sent));
    const loose=(await state()).board.loose;
    await section(1);
    assert.deepEqual((await state()).board.loose,loose,'switch must preserve loose pieces');
    await page.getByText('Opruimen',{exact:true}).tap();
    assert.deepEqual((await state()).board.loose,loose,'tidy must not reset other sections');
    await page.getByText('Randjes',{exact:true}).tap();
    const filtered=await state();
    assert.ok(filtered.visible.every(id=>bySection[1].includes(id)));
    await page.getByText('Tip',{exact:true}).tap();
    assert.ok(bySection[1].includes(await page.evaluate(()=>window.__puzzel.game()._info().hintId)));
    await page.getByText('Randjes',{exact:true}).tap();
    await section(0);
    const id=await page.evaluate(({ ids, sent }) => {
      const g = window.__puzzel.game();
      const p = g.pieces[sent];
      const px = p.x + p.g.cx - p.g.bx, py = p.y + p.g.cy - p.g.by;
      return ids.filter(id => id !== sent).sort((a,b) => {
        const d = id => Math.hypot(g.pieces[id].g.cx-px,g.pieces[id].g.cy-py);
        return d(b)-d(a);
      })[0];
    },{ids:bySection[0],sent});
    await place(id);
    assert.ok((await state()).board.locked.includes(id));
    console.log('PASS filtered inventory, send, switch, tidy, edge filter, hint, real touch placement');

    const before=await state();
    await tap('.tool.back');
    await el('.resume-card').first().waitFor();
    await page.reload();
    await tap('.resume-card');
    await ready();
    assert.deepEqual((await state()).board,before.board);
    assert.equal((await state()).parts.active,0);
    assert.equal((await state()).visible.length,before.visible.length);
    await section(null);
    const whole=await state();
    assert.ok(!Object.hasOwn(whole.board,'section'));
    assert.equal(whole.visible.length,initial.visible.length-2);
    assert.deepEqual(whole.board.locked,before.board.locked);
    assert.deepEqual(whole.board.loose,before.board.loose);
    console.log('PASS active section and piece progress persisted through reload, whole-puzzle mode restores full tray');

    // Keep only one piece in another region; section completion must not finish the whole puzzle.
    await section(0);
    const last=bySection[3][0];
    await page.evaluate(last=>window.__puzzel.game()._solveAllBut(1,[last]),last);
    assert.equal((await state()).parts.sections[0].placed,(await state()).parts.sections[0].total);
    assert.equal(await el('.overlay.complete').count(),0);
    await section(3);
    await place(last);
    await el('.overlay.complete').waitFor();
    console.log('PASS section completion is not game completion; final piece celebrates once');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err); process.exitCode=1;});
