// Accessibility scan with a dated report.
//   npm run scan                          every page of the built site, desktop and phone, plus keyboard and form checks
//   npm run scan -- https://old-site.com  a client's live site (the "before" scan; same-site links, up to 25 pages)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import { spawn } from 'node:child_process';
import { chromium } from 'playwright'; import { AxeBuilder } from '@axe-core/playwright';

const external = process.argv[2];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
let base = external, server, tmp;
if (!external) { // the real server, with a throwaway database
  if (!fs.existsSync('dist/server/entry.mjs')) { console.error('Run "npm run build" first.'); process.exit(2); }
  const port = await new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-')); base = `http://127.0.0.1:${port}/`;
  server = spawn(process.execPath, ['dist/server/entry.mjs'], { env: { ...process.env, HOST: '127.0.0.1', PORT: port, BOOKINGS_DB: path.join(tmp, 'b.db'), DESK_USER: 'desk', DESK_PASSWORD: 'scan' }, stdio: ['ignore', 'ignore', 'inherit'] });
  process.on('exit', () => { server.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });
  for (let i = 0; i < 50 && !(await fetch(base).catch(() => null)); i++) await new Promise((r) => setTimeout(r, 100));
}
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
const problems = [], review = []; const add = (page, view, rule, detail) => problems.push({ page, view, rule, detail });
const VIEWS = { desktop: { viewport: { width: 1366, height: 850 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };

// 1. Find pages by following same-site links
const origin = new URL(base).origin, queue = [new URL(base).pathname], pages = new Set(queue), dead = new Set();
if (!external) for (const x of ['/book?service=cleanings', '/book?service=implants&provider=daniel-reyes']) { queue.push(x); pages.add(x); }
{ const ctx = await browser.newContext(); const p = await ctx.newPage();
  while (queue.length) { const u = queue.shift();
    const res = await p.goto(origin + u, { waitUntil: 'domcontentloaded' }).catch(() => null);
    if (!res || res.status() >= 400) { dead.add(u); pages.delete(u); add(u, '-', 'broken-link', `status ${res?.status() ?? 'no response'}`); continue; }
    for (const h of await p.$$eval('a[href]', (a) => a.map((x) => x.href))) { let l; try { l = new URL(h); } catch { continue; }
      if (l.origin === origin && !/\.(pdf|jpe?g|png|webp|svg|zip)$/i.test(l.pathname) && !pages.has(l.pathname) && !dead.has(l.pathname) && pages.size < (external ? 25 : 500)) { pages.add(l.pathname); queue.push(l.pathname); } }
  } await ctx.close(); }

const axe = async (p, name, view) => {
  const r = await new AxeBuilder({ page: p }).withTags(TAGS).exclude('iframe[src*="openstreetmap"]').analyze();
  r.violations.forEach((v) => v.nodes.forEach((n) => add(name, view, v.id, `${n.target.join(' ')}: ${n.failureSummary?.split('\n').slice(1).join('; ').trim()}`)));
  r.incomplete.forEach((v) => review.push({ page: name, view, rule: v.id, nodes: v.nodes.map((n) => n.target.join(' ')) }));
};
// 2. Every page, both sizes, plus reflow at 320px
const titles = new Map();
for (const [view, opts] of Object.entries(VIEWS)) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: 'reduce' }); const p = await ctx.newPage();
  if (!external) await p.route(/openstreetmap/, (r) => r.fulfill({ contentType: 'text/html', body: '<html lang="en"><title>Map</title><main><h1>Map</h1></main></html>' }));
  for (const u of pages) {
    await p.goto(origin + u, { waitUntil: 'load' }); await axe(p, u, view);
    if (view === 'desktop') {
      const t = await p.title(); if (titles.has(t)) add(u, view, 'duplicate-title', `same title as ${titles.get(t)}`); titles.set(t, u);
      if (await p.locator('h1').count() !== 1) add(u, view, 'one-h1', `${await p.locator('h1').count()} h1 elements`);
    } else {
      await p.setViewportSize({ width: 320, height: 640 });
      const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 320) add(u, '320px', 'reflow', `page is ${w}px wide`);
      const cut = await p.evaluate(() => [...document.querySelectorAll('h1,h2,h3,p,a,button,label,td,th,dd,dt,li')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 2 && e.checkVisibility() && !e.closest('[aria-hidden=true],.vh,.skip') && (b.right > 321 || b.left < -1); }).map((e) => e.tagName + ' ' + e.textContent.trim().slice(0, 40)));
      cut.forEach((c) => add(u, '320px', 'cut-off', c)); await p.setViewportSize(opts.viewport);
    }
  } await ctx.close();
}
// 3. Keyboard, menu and form (this template only)
if (!external) {
  const check = (ok, page, rule, detail) => { if (!ok) add(page, 'keyboard', rule, detail); };
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' }); const p = await ctx.newPage();
  await p.route(/openstreetmap/, (r) => r.fulfill({ contentType: 'text/html', body: '<title>Map</title>' }));
  for (const u of pages) { // every focusable element is reachable, with a visible focus style
    await p.goto(origin + u); const want = await p.evaluate(() => { let n = 0; const radios = new Set(); document.querySelectorAll('a[href],button,input,select,summary').forEach((e) => { if (!e.checkVisibility() || e.type === 'hidden' || e.tabIndex < 0) return; if (e.type === 'radio') { if (radios.has(e.name)) return; radios.add(e.name); } n++; }); return n; });
    const seen = new Set(); let blind = [];
    for (let i = 0; i < want + 15; i++) { await p.keyboard.press('Tab');
      const s = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body || e.tagName === 'IFRAME') return null; window.__i ??= new Map(); if (!window.__i.has(e)) window.__i.set(e, window.__i.size);
        const o = (x) => { const c = getComputedStyle(x); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2; };
        return { id: window.__i.get(e), vis: o(e) || (e.nextElementSibling && o(e.nextElementSibling)) || !!(e.closest('.card') && o(e.closest('.card'))), n: e.outerHTML.slice(0, 80) }; });
      if (s) { seen.add(s.id); if (!s.vis) blind.push(s.n); } }
    check(seen.size >= want, u, 'keyboard-reach', `reached ${seen.size} of ${want}`); [...new Set(blind)].forEach((b) => add(u, 'keyboard', 'focus-visible', b));
  }
  await p.goto(origin + '/'); await p.keyboard.press('Tab'); check(await p.evaluate(() => document.activeElement.matches('.skip')), '/', 'skip-link', 'not first'); await p.keyboard.press('Enter');
  check(await p.evaluate(() => document.activeElement.id === 'main'), '/', 'skip-link', 'does not move focus to main');
  // Menu
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(origin + '/'); const b = p.locator('.toggle'); await b.focus(); await p.keyboard.press('Enter');
  check(await b.getAttribute('aria-expanded') === 'true' && await p.locator('#site-nav').isVisible(), '/', 'menu', 'Enter does not open it'); await axe(p, '/ (menu open)', 'phone'); await p.keyboard.press('Tab'); await p.keyboard.press('Escape');
  check(await b.getAttribute('aria-expanded') === 'false' && await b.evaluate((e) => e === document.activeElement), '/', 'menu', 'Escape does not close and return focus');
  // Dropdowns in the bar
  await p.setViewportSize({ width: 1366, height: 850 }); await p.goto(origin + '/'); for (const id of ['menu-services', 'menu-patients']) { const t = p.locator(`[aria-controls=${id}]`); await t.focus(); await p.keyboard.press('Enter'); check(await t.getAttribute('aria-expanded') === 'true' && await p.locator('#' + id).isVisible(), '/', 'dropdown', `${id} does not open with Enter`); await axe(p, `/ (${id} open)`, 'desktop'); await p.keyboard.press('Tab'); check(await p.evaluate((i) => !!document.activeElement.closest('#' + i), id), '/', 'dropdown', `Tab does not enter ${id}`); await p.keyboard.press('Escape'); check(await t.evaluate((e) => e === document.activeElement && e.getAttribute('aria-expanded') === 'false'), '/', 'dropdown', `Escape does not close ${id}`); }
  // The same home page with motion allowed
  for (const [view, opts] of Object.entries(VIEWS)) { const c = await browser.newContext({ ...opts, reducedMotion: 'no-preference' }), m = await c.newPage(); m.on('pageerror', (e) => add('/ (motion)', view, 'script-error', e.message)); await m.goto(origin + '/'); await m.waitForTimeout(1800); await axe(m, '/ (motion)', view);
    const ok = (t, d) => { if (!t) add('/ (motion)', view, 'sequence', d); }; ok(await m.locator('.seq.live').count() === 1, 'scroll sequence did not start');
    for (let i = 0; i < 4; i++) { const a = m.locator('.seq li .btn').nth(i); await a.focus(); await m.waitForTimeout(700); const b = await a.boundingBox(); ok(await m.locator('.seq li').nth(i).evaluate((e) => e.classList.contains('on') && getComputedStyle(e).opacity === '1') && b.y > 68 && b.y + b.height < opts.viewport.height, `focusing step ${i + 1} does not show it`); await axe(m, `/ (motion, step ${i + 1})`, view); }
    await m.locator('.rail button').first().click(); await m.waitForTimeout(1800); ok(await m.locator('.rail button').first().getAttribute('aria-current') === 'step', 'rail button does not move the sequence'); ok(await m.evaluate(() => document.querySelector('.seq canvas').getContext('2d').getImageData(360, 400, 1, 1).data[3] > 0), 'nothing is drawn'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page scrolls sideways');
    await c.close(); }
  // Book, move and cancel with the keyboard only
  const act = (f) => p.evaluate(f), F = 'booking', landed = (t) => p.waitForFunction((t) => document.title.includes(t), t, { timeout: 4000 }).catch(() => check(false, F, 'flow', `expected "${t}", got "${p.url()}"`));
  await p.setViewportSize({ width: 1366, height: 850 }); await p.goto(origin + '/');
  const tooth = p.locator('#hero-book input[name=time]:checked'); await tooth.focus(); const was = await tooth.inputValue(); await p.keyboard.press('ArrowRight');
  const now = await p.locator('#hero-book input[name=time]:checked').getAttribute('data-label'); check(await p.locator('#hero-book input[name=time]:checked').inputValue() !== was && (await p.locator('[data-time]').textContent()) === now, '/', 'arch', 'arrow keys do not move between teeth');
  await p.locator('#hero-book a[aria-label^=Later]').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(500); check((await p.locator('#hero-live').textContent()).includes('open'), '/', 'arch', 'changing day is not announced'); check(await act(() => !!document.activeElement.closest('#hero-book')), '/', 'arch', 'changing day loses focus'); await axe(p, '/ (next day)', 'desktop');
  const picked = (await p.locator('[data-time]').textContent()).trim(); await p.locator('#hero-book button').focus(); await p.keyboard.press('Enter'); await landed('Your details'); await axe(p, F + ' (details)', 'desktop');
  const shown = await p.locator('.chosen').textContent(); check(shown.includes(picked), F, 'flow', `picked ${picked} but the page shows ${shown}`); const detailsUrl = p.url();
  await p.locator('#details button').focus(); await p.keyboard.press('Enter'); await landed('Error:'); check(await act(() => document.activeElement.id === 'summary'), F, 'form', 'focus does not move to the error summary'); check(await p.locator('#summary li').count() === 3, F, 'form', 'expected 3 errors');
  for (const id of ['name', 'phone']) check(await p.locator('#' + id).evaluate((e) => e.getAttribute('aria-invalid') === 'true' && e.getAttribute('aria-describedby').split(' ').some((x) => document.getElementById(x).textContent.startsWith('Enter'))), F, 'form', `${id} error is not linked to its field`);
  await axe(p, F + ' (errors)', 'desktop'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); check(await act(() => document.activeElement.id === 'name'), F, 'form', 'error link does not focus its field');
  await p.fill('#name', 'Test Patient'); await p.locator('#phone').click(); check(await act(() => document.activeElement.id === 'phone'), F, 'form', 'click is lost when an error clears');
  await p.keyboard.type('973 555 0100'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Space'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await landed('You’re booked'); await axe(p, F + ' (booked)', 'desktop');
  const mine = p.url(); check((await p.locator('.ticket').textContent()).includes(picked), F, 'flow', 'the confirmation shows a different time');
  // The same time again, from someone else: refused unless a second person is free, and typed details survive
  const ctx2 = await browser.newContext({ reducedMotion: 'reduce' }); const q = await ctx2.newPage(); const provider = new URL(detailsUrl); provider.searchParams.set('provider', (await p.locator('.ticket').textContent()).includes('Priya') ? 'priya-shah' : 'lena-novak');
  const res = await q.goto(provider.href); check(res.status() === 409 && await q.locator('[role=alert]').isVisible(), F, 'double-booking', `a taken time returned ${res.status()}`); await axe(q, F + ' (time taken)', 'desktop');
  const foreign = await q.request.post(mine, { form: { action: 'cancel' }, headers: { origin: 'https://elsewhere.test' } }); check(foreign.status() === 403, F, 'security', `a form on another site returned ${foreign.status()}`);
  check((await q.request.get(origin + '/desk')).status() === 401, '/desk', 'security', 'front desk opens without a password'); await ctx2.close();
  // Front desk, phone sizes, move, cancel
  const ctx3 = await browser.newContext({ httpCredentials: { username: 'desk', password: 'scan' }, reducedMotion: 'reduce', viewport: VIEWS.desktop.viewport }); const d = await ctx3.newPage(); await d.goto(`${origin}/desk?date=${new URL(detailsUrl).searchParams.get('date')}`); check((await d.locator('main').textContent()).includes('Test Patient'), '/desk', 'flow', 'booking is missing from the front desk'); await axe(d, '/desk', 'desktop'); await d.setViewportSize({ width: 390, height: 844 }); await axe(d, '/desk', 'phone'); await ctx3.close();
  for (const [u, n] of [[mine, F + ' (booked)'], [detailsUrl, F + ' (details)']]) { await p.setViewportSize({ width: 320, height: 640 }); await p.goto(u); const w = await act(() => document.documentElement.scrollWidth); if (w > 320) add(n, '320px', 'reflow', `page is ${w}px wide`); await axe(p, n, 'phone'); }
  await p.setViewportSize({ width: 1366, height: 850 }); await p.goto(mine); await p.getByRole('link', { name: 'Change time' }).focus(); await p.keyboard.press('Enter'); await landed('Choose a new time'); await axe(p, F + ' (move)', 'desktop'); const to = p.locator('.times a').last(), t2 = (await to.textContent()).trim(); await to.focus(); await p.keyboard.press('Enter'); await landed('Move your visit'); await axe(p, F + ' (confirm move)', 'desktop'); await p.locator('#details button').focus(); await p.keyboard.press('Enter'); await landed('has moved'); check((await p.locator('.ticket').textContent()).includes(t2), F, 'flow', 'the visit did not move');
  await p.locator('summary').focus(); await p.keyboard.press('Enter'); await p.getByRole('button', { name: 'Cancel my visit' }).focus(); await p.keyboard.press('Enter'); await landed('is cancelled'); await axe(p, F + ' (cancelled)', 'desktop'); check((await p.goto(mine + '/calendar.ics').catch(() => ({ status: () => 0 })))?.status() === 404, F, 'flow', 'a cancelled visit still has a calendar file');
  await p.goto(origin + '/booking/wrong-link'); await axe(p, F + ' (unknown link)', 'desktop'); await ctx.close();
  // No JavaScript: the same journey with plain forms
  const ctx4 = await browser.newContext({ javaScriptEnabled: false }); const n = await ctx4.newPage(); await n.goto(origin + '/'); await n.click('#hero-book button'); await n.fill('#name', 'No Script'); await n.fill('#phone', '9735550101'); await n.check('#patient-new'); await n.click('#details button'); await n.waitForLoadState(); check((await n.title()).startsWith('You’re booked'), F, 'no-javascript', 'booking fails without JavaScript'); await ctx4.close();
}
await browser.close(); server?.kill();

const date = new Date().toISOString().slice(0, 10), host = external ? new URL(external).hostname : 'template'; fs.mkdirSync('scan-report', { recursive: true });
const group = (a) => Object.entries(Object.groupBy(a, (x) => x.rule));
const md = [`# Accessibility scan: ${external ?? 'built site'}`, '', `Date: ${date}. Standard: WCAG 2.1 AA (plus 2.2 AA and best-practice rules). Tool: axe-core through Playwright, with keyboard and reflow checks.`, '', `Pages: ${pages.size}, each at desktop and phone size. **Problems found: ${problems.length}.**`, '', 'Automated checks find only part of the problems. This is not a statement of compliance.', '',
  ...group(problems).flatMap(([r, x]) => [`## ${r} (${x.length})`, ...x.map((i) => `- \`${i.page}\` ${i.view}: ${i.detail}`), '']), '## Needs a person to check', ...(review.length ? group(review).map(([r, x]) => `- ${r}: ${x.reduce((n, i) => n + i.nodes.length, 0)} elements`) : ['- none']), '', '## Pages', ...[...pages].map((u) => `- ${u}`)].join('\n');
fs.writeFileSync(`scan-report/${date}-${host}.md`, md); fs.writeFileSync(`scan-report/${date}-${host}.json`, JSON.stringify({ date, target: external ?? 'built site', pages: [...pages], problems, review }, null, 1));
for (const [r, x] of group(problems)) { console.log(`\n${r} (${x.length})`); x.slice(0, 8).forEach((i) => console.log(`  ${i.page} [${i.view}] ${i.detail}`)); }
console.log(`\n${pages.size} pages scanned at 2 sizes. Problems: ${problems.length}. Needs a person to check: ${review.reduce((n, i) => n + i.nodes.length, 0)} elements.\nReport: scan-report/${date}-${host}.md`);
process.exit(problems.length ? 1 : 0);
