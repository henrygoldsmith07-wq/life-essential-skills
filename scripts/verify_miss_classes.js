// Miss-class guard: the recurring defect classes we have already shipped once.
// Run in CI so the same miss is caught by a script, not a re-review.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
let fail = 0;
const ok = (name, cond, extra) => {
  if (!cond) fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};

const hex = (c) => {
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const lum = (rgb) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// Pull the custom properties out of one CSS block.
const varsOf = (block) => {
  const out = {};
  for (const m of block.matchAll(/--([a-z0-9-]+)\s*:\s*([^;}]+)/gi)) out[m[1]] = m[2].trim();
  return out;
};
const rootBlock = (src, dark) => {
  if (!dark) return (src.match(/:root\s*\{([^}]*)\}/) || [])[1] || '';
  const media = src.split('@media (prefers-color-scheme: dark)')[1] || '';
  return (media.match(/:root\s*\{([^}]*)\}/) || [])[1] || '';
};

const pairs = [
  ['ink', 'paper', 4.5], ['muted', 'paper', 4.5], ['green', 'paper', 4.5],
  ['ink', 'white', 4.5], ['muted', 'white', 4.5], ['green', 'white', 4.5]
];
const checkSheet = (label, file, extraPairs) => {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const light = varsOf(rootBlock(src, false));
  const dark = varsOf(rootBlock(src, true));
  ok(label + ' declares a dark variable set', Object.keys(dark).length > 0, Object.keys(dark).length + ' vars');
  const missing = Object.keys(light).filter((k) => !(k in dark) && light[k] !== dark[k]);
  ok(label + ' re-tints every light token for dark', missing.length === 0, missing.join(','));
  for (const [mode, set] of [['light', light], ['dark', dark]]) {
    for (const [fgName, bgName, min] of pairs.concat(extraPairs || [])) {
      if (!set[fgName] || !set[bgName]) continue;
      const fg = hex(set[fgName]), bg = hex(set[bgName]);
      if (!fg || !bg) continue;
      const r = ratio(fg, bg);
      ok(label + ' ' + mode + ' ' + fgName + ' on ' + bgName + ' meets AA', r >= min, r.toFixed(2));
    }
  }
  return { light, dark };
};

// Learner dashboard: --ink/--paper/--green/--white tokens plus button text on green.
const learner = checkSheet('learner', 'learner/style.css', []);
for (const [mode, set] of [['light', learner.light], ['dark', learner.dark]]) {
  const btnText = hex(mode === 'dark' ? '#06231c' : '#ffffff');
  const r = btnText && hex(set.green) ? ratio(btnText, hex(set.green)) : 0;
  ok('learner ' + mode + ' button text on green meets AA', r >= 4.5, r.toFixed(2));
}
// Discover and the landing page keep their own palettes; audit the same way.
checkSheet('discover', 'research/research.css', [['accent-fg', 'accent', 4.5], ['fg', 'card', 4.5], ['accent', 'bg', 4.5]]);

// Landing page: inline dark block must declare a tinted page, lighter note card
// and AA text, instead of borrowing the browser default black.
const landing = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const darkBlock = landing.split('@media (prefers-color-scheme: dark)')[1] || '';
const pageBg = (darkBlock.match(/body\s*\{[^}]*background\s*:\s*(#[0-9a-f]{3,6})/i) || [])[1];
const noteBg = (darkBlock.match(/\.note\s*\{[^}]*background\s*:\s*(#[0-9a-f]{3,6})/i) || [])[1];
const accent = (darkBlock.match(/.brand-mark[^{]*{[^}]*backgrounds*:s*(#[0-9a-f]{3,6})/i) || [])[1];
ok('landing dark theme tints its own page background', !!pageBg, pageBg || 'none');
ok('landing dark note card is lighter than the page', !!noteBg && !!pageBg && lum(hex(noteBg)) > lum(hex(pageBg)), (pageBg || '') + ' -> ' + (noteBg || ''));
ok('landing dark text meets AA on the tinted page', !!pageBg && ratio([255, 255, 255], hex(pageBg)) >= 4.5, pageBg ? ratio([255, 255, 255], hex(pageBg)).toFixed(2) : '');
if (accent && pageBg) ok('landing dark accent meets AA on the page', ratio(hex(accent), hex(pageBg)) >= 4.5, ratio(hex(accent), hex(pageBg)).toFixed(2));

// Every stacked layer of a dark theme must actually be declarable: each CSS file
// that styles app surfaces carries its own prefers-color-scheme block.
for (const file of ['learner/style.css', 'learner/product.css', 'research/research.css']) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  ok(file + ' has a dark-mode block', src.includes('prefers-color-scheme: dark'));
}

// Screens that render but are never mounted: every container the app writes
// into must exist in the static HTML, or be created by a view template.
{
  const app = fs.readFileSync(path.join(ROOT, 'learner/app.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'learner/index.html'), 'utf8');
  const viewSrc = fs.readdirSync(path.join(ROOT, 'learner')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(ROOT, 'learner', f), 'utf8')).join('\n');
  const ids = new Set([...html.matchAll(/id="([a-z0-9-]+)"/g)].map((m) => m[1]));
  const targets = new Set([...app.matchAll(/\$\('([a-z0-9-]+)'\)\.(innerHTML|replaceChildren|textContent)/g)].map((m) => m[1]));
  const missing = [...targets].filter((t) => !ids.has(t) && !viewSrc.includes('id="' + t + '"'));
  ok('every view mount target exists in the DOM', missing.length === 0, missing.join(','));
}

console.log(fail ? (fail + ' FAILURE(S)') : 'ALL MISS-CLASS CHECKS PASS');
process.exit(fail ? 1 : 0);
