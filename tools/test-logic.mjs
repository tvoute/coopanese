// Logic checks that need no browser: pinyin alignment, sandhi, scheduling, tone classifier.
import assert from 'node:assert';
globalThis.localStorage = { getItem: () => null, setItem() {} }; globalThis.window = { addEventListener() {} }; globalThis.document = { addEventListener() {}, hidden: false };
const { align, applySandhi, toMarked, similarity, parseSyllable } = await import('../app/js/pinyin.js');
const { analyzeTones, trackPitch } = await import('../app/js/pitch.js');
const { schedule, newCard } = await import('../app/js/srs.js');

let u = align('你好，我叫{learner}。', 'nǐ hǎo , wǒ jiào {learner} .');
assert.deepEqual(u.map(x => x.kind), ['syl', 'syl', 'punct', 'syl', 'syl', 'name', 'punct']);
assert.deepEqual(applySandhi(u).filter(x => x.kind === 'syl').map(x => x.spoken), [2, 3, 3, 4]);
u = applySandhi(align('我不是一個學生', 'wǒ bù shì yī ge xué shēng')).map(x => x.spoken);
assert.deepEqual(u, [3, 2, 4, 2, 5, 2, 1]);
assert.equal(applySandhi(align('我很好', 'wǒ hěn hǎo')).map(x => x.spoken).join(''), '223');
assert.equal(applySandhi(align('一百', 'yī bǎi')).map(x => x.spoken).join(''), '13');
assert.equal(applySandhi(align('一起', 'yī qǐ')).map(x => x.spoken).join(''), '43');
assert.equal(toMarked('hao', 3), 'hǎo'); assert.equal(toMarked('gui', 4), 'guì'); assert.equal(toMarked('liu', 2), 'liú'); assert.equal(toMarked('dou', 1), 'dōu'); assert.equal(toMarked('lü', 4), 'lǜ');
assert.equal(parseSyllable('lǜ').base, 'lü');
assert.ok(similarity('我要一杯咖啡', '我要一杯咖啡。') === 1); assert.ok(similarity('我要咖啡', '我要一杯咖啡') < 0.8);

// scheduling grows and lapses reset
let c = newCard(); c = schedule(c, 2); assert.equal(c.interval, 1); c = schedule(c, 2); assert.equal(c.interval, 3); c = schedule(c, 2); assert.ok(c.interval > 6);
const lapsed = schedule(c, 0); assert.equal(lapsed.reps, 0); assert.equal(lapsed.lapses, 1);

// synthetic voice: harmonics following a pitch contour per syllable, with gaps between syllables
function synth(contours, base = 120, span = 12) {
  const SR = 16000, out = []; let ph = 0;
  const hz = lvl => base * 2 ** (((lvl - 1) / 4) * span / 12);
  for (const pts of contours) {
    const n = Math.floor(SR * 0.28);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) * (pts.length - 1), a = Math.floor(t), b = Math.min(pts.length - 1, a + 1);
      const f = hz(pts[a] + (pts[b] - pts[a]) * (t - a)); ph += 2 * Math.PI * f / SR;
      const env = Math.min(1, i / 300, (n - i) / 300);
      out.push(env * 0.3 * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph)) + (Math.random() - 0.5) * 0.004);
    }
    for (let i = 0; i < SR * 0.09; i++) out.push((Math.random() - 0.5) * 0.002);
  }
  return Float32Array.from(out);
}
const T = { 1: [4.6, 4.6, 4.6], 2: [2.6, 3.2, 4.6], 3: [2.2, 1.3, 1.3], 4: [4.8, 3.2, 1.4] };
const tr = trackPitch(synth([T[1]], 150)); const voiced = Array.from(tr.f0).filter(Boolean);
assert.ok(voiced.length > 15, 'pitch found'); 
const med = voiced.sort((a, b) => a - b)[voiced.length >> 1]; assert.ok(Math.abs(med - 150 * 2 ** (3.6 / 4)) < 12, 'pitch near expected, got ' + med);
let total = 0, right = 0;
for (const base of [110, 150, 210]) for (const seq of [[1, 2, 3, 4], [4, 1], [2, 4, 3], [3, 3, 1], [1, 4, 2, 2], [4, 4]]) {
  const r = analyzeTones(synth(seq.map(t => T[t]), base), seq, 'standard');
  assert.ok(r.ok, 'analysed ' + seq);
  r.syllables.forEach((s, i) => { total++; if (s.heard === seq[i]) right++; });
  // the same audio must fail when a different tone is expected
}
console.log(`tone classifier on synthetic voice: ${right}/${total} syllables identified`);
assert.ok(right / total > 0.85);
let caught = 0, tries = 0;
for (const [said, expected] of [[[1, 1], [4, 4]], [[4, 4], [2, 2]], [[2, 2], [4, 1]], [[3, 4], [1, 2]]]) {
  const r = analyzeTones(synth(said.map(t => T[t]), 140), expected, 'standard');
  r.syllables.forEach(s => { tries++; if (!s.ok) caught++; });
}
console.log(`wrong tones flagged: ${caught}/${tries}`); assert.ok(caught / tries >= 0.75);

