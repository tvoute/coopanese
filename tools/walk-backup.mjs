// Walks the automatic backup in a phone-sized Chromium, against the real relay script run by tools/relay-sim.mjs:
// a learner with progress turns it on, changes are saved by themselves, a new phone restores with the code, a phone
// that already has progress is combined, and nothing is ever lost on the way. Serve app/ on port 8765 first.
// Usage: node tools/walk-backup.mjs <shots dir> [light|dark]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import { makeRelay } from './relay-sim.mjs';
import { seed } from './shots.mjs';
const OUT = process.argv[2] || '/tmp'; const scheme = process.argv[3] || 'light'; fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:' + (process.env.PORT || 8765) + '/'; const RELAY = 'https://relay.test/exec';
let fails = 0; const check = (name, ok, extra = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++; };
const b = await chromium.launch();
const KEY = 'sk-not-a-real-key-0123456789';
const learner = () => { const s = seed(); s.settings.azureKey = KEY; s.settings.azureRegion = 'eastus'; return s; };
// what must survive, whatever happens: every word, sentence, unit, day and test
const body = s => JSON.stringify([s.cards, s.sentences, s.units, s.tests, s.profile, Object.keys(s.days).sort()]);

// One "phone": its own storage, talking to the given relay.
async function phone(relay, saved, { clock = false, query = '' } = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; const net = { down: false, ops: [], slow: 0 };
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  await p.addInitScript(([s, url]) => { if (s && !localStorage['coopanese.v1'] && !sessionStorage.seeded) { localStorage['coopanese.v1'] = s; } sessionStorage.seeded = 1; globalThis.__coopFeedbackUrl = url; }, [saved ? JSON.stringify(saved) : '', RELAY]);
  await ctx.route(RELAY, async r => {
    if (net.down) return r.abort('internetdisconnected');
    const req = JSON.parse(r.request().postData()); net.ops.push(req.op || 'note');
    if (net.slow) await new Promise(f => setTimeout(f, net.slow));
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: (() => { const out = relay.post(req); if (process.env.DEBUG) console.log('     ', req.op, req.base || '', '->', JSON.stringify(out).slice(0, 90)); return JSON.stringify(out); })() });
  });
  if (clock) await p.clock.install();
  const go = async h => { await p.goto(BASE + query + '#' + h); await p.waitForTimeout(500); };
  const shot = n => p.screenshot({ path: `${OUT}/backup-${scheme}-${n}.png`, fullPage: true });
  const state = async () => { await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await p.waitForTimeout(150); return JSON.parse(await p.evaluate(() => localStorage['coopanese.v1'] || 'null')); };
  const meta = () => p.evaluate(() => JSON.parse(localStorage['coopanese.backup.v1'] || 'null'));
  const change = fn => p.evaluate(async src => { const { update } = await import('./js/store.js'); update(new Function('s', src)); }, fn);
  return { ctx, p, errs, net, go, shot, state, meta, change };
}
const saves = ph => ph.net.ops.filter(o => o === 'save').length;

// 1. the relay has not been updated yet (or its setup check has not run): nothing about backup shows anywhere
{ const relay = makeRelay({ ready: false }); const ph = await phone(relay, learner());
  await ph.go('/today'); await ph.p.waitForTimeout(3200);
  check('not offered before the relay is ready', await ph.p.getByText('Keep your progress safe').count() === 0 && await ph.p.locator('.screen.today').count() === 1);
  await ph.go('/settings'); check('no Backup section in Settings', await ph.p.getByRole('heading', { name: 'Backup' }).count() === 0);
  await ph.go('/backup'); check('the Backup screen says it is not available', await ph.p.getByText('not available yet').count() === 1);
  check('nothing was stored', relay.files.size === 0 && saves(ph) === 0);
  check('no page errors', ph.errs.length === 0, ph.errs.join(' | ')); await ph.ctx.close(); }

