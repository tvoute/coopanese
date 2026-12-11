// Checks the relay's backup store (the real Code.gs, run by tools/relay-sim.mjs) and the rules for combining two
// copies of progress (app/js/merge.js). No browser and no network. Usage: node tools/test-relay.mjs
import assert from 'node:assert';
import { makeRelay } from './relay-sim.mjs';
import { mergeStates, hasProgress, summarize, lastActive } from '../app/js/merge.js';

const CODE = 'K7QM4T9XHB2W', OTHER = 'ZZZZ2222YYYY';
const T0 = Date.UTC(2026, 11, 1, 15);
const state = (over = {}) => ({ version: 1, profile: { onboarded: true, name: 'Cooper', partner: 'Mei', relatives: ['mother'], minutes: 15, targetLevel: 'level2' },
  settings: { pinyin: 'always', azureKey: '', azureRegion: 'eastus' }, cards: {}, sentences: {}, units: {}, days: {}, skills: { listening: [0, 0] }, tones: { 1: [0, 0] }, tests: [], stamp: T0, ...over });
const card = (last, reps = 2, interval = 3) => ({ reps, interval, ease: 2.5, due: last + interval * 86400000, lapses: 0, last, added: T0 - 86400000 });

// ---------- the relay
{ // not set up yet: says so, stores nothing, and the feedback side is untouched
  const r = makeRelay({ ready: false });
  assert.deepEqual(r.post({ op: 'hello', v: 1 }), { ok: true, backup: false });
  assert.equal(r.post({ op: 'save', v: 1, code: CODE, base: null, state: state() }).error, 'off');
  assert.equal(r.post({ op: 'load', v: 1, code: CODE }).error, 'off');
  assert.equal(r.files.size, 0);
  assert.deepEqual(r.post({ v: 1, id: 'abcdefgh1234', kind: 'idea', text: 'A note.', at: '2026-12-11' }), { ok: true });
  assert.equal(r.issues.length, 1);
}
{ // a token that cannot write files: the setup check fails loudly and backup stays off
  const r = makeRelay({ ready: false, canWrite: false });
  assert.throws(() => r.testBackup(), /NOT ready/);
  assert.equal(r.post({ op: 'hello', v: 1 }).backup, false);
}
const r = makeRelay();
assert.deepEqual(r.post({ op: 'hello', v: 1 }), { ok: true, backup: true });

// first save makes the learner's file; the path does not contain the code
const s1 = state({ cards: { w1: card(T0) } });
let out = r.post({ op: 'save', v: 1, code: CODE, base: null, name: 'Cooper', summary: summarize(s1), state: s1 });
assert.ok(out.ok && /^[0-9a-f]{40}$/.test(out.rev), JSON.stringify(out));
const rev1 = out.rev; let f = r.backupFile();
assert.equal(f.name, 'Cooper'); assert.equal(f.code, CODE); assert.deepEqual(f.state, s1);
assert.ok(![...r.files.keys()].some(p => p.includes(CODE)));
assert.equal(r.history.filter(h => h.message.startsWith('Backup: Cooper')).length, 1);

// a second save straight away is put off, not lost
assert.equal(r.post({ op: 'save', v: 1, code: CODE, base: rev1, state: s1 }).error, 'slow');
r.later(30);

// a save built on the current copy replaces it; the earlier copy stays in the history
const s2 = state({ cards: { w1: card(T0 + 1000, 3), w2: card(T0 + 2000) } });
out = r.post({ op: 'save', v: 1, code: CODE, base: rev1, state: s2 });
assert.ok(out.ok && out.rev !== rev1); const rev2 = out.rev;
assert.deepEqual(r.backupFile().state, s2);
assert.equal(r.history.filter(h => h.path.startsWith('backups/') && !h.path.endsWith('setup-check.json')).length, 2);
r.later(30);

// a save built on an older copy is refused and changes nothing: the phone gets the current copy back to combine
out = r.post({ op: 'save', v: 1, code: CODE, base: rev1, state: state() });
assert.equal(out.ok, false); assert.equal(out.error, 'conflict'); assert.equal(out.rev, rev2); assert.deepEqual(out.state, s2);
assert.deepEqual(r.backupFile().state, s2);
// so is a save that names no copy at all when one exists (a new phone, or an answer that was lost on the way)
out = r.post({ op: 'save', v: 1, code: CODE, base: null, state: state() });
assert.equal(out.error, 'conflict'); assert.deepEqual(r.backupFile().state, s2);

