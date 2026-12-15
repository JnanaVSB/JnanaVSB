// Draws every profile card (light and dark) into profile/cards/ and writes README.md.
// Cards are plain SVG with CSS keyframe animation only, so GitHub can show them as images.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const exists = (p) => access(p).then(() => true, () => false);

// ---------- data ----------

const dataPath = join(here, 'data', 'github.json');
const real = (await exists(dataPath)) ? JSON.parse(await readFile(dataPath, 'utf8')) : null;
const data = real ?? sampleData();
const SAMPLE = !real;

function rng(seedText) {
  let a = [...seedText].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0), 1779033703);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleData() {
  const r = rng(config.username + 'sample');
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  const calendar = [];
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6;
    const x = r();
    const count = x < (weekend ? 0.55 : 0.3) ? 0 : Math.floor(r() * (weekend ? 4 : 9)) + 1;
    calendar.push({ date: d.toISOString().slice(0, 10), count });
  }
  for (let i = 0; i < 21; i++) calendar[calendar.length - 120 + i].count ||= 2; // a visible streak
  return {
    fetchedAt: today.toISOString(),
    stats: { commits: 640, prs: 24, issues: 11, stars: 18, repos: 9, followers: 12 },
    languages: { Python: 720000, MATLAB: 90000, HTML: 60000, CSS: 30000, Shell: 12000 },
    calendar,
    totalContributions: calendar.reduce((s, d) => s + d.count, 0),
  };
}

// ---------- helpers ----------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CHAR = 0.6; // JetBrains Mono advance width, in em
const textWidth = (s, size) => s.length * CHAR * size;
const fit = (s, maxW, size) => {
  const n = Math.floor(maxW / (CHAR * size));
  return s.length <= n ? s : s.slice(0, Math.max(1, n - 1)) + '…';
};
function wrap(s, maxW, size, maxLines) {
  const per = Math.floor(maxW / (CHAR * size));
  const lines = [];
  let line = '';
  for (const word of s.split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (next.length > per && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = fit(lines[maxLines - 1] + ' …', maxW, size);
  }
  return lines;
}
const fmt = (n) => (n >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1) + 'k' : n.toLocaleString('en-US'));
const r1 = (n) => Math.round(n * 10) / 10;

function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// n evenly spaced colours along the ramp shades[1..4]
function ramp(shades, n) {
  const stops = shades.slice(1);
  return Array.from({ length: n }, (_, i) => {
    const p = (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(p), stops.length - 2);
    return mix(stops[k], stops[k + 1], p - k);
  });
}

const themes = {};
for (const mode of ['light', 'dark']) {
  const c = config.colors[mode];
  themes[mode] = { mode, ...c, accent: mode === 'light' ? c.shades[3] : c.shades[4], face: ramp(c.shades, 7) };
}

// ---------- fonts ----------

const fontDir = dirname(require.resolve('@fontsource/jetbrains-mono/package.json'));
const fontFiles = {
  400: await readFile(join(fontDir, 'files', 'jetbrains-mono-latin-400-normal.woff')),
  700: await readFile(join(fontDir, 'files', 'jetbrains-mono-latin-700-normal.woff')),
};
const fontCache = new Map();
async function fontFace(chars, weight) {
  const text = [...new Set(chars)].sort().join('') || ' ';
  const key = weight + text;
  if (!fontCache.has(key)) {
    const buf = await subsetFont(fontFiles[weight], text, { targetFormat: 'woff2' });
    fontCache.set(key, `@font-face{font-family:JBM;font-weight:${weight};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`);
  }
  return fontCache.get(key);
}

// ---------- icons ----------

