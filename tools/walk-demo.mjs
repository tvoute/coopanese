// Walks the demo (demo/) in a phone-sized Chromium: it starts as a sample learner, never reads or changes a learner's
// saved progress, never sends a feedback note, and never shows for a learner. Serve app/ on port 8765 first.
// Usage: node tools/walk-demo.mjs <shots dir> [light|dark]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || '/tmp'; const scheme = process.argv[3] || 'light';
const BASE = 'http://localhost:' + (process.env.PORT || 8765) + '/'; const RELAY = 'https://relay.test/exec';
const real = JSON.stringify({ version: 1, profile: { onboarded: true, name: 'Realperson', partner: 'Mei', relatives: ['mother'], targetDate: '2027-05-26', targetLevel: 'level2', minutes: 15, startDate: '2026-11-26' },
  settings: { newPerDay: 8, pinyin: 'always', rate: 1, strictness: 'standard', translateOut: 'tiles', azureKey: '', azureRegion: '', voice: 'zh-TW-HsiaoChenNeural', theme: 'auto' },
  cards: {}, sentences: {}, units: { 'u01-hello': { started: true, done: true } }, days: {}, tests: [] });
const realNotes = JSON.stringify([{ id: 'realnote1', kind: 'idea', text: 'A real note', at: '2026-12-10T10:00:00.000Z', details: null, sent: true, tries: 0 }]);
let fails = 0; const check = (name, ok, extra = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++; };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const p = await ctx.newPage(); const errs = []; const posted = [];
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
await p.addInitScript(([s, n, url]) => { if (!localStorage['coopanese.v1']) { localStorage['coopanese.v1'] = s; localStorage['coopanese.feedback.v1'] = n; } globalThis.__coopFeedbackUrl = url; }, [real, realNotes, RELAY]);
// (a learner's own page asks the relay once whether backup exists; that is not the demo's doing and is not counted)
await ctx.route(RELAY, r => { const inDemo = /[?]demo|\/demo\//.test(r.request().frame().url()); if (inDemo || !/"op":"hello"/.test(r.request().postData() || '')) posted.push(r.request().postData()); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":true}' }); });
const store = k => p.evaluate(key => localStorage.getItem(key), k);
const go = async (h, demo = true) => { await p.goto(BASE + (demo ? 'demo/' : '') + '#' + h); await p.waitForTimeout(500); };
const shot = n => p.screenshot({ path: `${OUT}/demo-${scheme}-${n}.png` });

// 1. a learner's app: no sign of the demo
await go('/today', false);
check('no demo strip for a learner', await p.locator('.demo-bar').count() === 0);
check('the learner sees their own name', await p.getByText('Realperson').count() > 0);
await go('/demo', false); check('the demo screen does not exist for a learner', await p.locator('.screen.today').count() === 1 && await p.locator('.screen.demo').count() === 0);
check('nothing of the demo is saved yet', await p.evaluate(() => Object.keys(localStorage).filter(k => k.includes('demo')).length) === 0);
await p.evaluate(() => window.dispatchEvent(new Event('pagehide'))); const realBefore = await store('coopanese.v1');

// 2. the demo: a sample learner, apart from the real one
await go('/today');
check('demo strip shows', await p.locator('.demo-bar').count() === 1, await p.locator('.demo-bar').innerText().catch(() => ''));
check('starts three weeks in, as Cooper', await p.getByText('Cooper').count() > 0 && /Three weeks in/.test(await p.locator('.demo-bar').innerText()));
check('the real name is nowhere', await p.getByText('Realperson').count() === 0);
check('the page is titled Coopanese Demo', await p.title() === 'Coopanese Demo');
{ const cdp = await ctx.newCDPSession(p); const m = await cdp.send('Page.getAppManifest'); const man = JSON.parse(m.data || '{}');
  check('its Home Screen settings open the demo, not the app', /\/demo\/manifest\.webmanifest$/.test(m.url) && new URL(man.start_url, m.url).pathname.endsWith('/demo/') && new URL(man.scope, m.url).pathname.endsWith('/demo/') && man.name === 'Coopanese Demo', m.url + ' ' + man.start_url);
  check('the manifest has no errors and its icons load', (m.errors || []).length === 0 && (await p.evaluate(async u => (await fetch(u)).ok, new URL(man.icons[0].src, m.url).href)), JSON.stringify(m.errors)); }
await go('/today', false); { const cdp = await ctx.newCDPSession(p); const m = await cdp.send('Page.getAppManifest'); check('the learner app keeps its own Home Screen settings', /\/manifest\.webmanifest$/.test(m.url) && !m.url.includes('/demo/') && JSON.parse(m.data).name === 'Coopanese'); }
await p.goto(BASE + '?demo#/progress'); await p.waitForTimeout(700); check('the first demo link (?demo) lands on the demo address', new URL(p.url()).pathname.endsWith('/demo/') && p.url().endsWith('#/progress') && await p.locator('.demo-bar').count() === 1, p.url());
await shot('today');
for (const [n, h] of [['learn', '/learn'], ['progress', '/progress'], ['practice', '/practice'], ['cards', '/cards'], ['sentences', '/translate?n=3'], ['tests', '/test'], ['settings', '/settings']]) { await go(h); check('opens ' + h, await p.locator('.demo-bar').count() === 1 && await p.locator('.screen, .quiz').count() >= 1); await shot(n); }
check('no sideways scroll, and a drill fits the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await go('/cards'); check('a drill is not taller than the screen', await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), String(await p.evaluate(() => document.documentElement.scrollHeight)));

// 3. feedback in the demo goes nowhere
await go('/feedback'); await p.locator('textarea').fill('A demo note that must not leave'); await p.getByRole('button', { name: 'Send', exact: true }).click(); await p.waitForTimeout(1200);
check('the sent screen says it was not sent', await p.getByText('was not sent anywhere').count() === 1); await shot('feedback-sent');
await p.getByRole('button', { name: 'Write another' }).click(); await p.waitForTimeout(300); await shot('feedback');
check('the note is listed with a sample reply', await p.getByText('A demo note that must not leave').count() === 1 && await p.getByText('A sample reply').count() === 1);
check('the real note is not shown in the demo', await p.getByText('A real note').count() === 0);
await p.waitForTimeout(4500); // past the app's own delayed resend
check('nothing was posted to the relay', posted.length === 0, String(posted.length));
check('the real notes are untouched', await store('coopanese.feedback.v1') === realNotes);

// 4. the other samples
await p.locator('.demo-bar').click(); await p.waitForTimeout(400); check('the strip opens the demo options', await p.getByRole('heading', { name: 'Demo' }).count() === 1); await shot('options');
await p.getByRole('button', { name: /Three months in/ }).click(); await p.waitForTimeout(500);
check('three months in loads', /Three months in/.test(await p.locator('.demo-bar').innerText()) && await p.locator('.screen.today').count() === 1); await shot('months-today');
await go('/progress'); await shot('months-progress'); const held = await p.locator('.screen').innerText();
check('three months in holds Novice 2', /Novice 2/.test(held), held.slice(0, 160).replace(/\n/g, ' '));
await go('/learn'); await shot('months-learn'); await go('/test'); await shot('months-tests');
await go('/demo'); await p.getByRole('button', { name: /Brand new/ }).click(); await p.waitForTimeout(500);
check('brand new shows the welcome screen, still marked as a demo', await p.locator('.onb').count() === 1 && await p.locator('.demo-bar').count() === 1); await shot('new');
await p.reload(); await p.waitForTimeout(500); check('brand new stays brand new after a reload', await p.locator('.onb').count() === 1);
await go('/demo'); await p.getByRole('button', { name: /Three weeks in/ }).click(); await p.waitForTimeout(500);
check('back to three weeks in', await p.getByText('Cooper').count() > 0);

// 5. the learner's progress was never touched, and leaving returns to it
await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
check('the real progress is byte for byte the same', await store('coopanese.v1') === realBefore);
await go('/demo'); await p.getByRole('button', { name: 'Leave the demo' }).click(); await p.waitForTimeout(600);
check('leaving opens the real app', !p.url().includes('demo') && new URL(p.url()).pathname === '/' && await p.locator('.demo-bar').count() === 0 && await p.getByText('Realperson').count() > 0);
await go('/today'); check('the demo is kept for next time', await p.getByText('Cooper').count() > 0);
// 6. offline, each address opens its own page (the service worker only registers itself on https, so start it by hand here)
await go('/today', false); await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; }); await p.waitForTimeout(1500); await p.reload(); await p.waitForTimeout(500);
check('the service worker is in charge', await p.evaluate(() => !!navigator.serviceWorker.controller));
await ctx.setOffline(true);
await go('/today', false); check('offline, the app opens as the app', await p.getByText('Realperson').count() > 0 && await p.locator('.demo-bar').count() === 0);
await go('/today'); check('offline, the demo opens as the demo', await p.getByText('Cooper').count() > 0 && await p.locator('.demo-bar').count() === 1);
await go('/learn'); check('offline, the demo still has its lessons', await p.locator('.screen').count() === 1 && await p.locator('.unit-row, .row-link').count() > 3);
await ctx.setOffline(false);
// 7. the sample's fiancée is Ashlee; a demo begun when she was Mei is renamed once; a learner's own Mei is never touched
const demoState = async () => JSON.parse(await p.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return localStorage.getItem('coopanese.demo.v1'); }));
await go('/today'); check('the sample learner\'s fiancée is Ashlee', (await demoState()).profile.partner === 'Ashlee');
await p.evaluate(() => { const st = JSON.parse(localStorage.getItem('coopanese.demo.v1')); st.profile.partner = 'Mei'; localStorage.setItem('coopanese.demo.v1', JSON.stringify(st)); localStorage.removeItem('coopanese.demo.partner'); });
await go('/today'); await p.reload(); await p.waitForTimeout(600); const keptCards = Object.keys((await demoState()).cards).length;
check('a demo begun as Mei becomes Ashlee, with its progress kept', (await demoState()).profile.partner === 'Ashlee' && keptCards > 10, String(keptCards));
await go('/settings'); await p.locator('label.field', { hasText: "Partner's name" }).locator('input').fill('Mei'); await p.waitForTimeout(300);
await go('/today'); await p.reload(); await p.waitForTimeout(600); check('a name typed into the demo afterwards is left alone', (await demoState()).profile.partner === 'Mei');
await go('/today', false); await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
check('a learner whose fiancée is called Mei keeps her name', JSON.parse(await store('coopanese.v1')).profile.partner === 'Mei' && await store('coopanese.demo.partner') !== null);
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