// load: the right code gets the copy, lower case and dashes are fine, a wrong code gets nothing
out = r.post({ op: 'load', v: 1, code: 'k7qm-4t9x-hb2w' });
assert.ok(out.ok); assert.equal(out.rev, rev2); assert.equal(out.name, 'Cooper'); assert.deepEqual(out.state, s2);
assert.equal(r.post({ op: 'load', v: 1, code: OTHER }).error, 'none');
assert.equal(r.post({ op: 'load', v: 1, code: 'SHORT' }).error, 'bad');
assert.equal(r.post({ op: 'load', v: 1, code: 'K7QM4T9XHB2O' }).error, 'bad'); // O is not in the alphabet

// what is not a saved state is refused
assert.equal(r.post({ op: 'save', v: 1, code: OTHER, base: null, state: { version: 2, profile: {} } }).error, 'bad');
assert.equal(r.post({ op: 'save', v: 1, code: OTHER, base: null, state: 'x' }).error, 'bad');
assert.equal(r.post({ op: 'save', v: 1, code: OTHER, base: null, state: state({ junk: 'x'.repeat(700000) }) }).error, 'big');
assert.equal(r.post({ op: 'wipe', v: 1, code: CODE }).error, 'bad');
assert.equal(r.backupFiles().length, 1);

// a second learner gets a file of their own
out = r.post({ op: 'save', v: 1, code: OTHER, base: null, name: '<b>Ana</b> @x', state: state({ profile: { onboarded: true, name: 'Ana' } }) });
assert.ok(out.ok); assert.equal(r.backupFiles().length, 2);
assert.equal(r.backupFiles().find(x => x.code === OTHER).name, 'bAnab x');
assert.deepEqual(r.backupFiles().find(x => x.code === CODE).state, s2);

// guessing codes runs into the day's limit, and the limit lifts the next day
{ const g = makeRelay(); let n = 0, last;
  for (let i = 0; i < 80; i++) { last = g.post({ op: 'load', v: 1, code: 'AAAABBBBCC' + '23456789'[i % 8] + 'ABCDEFGH'[(i >> 3) % 8] }); if (last.error === 'none') n++; }
  assert.equal(n, 60); assert.equal(last.error, 'limit');
  g.later(86400); assert.equal(g.post({ op: 'load', v: 1, code: OTHER }).error, 'none'); }
// no more than ten new learners a day
{ const g = makeRelay(); let made = 0;
  for (let i = 0; i < 12; i++) { const o = g.post({ op: 'save', v: 1, code: 'NEWW2222333' + 'ABCDEFGHJKMN'[i], base: null, state: state() }); if (o.ok) made++; else assert.equal(o.error, 'limit'); }
  assert.equal(made, 10); }
// GitHub unreachable: an error, never a crash and never a half-written file
{ const g = makeRelay(); g.down = true; assert.equal(g.post({ op: 'save', v: 1, code: CODE, base: null, state: state() }).error, 'failed'); assert.equal(g.backupFiles().length, 0); }

// ---------- combining two copies
const A = state({ stamp: T0 + 5e6,
  cards: { both: card(T0 + 100, 2), mineNewer: card(T0 + 9000, 5, 12), theirsNewer: card(T0 + 50, 1), onlyMine: card(T0 + 10), fresh: { ...card(0, 0, 0), last: 0 } },
  sentences: { s1: { seen: 4, right: 3, last: T0 + 500 }, s2: { seen: 1, right: 1, last: T0 + 10, spoken: 2 } },
  units: { u1: { started: true, done: '2026-12-03' }, u2: { started: true } },
  days: { '2026-12-01': { sec: 600, reviews: 20, right: 15, spoken: 2, steps: { cards: true } }, '2026-12-03': { sec: 300, reviews: 5, right: 5, spoken: 0, steps: {} } },
  skills: { listening: [8, 10], reading: [0, 0] }, tones: { 1: [3, 4] },
  tests: [{ date: '2026-12-01', kind: 'placement', level: 'novice1' }, { date: '2026-12-03', kind: 'unit', unit: 'u1', score: 90 }] });