const iconBySlug = new Map(Object.values(simpleIcons).filter((o) => o && o.slug).map((o) => [o.slug, o]));
const LINE_ICONS = {
  email: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10.5V17M8 7.2v.1M12 17v-6.5M12 13.5c0-1.8 1-3 2.5-3s2.5 1 2.5 3V17"/>',
  code: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M10 9l-3 3 3 3M14 9l3 3-3 3"/>',
};
// An icon drawn in a 24x24 box at (x, y) with size s.
function icon(slug, x, y, s, color) {
  const k = s / 24;
  const si = slug && iconBySlug.get(slug);
  if (si) return `<path transform="translate(${r1(x)} ${r1(y)}) scale(${r1(k * 100) / 100})" fill="${color}" d="${si.path}"/>`;
  const body = LINE_ICONS[slug] ?? LINE_ICONS.code;
  return `<g transform="translate(${r1(x)} ${r1(y)}) scale(${r1(k * 100) / 100})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
}

// ---------- card builder ----------

const T = 12; // seconds per loop: build, hold, clear
const EASE = 'cubic-bezier(.2,.8,.2,1)';
const FRAMES = {
  pop: ['opacity:0;transform:scale(.2)', 'opacity:1;transform:none'],
  fade: ['opacity:0', 'opacity:1'],
  drop: ['opacity:0;transform:translateY(-70px)', 'opacity:1;transform:none'],
  flip: ['opacity:0;transform:scaleX(0)', 'opacity:1;transform:none'],
  slide: ['opacity:0;transform:translateX(-18px)', 'opacity:1;transform:none'],
  rise: ['opacity:0;transform:translateY(10px)', 'opacity:1;transform:none'],
};

class Card {
  constructor(theme, w, h, title) {
    Object.assign(this, { theme, w, h, title, chars: { 400: '', 700: '' }, css: [], groups: 0 });
  }
  text(x, y, s, { size = 16, weight = 400, fill = this.theme.text, anchor = 'start', cls = '' } = {}) {
    this.chars[weight] += s;
    const a = anchor === 'start' ? '' : ` text-anchor="${anchor}"`;
    const c = cls ? ` class="${cls}"` : '';
    const wgt = weight === 700 ? ' font-weight="700"' : '';
    return `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}"${wgt} fill="${fill}"${a}${c}>${esc(s)}</text>`;
  }
  // A staggered animation group. Returns cls(f) giving the class for an element whose
  // turn comes at fraction f (0..1) of the build window [from, to] seconds.
  stagger(kind, { from = 0.3, to = 3, steps = 20, dur = 0.45, clearAt = 10.4, clearSpread = 0.6, origin = 'center' } = {}) {
    const p = `g${this.groups++}`;
    const [A, B] = FRAMES[kind];
    const pct = (t) => r1(Math.min(100, (t / T) * 100));
    this.css.push(`.${p}{transform-box:fill-box;transform-origin:${origin}}`);
    for (let b = 0; b < steps; b++) {
      const f = steps === 1 ? 0 : b / (steps - 1);
      const t1 = from + (to - from) * f;
      const t3 = clearAt + clearSpread * f;
      this.css.push(
        `@keyframes ${p}k${b}{0%,${pct(t1)}%{${A}}${pct(t1 + dur)}%,${pct(t3)}%{${B}}${pct(t3 + 0.35)}%,100%{${A}}}` +
          `.${p}.${p}s${b}{animation:${p}k${b} ${T}s ${EASE} infinite both}`
      );
    }
    return (f) => `${p} ${p}s${Math.round(Math.max(0, Math.min(1, f)) * (steps - 1))}`;
  }
  sampleTag() {
    if (!SAMPLE) return '';
    const w = 128;
    return (
      `<rect x="${this.w - w - 20}" y="18" width="${w}" height="26" rx="13" fill="none" stroke="${this.theme.sub}" stroke-dasharray="3 3"/>` +
      this.text(this.w - 20 - w / 2, 36, 'Sample data', { size: 13, fill: this.theme.sub, anchor: 'middle' })
    );
  }
  async svg(body) {
    const faces = [];
    if (this.chars[400]) faces.push(await fontFace(this.chars[400], 400));
    if (this.chars[700]) faces.push(await fontFace(this.chars[700], 700));
    const t = this.theme;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.title)}">` +
      `<title>${esc(this.title)}</title>` +
      `<style>${faces.join('')}text{font-family:JBM,ui-monospace,SFMono-Regular,Menlo,monospace}` +
      `@media (prefers-reduced-motion:no-preference){${this.css.join('')}}</style>` +
      `<rect x="1" y="1" width="${this.w - 2}" height="${this.h - 2}" rx="14" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>` +
      body +
      `</svg>`
    );
  }
}

// ---------- 5x7 pixel font ----------

const GLYPHS = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00010 00100 01000 11111', 3: '11111 00010 00100 00010 00001 10001 01110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  '-': '00000 00000 00000 11111 00000 00000 00000', '.': '00000 00000 00000 00000 00000 00000 00100',
  ' ': '00000 00000 00000 00000 00000 00000 00000',
};

// ---------- avatar ----------

