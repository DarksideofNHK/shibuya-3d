import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { chromium } = require(path.join(execSync('npm root -g').toString().trim(), '@playwright/test'));
const [cfg, mode] = process.argv.slice(2), oi = process.argv.indexOf('--only'), only = oi > 0 ? process.argv[oi + 1].split(',') : null;
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), C = JSON.parse(fs.readFileSync(`${HERE}/${cfg}`)), OUT = `${HERE}/${cfg.replace('.json', '')}`;
const FPS = C.fps, SPB = 60 / C.bpm, FULL = mode === 'render' || mode.startsWith('frame'), [W, H] = FULL ? [1080, 1920] : [540, 960];
const T = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css' };
const srv = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p += '/index.html'; fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': T[p.split('.').pop()] || 'application/octet-stream' }); r.end(b); }); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));

function pchip(K) {
  const n = K.length, D = K[0].length - 1; if (n === 1) return () => K[0].slice(1);
  const h = K.slice(1).map((k, i) => k[0] - K[i][0]), m = [];
  for (let d = 0; d < D; d++) { const s = h.map((v, i) => (K[i + 1][d + 1] - K[i][d + 1]) / v); m.push(K.map((_, i) => i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (() => { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; return (a + b) / (a / s[i - 1] + b / s[i]); })())); }
  return (t) => { let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++; const u = (t - K[i][0]) / h[i]; return m.map((md, d) => { const a = K[i][d + 1], b = K[i + 1][d + 1]; if (u < 0) return a + md[i] * u * h[i]; if (u > 1) return b + md[i + 1] * (u - 1) * h[i]; const v = u * u, w = v * u; return (2 * w - 3 * v + 1) * a + (w - 2 * v + u) * h[i] * md[i] + (3 * v - 2 * w) * b + (w - v) * h[i] * md[i + 1]; }); };
}