// 2. the learner today: progress on the phone, relay ready
const relay = makeRelay(); const before = learner(); let CODE = '';
{ const ph = await phone(relay, before);
  await ph.go('/unit/u08-time'); await ph.p.waitForTimeout(3200);
  check('never interrupts a lesson', await ph.p.getByText('Keep your progress safe').count() === 0);
  await ph.go('/today'); await ph.p.waitForTimeout(400);
  check('offered once on opening', await ph.p.getByRole('heading', { name: 'Keep your progress safe' }).count() === 1); await ph.shot('1-offer');
  check('nothing sent before he agrees', saves(ph) === 0 && relay.backupFiles().length === 0);
  await ph.p.getByRole('button', { name: 'Turn on backup' }).click(); await ph.p.waitForTimeout(700);
  check('says Backup is on', await ph.p.getByRole('heading', { name: 'Backup is on' }).count() === 1); await ph.shot('2-on-code');
  const shown = (await ph.p.locator('.code-big').innerText()).trim(); CODE = shown.replace(/-/g, '');
  check('shows a recovery code in three groups of four', /^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/.test(shown), shown);
  const f = relay.backupFile();
  check('the first copy went up at once', !!f && saves(ph) === 1);
  check('the copy holds everything that was on the phone', f && body(f.state) === body(before));
  check('the copy is filed under his name and code', f && f.name === 'Cooper' && f.code === CODE);
  check('the speech key is not in the copy', f && !JSON.stringify(f).includes(KEY) && f.state.settings.azureKey === '');
  const after = await ph.state();
  check('the phone itself is untouched', body(after) === body(before) && after.settings.azureKey === KEY);
  await ph.p.getByRole('button', { name: 'Done' }).click(); await ph.p.waitForTimeout(300);
  check('back on Today', await ph.p.locator('.screen.today').count() === 1);
  await ph.p.reload(); await ph.p.waitForTimeout(3200);
  check('not offered again', await ph.p.getByText('Keep your progress safe').count() === 0);
  check('opening the app with nothing new saves nothing', saves(ph) === 1);

  // Settings and the Backup screen
  await ph.go('/settings'); await ph.p.getByRole('heading', { name: 'Backup' }).scrollIntoViewIfNeeded(); await ph.shot('3-settings');
  await ph.p.getByRole('button', { name: 'Backup and recovery code' }).click(); await ph.p.waitForTimeout(300);
  check('the Backup screen says Up to date', await ph.p.getByText('Up to date').count() === 1); await ph.shot('4-backup-screen');
  check('and shows the same code', (await ph.p.locator('.code-big').innerText()).replace(/-/g, '').trim() === CODE);

  // a change is saved when the app is put away
  relay.later(60);
  await ph.change("s.cards['walk-new-word'] = { reps: 1, interval: 1, ease: 2.5, due: Date.now() + 86400000, lapses: 0, last: Date.now(), added: Date.now() }; s.units['u08-time'] = { started: true, done: '2026-12-11' };");
  await ph.p.waitForTimeout(200);
  check('the Backup screen notices the change', await ph.p.getByText('Changes waiting to be saved').count() === 1);
  await ph.p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await ph.p.waitForTimeout(600);
  check('putting the app away saves the change', saves(ph) === 2 && !!relay.backupFile().state.cards['walk-new-word'] && relay.backupFile().state.units['u08-time'].done === '2026-12-11');
  check('each save is its own entry in the store history', relay.history.filter(h => h.message.startsWith('Backup: Cooper')).length === 2);

  // offline: the change waits and goes by itself; the relay being busy is the same
  relay.later(60); ph.net.down = true;
  await ph.change("s.cards['walk-offline-word'] = { reps: 1, interval: 1, ease: 2.5, due: Date.now(), lapses: 0, last: Date.now(), added: Date.now() };");
  await ph.p.getByRole('button', { name: 'Back up now' }).click(); await ph.p.waitForTimeout(500);
  check('offline: says it will keep trying, and the phone keeps the word', await ph.p.getByText('will keep trying').count() === 1 && !!(await ph.state()).cards['walk-offline-word']);
  ph.net.down = false; await ph.p.evaluate(() => dispatchEvent(new Event('online'))); await ph.p.waitForTimeout(600);
  check('back online: saved by itself', !!relay.backupFile().state.cards['walk-offline-word'] && await ph.p.getByText('Up to date').count() === 1);
  check('no page errors', ph.errs.length === 0, ph.errs.join(' | ')); await ph.ctx.close(); }
