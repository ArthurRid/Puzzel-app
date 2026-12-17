// Render one built-in picture to PNG.  Needs the dev server: npx vite --port 5199 --strictPort
// Usage: node tools/render-art.cjs <sceneId> <out.png>
const { chromium } = require(require.resolve('playwright', { paths: ['/usr/lib/node_modules', '/usr/local/lib/node_modules', process.cwd()] }));
(async () => {
  const [id, out] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1200 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`http://localhost:5199/art.html?scene=${id}`);
  await p.waitForFunction(() => window.__done, null, { timeout: 30000 }).catch(() => {});
  const el = await p.$('canvas');
  if (!el) { console.error('no canvas', errs); process.exit(1); }
  console.log('draw ms', await el.getAttribute('data-ms'));
  await el.screenshot({ path: out });
  if (errs.length) console.error(errs.join('\n'));
  await b.close();
})();
