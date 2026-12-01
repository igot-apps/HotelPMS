// Scripted, human-like screen recording of the real Hideout24 app.
// Usage: node marketing/screen-demo/record.mjs [baseUrl]   (default http://localhost:5173)
// Output: marketing/screen-demo/out/demo-sample.mp4 (1920x1080, 30 fps, H.264)
import {chromium} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const BASE = process.argv[2] || 'http://localhost:5173';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, 'out');
const FRAMES = path.join(OUT, 'frames');
fs.rmSync(FRAMES, {recursive: true, force: true});
fs.mkdirSync(FRAMES, {recursive: true});

const W = 1280, H = 720, DPR = Number(process.env.DPR || 1.5); // -> 1920x1080 frames
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);

// Visible cursor + click ripple drawn in the page (automation doesn't move the OS cursor).
const CURSOR = `
(() => {
  const init = () => {
    if (document.getElementById('__demo_cursor')) return;
    const c = document.createElement('div');
    c.id = '__demo_cursor';
    c.innerHTML = '<svg width="28" height="34" viewBox="0 0 28 34"><path d="M2 2 L2 28 L9 21 L14 32 L19 30 L14 19 L24 19 Z" fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, {position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.35))'});
    document.documentElement.appendChild(c);
    const p = JSON.parse(sessionStorage.getItem('__demo_pos') || '[900,420]');
    c.style.transform = 'translate(' + p[0] + 'px,' + p[1] + 'px)';
    addEventListener('mousemove', (e) => {
      c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
      sessionStorage.setItem('__demo_pos', JSON.stringify([e.clientX, e.clientY]));
    }, true);
    addEventListener('mousedown', (e) => {
      const r = document.createElement('div');
      Object.assign(r.style, {position: 'fixed', left: e.clientX - 18 + 'px', top: e.clientY - 18 + 'px', width: '36px', height: '36px', borderRadius: '50%',
        border: '3px solid #10b981', zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .45s ease-out, opacity .45s ease-out'});
      document.documentElement.appendChild(r);
      requestAnimationFrame(() => { r.style.transform = 'scale(2.2)'; r.style.opacity = '0'; });
      setTimeout(() => r.remove(), 500);
    }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();`;

const browser = await chromium.launch({channel: 'msedge', headless: true});
const page = await browser.newPage({viewport: {width: W, height: H}, deviceScaleFactor: DPR});
await page.addInitScript(CURSOR);

// Capture frames via the DevTools screencast, keeping real timestamps.
const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({data, metadata, sessionId}) => {
  frames.push({data, t: metadata.timestamp});
  try { await cdp.send('Page.screencastFrameAck', {sessionId}); } catch {}
});

let pos = {x: 900, y: 420};
// Curved, eased mouse movement.
async function moveTo(x, y, ms) {
  const from = {...pos};
  const d = Math.hypot(x - from.x, y - from.y);
  ms = ms ?? Math.min(1100, 350 + d * 0.9);
  const bend = rand(-0.18, 0.18) * d;
  const cx = (from.x + x) / 2 + bend * ((y - from.y) / (d || 1)), cy = (from.y + y) / 2 - bend * ((x - from.x) / (d || 1));
  const steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const t0 = i / steps, t = t0 < 0.5 ? 4 * t0 ** 3 : 1 - (-2 * t0 + 2) ** 3 / 2;
    const px = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * cx + t * t * x;
    const py = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * cy + t * t * y;
    await page.mouse.move(px, py);
    await sleep(ms / steps);
  }
  pos = {x, y};
}
async function hover(locator) {
  const b = await locator.boundingBox();
  await moveTo(b.x + b.width * rand(0.4, 0.6), b.y + b.height * rand(0.4, 0.6));
}
async function click(locator) {
  await hover(locator);
  await sleep(rand(180, 300));
  await page.mouse.down(); await sleep(90); await page.mouse.up();
}
async function type(text) {
  for (const ch of text) { await page.keyboard.type(ch); await sleep(rand(55, 140)); }
}
// Eased smooth scroll by `dy` pixels over `ms`.
async function scrollBy(dy, ms = 1400) {
  await page.evaluate(([dy, ms]) => new Promise((done) => {
    const y0 = scrollY, t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / ms), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      scrollTo(0, y0 + dy * e);
      p < 1 ? requestAnimationFrame(step) : done();
    };
    requestAnimationFrame(step);
  }), [dy, ms]);
}

// ---------- The demo ----------
await page.goto(`${BASE}/for-hotels`, {waitUntil: 'networkidle'});
await sleep(500);
await cdp.send('Page.startScreencast', {format: 'jpeg', quality: Number(process.env.Q || 92), maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1});
await page.mouse.move(pos.x, pos.y);
await sleep(1200);

await hover(page.locator('h1').first());
await sleep(900);
const register = page.getByRole('link', {name: /register your hotel/i}).first();
await hover(register);
await sleep(1200);
await moveTo(1000, 360);
await sleep(400);

for (let i = 0; i < 4; i++) {
  await scrollBy(560, 1500);
  await moveTo(pos.x + rand(-160, 160), Math.min(H - 80, Math.max(120, pos.y + rand(-90, 90))));
  await sleep(900);
}
await scrollBy(-(await page.evaluate(() => scrollY)), 2200);
await sleep(700);

await click(register);
await page.waitForURL('**/register-your-hotel');
await page.waitForLoadState('networkidle');
await sleep(1000);

await click(page.getByPlaceholder('e.g. Sunset Beach Resort'));
await sleep(250);
await type('Sunset Beach Resort');
await sleep(800);
await click(page.locator('input[name="email"]'));
await sleep(250);
await type('hello@sunsetbeach.test');
await sleep(800);
await click(page.locator('input[name="phone"]'));
await sleep(250);
await type('054 000 0000');
await sleep(1800);

await cdp.send('Page.stopScreencast');
await browser.close();

// ---------- Encode: real frame timings -> constant 30 fps MP4 ----------
const list = [];
frames.forEach((f, i) => {
  const file = path.join(FRAMES, `${String(i).padStart(5, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
  const dur = i < frames.length - 1 ? frames[i + 1].t - f.t : 1.5;
  list.push(`file '${file.replace(/\\/g, '/')}'`, `duration ${Math.max(0.001, dur).toFixed(4)}`);
});
list.push(list[list.length - 2]);
const listFile = path.join(OUT, 'frames.txt');
fs.writeFileSync(listFile, 'ffconcat version 1.0\n' + list.join('\n'));
const mp4 = path.join(OUT, 'demo-sample.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile,
  '-vf', 'scale=1920:1080:flags=lanczos,fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-movflags', '+faststart', mp4]);
fs.rmSync(FRAMES, {recursive: true, force: true});
console.log(`frames: ${frames.length}, duration: ${(frames.at(-1).t - frames[0].t).toFixed(1)}s -> ${mp4}`);
