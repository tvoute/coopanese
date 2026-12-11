// Pulls lessons and design from the shared project folder into app/ and writes the offline file list.
// Usage: node tools/sync.mjs [/mnt/project-files/coopanese/]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SRC = process.argv[2] || '/mnt/project-files/coopanese/';
const APP = path.resolve(import.meta.dirname, '../app');
const cp = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
const walk = dir => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]) : [];

// lessons
const cdir = path.join(SRC, 'content/');
if (fs.existsSync(path.join(cdir, 'index.json'))) {
  fs.rmSync(path.join(APP, 'content'), { recursive: true, force: true });
  for (const f of walk(cdir)) if (f.endsWith('.json')) cp(f, path.join(APP, 'content', path.relative(cdir, f)));
  console.log('lessons copied');
}
// app icons
const ddir = path.join(SRC, 'design/');
if (fs.existsSync(path.join(ddir, 'tokens.css'))) {
  // The look now lives in app/css/tokens.css and app/css/app.css (Tone Line); only the icon files still come from the shared folder.
  for (const n of ['icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) { const f = path.join(ddir, 'assets', n); if (fs.existsSync(f)) cp(f, path.join(APP, 'icons', n)); }
  console.log('icons copied');
}
// offline file list + version for the service worker
const files = walk(APP).map(f => path.relative(APP, f).split(path.sep).join('/')).filter(f => !f.startsWith('.') && f !== 'sw.js' && f !== 'precache.json').sort();
const hash = crypto.createHash('sha1'); for (const f of files) hash.update(f).update(fs.readFileSync(path.join(APP, f)));
const version = hash.digest('hex').slice(0, 10);
fs.writeFileSync(path.join(APP, 'precache.json'), JSON.stringify({ version, files }));
fs.writeFileSync(path.join(APP, 'sw.js'), fs.readFileSync(path.join(import.meta.dirname, 'sw.template.js'), 'utf8').replace('__VERSION__', version));
console.log('version', version, files.length, 'files');
