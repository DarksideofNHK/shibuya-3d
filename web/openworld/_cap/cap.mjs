import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), '@playwright/test'));

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? a.concat([[v.slice(2), arr[i + 1]]]) : a), []));
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
const out = path.resolve(args.out || `${ROOT}/web/openworld/_cap/v1`);
fs.mkdirSync(out, { recursive: true });

const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', css: 'text/css', png: 'image/png', jpg: 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]));
  if (args.model) { const q = p.replaceAll('\\', '/').replace('/web/openworld/', `/web/openworld/${args.model}/`); if (q !== p && fs.existsSync(q) && !fs.statSync(q).isDirectory()) p = q; }
  const f = fs.existsSync(p) && fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); res.end(b); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const SHOTS = JSON.parse(fs.readFileSync(path.join(HERE, 'shots.json'), 'utf8'));
const only = args.only ? args.only.split(',') : null;

const browser = await chromium.launch({ args: [process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const stats = { errors: [], shots: {} };
for (const vert of [false, true]) {
  const list = SHOTS.filter((s) => !!s.vert === vert && (!only || only.includes(s.n)));
  if (!list.length) continue;
  const page = await browser.newPage({ viewport: vert ? { width: 540, height: 960 } : { width: 1280, height: 720 }, deviceScaleFactor: vert ? 2 : 1.5 });
  page.on('console', (m) => { if (m.type() === 'error') stats.errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => stats.errors.push('pageerror: ' + String(e).slice(0, 300)));
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/web/openworld/`);
  try { await page.waitForFunction(() => window.__ready, null, { timeout: 90000 }); await page.evaluate(() => window.__ready); }
  catch (e) { stats.errors.push('__ready が来ない: ' + e.message.slice(0, 200)); await page.screenshot({ path: `${out}/_noready_${vert ? 'v' : 'h'}.png` }); continue; }
  stats.load_ms = Date.now() - t0;
  stats.places = await page.evaluate(() => (window.__places || []).map((p) => (typeof p === 'string' ? p : p.name || p.id)));
  for (const s of list) {
    try {
      await page.evaluate(async (s) => {
        if (window.__pause) window.__pause(true);
        if (window.__quality) window.__quality(s.q || 'high');
        if (s.goto) await window.__goto(s.goto);
        if (s.view) await window.__view(s.view);
        if (s.tod != null && !s.view) await window.__view({ tod: s.tod });
        if (window.__shoot) window.__shoot(true);
      }, s);
      await page.waitForTimeout(s.wait || 2500);

      const info = await page.evaluate(() => { const r = window.__r?.renderer; return r ? { tri: r.info.render.triangles, calls: r.info.render.calls } : null; });
      await page.screenshot({ path: `${out}/${s.n}.png` });
      stats.shots[s.n] = info;
    } catch (e) { stats.errors.push(`${s.n}: ${e.message.slice(0, 200)}`); }
  }
  await page.close();
}
fs.writeFileSync(`${out}/stats.json`, JSON.stringify(stats, null, 1));
console.log(JSON.stringify(stats, null, 1).slice(0, 3000));
await browser.close(); server.close();
