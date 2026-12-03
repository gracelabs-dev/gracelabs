// Bakes a flyover page frame by frame into out/<NAME>.mp4 (master) and out/<NAME>-web.mp4.
// Usage: [PAGE=flyover2.html] [FPS=30] [W=1280] [H=720] [DSF=1.5] [NAME=..] [ONLY=t1,t2] [CRF=18] [WEBW=1280] [WEBCRF=29] node bake.mjs
import http from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const FPS = +(process.env.FPS || 30), W = +(process.env.W || 1920), H = +(process.env.H || 1080), DSF = +(process.env.DSF || 1);
const NAME = process.env.NAME || 'kili-flyover', PAGE = process.env.PAGE || 'flyover.html';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null;
const CHROME = process.env.CHROME || `${process.env.HOME}/.agent-browser/browsers/chrome-149.0.7827.22/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const root = new URL('.', import.meta.url).pathname, site = join(root, '../..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer(async (q, s) => {
  try { const u = decodeURIComponent(q.url.split('?')[0]); const p = u.startsWith('/_site/') ? join(site, u.slice(7)) : join(root, u); // /_site/ = repo root (fonts)
    const body = await readFile(p); s.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); s.end(body); }
  catch { s.writeHead(404); s.end(); }
}).listen(0);
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${H}`] });
const cleanup = async () => { await browser.close().catch(() => {}); server.close(); };
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, async () => { await cleanup(); process.exit(1); });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: DSF });
  page.on('console', m => m.type() === 'error' && console.error('page:', m.text()));
  page.on('requestfailed', r => r.failure()?.errorText !== 'net::ERR_ABORTED' && console.error('failed:', r.failure()?.errorText, r.url())); page.on('response', r => r.status() >= 400 && console.error(r.status(), r.url()));
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/${PAGE}`, { waitUntil: 'load' });
  await page.evaluate(() => window.ready);
  const dur = await page.evaluate(() => window.DURATION);
  const out = join(root, ONLY ? `out/stills-${NAME}` : `frames-${NAME}`);
  if (!ONLY) await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const times = ONLY || Array.from({ length: Math.round(dur * FPS) + 1 }, (_, i) => Math.min(dur, i / FPS));
  const t0 = Date.now(), log = [];
  for (const [n, t] of times.entries()) {
    const fr = await page.evaluate(t => window.setFrame(t), t); log.push(fr);
    if (fr?.tileErrors) throw new Error(`tile failed to load at t=${t}, frame would have a hole`); // v2 pages return per-frame camera/label diagnostics
    await page.screenshot({ path: join(out, ONLY ? `t${t}.jpg` : `f${String(n).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 95 });
    if (n % 60 === 0) console.log(`frame ${n}/${times.length} t=${t.toFixed(2)} ${((Date.now() - t0) / (n + 1) / 1000).toFixed(2)} s/frame`);
  }
  await mkdir(join(root, 'out'), { recursive: true });
  if (log[0]) await writeFile(join(root, `out/${NAME}${ONLY ? '-stills' : ''}.frames.json`), JSON.stringify({ W, H, FPS, frames: log }));
  if (!ONLY) {
    const enc = (file, crf, vf) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'f%04d.jpg'), ...(vf ? ['-vf', vf] : []), '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(root, file)], { stdio: 'inherit' });
      if (r.status) throw new Error('ffmpeg failed'); console.log(`wrote ${file}`); };
    enc(`out/${NAME}.mp4`, process.env.CRF || '18');
    if (process.env.WEBW) enc(`out/${NAME}-web.mp4`, process.env.WEBCRF || '29', `scale=${process.env.WEBW}:-2:flags=lanczos`);
  }
} finally { await cleanup(); }
