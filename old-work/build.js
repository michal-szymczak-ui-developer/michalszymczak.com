#!/usr/bin/env node
// Builds the "Some old work examples (2001-2018)" page from the images in assets/images/old-work/<category>/
//   npm run old-work   -> old-work/index.html (Masonry gallery at the real size of the images, a Primary badge with the type of work on each)
// The page is yours: if old-work/index.html exists, its images and their order are kept exactly (delete an <li> to hide a work, move it to reorder).
// A work you comment out in the HTML (<!-- <li ...>...</li> -->) stays hidden: the build keeps it as a comment at the end of the list.
// Files in the folders that are not on the page are only listed; run  npm run old-work -- --add-new  to append them at the end.
// index.html only links to the gallery (button next to the Experience heading).
// Width and height of every image are read from the files, so the lazy-loaded images do not shift the layout.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const imgDir = path.join(root, 'assets', 'images', 'old-work');
const URL_BASE = '/assets/images/old-work';

// category folder -> label on the filter and in alt texts; the files must be jpg / gif (swf cannot be played in a browser)
const CATEGORIES = [
  { id: 'web', label: 'Web', alt: 'website' },
  { id: 'dtp', label: 'DTP', alt: 'print design' },
  { id: 'flash', label: 'Flash', alt: 'Flash project' },
  { id: 'id', label: 'Identity', alt: 'visual identity' },
];

function size(file) {
  const b = fs.readFileSync(file);
  if (b.slice(0, 3).toString() === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  if (b.slice(1, 4).toString() === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  throw new Error('Unknown image format: ' + file);
}
const pretty = (f) => {
  const s = f.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const byCat = {};
const items = [];
for (const c of CATEGORIES) {
  const dir = path.join(imgDir, c.id);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(jpe?g|gif|png|webp)$/i.test(f)).sort() : [];
  byCat[c.id] = files.map((f) => {
    const [w, h] = size(path.join(dir, f));
    return { cat: c, file: f, src: `${URL_BASE}/${c.id}/${f}`, w, h, name: pretty(f) };
  });
  items.push(...byCat[c.id]);
}

// order: the one already in old-work/index.html (you can move the <li> items by hand); new files go to the end in alphabetical order
const pagePath = path.join(__dirname, 'index.html');
const oldPage = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : '';
const LI = /<li class="ow-item"[^>]*>(?:<button[^>]*>)?<img src="([^"]+)"/g;
const hidden = [...oldPage.matchAll(/<!--([\s\S]*?)-->/g)].flatMap((m) => [...m[1].matchAll(LI)].map((x) => x[1]));
const known = [...oldPage.replace(/<!--[\s\S]*?-->/g, '').matchAll(LI)].map((m) => m[1]);
const bySrc = new Map(items.map((it) => [it.src, it]));
const order = known.filter((s) => bySrc.has(s)).map((s) => bySrc.get(s));
const seen = new Set(order.map((it) => it.src));
const notOnPage = items.filter((it) => !seen.has(it.src) && !hidden.includes(it.src));
if (!known.length || process.argv.includes('--add-new')) order.push(...notOnPage);
else if (notOnPage.length) console.log(`${notOnPage.length} files are not on the page (left out on purpose?). Add them with: npm run old-work -- --add-new`);
const total = order.length;

const counts = CATEGORIES.map((c) => ({ ...c, n: byCat[c.id].length })).filter((c) => c.n);

// ---- the gallery page ----
const hiddenLi = hidden.filter((s) => bySrc.has(s)).map((s) => bySrc.get(s));
const liHtml = (it) => `<li class="ow-item" data-cat="${it.cat.id}"><img src="${it.src}" alt="${esc(it.name)}, old ${esc(it.cat.alt)}" width="${it.w}" height="${it.h}" loading="lazy" decoding="async" /><span class="ow-badge">${esc(it.cat.label)}</span></li>`;
const li = order.map((it) => '        ' + liHtml(it)).join('\n');

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Some old work examples (2001–2018) — Michal Szymczak</title>
    <meta name="description" content="Websites, print design, Flash projects and visual identity from 2001 to 2018." />
    <link rel="stylesheet" href="/style.css" />
    <script src="/theme.js"></script>
    <script src="/accent.js"></script>
  </head>
  <body>
    <main class="article-page ow-page">
      <a class="back" href="/">&larr; Back</a>
      <h1 class="article-title">Some old work examples (2001–2018)</h1>
      <p class="ow-lead">Websites, print design, Flash projects and visual identity. ${total} examples from my years at bestnet.pl and as a freelancer.</p>

      <ul class="ow-grid" id="ow-grid">
${li}${hiddenLi.length ? '\n' + hiddenLi.map((it) => `        <!-- ${liHtml(it)} -->`).join('\n') : ''}
      </ul>
    </main>

    <script src="/old-work/gallery.js"></script>
  </body>
</html>
`;
fs.writeFileSync(path.join(__dirname, 'index.html'), page);

console.log(`old-work/index.html written: ${total} images (${counts.map((c) => c.label + ' ' + c.n).join(', ')})`);