async function avatarLevels() {
  const file = join(here, config.header.avatar ?? 'avatar.jpg');
  const N = 40;
  let lum;
  if (await exists(file)) {
    let img = sharp(file).rotate();
    if (config.header.avatarCrop) img = img.extract(config.header.avatarCrop);
    const { data: px } = await img
      .resize(N, N, { fit: 'cover', position: config.header.avatarCrop ? 'centre' : sharp.strategy.attention })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    lum = [...px];
  } else {
    console.warn('render: no profile/' + (config.header.avatar ?? 'avatar.jpg') + ' found, drawing a placeholder silhouette.');
    lum = [];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const head = ((x - 20) / 8.5) ** 2 + ((y - 16) / 10.5) ** 2;
        const body = ((x - 20) / 17) ** 2 + ((y - 44) / 13) ** 2;
        const hair = head < 1 && y < 12 + Math.abs(x - 20) * 0.35;
        lum.push(hair ? 40 : head < 1 ? 150 - (x - 14) * 3 : body < 1 ? 90 : 245);
      }
  }
  // Background = as light as the median edge pixel.
  const edge = [];
  for (let i = 0; i < N; i++) edge.push(lum[i], lum[(N - 1) * N + i], lum[i * N], lum[i * N + N - 1]);
  edge.sort((a, b) => a - b);
  const bg = edge[Math.floor(edge.length / 2)];
  const isBg = lum.map((v) => bg > 150 && v >= bg - 22);
  // Rank-equalise the face into 7 levels of darkness (0 = lightest, 6 = darkest).
  const fg = lum.filter((_, i) => !isBg[i]).sort((a, b) => a - b);
  return lum.map((v, i) => {
    if (isBg[i]) return -1;
    let lo = 0, hi = fg.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (fg[m] < v) lo = m + 1; else hi = m; }
    const rank = lo / Math.max(1, fg.length - 1);
    return Math.min(6, Math.floor((1 - rank) * 7));
  });
}
const AVATAR = await avatarLevels();

// ---------- cards ----------

async function headerCard(theme) {
  const c = new Card(theme, 1280, 420, `${config.header.nameLines.join(' ')}: ${config.header.role}`);
  let b = '';
  // Face: 40x40 squares. Light mode: darker pixel = stronger shade; dark mode: lighter pixel = brighter shade.
  const N = 40, pitch = 9, cell = 7.6, ox = 50, oy = 30;
  const face = c.stagger('pop', { from: 0.2, to: 2.6, steps: 24 });
  b += `<g>`;
  AVATAR.forEach((lvl, i) => {
    const x = ox + (i % N) * pitch, y = oy + Math.floor(i / N) * pitch;
    if (lvl < 0) {
      b += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.6" fill="${theme.shades[0]}"/>`;
      return;
    }
    const shade = theme.mode === 'light' ? theme.face[lvl] : theme.face[6 - lvl];
    const d = Math.hypot((i % N) - 19.5, Math.floor(i / N) - 19.5) / 27.6;
    b += `<rect class="${face(d)}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.6" fill="${shade}"/>`;
  });
  b += `</g>`;

  // Name: a random contribution graph whose name squares light up left to right.
  const lines = config.header.nameLines.map((l) => l.toUpperCase());
  const longest = Math.max(...lines.map((l) => l.length));
  const cols = longest * 6 - 1 + 2;
  const rows = lines.length * 7 + (lines.length - 1) * 2 + 2;
  const areaX = 470, areaW = 770, areaY = 34, areaH = 270;
  const p = Math.floor(Math.min(areaW / cols, areaH / rows) * 10) / 10;
  const s = p * 0.8;
  const gx = areaX + (areaW - cols * p) / 2, gy = areaY + (areaH - rows * p) / 2;
  const lit = new Set();
  lines.forEach((line, li) => {
    const x0 = 1 + Math.floor(((longest - line.length) * 6) / 2);
    const y0 = 1 + li * 9;
    [...line].forEach((ch, ci) => {
      const g = (GLYPHS[ch] ?? GLYPHS[' ']).split(' ');
      g.forEach((row, ry) => [...row].forEach((bit, rx) => bit === '1' && lit.add(`${x0 + ci * 6 + rx},${y0 + ry}`)));
    });
  });
  const r = rng(config.username + 'header');
  const name = c.stagger('pop', { from: 1.2, to: 3.6, steps: 28, dur: 0.35 });
  let base = '', glow = '', clip = '';
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const v = r();
      const shade = theme.shades[v < 0.6 ? 0 : v < 0.93 ? 1 : 2];
      const X = r1(gx + x * p), Y = r1(gy + y * p);
      base += `<rect x="${X}" y="${Y}" width="${r1(s)}" height="${r1(s)}" rx="2" fill="${shade}"/>`;
      if (lit.has(`${x},${y}`)) {
        glow += `<rect class="${name(x / (cols - 1))}" x="${X}" y="${Y}" width="${r1(s)}" height="${r1(s)}" rx="2" fill="${theme.mode === 'light' ? theme.shades[3] : theme.shades[4]}"/>`;
        clip += `<rect x="${X}" y="${Y}" width="${r1(s)}" height="${r1(s)}" rx="2"/>`;
      }
    }
  b += base + glow;
  // Soft light sweeping across the name once it is built.
  c.css.push(
    `@keyframes sweep{0%,32%{transform:translateX(0);opacity:0}34%{opacity:1}46%{transform:translateX(${areaW + 300}px);opacity:1}47%,100%{opacity:0}}` +
      `.sweep{animation:sweep ${T}s ease-in-out infinite both}`
  );
  b +=
    `<defs><linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="nc">${clip}</clipPath></defs>` +
    `<g clip-path="url(#nc)"><rect class="sweep" x="${areaX - 240}" y="${areaY}" width="200" height="${areaH}" fill="url(#sw)" opacity="0"/></g>`;

  const info = c.stagger('rise', { from: 3.4, to: 3.8, steps: 2 });
  b += c.text(areaX + 20, 352, fit(config.header.role, areaW - 20, 24), { size: 24, weight: 700, cls: info(0) });
  b += c.text(areaX + 20, 386, fit(config.header.location, areaW - 20, 18), { size: 18, fill: theme.sub, cls: info(1) });
  return c.svg(b);
}

