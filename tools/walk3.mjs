// Walks the sentence drills, the sentence flashcards and the pinyin switch in a phone-sized Chromium, starting from a
// saved state as the earlier version wrote it. Serve app/ on port 8765 first. Usage: node tools/walk3.mjs <shots dir> [light|dark]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
const OUT = process.argv[2] || '/tmp'; const scheme = process.argv[3] || 'light';
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'], colorScheme: scheme, deviceScaleFactor: 2 });
await ctx.addInitScript(() => { globalThis.__coopFeedbackUrl = "http://127.0.0.1:9/feedback-stand-in"; }); await ctx.route('http://127.0.0.1:9/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' })); // the stand-in answers like a relay with no backup
const p = await ctx.newPage(); const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
// a saved state as the previous version wrote it: no cardSentences setting, cards at mixed stages
const units = ['u01-hello', 'u02-where-from', 'u03-family', 'u11-bubble-tea'];
const cards = {}; let k = 0; const now = Date.now();
for (const u of units) { const d = JSON.parse(fs.readFileSync(new URL('../app/content/units/' + u + '.json', import.meta.url), 'utf8')); for (const w of d.words) { k++; cards[w.id] = { reps: 1 + k % 4, interval: 1 + k % 5, ease: 2.5, due: now - 3600e3, lapses: k % 3, last: now - 86400e3, added: now - 5 * 86400e3 + k * 1000 }; } }
const saved = { version: 1, profile: { onboarded: true, name: 'Cooper', partner: 'Mei', relatives: ['mother'], targetDate: '2027-05-26', targetLevel: 'level2', minutes: 15, startDate: '2026-11-26' },
  settings: { newPerDay: 8, pinyin: 'always', rate: 1, strictness: 'standard', translateOut: 'tiles', azureKey: '', azureRegion: '', voice: 'zh-TW-HsiaoChenNeural', theme: 'auto' },
  cards, sentences: { 's-u01-001': { seen: 2, right: 1, last: now } }, units: Object.fromEntries(units.map(u => [u, { started: true }])), days: {}, tests: [] };
