// Writes preview.html: the README shown in light and dark side by side, at GitHub's README width.
// Run: node profile/preview.mjs, then open preview.html (or serve the repo folder and open it).
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readme = await readFile(join(root, 'README.md'), 'utf8');
const panel = (mode) =>
  readme
    .replace(/<source[^>]*>/g, '')
    .replace(/-light\.svg/g, `-${mode}.svg`)
    .replace(/<!--.*?-->/g, '');

await writeFile(
  join(root, 'preview.html'),
  `<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>
body{margin:0;display:flex;flex-wrap:wrap;gap:24px;padding:24px;background:#888;font-family:system-ui}
.p{width:830px;padding:24px;border-radius:8px}
.light{background:#fff;color:#1f2328}.dark{background:#0d1117;color:#e6edf3}
.p p{margin:0;line-height:0}.p img{margin:4px 0;vertical-align:top}
h2{margin:0 0 12px;font-size:14px;font-weight:600;opacity:.7}
</style>
<div class="p light"><h2>Light</h2>${panel('light')}</div>
<div class="p dark"><h2>Dark</h2>${panel('dark')}</div>`
);
console.log('preview: wrote preview.html');