const onRelay = () => relay.backupFiles().find(f => f.code === CODE);
const full = JSON.parse(JSON.stringify(onRelay().state));

// 3. changes save by themselves while the app is in use (a clock we can wind forward)
{ const ph = await phone(relay, null, { clock: true });
  await ph.p.addInitScript(([s, m]) => { if (!localStorage['coopanese.v1']) { localStorage['coopanese.v1'] = s; localStorage['coopanese.backup.v1'] = m; } }, [JSON.stringify({ ...full, settings: { ...full.settings, azureKey: KEY } }), JSON.stringify({ on: true, code: CODE, rev: relay.post({ op: 'load', v: 1, code: CODE }).rev, sig: '', savedAt: 0, ready: true, asked: 0, asks: 0 })]);
  // wind the page's clock on in small steps, leaving real time between them for the relay's answers to arrive
  const wind = async sec => { for (let i = 0; i < sec / 5; i++) { await ph.p.clock.runFor(5000); await ph.p.waitForTimeout(40); } };
  relay.later(60); await ph.go('/today'); await wind(5); await ph.p.waitForTimeout(300);
  const n0 = saves(ph); relay.later(60);
  await ph.change("s.cards['walk-timer-word'] = { reps: 2, interval: 3, ease: 2.5, due: Date.now(), lapses: 0, last: Date.now(), added: Date.now() };");
  await wind(10);
  check('waits a little after a change', saves(ph) === n0 && !relay.backupFiles().find(f => f.code === CODE).state.cards['walk-timer-word']);
  await wind(200); await ph.p.waitForTimeout(300);
  check('then saves by itself, with the app open', saves(ph) === n0 + 1 && !!onRelay().state.cards['walk-timer-word']);
  for (let i = 0; i < 6; i++) { await ph.change(`s.days['2026-12-11'] = { sec: ${100 + i}, reviews: ${i}, right: ${i}, spoken: 0, steps: {} };`); await wind(20); }
  await ph.p.waitForTimeout(300);
  check('a busy two minutes makes no more than one save', saves(ph) <= n0 + 2, 'saves: ' + (saves(ph) - n0));
  check('no page errors', ph.errs.length === 0, ph.errs.join(' | ')); await ph.ctx.close(); }
const latest = JSON.parse(JSON.stringify(onRelay().state));