async function aboutCard(theme) {
  const items = config.about;
  const h = 110 + items.length * 52;
  const c = new Card(theme, 1280, h, 'About: ' + items.map((i) => i.message).join('. '));
  let b = c.text(40, 54, `$ git log --graph --format="%h %s %ar"`, { size: 18, fill: theme.sub });
  const y0 = 104, gap = 52, gxp = 56;
  const len = (items.length - 1) * gap;
  if (items.length > 1) {
    c.css.push(
      `@keyframes branch{0%,3%{stroke-dashoffset:${len}}${r1((3.2 / T) * 100)}%,${r1((10.4 / T) * 100)}%{stroke-dashoffset:0}${r1((11 / T) * 100)}%,100%{stroke-dashoffset:${len}}}` +
        `.branch{animation:branch ${T}s ease-in-out infinite both}`
    );
    b += `<line class="branch" x1="${gxp}" y1="${y0 - 6}" x2="${gxp}" y2="${y0 - 6 + len}" stroke="${theme.shades[3]}" stroke-width="3" stroke-dasharray="${len}" stroke-dashoffset="0"/>`;
  }
  const dot = c.stagger('pop', { from: 0.4, to: 3.2, steps: items.length });
  const line = c.stagger('slide', { from: 0.5, to: 3.3, steps: items.length });
  const size = 18, cw = size * CHAR;
  items.forEach((it, i) => {
    const y = y0 + i * gap, f = items.length === 1 ? 0 : i / (items.length - 1);
    const hash = createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    b += `<rect class="${dot(f)}" x="${gxp - 8}" y="${y - 14}" width="16" height="16" rx="3" fill="${i === 0 ? theme.accent : theme.shades[2]}" stroke="${theme.card}" stroke-width="3"/>`;
    let x = 90;
    let row = c.text(x, y, hash, { size, fill: theme.shades[3] });
    x += 7 * cw + cw;
    if (i === 0) {
      row += c.text(x, y, '(HEAD -> main)', { size, weight: 700, fill: theme.accent });
      x += 14 * cw + cw;
    }
    const dateW = textWidth(it.date, size);
    row += c.text(x, y, fit(it.message, 1240 - dateW - 24 - x, size), { size });
    row += c.text(1240, y, it.date, { size, fill: theme.sub, anchor: 'end' });
    b += `<g class="${line(f)}">${row}</g>`;
  });
  return c.svg(b);
}

