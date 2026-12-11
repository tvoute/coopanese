// Says the same sentence into the app with a deep, a middle and a high synthetic voice and prints the
// tone score each one gets. They must match: the score may not depend on how high or low the voice is.
// Serve app/ on port 8765 first. Usage: node tools/voice-check.mjs [folder for screenshots]
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2];
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
async function attempt(label, base, wrong) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'], deviceScaleFactor: OUT ? 2 : 1 });
  await ctx.addInitScript(() => { globalThis.__coopFeedbackUrl = "http://127.0.0.1:9/feedback-stand-in"; }); await ctx.route('http://127.0.0.1:9/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' })); // the stand-in answers like a relay with no backup
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  await p.addInitScript(() => {
    let r = 7; Math.random = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296); // same sentence every run
    localStorage['coopanese.v1'] = JSON.stringify({ version: 1, profile: { onboarded: true, name: 'Cooper', partner: 'Mei', relatives: ['mother'], targetDate: '2027-05-26', targetLevel: 'level2', minutes: 15, startDate: '2026-11-26' }, units: { 'u01-hello': { started: true } } });
    const SHAPES = { 1: [4.6, 4.6, 4.6], 2: [2.6, 3.2, 4.6], 3: [2.2, 1.3, 1.3], 4: [4.8, 3.2, 1.4], 5: [2.6, 2.3, 2.2] };
    // the "microphone": a synthetic voice saying window.__voice.tones from a lowest note of window.__voice.base Hz
    navigator.mediaDevices.getUserMedia = async () => {
      const v = window.__voice, ac = new AudioContext(), dest = ac.createMediaStreamDestination();
      const g = ac.createGain(); g.gain.value = 0; g.connect(dest);
      const oscs = [1, 2, 3].map(h => { const o = ac.createOscillator(), hg = ac.createGain(); hg.gain.value = 0.3 / h; o.connect(hg); hg.connect(g); return o; });
      const hz = lvl => v.base * 2 ** (((lvl - 1) / 4) * 9 / 12);
      let t = ac.currentTime + 0.3;
      for (const tone of v.tones) {
        const pts = SHAPES[tone];
        oscs.forEach((o, h) => { o.frequency.setValueAtTime(hz(pts[0]) * (h + 1), t); pts.forEach((q, j) => { if (j) o.frequency.exponentialRampToValueAtTime(hz(q) * (h + 1), t + 0.28 * j / (pts.length - 1)); }); });
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.02); g.gain.setValueAtTime(1, t + 0.26); g.gain.linearRampToValueAtTime(0, t + 0.28);
        t += 0.38;
      }
      oscs.forEach(o => o.start());
      window.__voiceMs = (t - ac.currentTime) * 1000;
      return dest.stream;
    };
  });
  await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/speak?unit=u01-hello'); await p.waitForSelector('.rec');
  const info = await p.evaluate(async () => {
    const { C, units, en } = await import('./js/content.js'); const { applySandhi } = await import('./js/pinyin.js');
    const prompt = document.querySelector('.prompt-en').innerText.trim();
    const s = Object.values(C.sentences || {}).find(x => en(x) === prompt) || (C.units || []).flatMap(u => u.sentences || []).find(x => en(x) === prompt);
    return s ? { prompt, tones: applySandhi(units(s)).filter(u => u.kind === 'syl').map(u => u.spoken) } : { prompt, tones: null, keys: Object.keys(C) };
  });
  if (!info.tones) throw new Error('could not find the sentence: ' + JSON.stringify(info));
  const tones = wrong ? info.tones.map(t => (t === 5 ? 5 : (t % 4) + 1)) : info.tones;
  await p.evaluate(v => { window.__voice = v; }, { base, tones });
  await p.locator('.rec').click(); await p.waitForFunction(() => window.__voiceMs > 0);
  await p.waitForTimeout(await p.evaluate(() => window.__voiceMs) + 350);
  await p.locator('.rec').click(); await p.waitForSelector('.result');
  const score = await p.locator('.result .seal b').innerText().catch(() => 'none');
  const tips = await p.locator('.result .tip').count();
  console.log(`${label.padEnd(34)} "${info.prompt}" tones ${info.tones.join('')}  score ${score}, tips ${tips}`);
  if (OUT) await p.screenshot({ path: `${OUT}/voice-${label.replace(/\W+/g, '-')}.png` });
  await ctx.close();
  return score;
}
const deep = await attempt('deep voice (85 Hz)', 85), mid = await attempt('middle voice (140 Hz)', 140), high = await attempt('high voice (230 Hz)', 230);
const off = await attempt('deep voice, wrong tones', 85, true);
console.log('ERRORS', JSON.stringify(errs));
await b.close();
if (errs.length || deep !== mid || mid !== high || deep === 'none') { console.log('FAILED: scores differ between voices'); process.exit(1); }
if (Number(off) >= Number(deep)) { console.log('FAILED: wrong tones were not marked down'); process.exit(1); }
console.log('voice check passed');
