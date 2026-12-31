#!/usr/bin/env node
// Builds the CV as a PDF from cv/cv.json (JSON Resume format).
//   npm run cv            -> cv/cv.html (the page) and assets/Michal-Szymczak-CV.pdf (what the "CV" link on the site opens)
// The PDF is printed by headless Edge / Chrome, so nothing needs to be installed. Set CHROME_PATH to use another browser.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const root = path.resolve(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'cv.json'), 'utf8'));
const htmlPath = path.join(__dirname, 'cv.html');
const pdfPath = path.join(root, 'assets', 'Michal-Szymczak-CV.pdf');

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const font = (file) => pathToFileURL(path.join(root, 'assets', 'fonts', file)).href;
const period = (w) => `${esc(w.startDate)} – ${esc(w.endDate || 'now')}`;
const host = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const b = data.basics;
const linkedin = (b.profiles || []).find((p) => /linkedin/i.test(p.network));

const jobs = (data.work || []).map((w) => `
  <article class="job">
    <div class="when">${period(w)}</div>
    <div class="what">
      <h3>${esc(w.position)}</h3>
      <p class="where">${esc(w.name)}${w.client ? ` <span>·</span> ${esc(w.client)}` : ''}</p>
      ${w.summary ? `<p>${esc(w.summary)}</p>` : ''}
      ${w.highlights && w.highlights.length ? `<ul>${w.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
    </div>
  </article>`).join('');

const projects = (data.projects || []).map((p) => `
  <li><strong>${esc(p.name)}</strong>${p.url ? ` <span class="url">${esc(host(p.url))}</span>` : ''}<br>${esc(p.description)}</li>`).join('');

const articles = (data.publications || []).map((p) => `
  <li><strong>${esc(p.name)}</strong>${p.url ? ` <span class="url">${esc(host(p.url))}</span>` : ''}</li>`).join('');

const skills = (data.skills || []).map((s) => `
  <div class="skill"><h4>${esc(s.name)}</h4><p>${(s.keywords || []).map(esc).join(', ')}</p></div>`).join('');

const languages = (data.languages || []).map((l) => `<li>${esc(l.language)} <span>${esc(l.fluency)}</span></li>`).join('');
const interests = (data.interests || []).map((i) => `<li>${esc(i.name)}${i.keywords && i.keywords.length ? ` <span>${i.keywords.map(esc).join(', ')}</span>` : ''}</li>`).join('');
const outsideWork = data.meta && data.meta.outsideWork;
const education = (data.education || []).map((e) => `<li>${esc(e.studyType || '')} ${esc(e.area || '')}<br><span>${esc(e.institution || '')}, ${esc(e.endDate || '')}</span></li>`).join('');

const html = `<!doctype html>
<html lang="${esc(data.meta && data.meta.language || 'en')}">
<head>
<meta charset="utf-8">
<title>${esc(b.name)} — CV</title>
<style>
@font-face { font-family: "OpenMono"; font-weight: 300; src: url("${font('openmono-Light.woff2')}") format("woff2"); }
@font-face { font-family: "OpenMono"; font-weight: 400; src: url("${font('openmono-Regular.woff2')}") format("woff2"); }
@font-face { font-family: "OpenMono"; font-weight: 500; src: url("${font('openmono-Medium.woff2')}") format("woff2"); }
@font-face { font-family: "OpenMono"; font-weight: 700; src: url("${font('openmono-Bold.woff2')}") format("woff2"); }
@page { size: A4; margin: 15mm 14mm 14mm; }
:root { --ink: #1b1b1d; --muted: #6a6a70; --line: #deded9; --accent: hsl(48 80% 50%); }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; color: var(--ink); font: 300 8.4pt/1.5 "OpenMono", monospace; }
strong { font-weight: 500; }
h1, h2, h3, h4, p, ul, ol { margin: 0; }
ul { padding: 0; list-style: none; }

header { display: grid; grid-template-columns: 1fr auto; align-items: end; gap: 10mm; padding-bottom: 5mm; border-bottom: 1px solid var(--ink); }
h1 { font-size: 21pt; font-weight: 300; letter-spacing: -0.02em; line-height: 1.1; }
.role { margin-top: 1.5mm; font-size: 11pt; color: var(--muted); display: flex; align-items: center; gap: 2.5mm; }
.role::before { content: ""; width: 3.4mm; height: 3.4mm; border-radius: 50%; background: var(--accent); flex: none; }
.contact { font-size: 7.8pt; line-height: 1.65; text-align: right; }
.contact span { color: var(--muted); }

.page { margin-top: 6mm; }
h2 { margin: 0 0 3mm; font-size: 7.4pt; font-weight: 500; letter-spacing: 0.14em; text-transform: uppercase; color: var(--muted); }
section + section { margin-top: 6.5mm; }

.skills { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm 8mm; }
.skill h4 { font-size: 8.4pt; font-weight: 500; }
.skill p, .more p, .more li { font-size: 7.8pt; color: var(--ink); }
.more { display: grid; grid-template-columns: repeat(auto-fit, minmax(60mm, 1fr)); gap: 10mm; margin-top: 6.5mm; break-inside: avoid; }
.more section + section { margin-top: 0; }
.more li + li { margin-top: 1mm; }
.more li span, .url { color: var(--muted); }

.about { font-size: 9.2pt; line-height: 1.55; }
.job { display: grid; grid-template-columns: 24mm 1fr; gap: 4mm; break-inside: avoid; }
.job + .job { margin-top: 4.6mm; }
.when { padding-top: 0.6mm; font-size: 7.6pt; color: var(--muted); white-space: nowrap; }
.what h3 { font-size: 9.4pt; font-weight: 500; line-height: 1.3; }
.where { font-size: 7.8pt; color: var(--muted); margin-bottom: 1.4mm; }
.where span { color: var(--accent); }
.what p { font-size: 8.2pt; }
.what ul { margin-top: 1.2mm; }
.what li { position: relative; padding-left: 3.6mm; font-size: 8.2pt; }
.what li::before { content: ""; position: absolute; left: 0.4mm; top: 1.9mm; width: 1.2mm; height: 1.2mm; border-radius: 50%; background: var(--accent); }
.list li { padding-left: 0; }
.list li + li { margin-top: 2.2mm; }
.list li { font-size: 8.2pt; }
</style>
</head>
<body>
<header>
  <div>
    <h1>${esc(b.name)}</h1>
    <p class="role">${esc(b.label)}</p>
  </div>
  <div class="contact">
    ${b.email ? `<div>${esc(b.email)}</div>` : ''}
    ${b.phone ? `<div>${esc(b.phone)}</div>` : ''}
    ${b.url ? `<div>${esc(host(b.url))}</div>` : ''}
    ${linkedin ? `<div><span>in/</span>${esc(decodeURIComponent(host(linkedin.url).replace(/^linkedin\.com\/in\//, '')))}</div>` : ''}
    ${b.location && (b.location.city || b.location.countryCode) ? `<div><span>${esc([b.location.city, b.location.countryCode].filter(Boolean).join(', '))}</span></div>` : ''}
  </div>
</header>

<div class="page">
  <section><h2>About</h2><p class="about">${esc(b.summary)}</p></section>
  <section><h2>Skills</h2><div class="skills">${skills}</div></section>
  <section><h2>Experience</h2>${jobs}</section>
  <div class="more">
    ${projects ? `<section><h2>Projects</h2><ul class="list">${projects}</ul></section>` : ''}
    ${articles ? `<section><h2>Articles</h2><ul class="list">${articles}</ul></section>` : ''}
  </div>
  <div class="more">
    ${languages ? `<section><h2>Languages</h2><ul>${languages}</ul></section>` : ''}
    ${education ? `<section><h2>Education</h2><ul>${education}</ul></section>` : ''}
    ${interests ? `<section><h2>Outside work</h2>${outsideWork ? `<p>${esc(outsideWork)}</p>` : `<ul>${interests}</ul>`}</section>` : ''}
  </div>
</div>
</body>
</html>
`;

fs.writeFileSync(htmlPath, html);

// The "Outside work" text must be identical (1:1) in the CV and in the About me modal on the site.
if (outsideWork) {
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const modal = (page.match(/<dialog[^>]*id="about"[\s\S]*?<\/dialog>/) || [''])[0].replace(/<[^>]+>/g, ' ').replace(/&rsquo;/g, '\u2019').replace(/\s+/g, ' ');
  if (!modal.includes(outsideWork)) console.warn('WARNING: the "Outside work" text in cv/cv.json differs from the About me modal in index.html - keep them 1:1.');
}

const candidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean);
const browser = candidates.find((p) => fs.existsSync(p));
if (!browser) { console.error('No Edge / Chrome found. Set CHROME_PATH.'); process.exit(1); }

fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
execFileSync(browser, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--no-pdf-header-footer',
  '--virtual-time-budget=5000', `--user-data-dir=${path.join(require('os').tmpdir(), 'cv-build-profile')}`,
  `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href,
], { stdio: 'ignore' });
console.log(`cv/cv.html and ${path.relative(root, pdfPath)} written (${(fs.statSync(pdfPath).size / 1024).toFixed(0)} KB)`);