async function stackCard(theme) {
  const items = config.stack.slice(0, 16);
  const per = 8, tile = 130, gap = 22;
  const rows = Math.ceil(items.length / per);
  const c = new Card(theme, 1280, 92 + rows * (tile + gap), 'Stack: ' + items.map((s) => s.name).join(', '));
  let b = c.text(40, 54, 'Stack', { size: 26, weight: 700 });
  const ox = (1280 - (per * tile + (per - 1) * gap)) / 2;
  const flip = c.stagger('flip', { from: 0.3, to: 3.2, steps: items.length, dur: 0.5 });
  items.forEach((it, i) => {
    const x = ox + (i % per) * (tile + gap), y = 80 + Math.floor(i / per) * (tile + gap);
    b +=
      `<g class="${flip(i / Math.max(1, items.length - 1))}">` +
      `<rect x="${x}" y="${y}" width="${tile}" height="${tile}" rx="14" fill="${theme.shades[0]}" stroke="${theme.border}" stroke-width="1.5"/>` +
      icon(it.icon, x + tile / 2 - 26, y + 22, 52, theme.accent) +
      c.text(x + tile / 2, y + tile - 20, fit(it.name, tile - 12, 15), { size: 15, anchor: 'middle' }) +
      `</g>`;
  });
  return c.svg(b);
}

async function statsCard(theme) {
  const s = data.stats;
  const items = [
    ['Commits', s.commits], ['PRs', s.prs], ['Issues', s.issues], ['Stars', s.stars], ['Repos', s.repos],
  ];
  const c = new Card(theme, 630, 380, 'Stats: ' + items.map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', '));
  let b = c.text(36, 52, 'Stats', { size: 26, weight: 700 }) + c.text(36, 78, 'commits: last 12 months', { size: 14, fill: theme.sub }) + c.sampleTag();
  const maxV = Math.max(1, ...items.map(([, v]) => v));
  const MAXB = 10, bh = 16, bg = 4, bw = 56, base = 322;
  const colW = (630 - 60) / items.length;
  const drop = c.stagger('drop', { from: 0.3, to: 3.0, steps: 30, dur: 0.5, origin: 'bottom' });
  const label = c.stagger('fade', { from: 1.6, to: 3.4, steps: items.length });
  items.forEach(([k, v], ti) => {
    const cx = 30 + colW * ti + colW / 2;
    const n = v <= 0 ? 0 : Math.max(1, Math.round((MAXB * Math.log10(v + 1)) / Math.log10(maxV + 1)));
    for (let j = 0; j < MAXB; j++) {
      const y = base - (j + 1) * bh - j * bg;
      const filled = j < n;
      const shade = filled ? theme.shades[Math.min(4, 2 + Math.floor((j / MAXB) * 3))] : theme.shades[0];
      const cls = filled ? ` class="${drop((ti * MAXB + j) / (items.length * MAXB - 1))}"` : '';
      b += `<rect${cls} x="${r1(cx - bw / 2)}" y="${y}" width="${bw}" height="${bh}" rx="3" fill="${shade}"/>`;
    }
    const topY = base - Math.max(n, 0) * (bh + bg) - 10;
    b += c.text(cx, Math.min(topY, base - 10), fmt(v), { size: 20, weight: 700, anchor: 'middle', cls: label(ti / (items.length - 1)) });
    b += c.text(cx, base + 30, k, { size: 15, fill: theme.sub, anchor: 'middle' });
  });
  return c.svg(b);
}

function languageShares() {
  const entries = Object.entries(data.languages).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (!total) return [];
  let top = entries.slice(0, 5);
  const rest = entries.slice(5).reduce((s, [, v]) => s + v, 0);
  if (rest) top = [...entries.slice(0, 4), ['Other', rest + entries[4][1]]];
  const raw = top.map(([k, v]) => [k, (v / total) * 100]);
  const out = raw.map(([k, v]) => [k, Math.floor(v), v - Math.floor(v)]);
  let left = 100 - out.reduce((s, [, v]) => s + v, 0);
  [...out].sort((a, b) => b[2] - a[2]).forEach((o) => { if (left > 0) { o[1]++; left--; } });
  return out.filter(([, v]) => v > 0).map(([k, v]) => [k, v]);
}

