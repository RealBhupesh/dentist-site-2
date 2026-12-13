// Renders the 3D artwork to transparent WebP. Usage: node art/render.mjs [name|teeth|seq|all] [samples] [scale]
// Brand colours come (theme.pine, theme.mint) come from src/data/practice.json.
import { chromium } from 'playwright'; import sharp from 'sharp'; import fs from 'node:fs';
const src = fs.readFileSync('art/shader.glsl', 'utf8');
const { theme } = JSON.parse(fs.readFileSync('src/data/practice.json', 'utf8'));
const BRAND = theme.pine, SUN = theme.mint;
const S = { // scene, w, h, view height in world units, camera y, centre y
  cleaning: [1, 1400, 1400, 4.0, 0, 0.08], fillings: [2, 1400, 1400, 2.9, 0, 0], crowns: [3, 1400, 1400, 3.7, 0, 0.1],
  implants: [4, 1400, 1400, 3.5, 0, 0], aligners: [5, 1400, 1400, 3.5, 0, 0], emergency: [6, 1400, 1400, 3.1, 0, 0] };
// The arch: 16 teeth set along half an ellipse, each rendered alone so the page can light it up on its own.
const FULL = [1400, 1190], VIEW = 6.3, A = 2.95, B = 4.1;
const WIDTH = [8.6, 7.2, 7.7, 7.6, 7.5, 9.6, 9.4, 8.6], KIND = [0, 0, 1, 2, 2, 3, 3, 3], THICK = [.36, .34, .39, .44, .45, .54, .53, .49];
const arch = (() => {
  const pts = []; let L = 0, px = 0, py = B; for (let i = 0; i <= 4000; i++) { const t = i / 4000 * 1.72, x = A * Math.sin(t), y = B * Math.cos(t); L += Math.hypot(x - px, y - py); pts.push([L, x, y, Math.atan2(-Math.sin(t) * B, Math.cos(t) * A)]); px = x; py = y; }
  const tot = WIDTH.reduce((a, b) => a + b); let s = 0; const half = WIDTH.map((w, i) => { const l = w / tot * L; const q = pts.find(p => p[0] >= s + l / 2) ?? pts.at(-1); s += l; return { x: q[1], y: q[2] - 1.68, a: q[3], w: l * .5 * .85, t: THICK[i], k: KIND[i] }; });
  return [...half.map(o => ({ ...o, x: -o.x, a: -o.a })).reverse(), ...half]; // left back tooth first: the day runs left to right
})();
const v4 = o => `vec4(${[o.x, o.y, o.a, o.w].map(n => n.toFixed(4)).join()})`, v2 = o => `vec2(${o.t.toFixed(3)},0.)`;
const far = { x: 50, y: 50, a: 0, w: .3, t: .3, k: 0 };
for (let i = 0; i < 16; i++) for (const [tint, name] of [[1, 'open'], [3, 'picked']]) {
  const [o, l, r] = [arch[i], arch[i - 1] ?? far, arch[i + 1] ?? far];
  S[`tooth-${i + 1}-${name}`] = [20, 0, 0, VIEW, 0, 0, { T0: v4(o), S0: v2(o), K0: o.k, T1: v4(l), S1: v2(l), K1: l.k, T2: v4(r), S2: v2(r), K2: r.k, TINT: tint.toFixed(1), TILT: '.15' }, o];
}
// The scroll sequence: one tooth, cleaned, filled, crowned, then replaced. Served frame by frame on the home page.
const FRAMES = 120;
for (let i = 0; i < FRAMES; i++) S[`seq-${i}`] = [30, 720, 900, 3.7, 0, 0, { PROG: (i / (FRAMES - 1)).toFixed(5) }];
const [, , which = 'all', spp = '400', scale = '1'] = process.argv;
const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
const layout = [];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const n of which === 'all' ? Object.keys(S) : which === 'teeth' ? Object.keys(S).filter(k => k.startsWith('tooth')) : which === 'seq' ? Object.keys(S).filter(k => k.startsWith('seq')) : which.split(',')) {
  const [sc, W, H, view, camy, cy, defs = {}, o] = S[n];
  const full = (o ? FULL : [W, H]).map(v => Math.round(v * scale)), u = full[1] / view, box = Math.round(1.9 * u);
  const w = o ? box : full[0], h = o ? box : full[1], off = o ? [full[0] / 2 + o.x * u - box / 2, full[1] / 2 + (o.y * .985 + .08) * u - box / 2].map(Math.round) : [0, 0];
  const p = await b.newPage(); p.on('console', m => console.log(m.text()));
  const f = src.replace('#version 300 es', `#version 300 es\n#define SCENE ${sc}\n#define VIEW ${view.toFixed(3)}\n#define CAMY ${(+camy).toFixed(3)}\n#define CENTER 0.,${cy.toFixed(3)}\n${Object.entries(defs).map(([k, v]) => `#define ${k} ${v}`).join('\n')}`);
  const t0 = Date.now();
  const b64 = await p.evaluate(async ({ f, w, h, spp, brand, sun, off, full }) => {
    const c = new OffscreenCanvas(w, h), g = c.getContext('webgl2'); g.getExtension('EXT_color_buffer_float');
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; };
    const P = g.createProgram(); g.attachShader(P, sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}')); g.attachShader(P, sh(g.FRAGMENT_SHADER, f)); g.linkProgram(P); g.useProgram(P);
    const mk = () => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA32F, w, h); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST); const fb = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, fb }; };
    let A = mk(), B = mk(); const U = n => g.getUniformLocation(P, n); g.viewport(0, 0, w, h); g.enable(g.SCISSOR_TEST);
    g.uniform2f(U('uRes'), w, h); g.uniform2f(U('uOff'), ...off); g.uniform2f(U('uFull'), ...full); g.uniform3f(U('uBrand'), ...brand); g.uniform3f(U('uSun'), ...sun);
    const T = 4, px = new Float32Array(4);
    for (let i = 0; i < spp; i++) {
      g.bindTexture(g.TEXTURE_2D, A.t); g.bindFramebuffer(g.FRAMEBUFFER, B.fb); g.uniform1i(U('uFrame'), i + 1);
      for (let k = 0; k < T; k++) { const y = Math.floor(h * k / T), y2 = Math.floor(h * (k + 1) / T); g.scissor(0, y, w, y2 - y); g.drawArrays(g.TRIANGLES, 0, 3); g.flush(); }
      if (i % 4 === 3) { g.readPixels(0, 0, 1, 1, g.RGBA, g.FLOAT, px); await new Promise(r => setTimeout(r)); }
      [A, B] = [B, A];
    }
    g.bindFramebuffer(g.FRAMEBUFFER, A.fb); const d = new Float32Array(w * h * 4); g.readPixels(0, 0, w, h, g.RGBA, g.FLOAT, d);
    const o = new Uint8ClampedArray(w * h * 4); const tm = x => { x *= 0.92; x = x <= .6 ? x : .6 + .4 * (1 - Math.exp(-(x - .6) / .4)); return 255 * Math.pow(x, 1 / 2.2); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((h - 1 - y) * w + x) * 4, q = (y * w + x) * 4, a = d[s + 3]; if (a > 0) { for (let k = 0; k < 3; k++) o[q + k] = tm(d[s + k] / a); o[q + 3] = 255 * a / spp; } }
    let r = ''; for (let i = 0; i < o.length; i += 32768) r += String.fromCharCode.apply(null, o.subarray(i, i + 32768)); return btoa(r);
  }, { f, w, h, spp: +spp, brand: lin(BRAND), sun: lin(SUN), off, full });
  let img = sharp(Buffer.from(b64, 'base64'), { raw: { width: w, height: h, channels: 4 } });
  if (o) { // tight sprite plus its place on the arch, in percent
    const t = await img.png().trim({ threshold: 1 }).toBuffer({ resolveWithObject: true }); const id = n.split('-')[1];
    await sharp(t.data).resize(Math.round(t.info.width / scale * .62)).webp({ quality: 84, alphaQuality: 90 }).toFile(`public/teeth/${n.slice(6)}.webp`);
    const pc = (v, f) => +(v / f * 100).toFixed(2), x = off[0] - t.info.trimOffsetLeft, y = full[1] - off[1] - h - t.info.trimOffsetTop;
    if (n.endsWith('open')) layout[id - 1] = { x: pc(x, full[0]), y: pc(y, full[1]), w: pc(t.info.width, full[0]), h: pc(t.info.height, full[1]) };
    console.log(n, ((Date.now() - t0) / 1000).toFixed(1) + 's'); await p.close(); continue;
  }
  if (sc === 30) { fs.mkdirSync('public/seq', { recursive: true }); await img.webp({ quality: 76, alphaQuality: 80 }).toFile(`public/seq/${n.slice(4)}.webp`); await p.close(); continue; }
  if (sc >= 1 && sc <= 7) { // crop objects to a tight square so they fill their cards
    const t = await img.png().trim({ threshold: 1 }).toBuffer({ resolveWithObject: true }); const k = Math.max(t.info.width, t.info.height);
    img = sharp(await sharp(t.data).resize(k, k, { fit: 'contain', background: '#0000' }).resize(1000, 1000).png().toBuffer());
  }
  await img.clone().webp({ quality: 86, alphaQuality: 92 }).toFile(`public/images/${n}.webp`);
  await img.clone().resize(sc >= 1 && sc <= 7 ? 500 : Math.round(w / 2)).webp({ quality: 86, alphaQuality: 92 }).toFile(`public/images/${n}-sm.webp`);
  console.log(n, w + 'x' + h, ((Date.now() - t0) / 1000).toFixed(1) + 's', (fs.statSync(`public/images/${n}.webp`).size / 1024 | 0) + 'KB'); await p.close();
}
await b.close();
if (layout.filter(Boolean).length === 16) fs.writeFileSync('src/data/arch.json', JSON.stringify({ ratio: FULL[0] / FULL[1], teeth: layout }, null, 1) + '\n');