// 4. a new phone: restore with the code from the first screen
{ const ph = await phone(relay, null);
  await ph.go('/today'); await ph.p.waitForTimeout(600);
  check('the first screen offers a way back in', await ph.p.getByRole('button', { name: 'I have a recovery code' }).count() === 1); await ph.shot('5-welcome');
  await ph.p.getByRole('button', { name: 'I have a recovery code' }).click(); await ph.p.waitForTimeout(300);
  const input = ph.p.locator('.code-input'), find = ph.p.getByRole('button', { name: 'Find my backup' });
  check('Find is off until the code is complete', await find.isDisabled());
  await input.fill('ZZZZ-2222-YYYY'); await find.click(); await ph.p.waitForTimeout(400);
  check('a wrong code finds nothing and changes nothing', await ph.p.getByText('No backup matches that code').count() === 1 && (await ph.state()).profile.onboarded === false); await ph.shot('6-wrong-code');
  await input.fill('k7qm-4t9x-hb2o'); await find.click(); await ph.p.waitForTimeout(200);
  check('an impossible code is explained', await ph.p.getByText('never uses 0, 1 or the letters').count() === 1);
  await input.fill(CODE.toLowerCase().replace(/(.{4})/g, '$1 ')); await ph.p.waitForTimeout(100);
  check('typing is tidied into groups', (await input.inputValue()) === CODE.replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3'), await input.inputValue());
  await find.click(); await ph.p.waitForTimeout(500);
  check('finds his backup and says whose it is', await ph.p.getByRole('heading', { name: 'Cooper’s progress' }).count() === 1); await ph.shot('7-found');
  check('nothing is changed until he confirms', (await ph.state()).profile.onboarded === false);
  await ph.p.getByRole('button', { name: 'Restore', exact: true }).click(); await ph.p.waitForTimeout(500);
  check('says Everything is back', await ph.p.getByRole('heading', { name: 'Everything is back' }).count() === 1); await ph.shot('8-restored');
  await ph.p.getByRole('button', { name: 'Continue' }).click(); await ph.p.waitForTimeout(500);
  const got = await ph.state();
  check('lands on Today as himself', await ph.p.locator('.screen.today').count() === 1 && await ph.p.getByText('Cooper').count() > 0);
  check('every word, sentence, unit, day and test is back', body(got) === body(latest));
  check('including what was learned after backup was turned on', !!got.cards['walk-new-word'] && !!got.cards['walk-offline-word'] && !!got.cards['walk-timer-word']);
  const m = await ph.meta(); check('the new phone now backs up under the same code', m && m.on && m.code === CODE);
  check('and is not asked to turn backup on', await ph.p.getByText('Keep your progress safe').count() === 0);
  const n = relay.history.length; await ph.p.reload(); await ph.p.waitForTimeout(3300);
  check('a restore alone writes nothing to the store', relay.history.length === n && body(onRelay().state) === body(latest));
  check('no page errors', ph.errs.length === 0, ph.errs.join(' | ')); await ph.ctx.close(); }

// 5. a phone that already has progress of its own: combined, nothing removed, and the old state is set aside
{ const own = learner(); own.profile.name = 'Coop'; own.cards = { 'own-word': { reps: 3, interval: 6, ease: 2.5, due: Date.now(), lapses: 0, last: Date.now() - 1000, added: Date.now() - 5000 } };
  own.units = { 'u20-experience': { started: true, done: '2026-12-10' } }; own.days = { '2026-12-10': { sec: 700, reviews: 9, right: 8, spoken: 1, steps: {} } }; own.tests = [{ date: '2026-12-10', kind: 'unit', unit: 'u20-experience', score: 81 }]; own.sentences = {};
  const ph = await phone(relay, own);
  await ph.go('/restore'); await ph.p.locator('.code-input').fill(CODE); await ph.p.getByRole('button', { name: 'Find my backup' }).click(); await ph.p.waitForTimeout(500);
  check('warns that this phone has progress and that both are kept', await ph.p.getByText('Restoring combines the two').count() === 1); await ph.shot('9-combine');
  relay.later(60);
  await ph.p.getByRole('button', { name: 'Combine and restore' }).click(); await ph.p.waitForTimeout(900);
  check('says Everything is together', await ph.p.getByRole('heading', { name: 'Everything is together' }).count() === 1);
  const got = await ph.state();
  check('keeps what was on this phone', !!got.cards['own-word'] && got.units['u20-experience'].done === '2026-12-10' && got.days['2026-12-10'].sec >= 700 && got.days['2026-12-10'].reviews >= 9 && got.tests.some(t => t.unit === 'u20-experience'));
  check('and everything from the backup', Object.keys(latest.cards).every(k => got.cards[k] && got.cards[k].last >= latest.cards[k].last) && Object.keys(latest.units).every(k => got.units[k]) && Object.keys(latest.days).every(k => got.days[k]) && latest.tests.every(t => got.tests.some(x => JSON.stringify(x) === JSON.stringify(t))));
  check('the name and goal come from the backup, the speech key stays', got.profile.name === 'Cooper' && got.settings.azureKey === KEY);
  const aside = JSON.parse(await ph.p.evaluate(() => localStorage['coopanese.v1.before-restore'] || 'null'));
  check('what was on the phone before is set aside', aside && aside.state.profile.name === 'Coop' && !!aside.state.cards['own-word']);
  check('the combined copy is saved to the store', !!onRelay().state.cards['own-word'] && !!onRelay().state.cards['walk-timer-word']);
  check('no page errors', ph.errs.length === 0, ph.errs.join(' | ')); await ph.ctx.close(); }

// 6. two phones on one code: the one that is behind combines instead of overwriting
{ const stale = JSON.parse(JSON.stringify(full)); stale.cards['stale-phone-word'] = { reps: 1, interval: 1, ease: 2.5, due: Date.now(), lapses: 0, last: Date.now(), added: Date.now() };
  const ph = await phone(relay, null);
  await ph.p.addInitScript(([s, m]) => { if (!localStorage['coopanese.v1']) { localStorage['coopanese.v1'] = s; localStorage['coopanese.backup.v1'] = m; } }, [JSON.stringify(stale), JSON.stringify({ on: true, code: CODE, rev: '0'.repeat(40), sig: 'old', savedAt: 0, ready: true, asked: 0, asks: 0 })]);
  relay.later(60); const n = relay.history.length;
  await ph.go('/today'); await ph.p.waitForTimeout(3600);
  const st = onRelay().state, got = await ph.state();
  check('the store keeps what the other phone saved', !!st.cards['own-word'] && !!st.cards['walk-timer-word']);
  check('and gains what this phone had', !!st.cards['stale-phone-word'] && relay.history.length === n + 1);
  check('this phone now has both too', !!got.cards['own-word'] && !!got.cards['stale-phone-word']);
  check('no page errors', ph.errs.length === 0, ph.errs.join(' | ')); await ph.ctx.close(); }

// 7. "Not now", turning on later with no connection, stopping, and erasing
{ const r2 = makeRelay(); const mine = learner(); const ph = await phone(r2, mine);
  await ph.go('/today'); await ph.p.waitForTimeout(3200);
  await ph.p.getByRole('button', { name: 'Not now' }).click(); await ph.p.waitForTimeout(300);
  check('Not now goes straight to Today and stores nothing', await ph.p.locator('.screen.today').count() === 1 && r2.backupFiles().length === 0);
  await ph.p.reload(); await ph.p.waitForTimeout(3200);
  check('and is not asked on the next open', await ph.p.getByText('Keep your progress safe').count() === 0);
  await ph.go('/settings'); check('Settings still offers it', await ph.p.getByRole('button', { name: 'Turn on backup' }).count() === 1);
  await ph.p.getByRole('button', { name: 'Turn on backup' }).click(); await ph.p.waitForTimeout(300); await ph.shot('10-off-screen');
  ph.net.down = true; await ph.p.getByRole('button', { name: 'Turn on backup' }).click(); await ph.p.waitForTimeout(600);
  check('turned on offline: the code shows and the first copy waits', await ph.p.locator('.code-big').count() === 1 && await ph.p.getByText('Waiting to send the first copy').count() === 1 && r2.backupFiles().length === 0);
  ph.net.down = false; await ph.p.evaluate(() => dispatchEvent(new Event('online'))); await ph.p.waitForTimeout(700);
  check('the first copy goes once online', r2.backupFiles().length === 1 && await ph.p.getByText('Up to date').count() === 1);
  // erase: backup stops on this phone, the stored copy stays
  ph.p.on('dialog', d => d.accept());
  await ph.go('/settings'); await ph.p.getByRole('button', { name: 'Erase all progress' }).click(); await ph.p.waitForTimeout(3500);
  const kept = r2.backupFile();
  check('erasing the phone leaves the stored copy whole', kept && body(kept.state) === body(mine));
  r2.later(60); await ph.p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); await ph.p.waitForTimeout(400);
  check('and an empty phone never writes over it', body(r2.backupFile().state) === body(mine) && (await ph.meta()).on === false);
  check('no page errors', ph.errs.length === 0, ph.errs.join(' | ')); await ph.ctx.close(); }

// 8. a demo (?demo) never talks to the backup
{ const r3 = makeRelay(); const ph = await phone(r3, learner(), { query: '?demo' });
  await ph.go('/today'); await ph.p.waitForTimeout(3300);
  await ph.go('/settings'); await ph.go('/restore'); await ph.go('/backup'); await ph.p.waitForTimeout(300);
  check('a demo sends nothing to the backup and shows no backup', ph.net.ops.length === 0 && r3.backupFiles().length === 0 && await ph.p.locator('.code-big').count() === 0 && await ph.p.locator('.code-input').count() === 0, ph.net.ops.join(','));
  await ph.ctx.close(); }

await b.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