async function languagesCard(theme) {
  const shares = languageShares();
  const c = new Card(theme, 630, 380, 'Languages: ' + (shares.map(([k, v]) => `${k} ${v}%`).join(', ') || 'no data'));
  let b = c.text(36, 52, 'Languages', { size: 26, weight: 700 }) + c.text(36, 78, 'by code size, public repos', { size: 14, fill: theme.sub }) + c.sampleTag();
  const colors = [theme.shades[4], theme.shades[3], theme.shades[2], theme.shades[1], theme.border];
  if (theme.mode === 'dark') colors.splice(0, 2, theme.shades[4], theme.shades[3]);
  const slot = [];
  shares.forEach(([, v], li) => { for (let i = 0; i < v; i++) slot.push(li); });
  const ox = 36, oy = 96, p = 25, sz = 21;
  const pop = c.stagger('pop', { from: 0.3, to: 3.4, steps: 25, dur: 0.35 });
  for (let i = 0; i < 100; i++) {
    const x = ox + (i % 10) * p, y = oy + Math.floor(i / 10) * p;
    b += `<rect x="${x}" y="${y}" width="${sz}" height="${sz}" rx="3" fill="${theme.shades[0]}"/>`;
    if (slot[i] !== undefined) b += `<rect class="${pop(i / 99)}" x="${x}" y="${y}" width="${sz}" height="${sz}" rx="3" fill="${colors[slot[i]]}"/>`;
  }
  const leg = c.stagger('slide', { from: 1.2, to: 3.4, steps: Math.max(1, shares.length) });
  if (!shares.length) b += c.text(340, 220, 'No language data yet', { size: 15, fill: theme.sub });
  shares.forEach(([k, v], li) => {
    const y = 120 + li * 44;
    b +=
      `<g class="${leg(li / Math.max(1, shares.length - 1))}">` +
      `<rect x="330" y="${y - 15}" width="18" height="18" rx="3" fill="${colors[li]}"/>` +
      c.text(360, y, fit(k, 170, 17), { size: 17 }) +
      c.text(594, y, `${v}%`, { size: 17, weight: 700, anchor: 'end' }) +
      `</g>`;
  });
  return c.svg(b);
}

