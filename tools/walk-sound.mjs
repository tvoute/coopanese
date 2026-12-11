// Walks the sound: the voice choice in Settings (a learner's saved voice and progress left exactly as they were) and the steps
// that make an iPhone play through its ring/silent switch. Chromium has no such switch, so this checks that the app
// does the right things in the right order against a stand-in for the iPhone's audio session; whether the phone then
// plays is only provable on a real iPhone. Serve app/ on port 8765 first.
// Usage: node tools/walk-sound.mjs [shots dir]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { SOUND_ON_SILENT } from '../app/js/config.js';
const OUT = process.argv[2] || ''; const BASE = 'http://localhost:' + (process.env.PORT || 8765) + '/';
const MALE = 'zh-TW-YunJheNeural', FIRST = 'zh-TW-HsiaoChenNeural';
const saved = voice => ({ version: 1, profile: { onboarded: true, name: 'Realperson', partner: 'Mei', relatives: ['mother'], targetDate: '2027-05-26', targetLevel: 'level2', minutes: 15, startDate: '2026-11-26' },
  settings: { newPerDay: 8, pinyin: 'always', rate: 1, strictness: 'standard', translateOut: 'tiles', cardSentences: 'some', azureKey: '', azureRegion: '', voice, theme: 'auto' },
  cards: { w0001: { reps: 3, interval: 6, ease: 2.5, due: '2026-12-14', lapses: 0, last: 1765400000000, added: 1764200000000 } }, sentences: { s0001: { seen: 2, right: 2, last: 1765400000000 } },
  units: { 'u01-hello': { started: true, done: true } }, days: { '2026-12-10': { sec: 600, reviews: 12, right: 10, spoken: 3, steps: {} } }, tests: [] });
let fails = 0; const check = (name, ok, extra = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++; };

// a short silent clip, standing in for what the speech service sends back
const clip = (() => { const n = 4800, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; })();

const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
async function open(state, { demo = false, hash = '/today' } = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['microphone'] });
  const p = await ctx.newPage(); const errs = []; const asked = [];
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  await ctx.route(/script\.google\.com/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
  await ctx.route(/tts\.speech\.microsoft\.com/, r => { asked.push(r.request().postData()); return r.fulfill({ status: 200, contentType: 'audio/wav', body: clip }); });
  await p.addInitScript(s => {
    if (s && !localStorage['coopanese.v1']) localStorage['coopanese.v1'] = s;
    // the stand-ins: an iPhone's audio session, the phone's own voice, and a note of every clip that starts
    const log = window.__log = []; let type = 'auto'; let n = 0;
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { get type() { return type; }, set type(v) { type = v; log.push('session:' + v); } } });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { if (!this.__n) this.__n = ++n; log.push('play:' + this.__n + ':' + Math.round((this.playbackRate || 1) * 100)); return play.call(this); };
    window.speechSynthesis.speak = u => { log.push('speak:' + u.text); setTimeout(() => u.onend && u.onend(), 60); };
    window.speechSynthesis.cancel = () => {};
  }, state ? JSON.stringify(state) : null);
  await p.goto(BASE + (demo ? 'demo/' : '') + '#' + hash); await p.waitForTimeout(700);
  const log = () => p.evaluate(() => window.__log.slice()); const clear = () => p.evaluate(() => { window.__log.length = 0; });
  const store = () => p.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem(location.pathname.includes('/demo/') ? 'coopanese.demo.v1' : 'coopanese.v1')); });
  return { ctx, p, errs, asked, log, clear, store, go: async h => { await p.goto(BASE + (demo ? 'demo/' : '') + '#' + h); await p.waitForTimeout(500); } };
}
const sayIt = p => p.evaluate(async () => Promise.race([(await import('/js/speech.js')).say('謝謝你'), new Promise(r => setTimeout(() => r('never'), 4000))]));
const setup = o => '/x#setup=' + encodeURIComponent(Buffer.from(JSON.stringify(o)).toString('base64'));

