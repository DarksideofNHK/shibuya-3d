import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), '@playwright/test'));
const [cfg, mode] = process.argv.slice(2), oi = process.argv.indexOf('--only'), only = oi > 0 ? process.argv[oi + 1].split(',') : null;
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), CFG = JSON.parse(fs.readFileSync(`${HERE}/${cfg}`)), OUT = `${HERE}/${cfg.replace('.json', '')}`;
const T = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css' };
const srv = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p += '/index.html'; fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': T[p.split('.').pop()] || 'application/octet-stream' }); r.end(b); }); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const lerp = (a, b, t) => a + (b - a) * t, L = (A, B, t) => A.map((v, i) => lerp(v, B[i], t));
const bez = (P, t) => { while (P.length > 1) P = P.slice(1).map((q, i) => L(P[i], q, t)); return P[0]; };
export function cam(c, t) {
  if (c.top) return { x: lerp(c.top.c[0][0], c.top.c[1][0], t), y: lerp(c.top.c[0][1], c.top.c[1][1], t), z: lerp(...c.top.z, t), yaw: lerp(...c.top.yaw, t), pitch: -Math.PI / 2 + 0.001, fov: c.fov };
  let e, f = bez(c.focus || [[0, 0, 0]], t);
  if (c.orbit) { const o = c.orbit, a = lerp(...o.a, t), r = Array.isArray(o.r) ? lerp(...o.r, t) : o.r; e = [o.c[0] + r * Math.cos(a), o.c[1] + r * Math.sin(a), lerp(...o.z, t)]; if (!c.focus) f = [...o.c, o.fz]; } else e = bez(c.eye, t);
  const d = f.map((v, i) => v - e[i]);
  const fov = Array.isArray(c.fov) ? lerp(...c.fov, t) : c.fov, fy = Array.isArray(c.fy) ? lerp(...c.fy, t) : c.fy ?? 960;
  return { x: e[0], y: e[1], z: e[2], yaw: Math.atan2(d[1], d[0]), pitch: Math.atan2(d[2], Math.hypot(d[0], d[1])) - Math.atan((1 - fy / 960) * Math.tan(fov * Math.PI / 360)), fov };
}
const b = await chromium.launch({ args: [process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: mode === 'render' ? 2 : 1 }); const er = []; pg.on('pageerror', (e) => er.push(String(e))); pg.on('console', (m) => m.type() === 'error' && er.push(m.text()));
await pg.goto(`http://127.0.0.1:${srv.address().port}/web/openworld/`); await pg.waitForFunction(() => window.__ready); await pg.evaluate(() => window.__ready);
await pg.evaluate(() => { __pause(true); __quality('high'); __shoot(true); });
for (const c of CFG.cuts) {
  if (only && !only.some((o) => c.n.startsWith(o))) continue;
  const N = Math.round(c.sec * CFG.fps), vs = [...Array(N).keys()].map((i) => cam(c, i / (N - 1)));

  const r = await pg.evaluate((vs) => {
    const trees = []; __r.scene.traverse((m) => { if (!m.isInstancedMesh || m.count < 100) return; m.geometry.computeBoundingSphere(); const R = m.geometry.boundingSphere, a = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) { const o = i * 16; const sx = Math.hypot(a[o], a[o + 1], a[o + 2]); if (sx * R.radius < 9) trees.push([a[o + 12], -a[o + 14], a[o + 13] + R.center.y, sx * R.radius]); } });
    let ground = 1e9, hit = {}, near = 99, nearF = -1, tree = 1e9, treeF = -1;
    vs.forEach((v, i) => {
      ground = Math.min(ground, v.z - __ground(v.x, v.y));
      const h = __blocked(v.x, v.y, v.z, .5); if (h) hit[h] = (hit[h] || 0) + 1;
      for (const r of [1, 2, 3, 5, 8, 12]) if (r < near && __blocked(v.x, v.y, v.z, r)) { near = r; nearF = i; break; }
      for (const t of trees) { const d = Math.hypot(v.x - t[0], v.y - t[1], v.z - t[2]) - t[3]; if (d < tree) { tree = d; treeF = i; } }
    });
    return { ground, hit, near, nearF, tree, treeF };
  }, vs);
  let mv = 0, tn = 0; for (let i = 1; i < N; i++) { mv = Math.max(mv, Math.hypot(vs[i].x - vs[i - 1].x, vs[i].y - vs[i - 1].y, vs[i].z - vs[i - 1].z) * CFG.fps); let d = Math.abs(vs[i].yaw - vs[i - 1].yaw); d = Math.min(d, 2 * Math.PI - d); tn = Math.max(tn, Math.hypot(d * Math.cos(vs[i].pitch), vs[i].pitch - vs[i - 1].pitch) * 57.3 * CFG.fps); }
  const bad = r.ground < 1.2 || Object.keys(r.hit).length || r.tree < .5;
  console.log(bad ? '✗' : '○', c.n.padEnd(20), `地面 ${r.ground.toFixed(1)}m 壁 ${r.near > 12 ? '12m以上' : `${r.near}m以内(${r.nearF})`} 葉 ${r.tree.toFixed(1)}m(${r.treeF}) めり込み ${JSON.stringify(r.hit)} 速さ ${mv.toFixed(1)}m/秒 回り ${tn.toFixed(0)}度/秒`);
  if (mode === 'check') continue;
  const near = Math.min(...await pg.evaluate((vs) => vs.map((v) => { window.__near = 0; const up = v.z - __ground(v.x, v.y), free = (r) => !__blocked(v.x, v.y, v.z, r); return up > 250 ? 40 : up > 60 && free(10) ? 5 : up > 25 && free(4) ? 2 : up > 1.2 && free(1) ? .35 : .15; }), vs));
  await pg.evaluate((n) => { window.__near = n; }, near); console.log('   手前の面', near);
  const dir = `${OUT}/${mode === 'stills' ? 'stills' : 'frames'}/${c.n}`; fs.mkdirSync(dir, { recursive: true });
  await pg.evaluate((c) => __view({ tod: c.tod, weather: c.weather || 'clear' }), c); await pg.waitForTimeout(600);
  for (const i of mode === 'stills' ? [0, .25, .5, .75, 1].map((t) => Math.round(t * (N - 1))) : vs.keys()) {
    await pg.evaluate(([v, s]) => { __setTime(s); __view(v); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, [vs[i], (c.t0 || 0) + i / CFG.fps]);
    await pg.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.png` });
  }
  if (mode === 'render') execSync(`ffmpeg -loglevel error -y -framerate ${CFG.fps} -i "${dir}/%04d.png" -vf scale=1080:1920:flags=area -c:v libx264 -pix_fmt yuv420p -crf 16 -preset slow "${OUT}/${c.n}.mp4"`);
}
console.log('エラー', er.slice(0, 5)); await b.close(); srv.close();