function streaks() {
  const days = data.calendar;
  let best = { len: 0, start: -1, end: -1 }, run = 0;
  days.forEach((d, i) => {
    run = d.count > 0 ? run + 1 : 0;
    if (run > best.len) best = { len: run, start: i - run + 1, end: i };
  });
  let end = days.length - 1;
  if (days[end]?.count === 0) end--;
  let cur = 0;
  while (end - cur >= 0 && days[end - cur].count > 0) cur++;
  return { best, current: { len: cur, start: end - cur + 1, end } };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
const range = (s) => {
  if (!s.len) return 'no streak yet';
  const a = data.calendar[s.start].date, b = data.calendar[s.end].date;
  return a.slice(0, 4) === b.slice(0, 4) ? `${shortDate(a).slice(0, -6)} – ${shortDate(b)}` : `${shortDate(a)} – ${shortDate(b)}`;
};

async function streakCard(theme) {
  const days = data.calendar;
  const { best, current } = streaks();
  const c = new Card(theme, 1280, 300, `Contributions: ${data.totalContributions} in the past year, longest streak ${best.len} days, current streak ${current.len} days`);
  let b = c.text(40, 52, 'Contributions', { size: 26, weight: 700 }) + c.sampleTag();
  const counts = days.map((d) => d.count).filter((n) => n > 0).sort((a, b) => a - b);
  const q = (f) => counts[Math.floor(f * (counts.length - 1))] ?? 1;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  const level = (n) => (n === 0 ? 0 : n <= cuts[0] ? 1 : n <= cuts[1] ? 2 : n <= cuts[2] ? 3 : 4);
  const firstDow = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const ox = 40, oy = 104, p = 15, s = 12;
  const weeks = Math.ceil((days.length + firstDow) / 7);
  const pop = c.stagger('pop', { from: 0.2, to: 1.8, steps: 20, dur: 0.3 });
  const lit = c.stagger('pop', { from: 2.2, to: 2.2 + Math.min(4, best.len * 0.12), steps: Math.max(1, Math.min(40, best.len)), dur: 0.3, clearAt: 10.6 });
  let cells = '', glow = '', months = '';
  let lastMonth = -1;
  days.forEach((d, i) => {
    const k = i + firstDow, w = Math.floor(k / 7), dow = k % 7;
    const x = ox + w * p, y = oy + dow * p;
    const lvl = level(d.count);
    const m = Number(d.date.slice(5, 7)) - 1;
    if (m !== lastMonth && dow === 0 && w < weeks - 2) { months += c.text(x, oy - 10, MONTHS[m], { size: 13, fill: theme.sub }); lastMonth = m; }
    cells += `<rect${lvl ? ` class="${pop(w / (weeks - 1))}"` : ''} x="${x}" y="${y}" width="${s}" height="${s}" rx="2.5" fill="${theme.shades[lvl]}"/>`;
    if (i >= best.start && i <= best.end && best.len)
      glow += `<rect class="${lit((i - best.start) / Math.max(1, best.len - 1))}" x="${x + 0.75}" y="${y + 0.75}" width="${s - 1.5}" height="${s - 1.5}" rx="2" fill="${theme.accent}" stroke="${theme.text}" stroke-width="1.5"/>`;
  });
  b += months + cells + glow;
  b += c.text(ox, oy + 7 * p + 26, "Outlined squares: longest streak", { size: 13, fill: theme.sub });
  const px = 880;
  const rows = [
    ['Total contributions', fmt(data.totalContributions), 'past year'],
    ['Current streak', `${current.len} day${current.len === 1 ? '' : 's'}`, range(current)],
    ['Longest streak', `${best.len} day${best.len === 1 ? '' : 's'}`, range(best)],
  ];
  const info = c.stagger('slide', { from: 0.6, to: 2.0, steps: 3 });
  rows.forEach(([k, v, d], i) => {
    const y = 78 + i * 72;
    b += `<g class="${info(i / 2)}">` + c.text(px, y, k, { size: 14, fill: theme.sub }) + c.text(px, y + 34, v, { size: 30, weight: 700, fill: i === 2 ? theme.accent : theme.text }) + c.text(1240, y + 34, fit(d, 1240 - px - textWidth(v, 30) - 20, 14), { size: 14, fill: theme.sub, anchor: 'end' }) + `</g>`;
  });
  return c.svg(b);
}

async function projectsHeading(theme) {
  const c = new Card(theme, 1280, 100, 'Projects');
  let b = c.text(40, 62, 'Projects', { size: 26, weight: 700 }) + c.text(200, 62, `${config.projects.length} repos, click a card to open it`, { size: 16, fill: theme.sub });
  const pop = c.stagger('pop', { from: 0.3, to: 2.4, steps: 16 });
  for (let i = 0; i < 24; i++) {
    const x = 1240 - 24 * 22 + i * 22 + 4;
    const sh = theme.shades[1 + Math.floor(((i * 7) % 11) / 3)];
    b += `<rect class="${pop(i / 23)}" x="${x}" y="42" width="16" height="16" rx="3" fill="${sh}"/>`;
  }
  return c.svg(b);
}

async function projectCard(theme, pr) {
  const c = new Card(theme, 630, 210, `${pr.name}: ${pr.description}`);
  const fade = c.stagger('slide', { from: 0.3, to: 1.4, steps: 4 });
  let b = c.text(32, 52, fit(pr.name, 470, 24), { size: 24, weight: 700, cls: fade(0) });
  b += `<g class="${fade(1 / 3)}">` + wrap(pr.description, 566, 16, 3).map((l, i) => c.text(32, 88 + i * 24, l, { size: 16, fill: theme.sub })).join('') + `</g>`;
  let x = 32;
  let foot = `<circle cx="${x + 7}" cy="178" r="7" fill="${theme.shades[3]}"/>` + c.text(x + 22, 183, pr.language, { size: 15 });
  x += 22 + textWidth(pr.language, 15) + 20;
  for (const t of pr.tags ?? []) {
    const w = textWidth(t, 13) + 20;
    if (x + w > 600) break;
    foot += `<rect x="${x}" y="164" width="${w}" height="26" rx="13" fill="${theme.shades[0]}" stroke="${theme.border}"/>` + c.text(x + w / 2, 182, t, { size: 13, fill: theme.sub, anchor: 'middle' });
    x += w + 8;
  }
  b += `<g class="${fade(1)}">${foot}</g>`;
  const pop = c.stagger('pop', { from: 0.6, to: 2.0, steps: 6 });
  for (let i = 0; i < 6; i++) b += `<rect class="${pop(i / 5)}" x="${598 - (i % 3) * 16 - 12}" y="${24 + Math.floor(i / 3) * 16}" width="12" height="12" rx="2.5" fill="${theme.shades[i % 3 === 0 ? 4 : i % 3 === 1 ? 3 : 2]}"/>`;
  return c.svg(b);
}

async function linkCard(theme, ln) {
  const c = new Card(theme, 300, 90, ln.label);
  const pop = c.stagger('pop', { from: 0.4, to: 1.0, steps: 2 });
  const w = 34 + 14 + textWidth(ln.label, 20);
  const x = (300 - w) / 2;
  const b = `<g class="${pop(0)}">${icon(ln.icon, x, 28, 34, theme.accent)}</g>` + c.text(x + 48, 52, ln.label, { size: 20, weight: 700, cls: pop(1) });
  return c.svg(b);
}

async function footerCard(theme) {
  const c = new Card(theme, 1280, 180, 'git push origin main: Everything up-to-date');
  let b = c.text(40, 56, '$', { size: 20, weight: 700, fill: theme.accent }) + c.text(64, 56, 'git push origin main', { size: 20 });
  const n = 48, p = 24, s = 18, ox = 40, y = 82;
  const fill = c.stagger('pop', { from: 0.6, to: 3.6, steps: 24, dur: 0.25 });
  for (let i = 0; i < n; i++) {
    b += `<rect x="${ox + i * p}" y="${y}" width="${s}" height="${s}" rx="3" fill="${theme.shades[0]}"/>`;
    b += `<rect class="${fill(i / (n - 1))}" x="${ox + i * p}" y="${y}" width="${s}" height="${s}" rx="3" fill="${theme.shades[i === n - 1 ? 4 : 3]}"/>`;
  }
  const done = c.stagger('rise', { from: 3.9, to: 3.9, steps: 1 });
  b += c.text(40, 148, 'Everything up-to-date', { size: 20, weight: 700, fill: theme.accent, cls: done(0) });
  return c.svg(b);
}

// ---------- write ----------

const outDir = join(here, 'cards');
await mkdir(outDir, { recursive: true });
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const links = config.links.filter((l) => l.url);
const jobs = [
  ['header', headerCard], ['about', aboutCard], ['stack', stackCard], ['stats', statsCard],
  ['languages', languagesCard], ['streak', streakCard], ['projects', projectsHeading], ['footer', footerCard],
  ...config.projects.map((pr) => [`project-${slug(pr.name)}`, (t) => projectCard(t, pr)]),
  ...links.map((ln) => [`link-${slug(ln.label)}`, (t) => linkCard(t, ln)]),
];
for (const [name, fn] of jobs)
  for (const mode of ['light', 'dark']) await writeFile(join(outDir, `${name}-${mode}.svg`), await fn(themes[mode]));

const pic = (name, alt, width, href) => {
  const p =
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">` +
    `<img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
  return href ? `<a href="${esc(href)}">${p}</a>` : p;
};
const { best } = streaks();
const u = `https://github.com/${config.username}`;
const row = (html) => `<p align="center">\n${html}\n</p>\n`;
const readme = [
  `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->`,
  row(pic('header', `${config.header.nameLines.join(' ')}: ${config.header.role}, ${config.header.location}`, '100%')),
  row(pic('about', 'About: ' + config.about.map((a) => a.message).join('. '), '100%')),
  row(pic('stack', 'Stack: ' + config.stack.map((s) => s.name).join(', '), '100%')),
  row(pic('stats', `Stats: ${data.stats.commits} commits in the past year, ${data.stats.prs} pull requests, ${data.stats.issues} issues, ${data.stats.stars} stars, ${data.stats.repos} repos`, '49%') +
    ' ' + pic('languages', 'Languages: ' + languageShares().map(([k, v]) => `${k} ${v}%`).join(', '), '49%')),
  row(pic('streak', `${data.totalContributions} contributions in the past year, longest streak ${best.len} days`, '100%')),
  row(pic('projects', 'Projects', '100%')),
  row(config.projects.map((pr) => pic(`project-${slug(pr.name)}`, `${pr.name}: ${pr.description}`, '49%', pr.url)).join(' ')),
  row(links.map((ln) => pic(`link-${slug(ln.label)}`, ln.label, '23%', ln.url)).join(' ')),
  row(pic('footer', 'git push origin main: Everything up-to-date', '100%')),
].join('\n');
await writeFile(join(root, 'README.md'), readme);
console.log(`render: wrote ${jobs.length * 2} cards${SAMPLE ? ' (sample data)' : ''} and README.md`);
