import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2];
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'], colorScheme: process.argv[3] || 'light' });
await ctx.addInitScript(() => { globalThis.__coopFeedbackUrl = "http://127.0.0.1:9/feedback-stand-in"; }); await ctx.route('http://127.0.0.1:9/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' })); // the stand-in answers like a relay with no backup
const p = await ctx.newPage();
const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
let n = 0; const shot = async name => { await p.waitForTimeout(350); await p.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png` }); };
const click = async (text, opt = {}) => { await p.getByRole('button', { name: text, exact: opt.exact ?? false }).first().click(); await p.waitForTimeout(250); };
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/'); await p.waitForSelector('.onb'); await shot('welcome');
await click('Get started'); await p.fill('input[placeholder="Cooper"]', 'Cooper'); await p.fill('input[placeholder^="Her name"]', 'Mei'); await shot('names');
await click('Continue'); for (const r of ['Her mother', 'Her father', 'Older sister', "Grandmother (mum's side)"]) await p.getByRole('button', { name: r, exact: false }).first().click().catch(e => errs.push('rel ' + r)); await shot('family');
await click('Continue'); await shot('about'); await p.locator('.chip').first().click();
await click('Continue'); await click('6 months'); await shot('goal');
await click('Continue'); await click('15', { exact: true }); await shot('minutes');
await click('Continue'); await shot('start');
await click('Take the skill test'); await shot('placement-intro'); await click('Begin');
// answer placement: first option always, up to 60 questions
for (let i = 0; i < 70; i++) {
  if (await p.getByRole('button', { name: 'See my plan' }).count()) break;
  if (i < 6) await shot('pl-q' + i);
  const cont = p.getByRole('button', { name: 'Continue', exact: true });
  if (await cont.count()) { await cont.first().click(); await p.waitForTimeout(120); continue; }
  const choice = p.locator('.choice:not([disabled])');
  if (await choice.count()) { await choice.nth(i % 2 ? 0 : (await choice.count()) - 1).click(); await p.waitForTimeout(150); if (i < 4) await shot('pl-a' + i); continue; }
  const idk = p.getByRole('button', { name: "I don't know" });
  if (await idk.count()) { await idk.first().click(); await p.waitForTimeout(150); continue; }
  const show = p.getByRole('button', { name: 'Show the answer' }); if (await show.count()) { await show.click(); await shot('pl-self'); await click('Not yet'); continue; }
  await p.waitForTimeout(300);
}
await shot('placement-result'); await click('See my plan'); await shot('today');
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/learn'); await shot('learn');
await p.locator('.unit-row').first().click(); await shot('unit');
for (const t of ['Sentences', 'Dialogue', 'Notes']) { await p.locator('.tabs button', { hasText: t }).click(); await shot('unit-' + t); }
await click('Start this unit'); await shot('card-intro');
for (let i = 0; i < 4; i++) await click('Got it');
await shot('card-intro2');
// record on a card
await p.locator('.rec').click(); await p.waitForTimeout(1800); await p.locator('.rec').click(); await p.waitForTimeout(1200); await shot('card-recorded');
for (let i = 0; i < 40; i++) { const g = p.getByRole('button', { name: 'Got it' }); if (await g.count()) await g.click(); else break; await p.waitForTimeout(60); }
await shot('cards-done');
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/speak?n=2'); await p.waitForTimeout(500); await shot('speak');
await p.locator('.rec').click(); await p.waitForTimeout(2500); await p.locator('.rec').click(); await p.waitForTimeout(1500); await shot('speak-result');
await p.evaluate(() => window.scrollTo(0, 9999)); await shot('speak-result-b');
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/translate?n=4'); await p.waitForTimeout(500);
for (let i = 0; i < 4; i++) {
  await shot('tr-q' + i);
  const choice = p.locator('.choice:not([disabled])'); const tile = p.locator('.tiles .tile');
  if (await choice.count()) { await choice.first().click(); }
  else if (await tile.count()) { while (await tile.count()) await tile.first().click(); await shot('tr-built' + i); await click('Check'); }
  else { const s = p.getByRole('button', { name: 'Show the answer' }); if (await s.count()) { await s.click(); await click('Yes'); continue; } const idk = p.getByRole('button', { name: "I don't know" }); if (await idk.count()) { await idk.click(); continue; } }
  await shot('tr-a' + i); await click('Continue', { exact: true });
}
await shot('translate-done');
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/tones'); await p.waitForTimeout(500); await shot('tones');
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/cards'); await p.waitForTimeout(500); await shot('cards-review');
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/check/u01-hello'); await p.waitForTimeout(500);
for (let i = 0; i < 10; i++) { const choice = p.locator('.choice:not([disabled])'); if (!(await choice.count())) break; if (i < 3) await shot('check-q' + i); await choice.first().click(); await p.waitForTimeout(100); await click('Continue', { exact: true }); }
await shot('check-done');
for (const r of ['today', 'practice', 'progress', 'test', 'settings', 'family', 'leveltest/novice1']) { await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/' + r); await p.waitForTimeout(400); await shot(r.replace('/', '-')); if (r === 'progress' || r === 'settings') { await p.evaluate(() => window.scrollTo(0, 900)); await shot(r + '-b'); } }
console.log('ERRORS', JSON.stringify(errs, null, 1));
console.log(await p.evaluate(() => JSON.stringify({ p: JSON.parse(localStorage['coopanese.v1']).profile, units: JSON.parse(localStorage['coopanese.v1']).units, tests: JSON.parse(localStorage['coopanese.v1']).tests, cards: Object.keys(JSON.parse(localStorage['coopanese.v1']).cards).length })));
await b.close();
