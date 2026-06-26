// Record the reel: puppeteer screencast of dist/index.html at 1080x1920 → webm.
// WebGL works headless via ANGLE-over-SwiftShader. Then transcode to mp4 (README).
import puppeteer from 'puppeteer';
import { pathToFileURL } from 'url';

const DIR = process.env.RHEO_DIR || process.cwd();
const url = pathToFileURL(DIR + '/dist/index.html').href;

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl',
         '--ignore-gpu-blocklist', '--no-sandbox', '--hide-scrollbars',
         '--window-size=720,1280'],
});
const page = await browser.newPage();
// capture at 720x1280 (9:16) — software WebGL renders this fast enough for a
// smooth frame rate; ffmpeg upscales to 1080x1920.
await page.setViewport({ width: 720, height: 1280, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

await page.goto(url, { waitUntil: 'load', timeout: 30000 });
await page.addStyleTag({ content: '#controls,#hint{display:none!important}' });
await page.evaluate(() => { window.__capture = true; });
await new Promise(r => setTimeout(r, 1800));    // env map + first frame settle

console.log('recording…');
const recorder = await page.screencast({ path: DIR + '/dist/reel.webm' });
const t0 = Date.now();
await Promise.race([
  page.evaluate(() => window.__playReel()),
  new Promise(r => setTimeout(r, 80000)),        // safety cap
]);
await recorder.stop();
console.log('captured', ((Date.now() - t0) / 1000).toFixed(1), 's');
console.log(errs.length ? errs.slice(0, 6).join('\n') : 'NO_CONSOLE_ERRORS');
await browser.close();