// 1. saved progress: the voice and everything else stay as they were, and Settings offers the choice
{
  const before = saved(FIRST); const t = await open(before);
  const after = await t.store();
  check('saved progress: the voice the learner has now is kept', after.settings.voice === FIRST, JSON.stringify(after.settings.voice));
  const same = k => k === 'profile' ? Object.keys(before.profile).every(f => JSON.stringify(after.profile[f]) === JSON.stringify(before.profile[f]))
    : k === 'days' ? Object.keys(before.days).every(d => JSON.stringify(after.days[d]) === JSON.stringify(before.days[d])) : JSON.stringify(after[k]) === JSON.stringify(before[k]); // (opening the app adds today to days)
  const changed = ['cards', 'sentences', 'units', 'days', 'tests', 'profile'].filter(k => !same(k));
  check('and every word, sentence, lesson and day is as it was', changed.length === 0, changed.join(' '));
  check('every setting is as it was', Object.keys(before.settings).every(f => after.settings[f] === before.settings[f]) && Object.keys(after.settings).length === Object.keys(before.settings).length);
  await t.go('/settings');
  const row = t.p.locator('.opt', { hasText: 'Voice' }).filter({ has: t.p.getByRole('button', { name: 'Male', exact: true }) });
  check('Settings offers Female 1, Female 2 and Male, with the current one chosen', await row.getByRole('button').count() === 3 && await row.getByRole('button', { name: 'Female 1' }).getAttribute('aria-pressed') === 'true');
  check('without the speech key it says why the phone voice is still used', await row.getByText('need the speech key').count() === 1);
  await row.scrollIntoViewIfNeeded(); if (OUT) await t.p.screenshot({ path: `${OUT}/sound-settings.png` });
  await row.getByRole('button', { name: 'Male', exact: true }).click(); await t.p.waitForTimeout(250);
  check('a choice made in Settings is kept', (await t.store()).settings.voice === MALE);
  await t.p.reload(); await t.p.waitForTimeout(600);
  check('and is still there after the app is opened again', (await t.store()).settings.voice === MALE);
  check('no errors', t.errs.length === 0, t.errs.join(' | ')); await t.ctx.close();
}
for (const v of ['zh-TW-HsiaoYuNeural', MALE]) {
  const t = await open(saved(v));
  check('a learner who had picked ' + v + ' keeps it', (await t.store()).settings.voice === v); await t.ctx.close();
}

// 2. with the speech key: the voice in Settings is the one asked for
{
  const t = await open(saved('zh-TW-HsiaoChenNeural'), { hash: setup({ key: 'k'.repeat(32), region: 'eastus' }).slice(3) });
  await t.go('/unit/u01-hello'); await t.clear(); await t.p.locator('.word-row').first().click(); await t.p.waitForTimeout(700);
  check('the speech service is asked for the voice the learner has now', t.asked.length === 1 && t.asked[0].includes(`<voice name="${FIRST}">`), (t.asked[0] || '').slice(0, 90));
  check('and the clip is played', (await t.log()).some(l => l.startsWith('play:')), (await t.log()).join(' '));
  check('a clip that plays to its end reports so (a dialogue waits on this to read its next line)', await sayIt(t.p) === true);
  await t.go('/settings'); await t.p.locator('.opt', { hasText: 'Voice' }).getByRole('button', { name: 'Male', exact: true }).click(); await t.p.waitForTimeout(700);
  check('picking Male in Settings plays a sample in the male voice', t.asked.length === 3 && t.asked[2].includes(`<voice name="${MALE}">`));
  await t.go('/unit/u01-hello'); await t.p.locator('.word-row').nth(2).click(); await t.p.waitForTimeout(700);
  check('and from then on the lessons are read in it', t.asked.length === 4 && t.asked[3].includes(`<voice name="${MALE}">`));
  if (SOUND_ON_SILENT !== 'all') check('a learner\'s app leaves the phone\'s audio session alone for now', !(await t.log()).some(l => l.startsWith('session:')));
  check('no errors', t.errs.length === 0, t.errs.join(' | ')); await t.ctx.close();
}