// The score may not depend on how high or low the voice is. Deep, middle and high voices, with narrow
// and wide ranges, say the same correct tones: every syllable must pass. The same voices saying the
// wrong tones must still be caught.
let accepted = 0, said = 0, flagged = 0, wrong = 0;
for (const span of [6, 9, 12]) for (const base of [62, 80, 100, 130, 170, 210, 250]) {
  for (const seq of [[1], [2], [3], [4], [1, 1], [3, 3], [1, 4], [2, 3], [4, 1], [3, 1], [1, 2, 3, 4], [3, 1, 4], [2, 4, 3], [1, 4, 2, 2], [1, 1, 4, 1]]) {
    const r = analyzeTones(synth(seq.map(t => T[t]), base, span), seq, 'standard');
    assert.ok(r.ok, `heard ${seq} at ${base} Hz`);
    r.syllables.forEach((s, i) => { said++; if (s.ok) accepted++; else console.log(`  flagged a correct tone: ${seq.join('')} syllable ${i + 1} at ${base} Hz, range ${span}`); });
  }
  for (const [spoken, expected] of [[[4, 4], [1, 1]], [[1, 1], [2, 4]], [[2, 1], [4, 1]], [[1, 3, 4], [1, 3, 2]]]) {
    const r = analyzeTones(synth(spoken.map(t => T[t]), base, span), expected, 'standard');
    r.syllables.forEach((s, i) => { if (spoken[i] !== expected[i]) { wrong++; if (!s.ok) flagged++; } });
  }
}
console.log(`correct tones accepted across deep and high voices: ${accepted}/${said}; wrong tones caught: ${flagged}/${wrong}`);
assert.equal(accepted, said, 'a correct tone was marked wrong for some voice');
assert.ok(flagged / wrong >= 0.85, 'wrong tones slipped through');

// Sentence drills, checked against every lesson sentence: word pieces carry pinyin and rebuild the sentence,
// and a fill-the-gap question has one right answer among four words the learner has been taught by then.
{
  const fs = await import('node:fs'); const APP = new URL('../app/', import.meta.url);
  globalThis.fetch = async url => { const f = new URL(url, APP); return fs.existsSync(f) ? { ok: true, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) } : { ok: false, status: 404 }; };
  const K = await import('../app/js/content.js'); const { getState } = await import('../app/js/store.js'); const { qCloze } = await import('../app/js/quiz.js');
  await K.loadContent(); assert.ok(K.C.units.length > 0, 'lessons loaded');
  getState().profile.relatives = ['mother', 'father', 'grandmother', 'older_brother', 'younger_sister'];
  assert.deepEqual(align('這裡有Wi-Fi嗎？', 'zhè lǐ yǒu Wi-Fi ma ?').map(x => x.p || x.h), ['zhè', 'lǐ', 'yǒu', 'Wi-Fi', 'ma', '？']);
  let sents = 0, made = 0;
  for (const [ui, u] of K.C.units.entries()) for (const s of K.unitSentences(u)) {
    sents++;
    const us = K.units(s), segs = K.segments(s), full = K.plainHant(s);
    assert.equal(segs.filter(x => x.kind === 'word').flatMap(x => x.us).length, us.filter(x => x.kind === 'syl').length, 'pieces cover ' + s.id);
    for (const x of segs) if (x.kind === 'word') for (const c of x.us) assert.ok(c.p, `pinyin missing for ${c.h} in ${s.id}`);
    const q = qCloze(s); if (!q) continue; made++;
    assert.equal(new Set(q.options.map(o => o.hant)).size, 4, 'four different options ' + s.id);
    assert.equal(q.options[q.answer], q.word);
    assert.equal(us.slice(q.blank.at, q.blank.at + q.blank.n).map(x => x.h).join(''), q.word.hant, 'the gap is the answer ' + s.id);
    q.options.forEach((o, i) => { if (i !== q.answer) assert.ok(!full.includes(o.hant), 'a wrong option is already in ' + s.id); assert.ok(K.C.units.findIndex(x => x.id === K.C.wordUnit[o.id]) <= ui, 'option not taught yet in ' + s.id); });
  }
  console.log(`fill-the-gap questions made for ${made}/${sents} sentences`);
  assert.ok(made / sents > 0.95);
}
console.log('logic tests passed');
