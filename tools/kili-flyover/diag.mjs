// Logs label screen positions over consecutive frames to find jumps. Usage: [PAGE=flyover2.html] T0=.. T1=.. node diag.mjs
// (flyover2.html bakes also write out/<NAME>.frames.json for the whole timeline; check it with check.py)
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path'; import puppeteer from 'puppeteer-core';
const root = new URL('.', import.meta.url).pathname;
const server = http.createServer(async (q, s) => { try { const b = await readFile(join(root, decodeURIComponent(q.url.split('?')[0]))); s.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[extname(q.url)] || 'application/octet-stream' }); s.end(b); } catch { s.writeHead(404); s.end(); } }).listen(0);
const browser = await puppeteer.launch({ executablePath: `${process.env.HOME}/.agent-browser/browsers/chrome-149.0.7827.22/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`, headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, async () => { await browser.close().catch(() => {}); server.close(); process.exit(1); });
try {
  const page = await browser.newPage(); await page.setViewport({ width: +(process.env.W || 1920), height: +(process.env.H || 1080), deviceScaleFactor: +(process.env.DSF || 1) });
  await page.goto(`http://localhost:${server.address().port}/${process.env.PAGE || 'flyover.html'}`); await page.evaluate(() => window.ready);
  const t0 = +process.env.T0, t1 = +process.env.T1;
  for (let t = t0; t <= t1 + 1e-6; t += 1 / 30) {
    await page.evaluate(t => window.setFrame(t), t);
    const r = await page.evaluate(() => [...document.querySelectorAll('.camp')].map(c => { const i = c.firstChild, b = i.getBoundingClientRect(); return { n: c.querySelector('.nm').textContent, o: +getComputedStyle(i).opacity, mo: c.style.opacity, x: Math.round(b.x), y: Math.round(b.y), f: i.classList.contains('flip') }; }).filter(l => l.o > 0));
    console.log(t.toFixed(2), r.map(l => `${l.n}:${l.x},${l.y}${l.f ? 'F' : ''} o${l.o} mo${l.mo}`).join(' | '));
  }
} finally { await browser.close(); server.close(); }
