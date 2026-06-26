// Bundle src/main.js + inline Three.js and the AcadXL logo into ONE offline HTML.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';

mkdirSync('dist', { recursive: true });

const res = await build({
  entryPoints: ['src/main.js'],
  bundle: true, minify: true, format: 'iife', target: ['es2019'],
  write: false, logLevel: 'info',
});
const js = res.outputFiles[0].text;

// inline the AcadXL logo (base64) — same source the reels use
const logoCandidates = [
  './acadxl-logo-full.png',                          // full lock-up (white wordmark + triangles + tagline)
  './acadxl-triangles-mark.png',                     // tight-cropped 3-triangle mark
  '../project turning point/acadxl_mark.png',
];
let logoData = '';
for (const p of logoCandidates) {
  if (existsSync(p)) { logoData = 'data:image/png;base64,' + readFileSync(p).toString('base64'); break; }
}
if (!logoData) console.warn('[build] logo not found — branding image will be blank');

let html = readFileSync('src/index.html', 'utf8');   // template lives in src/ (keeps the placeholder)
html = html.replace('/*__BUNDLE__*/', () => '\n' + js + '\n');
const boot = `\n<script>(function(){var d=${JSON.stringify(logoData)};` +
  `['brandImg','wmImg','outroImg'].forEach(function(id){var e=document.getElementById(id);if(e)e.src=d;});` +
  `})();</script>\n`;
html = html.replace('</body>', boot + '</body>');

// write the self-contained build to dist/ AND to the project root, so double-clicking
// the folder's index.html just works (no /dist/ needed).
writeFileSync('dist/index.html', html);
writeFileSync('index.html', html);
console.log('[build] wrote index.html + dist/index.html  (' + (html.length / 1024).toFixed(0) + ' KB, self-contained, offline)');
