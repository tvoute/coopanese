// Judge screenshots: the same fixed set of screens, light and dark, from a learner three weeks in, plus the first screen of
// a fresh install. Serve app/ first. Usage: PORT=8765 node tools/shots.mjs <out dir>
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
const OUT = process.argv[2] || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:' + (process.env.PORT || 8765) + '/';
const dk = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export function seed() {
  const now = Date.now(); const day = 86400e3; const cards = {}; let k = 0;
  const done = ['u01-hello', 'u02-where-from', 'u03-family', 'u04-numbers', 'u05-say-again', 'u06-eat-drink', 'u07-paying'];
  const started = ['u08-time', 'u11-bubble-tea'];
  for (const u of [...done, ...started]) {
    const d = JSON.parse(fs.readFileSync(new URL('../app/content/units/' + u + '.json', import.meta.url), 'utf8'));
    for (const w of d.words) { k++; const old = done.indexOf(u) > -1 && done.indexOf(u) < 5;
      cards[w.id] = { reps: old ? 5 + k % 3 : 1 + k % 3, interval: old ? (k % 4 ? 24 + k % 9 : 6) : 1 + k % 4, ease: 2.3 + (k % 5) / 10, due: now + (k % 3 === 0 ? -3600e3 : (1 + k % 6) * day), lapses: k % 4 === 0 ? 1 : 0, last: now - (1 + k % 3) * day, added: now - 20 * day + k * 1000 }; }
  }
  const days = {}; for (let i = 1; i <= 21; i++) { if (i === 9 || i === 15) continue; const d = new Date(now - i * day); days[dk(d)] = { sec: 600 + ((i * 37) % 9) * 120, reviews: 30 + (i * 13) % 40, right: 24 + (i * 11) % 30, spoken: 4 + i % 7, steps: { cards: true, speak: true, unit: i % 2 === 0 } }; }
  days[dk(new Date(now))] = { sec: 420, reviews: 26, right: 21, spoken: 5, steps: { cards: true } };
  const start = new Date(now - 21 * day), target = new Date(now + 160 * day);
  return { version: 1,
    profile: { onboarded: true, name: 'Cooper', partner: 'Mei', relatives: ['mother', 'father', 'older_sister'], targetDate: dk(target), targetLevel: 'level2', minutes: 15, startDate: dk(start), home_country: 'us', job: '', startLevel: 'novice1', skillProfile: { tones: 0.67, listening: 0.8, reading: 0.4, vocabulary: 0.5, grammar: 0.3 }, boost: [] },
    settings: { newPerDay: 8, pinyin: 'always', rate: 1, strictness: 'standard', translateOut: 'tiles', cardSentences: 'some', azureKey: '', azureRegion: '', voice: 'zh-TW-HsiaoChenNeural', theme: 'auto' },
    cards, sentences: { 's-u01-001': { seen: 4, right: 3, last: now - day } },
    units: Object.fromEntries([...done.map(u => [u, { started: true, done: true }]), ...started.map(u => [u, { started: true }])]),
    days, skills: { listening: [41, 48], reading: [30, 44], speaking: [22, 31], tones: [19, 30], vocabulary: [52, 60], grammar: [17, 26] },
    tones: { 1: [18, 20], 2: [13, 20], 3: [9, 19], 4: [17, 21] },
    tests: [{ date: dk(start), kind: 'placement', level: 'novice1', skills: { tones: 0.67, listening: 0.8, reading: 0.4, vocabulary: 0.5, grammar: 0.3 } },
      { date: dk(new Date(now - 12 * day)), kind: 'unit', unit: 'u03-family', score: 88 }, { date: dk(new Date(now - 4 * day)), kind: 'unit', unit: 'u06-eat-drink', score: 92 }] };
}
const ROUTES = [['today', '/today'], ['learn', '/learn'], ['unit', '/unit/u08-time'], ['cards', '/cards'], ['sentences', '/translate?n=4'], ['speak', '/speak?n=2'], ['tones', '/tones'], ['practice', '/practice'], ['progress', '/progress'], ['tests', '/test'], ['settings', '/settings'], ['family', '/family']];
if (import.meta.url === 'file://' + process.argv[1]) {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); const errs = [];
  for (const scheme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'], colorScheme: scheme, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => { globalThis.__coopFeedbackUrl = "http://127.0.0.1:9/feedback-stand-in"; }); await ctx.route('http://127.0.0.1:9/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' })); // the stand-in answers like a relay with no backup
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errs.push(scheme + ' ' + m.text()); }); p.on('pageerror', e => errs.push(scheme + ' PAGEERROR ' + e.message));
    if (scheme === 'light') { const c0 = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, isMobile: true, hasTouch: true }); await c0.addInitScript(() => { globalThis.__coopFeedbackUrl = "http://127.0.0.1:9/feedback-stand-in"; }); await c0.route('http://127.0.0.1:9/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' })); // the stand-in answers like a relay with no backup const p0 = await c0.newPage(); await p0.goto(BASE); await p0.waitForTimeout(900); await p0.screenshot({ path: `${OUT}/light-00-welcome.png` }); await c0.close(); }
    await p.addInitScript(s => { if (!localStorage['coopanese.v1']) localStorage['coopanese.v1'] = s; }, JSON.stringify(seed()));
    let n = 0;
    for (const [name, hash] of ROUTES) {
      await p.goto(BASE + '#' + hash); await p.waitForTimeout(900);
      await p.screenshot({ path: `${OUT}/${scheme}-${String(++n).padStart(2, '0')}-${name}.png` });
      if (['today', 'progress', 'learn'].includes(name)) { await p.evaluate(() => window.scrollTo(0, 700)); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/${scheme}-${String(n).padStart(2, '0')}-${name}-scrolled.png` }); }
    }
    await ctx.close();
  }
  console.log('ERRORS', JSON.stringify(errs, null, 1)); await b.close();
}