// 3. the silent switch, where it is switched on (the demo, or everyone)
if (SOUND_ON_SILENT === 'off') console.log('skip the silent switch steps: switched off in config.js');
else {
  const demo = SOUND_ON_SILENT === 'demo';
  // the phone's own voice
  let t = await open(demo ? null : saved('zh-TW-HsiaoChenNeural'), { demo, hash: '/unit/u01-hello' });
  check('the page says it plays media as soon as it opens', (await t.log())[0] === 'session:playback', (await t.log()).join(' '));
  await t.clear(); await t.p.locator('.word-row').first().tap(); await t.p.waitForTimeout(500);
  let l = await t.log(); const iPlay = l.findIndex(x => x.startsWith('play:')), iSpeak = l.findIndex(x => x.startsWith('speak:'));
  check('phone voice: a blink of silence goes through the player before the voice speaks', iPlay >= 0 && iSpeak > iPlay, l.join(' '));
  check('and the session is still media playback', await t.p.evaluate(() => navigator.audioSession.type) === 'playback');
  // a recording hands the mode back to the phone, then takes it again
  await t.go('/speak?n=1'); await t.p.waitForTimeout(400); await t.clear();
  await t.p.getByRole('button', { name: 'Record your voice' }).tap(); await t.p.waitForTimeout(900);
  check('while recording, the phone chooses the mode itself', await t.p.evaluate(() => navigator.audioSession.type) === 'auto', (await t.log()).join(' '));
  await t.p.getByRole('button', { name: 'Stop recording' }).tap(); await t.p.waitForTimeout(900);
  check('after recording, it is media playback again', await t.p.evaluate(() => navigator.audioSession.type) === 'playback');
  await t.clear(); const mine = t.p.getByRole('button', { name: /my recording|mine|Hear yourself|You/i }).first();
  if (await mine.count()) { await mine.tap(); await t.p.waitForTimeout(400); check('the learner\'s own recording plays through the same player', (await t.log()).some(x => x.startsWith('play:1:')), (await t.log()).join(' ')); }
  else check('found the button that plays the recording', false);
  check('no errors', t.errs.length === 0, t.errs.join(' | ')); await t.ctx.close();

  // the speech service's voice: one player for every clip, slow speed included
  t = await open(demo ? null : saved('zh-TW-HsiaoChenNeural'), { demo }); // (a demo loads its sample first, so the key goes in afterwards)
  await t.p.evaluate(h => { location.hash = h; }, setup({ key: 'k'.repeat(32), region: 'eastus' }).slice(3)); await t.p.reload(); await t.p.waitForTimeout(700);
  await t.go('/unit/u01-hello'); await t.clear();
  await t.p.locator('.word-row').nth(0).tap(); await t.p.waitForTimeout(600); await t.p.locator('.word-row').nth(1).tap(); await t.p.waitForTimeout(600);
  l = await t.log(); const players = new Set(l.filter(x => x.startsWith('play:')).map(x => x.split(':')[1]));
  check('speech service voice: every clip goes through the one player', players.size === 1 && t.asked.length === 2 && !l.some(x => x.startsWith('speak:')), l.join(' '));
  check('and asks for the voice in Settings', t.asked.every(a => a.includes(`<voice name="${FIRST}">`)));
  check('a clip that plays to its end reports so', await sayIt(t.p) === true);
  check('a clip cut short by the next one does not fall back to the phone voice', await t.p.evaluate(async () => { const m = await import('/js/speech.js'); window.__log.length = 0; m.say('一二三四五'); await new Promise(r => setTimeout(r, 30)); await m.say('好'); return !window.__log.some(x => x.startsWith('speak:')); }));
  await t.go('/speak?n=1'); await t.p.waitForTimeout(700); await t.clear();
  await t.p.getByRole('button', { name: 'Listen slowly' }).first().tap(); await t.p.waitForTimeout(600);
  check('the Slow button still plays slowly, through the same player', (await t.log()).some(x => x === 'play:' + [...players][0] + ':70'), (await t.log()).join(' '));
  check('no errors', t.errs.length === 0, t.errs.join(' | ')); await t.ctx.close();
}

await b.close();
console.log(fails ? `${fails} check(s) failed` : 'sound walk passed'); process.exit(fails ? 1 : 0);
