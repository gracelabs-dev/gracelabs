// Bakes flyover.html frame by frame into out/kili-flyover.mp4. Usage: [FPS=30] [W=1920] [H=1080] [ONLY=t1,t2] node bake.mjs
import http from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const FPS = +(process.env.FPS || 30), W = +(process.env.W || 1920), H = +(process.env.H || 1080), DSF = +(process.env.DSF || 1);
const NAME = process.env.NAME || 'kili-flyover';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null;
const CHROME = process.env.CHROME || `${process.env.HOME}/.agent-browser/browsers/chrome-149.0.7827.22/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const root = new URL('.', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer(async (q, s) => {
  try { const p = join(root, decodeURIComponent(q.url.split('?')[0])); const body = await readFile(p); s.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); s.end(body); }
  catch { s.writeHead(404); s.end(); }
}).listen(0);
const port = server.address().port;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${H}`] });
const cleanup = async () => { await browser.close().catch(() => {}); server.close(); };
process.on('SIGINT', async () => { await cleanup(); process.exit(1); });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: DSF });
  page.on('console', m => m.type() === 'error' && console.error('page:', m.text()));
  await page.goto(`http://localhost:${port}/flyover.html`, { waitUntil: 'load' });
  await page.evaluate(() => window.ready);
  const dur = await page.evaluate(() => window.DURATION);
  const out = join(root, ONLY ? 'out/stills' : `frames-${NAME}`);
  if (!ONLY) await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const times = ONLY || Array.from({ length: Math.round(dur * FPS) }, (_, i) => i / FPS);
  const t0 = Date.now();
  for (const [n, t] of times.entries()) {
    await page.evaluate(t => window.setFrame(t), t);
    await page.screenshot({ path: join(out, ONLY ? `t${t}.jpg` : `f${String(n).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
    if (n % 30 === 0) console.log(`frame ${n}/${times.length} t=${t.toFixed(2)} ${((Date.now() - t0) / (n + 1) / 1000).toFixed(2)} s/frame`);
  }
  if (!ONLY) {
    await mkdir(join(root, 'out'), { recursive: true });
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(out, 'f%04d.jpg'), '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(root, `out/${NAME}.mp4`)], { stdio: 'inherit' });
    if (r.status) throw new Error('ffmpeg failed');
    console.log(`wrote out/${NAME}.mp4`);
  }
} finally { await cleanup(); }
