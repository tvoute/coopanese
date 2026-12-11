// Walks the Feedback screen in a phone-sized Chromium against a stand-in relay: send, offline then resend, a refused
// note, a reply, and the hidden state when no relay is set. Serve app/ on port 8765 first.
// Usage: node tools/walk-feedback.mjs <shots dir> [light|dark]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || '/tmp'; const scheme = process.argv[3] || 'light';
const RELAY = 'https://relay.test/exec';
const b = await chromium.launch();
const saved = { version: 1, profile: { onboarded: true, name: 'Cooper', partner: 'Mei', relatives: ['mother'], targetDate: '2027-05-26', targetLevel: 'level2', minutes: 15, startDate: '2026-11-26' },
  settings: { newPerDay: 8, pinyin: 'always', rate: 1, strictness: 'standard', translateOut: 'tiles', azureKey: '', azureRegion: '', voice: 'zh-TW-HsiaoChenNeural', theme: 'auto' },
  cards: {}, sentences: {}, units: { 'u01-hello': { started: true, done: true } }, days: {}, tests: [] };
let fails = 0; const check = (name, ok, extra = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++; };

async function open(withRelay) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); const errs = []; const got = []; const state = { mode: 'ok' };
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  await p.addInitScript(([s, url]) => { if (!localStorage['coopanese.v1']) localStorage['coopanese.v1'] = s; globalThis.__coopFeedbackUrl = url; }, [JSON.stringify(saved), withRelay ? RELAY : '']);
  await ctx.route(RELAY, async r => {
    if (state.mode === 'down') return r.abort('internetdisconnected');
    const req = r.request(); const sent = JSON.parse(req.postData());
    if (sent.op) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' }); // the backup asking whether it exists here: it does not
    got.push({ type: req.headers()['content-type'], body: sent });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(state.mode === 'refuse' ? { ok: false, error: 'limit' } : { ok: true }) });
  });
  const go = async h => { await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#' + h); await p.waitForTimeout(400); };
  const shot = n => p.screenshot({ path: `${OUT}/fb-${scheme}-${n}.png`, fullPage: true });
  return { ctx, p, errs, got, state, go, shot };
}

// 1. no relay set: nothing shows (and the walk never posts to the real relay)
{ const { ctx, p, go, errs } = await open(false);
  await go('/today'); check('hidden on Today without a relay', await p.getByRole('button', { name: 'Send feedback' }).count() === 0);
  await go('/settings'); check('hidden in Settings without a relay', await p.getByText('Send feedback').count() === 0);
  await go('/feedback'); check('the address falls back to Today', await p.locator('.screen.today').count() === 1);
  check('no page errors', errs.length === 0, errs.join(' | ')); await ctx.close(); }

// 2. with a relay
{ const { ctx, p, go, shot, got, state, errs } = await open(true);
  await go('/today'); await shot('today'); await p.getByRole('button', { name: 'Send feedback' }).click(); await p.waitForTimeout(300);
  check('opens from Today', await p.getByRole('heading', { name: 'Feedback' }).count() === 1); await shot('empty');
  const send = p.getByRole('button', { name: 'Send', exact: true });
  check('Send is off until something is written', await send.isDisabled());
  await p.getByRole('button', { name: 'A lesson or word' }).click();
  await p.locator('textarea').fill('In the bubble tea unit, 半糖 is read too fast.\nCould the slow button go slower?'); await shot('filled');
  await send.click(); await p.waitForTimeout(500);
  check('says Sent', await p.getByRole('heading', { name: /Sent/ }).count() === 1); await shot('sent');
  const m = got[0] && got[0].body;
  check('one note reached the relay', got.length === 1);
  check('posted as text/plain (no preflight)', got[0] && /^text\/plain/.test(got[0].type), got[0] && got[0].type);
  check('carries kind, text and an id', m && m.v === 1 && m.kind === 'content' && /半糖/.test(m.text) && /^[a-z0-9]{8,32}$/.test(m.id), m && m.id);
  check('details name no one', m && m.details && m.details.level && !JSON.stringify(m.details).match(/Cooper|Mei/), m && JSON.stringify(m.details));
  // offline: saved, then sent by itself
  await p.getByRole('button', { name: 'Write another' }).click(); state.mode = 'down';
  check('the kind goes back to An idea', await p.getByRole('button', { name: 'An idea' }).getAttribute('aria-pressed') === 'true');
  await p.locator('.switch').uncheck(); await p.locator('textarea').fill('More night market words please.'); await send.click(); await p.waitForTimeout(500);
  check('offline says Saved', await p.getByRole('heading', { name: 'Saved' }).count() === 1); await shot('saved-offline');
  await p.getByRole('button', { name: 'Write another' }).click(); await p.waitForTimeout(200);
  check('the list shows it waiting', await p.getByText('Waiting to send').count() === 1); await shot('list-waiting');
  state.mode = 'ok'; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(500);
  check('sent once back online', await p.getByText('Waiting to send').count() === 0 && got.length === 2);
  check('details left out when switched off', got[1] && got[1].body.details === null);
  // refused by the relay (daily limit): stays waiting, not lost
  state.mode = 'refuse'; await p.locator('textarea').fill('A third note.'); await send.click(); await p.waitForTimeout(500);
  check('a refused note is kept', await p.getByRole('heading', { name: 'Saved' }).count() === 1);
  // (the start-up retry may already have tried once more while the relay was still refusing, so count from here)
  const third = () => got.filter(g => g.body.text === 'A third note.').length; const before = third();
  state.mode = 'ok'; await p.reload(); await p.waitForTimeout(4800);
  check('and goes on the next open', third() === before + 1 && (await p.evaluate(() => JSON.parse(localStorage['coopanese.feedback.v1']).every(n => n.sent))));
  // a reply that shipped with the app
  const firstId = got[0].body.id;
  await ctx.route('**/feedback/replies.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ [firstId]: { date: '2026-12-12', text: 'Done. The slow button now plays at half speed.' } }) }));
  await go('/settings'); await p.reload(); await p.waitForTimeout(400); await p.getByRole('button', { name: 'Send feedback' }).click(); await p.waitForTimeout(400);
  check('opens from Settings and shows the reply', await p.getByText('The slow button now plays at half speed.').count() === 1);
  await p.getByText('Your notes').scrollIntoViewIfNeeded(); await shot('notes-reply');
  check('no page errors', errs.length === 0, errs.join(' | ')); await ctx.close(); }
await b.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