const B = state({ stamp: T0 + 1e6, profile: { onboarded: true, name: 'Cooper', partner: 'Mei-Ling', relatives: ['mother', 'father'], minutes: 20, targetLevel: 'level1' },
  settings: { pinyin: 'tap', azureKey: '', azureRegion: 'eastus' },
  cards: { both: card(T0 + 100, 2), mineNewer: card(T0 + 4000, 3, 6), theirsNewer: card(T0 + 7000, 4, 9), onlyTheirs: card(T0 + 20), fresh: card(T0 + 30, 1) },
  sentences: { s1: { seen: 2, right: 2, last: T0 + 100, spoken: 1 }, s3: { seen: 1, right: 0, last: T0 + 5 } },
  units: { u1: { started: true, done: '2026-12-02' }, u2: { started: true, done: '2026-12-04' }, u3: { started: true } },
  days: { '2026-12-01': { sec: 400, reviews: 30, right: 22, spoken: 0, steps: { unit: true } }, '2026-12-02': { sec: 900, reviews: 12, right: 10, spoken: 4, steps: {} } },
  skills: { listening: [2, 4], reading: [5, 6] }, tones: { 1: [1, 2], 2: [2, 2] },
  tests: [{ date: '2026-12-01', kind: 'placement', level: 'novice1' }, { date: '2026-12-02', kind: 'unit', unit: 'u1', score: 70 }] });
const snapA = JSON.stringify(A), snapB = JSON.stringify(B);
const M = mergeStates(A, B);
assert.equal(JSON.stringify(A), snapA); assert.equal(JSON.stringify(B), snapB); // neither input is touched
// every word, sentence, unit, day and test from either copy is there
for (const k of [...Object.keys(A.cards), ...Object.keys(B.cards)]) assert.ok(M.cards[k], k);
assert.equal(M.cards.mineNewer.reps, 5); assert.equal(M.cards.theirsNewer.reps, 4); assert.equal(M.cards.fresh.reps, 1);
assert.deepEqual(M.sentences.s1, { seen: 4, right: 3, last: T0 + 500, spoken: 1 }); assert.ok(M.sentences.s2 && M.sentences.s3);
assert.deepEqual(M.units, { u1: { started: true, done: '2026-12-02' }, u2: { started: true, done: '2026-12-04' }, u3: { started: true } });
assert.deepEqual(M.days['2026-12-01'], { sec: 600, reviews: 30, right: 22, spoken: 2, steps: { unit: true, cards: true } });
assert.ok(M.days['2026-12-02'] && M.days['2026-12-03']);
assert.equal(M.tests.length, 3); assert.deepEqual(M.tests.map(t => t.date), ['2026-12-01', '2026-12-02', '2026-12-03']);
// A was used more recently, so its name, goal and settings win; the backup's win when the learner asked for a restore
assert.equal(M.profile.partner, 'Mei'); assert.equal(M.settings.pinyin, 'always'); assert.deepEqual(M.skills.listening, [8, 10]); assert.deepEqual(M.skills.reading, [5, 6]);
const R = mergeStates(A, B, { prefer: 'theirs' });
assert.equal(R.profile.partner, 'Mei-Ling'); assert.equal(R.profile.minutes, 20); assert.equal(R.settings.pinyin, 'tap'); assert.deepEqual(R.tones[2], [2, 2]);
assert.deepEqual(R.cards, M.cards); assert.deepEqual(R.days, M.days);
// combining is safe to repeat and the order does not change what is kept
assert.deepEqual(mergeStates(M, B).cards, M.cards); assert.deepEqual(mergeStates(M, A), M);
assert.deepEqual(mergeStates(B, A).cards, M.cards); assert.deepEqual(mergeStates(B, A).days, M.days); assert.deepEqual(mergeStates(B, A).units, M.units);
// nothing ever goes down: no word loses reviews it had in either copy
for (const [k, c] of Object.entries(M.cards)) for (const src of [A, B]) if (src.cards[k]) assert.ok(c.last >= src.cards[k].last, k);
// a new phone with nothing on it takes the backup whole; a backup with nothing in it changes nothing
const blank = state({ profile: { onboarded: false, name: '' }, stamp: T0 + 9e9 });
assert.equal(hasProgress(blank), false);
assert.deepEqual(mergeStates(blank, A), A); assert.deepEqual(mergeStates(A, blank), A);
// a phone that was set up again but not yet used keeps its own cards and still gets the backup's profile on a restore
const again = state({ profile: { onboarded: true, name: 'Coop' }, cards: { z: card(T0 + 99999) }, stamp: T0 + 9e9 });
const R2 = mergeStates(again, A, { prefer: 'theirs' });
assert.equal(R2.profile.name, 'Cooper'); assert.ok(R2.cards.z && R2.cards.onlyMine);
assert.ok(lastActive(A) >= T0 + 9000); assert.deepEqual(summarize(A), { words: 4, unitsDone: 1, days: 2, lastActive: lastActive(A) });
console.log('relay and merge tests passed');
