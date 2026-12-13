// Share image, taken from the live hero. Run with the site running: node art/og.mjs http://localhost:4321
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(process.argv[2] ?? 'http://localhost:4321');
await p.addStyleTag({ content: 'header,.status,main>section:not(.hero),footer,.foot,.day,.read{display:none!important}.hero{width:1200px!important;height:630px;padding:0 0 0 64px!important;gap:40px!important;align-items:center}.panel{height:630px;align-content:center;border-radius:0!important}h1{font-size:76px!important}.lead{font-size:24px!important}' });
await p.waitForTimeout(400); await p.screenshot({ path: 'public/og.png' }); await b.close();