await p.addInitScript(s => { if (!localStorage['coopanese.v1']) localStorage['coopanese.v1'] = s; }, JSON.stringify(saved));
const shot = n => p.screenshot({ path: `${OUT}/${scheme}-${n}.png` });
const go = async h => { await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#' + h); await p.waitForTimeout(500); };
await go('/today'); await shot('today');
await go('/practice'); await shot('practice');
// flashcards: walk 24 cards, note the modes
await go('/cards'); const seen = {};
for (let i = 0; i < 24; i++) {
  await p.waitForTimeout(150);
  const label = (await p.locator('.label').first().innerText().catch(() => '')).trim(); seen[label] = (seen[label] || 0) + 1;
  if (!seen['shot:' + label]) { seen['shot:' + label] = 1; await shot('card-' + label.toLowerCase().replace(/[^a-z]+/g, '-').slice(0, 24)); }
  const q = await p.evaluate(() => window.__coopQ && { type: window.__coopQ.type, answer: window.__coopQ.answer });
  if (await p.locator('.choice:not([disabled])').count()) { const wrong = i % 5 === 4; await p.locator('.choice').nth(wrong ? (q.answer + 1) % 4 : q.answer).click(); await p.waitForTimeout(250); if (!seen.after) { seen.after = 1; await shot('card-after-' + q.type); } await p.getByRole('button', { name: 'Continue', exact: true }).click(); continue; }
  if (await p.locator('.tiles .tile').count()) {
    // tap tiles in the right order using the sentence text
    const target = await p.evaluate(() => window.__coopQ.item.hant.replace(/\{partner\}/g, 'Mei').replace(/\{learner\}/g, 'Cooper'));
    let rest = target.replace(/[，。？！、；：「」,.?!;:\s]/g, ''); let guard = 0;
    while (rest && guard++ < 40) { const tiles = p.locator('.tiles .tile'); const n = await tiles.count(); let hit = false;
      const texts = []; for (let j = 0; j < n; j++) texts.push((await tiles.nth(j).locator('.hz').allInnerTexts()).join('') || await tiles.nth(j).innerText());
      const idx = texts.map((t, j) => [t, j]).filter(([t]) => rest.startsWith(t)).sort((a, b) => b[0].length - a[0].length)[0];
      if (!idx) break; await tiles.nth(idx[1]).click(); rest = rest.slice(idx[0].length); }
    if (!seen.build) { seen.build = 1; await shot('card-build-filled'); }
    await p.getByRole('button', { name: 'Check' }).click(); await p.waitForTimeout(200);
    const verdict = await p.locator('.verdict').innerText(); seen['build:' + verdict] = (seen['build:' + verdict] || 0) + 1;
    await p.getByRole('button', { name: 'Continue', exact: true }).click(); continue; }
  const show = p.getByRole('button', { name: 'Show answer' }); if (await show.count()) { await show.click(); await p.waitForTimeout(150); }
  const good = p.locator('.grade.g-good'); if (await good.count()) { await good.click(); continue; }
  const got = p.getByRole('button', { name: 'Got it' }); if (await got.count()) { await got.click(); continue; }
  break;
}
console.log('card modes:', JSON.stringify(seen));
// pinyin switch on a word card
await go('/cards');
for (let i = 0; i < 30 && !(await p.locator('.flash .zh-hero').count()); i++) { const c = p.locator('.choice:not([disabled])'); if (await c.count()) { await c.first().click(); await p.getByRole('button', { name: 'Continue', exact: true }).click(); } else if (await p.locator('.tiles .tile').count()) { await p.locator('.tiles .tile').first().click(); await p.getByRole('button', { name: 'Check' }).click(); await p.getByRole('button', { name: 'Continue', exact: true }).click(); } else { const s = p.getByRole('button', { name: 'Show answer' }); if (await s.count()) await s.click(); await p.locator('.grade.g-good').click(); } await p.waitForTimeout(150); }
const pyVisible = async () => p.evaluate(() => { const e = document.querySelector('.flash .zh'); return e ? !e.classList.contains('zh-nopy') : null; });
console.log('hero pinyin before answer, switch on:', await pyVisible()); await shot('card-word-pinyin');
await p.locator('.py-toggle').click(); await p.waitForTimeout(150); console.log('after switch off:', await pyVisible(), 'setting', await p.evaluate(() => JSON.parse(localStorage['coopanese.v1'] || '{}').settings?.pinyin)); await shot('card-word-nopinyin');
await p.locator('.py-toggle').click(); await p.waitForTimeout(300);
// sentences
await go('/translate?n=10'); const types = [];
for (let i = 0; i < 10; i++) { await p.waitForTimeout(200); const q = await p.evaluate(() => window.__coopQ && { type: window.__coopQ.type, answer: window.__coopQ.answer }); if (!q) break; types.push(q.type);
  if (!seen['s:' + q.type]) { seen['s:' + q.type] = 1; await shot('sent-' + q.type); }
  if (await p.locator('.choice:not([disabled])').count()) { await p.locator('.choice').nth(q.answer).click(); await p.waitForTimeout(250); if (!seen['sa:' + q.type]) { seen['sa:' + q.type] = 1; await shot('sent-after-' + q.type); } await p.getByRole('button', { name: 'Continue', exact: true }).click(); continue; }
  if (await p.locator('.tiles .tile').count()) { await p.locator('.tiles .tile').first().click(); await p.getByRole('button', { name: 'Check' }).click(); await p.waitForTimeout(200); await p.getByRole('button', { name: 'Continue', exact: true }).click(); continue; }
  break; }
console.log('sentence drill types:', types.join(', ')); await p.waitForTimeout(300); await shot('sent-done');
await go('/settings'); await p.locator('text=Sentences in flashcards').scrollIntoViewIfNeeded(); await shot('settings');
await go('/unit/u11-bubble-tea'); await shot('unit');
await p.waitForTimeout(400);
const st = await p.evaluate(() => JSON.parse(localStorage['coopanese.v1']));
console.log('cards kept:', Object.keys(st.cards).length, '| settings:', JSON.stringify({ pinyin: st.settings.pinyin, cardSentences: st.settings.cardSentences }), '| sentences tracked:', Object.keys(st.sentences).length, '| old sentence record:', JSON.stringify(st.sentences['s-u01-001']));
console.log('ERRORS', JSON.stringify(errs));
await b.close();