function curve(P) {
  if (P.length === 2) P = [P[0], P[0].map((v, i) => (v + P[1][i]) / 2), P[1]];
  const E = [P[0].map((v, i) => 2 * v - P[1][i]), ...P, P.at(-1).map((v, i) => 2 * v - P.at(-2)[i])], out = [P[0]], d = (a, b) => Math.sqrt(Math.hypot(...a.map((v, i) => v - b[i]))) || 1e-6, mix = (a, b, ta, tb, t) => a.map((v, i) => (v * (tb - t) + b[i] * (t - ta)) / (tb - ta));
  for (let i = 1; i < E.length - 2; i++) { const [a, b, c, e] = E.slice(i - 1, i + 3), t0 = 0, t1 = d(a, b), t2 = t1 + d(b, c), t3 = t2 + d(c, e); for (let k = 1; k <= 200; k++) { const t = t1 + (t2 - t1) * k / 200, A1 = mix(a, b, t0, t1, t), A2 = mix(b, c, t1, t2, t), A3 = mix(c, e, t2, t3, t); out.push(mix(mix(A1, A2, t0, t2, t), mix(A2, A3, t1, t3, t), t1, t2, t)); } }
  const L = [0]; for (let i = 1; i < out.length; i++) L.push(L[i - 1] + Math.hypot(...out[i].map((v, k) => v - out[i - 1][k])));
  return { len: L.at(-1), at(s) { if (s <= 0 || s >= L.at(-1)) { const a = s <= 0 ? 0 : out.length - 9, b = a + 8, u = (s - L[a]) / (L[b] - L[a]); return out[a].map((v, k) => v + (out[b][k] - v) * u); } let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; } const u = (s - L[lo]) / (L[hi] - L[lo]); return out[lo].map((v, k) => v + (out[hi][k] - v) * u); } };
}
const R = 240;
async function plan(c, pg) {
  const beats = c.beats, sec = beats * SPB, PAD = 60 + Math.ceil(Math.max(c.lead || 0, c.tail || 0) / FPS * R), n = Math.round(sec * R), cv = curve(c.path), vf = pchip(c.speed), lf = c.aim ? null : pchip(c.look), af = c.aim ? pchip(c.aim) : null, ff = pchip(Array.isArray(c.fov) ? c.fov : [[0, c.fov], [1, c.fov]]), tf = pchip(Array.isArray(c.tod) ? c.tod : [[0, c.tod], [1, c.tod]]);
  const v = [...Array(n + 1).keys()].map((i) => Math.max(0, vf(Math.min(beats, i / R / SPB))[0])), cum = [0]; for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + (v[i] + v[i - 1]) / 2); const k = cv.len / cum[n];
  const S = (i) => i < 0 ? v[0] * i * k : i > n ? cv.len + v[n] * (i - n) * k : cum[i] * k;
  let raw = []; for (let i = -PAD; i <= n + PAD; i++) { const b = i / R / SPB; const e = cv.at(S(i)); let l; if (af) { const [y, p] = af(b).map((q) => q / 57.29578); l = [e[0] + 40 * Math.cos(p) * Math.cos(y), e[1] + 40 * Math.cos(p) * Math.sin(y), e[2] + 40 * Math.sin(p)]; } else l = lf(b); raw.push([...e, ...l, ff(b)[0], tf(b)[0]]); }
  if (c.agl) { const g = await pg.evaluate((q) => q.map(([x, y]) => __ground(x, y)), raw); raw.forEach((r, i) => { r[2] += g[i]; }); }
  const sg = (c.smooth ?? .09) * R, K = Math.min(PAD - 2, Math.ceil(sg * 2.6)), w = [...Array(2 * K + 1).keys()].map((i) => Math.exp(-((i - K) ** 2) / 2 / sg / sg)), ws = w.reduce((a, b) => a + b);
  return (t) => { const x = t * R + PAD, at = (i) => raw[Math.max(0, Math.min(raw.length - 1, i))], i0 = Math.floor(x), u = x - i0, f = (j) => { const o = Array(8).fill(0); for (let q = -K; q <= K; q++) at(j + q).forEach((z, d) => { o[d] += z * w[q + K] / ws; }); return o; }; const a = f(i0), b = f(i0 + 1), [ex, ey, ez, lx, ly, lz, fov, tod] = a.map((z, d) => z + (b[d] - z) * u), dx = lx - ex, dy = ly - ey, dz = lz - ez; return { x: ex, y: ey, z: ez, yaw: Math.atan2(dy, dx), pitch: Math.atan2(dz, Math.hypot(dx, dy)), fov, tod }; };
}
const b = await chromium.launch({ args: [process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); const er = []; pg.on('pageerror', (e) => er.push(String(e))); pg.on('console', (m) => m.type() === 'error' && er.push(m.text()));
await pg.goto(`http://127.0.0.1:${srv.address().port}/web/openworld/`); await pg.waitForFunction(() => window.__ready); await pg.evaluate(() => window.__ready);
await pg.evaluate(() => {
  __pause(true); __quality('high'); __shoot(true); window.requestAnimationFrame = () => 0;
  const gl = __r.renderer.getContext(), cv = __r.renderer.domElement; let buf, acc; const lin = new Float32Array(256); for (let i = 0; i < 256; i++) lin[i] = (i / 255) ** 2.2; const back = new Uint8ClampedArray(4097); for (let i = 0; i <= 4096; i++) back[i] = Math.round((i / 4096) ** (1 / 2.2) * 255);
  window.__film = async (vs, time, type) => {
    const w = cv.width, h = cv.height, n = w * h * 4; if (!acc || acc.length !== n) { acc = new Float32Array(n); buf = new Uint8Array(n); } acc.fill(0); __setTime(time);

    const e = Math.max(0, Math.min(1, ((vs[0].tod ?? 12) - 17.75) / .6)), m = e * e * (3 - 2 * e), ways = vs[0].tod > 12 ? [[false, 1 - m], [true, m]].filter((q) => q[1] > 0) : [[undefined, 1]];
    for (const [on, q] of ways) { window.__bloom = on; for (const v of vs) { __view(v); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf); for (let i = 0; i < n; i += 4) { acc[i] += lin[buf[i]] * q; acc[i + 1] += lin[buf[i + 1]] * q; acc[i + 2] += lin[buf[i + 2]] * q; } } } window.__bloom = undefined;
    const o = new ImageData(w, h), k = 4096 / vs.length; for (let y = 0; y < h; y++) { let a = (h - 1 - y) * w * 4, d = y * w * 4; for (let x = 0; x < w; x++, a += 4, d += 4) { o.data[d] = back[acc[a] * k | 0]; o.data[d + 1] = back[acc[a + 1] * k | 0]; o.data[d + 2] = back[acc[a + 2] * k | 0]; o.data[d + 3] = 255; } }
    const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(o, 0, 0); const bl = await c.convertToBlob({ type, quality: .9 }), u = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
  };
});
const J = [...Array(32).keys()].map((i) => { let h = (i, b) => { let f = 1, r = 0; for (i++; i; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r - .5; }; return [h(i, 2), h(i, 3)]; });
let f0 = 0;
for (const c of C.shots) {
  const N0 = Math.round(c.beats * SPB * FPS), lead = c.lead || 0, tail = c.tail || 0, N = N0 + lead + tail, start = f0 - lead; f0 += N0; if (only && !only.includes(c.n)) continue;
  const wp = c.warp ? pchip(c.warp) : null, at1 = await plan(wp ? { ...c, beats: c.warpBeats } : c, pg), at0 = wp ? (t) => at1(wp(t / SPB)[0] * SPB) : at1, at = (t) => at0(t - lead / FPS), vs = [...Array(N).keys()].map((i) => at(i / FPS)), sh = (C.shutter ?? .5) / FPS;
  const r = await pg.evaluate((vs) => {
    if (!window.__trees) { window.__trees = []; __r.scene.traverse((m) => { if (!m.isInstancedMesh || m.count < 100) return; m.geometry.computeBoundingSphere(); const R = m.geometry.boundingSphere, a = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) { const o = i * 16, sx = Math.hypot(a[o], a[o + 1], a[o + 2]), sy = Math.hypot(a[o + 4], a[o + 5], a[o + 6]); if (sx * R.radius < 9 && sy < 12) __trees.push([a[o + 12], -a[o + 14], a[o + 13], sx * R.radius, sy * R.radius]); } }); }
    let ground = 1e9, gm = 0, hit = {}, tree = 1e9, treeF = -1, near = 99, nearF = -1;
    vs.forEach((v, i) => { const g = v.z - __ground(v.x, v.y); ground = Math.min(ground, g); gm = Math.max(gm, g); const h = __blocked(v.x, v.y, v.z, .4); if (h) (hit[h] ||= []).push(i); for (const r of [1, 2, 3, 5, 8]) if (r < near && __blocked(v.x, v.y, v.z, r)) { near = r; nearF = i; break; }
      for (const t of __trees) { const d = Math.hypot((v.x - t[0]) / t[3], (v.y - t[1]) / t[3], (v.z - t[2]) / Math.max(.2, t[4])) - 1; if (d * t[3] < tree) { tree = d * t[3]; treeF = i; } } }); return { ground, gm, hit, tree, treeF, near, nearF };
  }, vs);
  const sp = [], tn = []; for (let i = 1; i < N; i++) { sp.push(Math.hypot(vs[i].x - vs[i - 1].x, vs[i].y - vs[i - 1].y, vs[i].z - vs[i - 1].z) * FPS); let d = Math.abs(vs[i].yaw - vs[i - 1].yaw); d = Math.min(d, 2 * Math.PI - d); tn.push(Math.hypot(d * Math.cos(vs[i].pitch), vs[i].pitch - vs[i - 1].pitch) * 57.3 * FPS); }
  const q = Math.round(SPB * FPS); const per = (a) => [...Array(c.beats).keys()].map((k) => Math.round(Math.max(...a.slice(k * q, (k + 1) * q)))).join(' ');
  console.log(Object.keys(r.hit).length || r.ground < 1.2 || r.tree < .3 ? '✗' : '○', c.n, `${start}〜${start + N - 1}コマ 地面から ${r.ground.toFixed(1)}〜${r.gm.toFixed(1)}m 壁 ${r.near > 8 ? '8m以上' : r.near + 'm以内(' + r.nearF + ')'} 葉 ${r.tree.toFixed(1)}m(${r.treeF}) めり込み ${JSON.stringify(Object.fromEntries(Object.entries(r.hit).map(([k, v]) => [k, `${v[0]}-${v.at(-1)}`])))}\n   速さ(拍ごと m/秒) ${per(sp)}\n   回り(拍ごと 度/秒) ${per(tn)}`);
  if (process.argv.includes('--pos')) for (let k = 0; k <= c.beats; k++) { const v = at(lead / FPS + k * SPB); console.log(`   拍${k}  (${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)}) 向き ${(v.yaw * 57.3).toFixed(0)}° 上下 ${(v.pitch * 57.3).toFixed(0)}°`); }
  if (mode === 'check') continue;
  await pg.evaluate(([n, h]) => { window.__near = n; window.__carHide = h; window.__carGap = [99]; }, [c.near ?? .3, C.carHide ?? 28]); const gaps = []; await pg.evaluate((v) => __view({ ...v, weather: 'clear' }), vs[0]);
  const pick = mode.startsWith('frame') ? mode.slice(6).split(',').map(Number).filter((f) => f >= start && f < start + N).map((f) => f - start) : [...vs.keys()], dir = `${OUT}/${FULL ? mode === 'render' ? 'frames' : 'check' : 'preview'}`; fs.mkdirSync(dir, { recursive: true });
  const t1 = Date.now(); let subs = 0, done = 0;
  for (const i of pick) {
    const fd = (lead && i < 2 * lead) ? 'fade_b' : (tail && i >= N - 2 * tail) ? 'fade_a' : ''; if (fd) fs.mkdirSync(`${dir}_${fd}`, { recursive: true });
    const file = `${dir}${fd ? '_' + fd : ''}/${String(start + i).padStart(5, '0')}.${mode === 'render' ? 'png' : 'jpg'}`; if (mode === 'render' && fs.existsSync(file)) continue;
    const a = at(i / FPS), e = at(i / FPS + sh), up = Math.max(1, a.z - (await pg.evaluate(([x, y]) => __ground(x, y), [a.x, a.y]))), mv = Math.hypot(e.x - a.x, e.y - a.y, e.z - a.z), dist = Math.min(up * 1.7, 60), px = (Math.hypot((e.yaw - a.yaw) * Math.cos(a.pitch), e.pitch - a.pitch) + mv / dist) * H / (a.fov / 57.3);
    const M = FULL ? Math.max(8, Math.min(32, Math.ceil(px / 7))) : Math.max(1, Math.min(6, Math.ceil(px / 14))), pa = a.fov / 57.3 / H;
    const S = [...Array(M).keys()].map((k) => { const v = at(i / FPS + sh * (k + .5) / M), [jx, jy] = J[k % 32]; return FULL ? { ...v, yaw: v.yaw + jx * pa, pitch: v.pitch + jy * pa } : v; }); subs += M; done++;
    fs.writeFileSync(file, Buffer.from(await pg.evaluate(([S, t, ty]) => __film(S, t, ty), [S, (c.t0 || 0) + (i - lead) / FPS, mode === 'render' ? 'image/png' : 'image/jpeg']), 'base64')); const g = await pg.evaluate(() => { const g = window.__carGap; window.__carGap = [99]; return g; }); if (g[0] < 28) gaps.push([start + i, +g[0].toFixed(1), Math.round(g[1]), Math.round(g[2])]);
    if (mode === 'render' && done % 60 === 0) console.log(`   ${start + i} / ${f0 - 1}  ${((Date.now() - t1) / done / 1000).toFixed(2)}秒/コマ 重ね平均 ${(subs / done).toFixed(0)}`);
  }
  if (gaps.length) console.log('   28m以内の車 [コマ,距離,x,y]', JSON.stringify(gaps.filter((g, k) => k % 5 === 0)), '最短', JSON.stringify(gaps.reduce((a, b) => a[1] < b[1] ? a : b)));
  console.log(`   ${done}コマ ${((Date.now() - t1) / 1000).toFixed(0)}秒 重ね平均 ${(subs / done).toFixed(1)}`);
}
console.log('エラー', er.slice(0, 5)); await b.close(); srv.close();
