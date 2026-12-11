// Demo mode: the app opened from its own address, <site>/demo/. It is for looking around, not for learning.
// A demo keeps its own saved state (separate storage keys), starts as a sample learner, and never sends a
// feedback note anywhere. Nothing in the app links to it, so a learner never meets it, and nothing done in a
// demo can reach a learner's progress: the demo lives only in the browser that opened the demo address.
// It has its own page and manifest (app/demo/) so that Add to Home Screen makes a "Coopanese Demo" icon that
// opens the demo: a phone drops anything after a "?" when it saves a web app, so the address has to carry it.
const here = typeof location !== 'undefined';
const asked = here && new URLSearchParams(location.search).has('demo'); // the first demo link, ?demo: still honoured
export const DEMO = here && (/\/demo\/(index\.html)?$/.test(location.pathname) || asked);
if (DEMO) globalThis.__coopDemo = true; // for code that must stand still in a demo without importing this file
if (asked && !/\/demo\/(index\.html)?$/.test(location.pathname)) location.replace(new URL('demo/', document.baseURI).href + location.hash);
// The real app's address, for leaving the demo.
export const realAppUrl = () => new URL('./', document.baseURI).href;

// The storage key to use: 'coopanese.v1' stays as it is for a learner and becomes 'coopanese.demo.v1' in a demo.
export const storageKey = k => (DEMO ? k.replace('coopanese.', 'coopanese.demo.') : k);

const SAMPLE_KEY = 'coopanese.demo.sample';
// The sample learner's fiancée. A demo begun while she was still called Mei is renamed once (renameSamplePartner);
// after that a name typed into the demo's Settings is left alone. None of this ever runs for a learner.
export const SAMPLE_PARTNER = 'Ashlee';
const NAMED_KEY = 'coopanese.demo.partner';
export function samplePartnerDue() { try { return localStorage.getItem(NAMED_KEY) !== SAMPLE_PARTNER; } catch (e) { return false; } }
export function samplePartnerDone() { try { localStorage.setItem(NAMED_KEY, SAMPLE_PARTNER); } catch (e) { /* ignore */ } }
export const SAMPLES = [
  { id: 'new', title: 'Brand new', body: 'The welcome screens, the starting test and the first lesson.' },
  { id: 'weeks', title: 'Three weeks in', body: 'Seven lessons done, reviews due today, a streak under way.' },
  { id: 'months', title: 'Three months in', body: 'Both Novice levels held, Level 1 started.' },
];
// Which sample this demo was started from, and when: { kind, at } or null before the first start.
export function loadedSample() { try { return JSON.parse(localStorage.getItem(SAMPLE_KEY) || 'null'); } catch (e) { return null; } }
export function markSample(kind) { try { localStorage.setItem(SAMPLE_KEY, JSON.stringify({ kind, at: Date.now() })); } catch (e) { /* ignore */ } }

const DAY = 86400e3;
const dk = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const ago = n => dk(new Date(Date.now() - n * DAY));

// A saved state for a sample learner, dated back from today. C is the loaded lesson content.
// Returns null for the brand-new learner (an empty state). The numbers are made up but hang together:
// the same words, days and tests a real learner at that point would have.
export function buildSample(kind, C) {
  if (kind !== 'weeks' && kind !== 'months') return null;
  const now = Date.now(); const long = kind === 'months';
  const ids = C.units.map(u => u.id);
  const done = ids.slice(0, long ? 22 : 7);
  const started = long ? ids.slice(22, 24) : [ids[7], ids[10]].filter(Boolean);
  const span = long ? 90 : 21;

  const cards = {}; let k = 0;
  done.forEach((id, i) => {
    const settled = i < (long ? 18 : 5); // older lessons: most words already in long-term memory
    for (const w of C.unitById[id].words) { k++;
      cards[w.id] = { reps: settled ? 5 + k % 3 : 2 + k % 3, interval: settled ? (k % 6 ? 22 + k % 11 : 9) : (k % 3 ? 8 + k % 5 : 3), ease: 2.3 + (k % 5) / 10,
        due: now + (k % (long ? 9 : 3) === 0 ? -3600e3 : (1 + k % 6) * DAY), lapses: k % 4 === 0 ? 1 : 0, last: now - (1 + k % 3) * DAY, added: now - (span - 1) * DAY + k * 1000 }; }
  });
  for (const id of started) for (const w of C.unitById[id].words) { k++;
    cards[w.id] = { reps: 1 + k % 3, interval: 1 + k % 4, ease: 2.3 + (k % 5) / 10, due: now + (k % 3 === 0 ? -3600e3 : (1 + k % 6) * DAY), lapses: k % 4 === 0 ? 1 : 0, last: now - (1 + k % 3) * DAY, added: now - 6 * DAY + k * 1000 }; }

  const days = {};
  for (let i = 1; i <= span; i++) {
    if (i === 9 || i === 15 || (i > 21 && i % 8 === 0)) continue; // a few missed days, like anyone
    days[ago(i)] = { sec: 600 + ((i * 37) % 9) * 120, reviews: 30 + (i * 13) % 40, right: 24 + (i * 11) % 30, spoken: 4 + i % 7, steps: { cards: true, speak: true, unit: i % 2 === 0 } };
  }
  days[ago(0)] = { sec: 420, reviews: 26, right: 21, spoken: 5, steps: { cards: true } };

  const sentences = {}; let n = 0;
  for (const id of done) for (const s of C.unitById[id].sentences.slice(0, long ? 10 : 6)) { n++; sentences[s.id] = { seen: 2 + n % 4, right: 1 + n % 3, last: now - (1 + n % 9) * DAY }; }

  const placement = { tones: 0.67, listening: 0.8, reading: 0.4, vocabulary: 0.5, grammar: 0.3 };
  const tests = [{ date: ago(span), kind: 'placement', level: 'novice1', skills: placement }];
  const check = (i, back, score) => { if (done[i]) tests.push({ date: ago(back), kind: 'unit', unit: done[i], score }); };
  if (long) {
    check(2, 80, 88); check(5, 66, 92); check(9, 52, 84);
    tests.push({ date: ago(50), kind: 'level', level: 'novice1', listening: 92, reading: 88, speaking: 84, score: 88 });
    check(12, 38, 90); check(16, 24, 79); check(19, 13, 86);
    tests.push({ date: ago(10), kind: 'level', level: 'novice2', listening: 90, reading: 81, speaking: 82, score: 84 });
    check(21, 4, 91);
  } else { check(2, 12, 88); check(5, 4, 92); }

  return { version: 1,
    profile: { onboarded: true, name: 'Cooper', partner: SAMPLE_PARTNER, relatives: ['mother', 'father', 'older_sister'], targetDate: dk(new Date(now + (long ? 120 : 160) * DAY)), targetLevel: 'level2', minutes: 15,
      startDate: ago(span), home_country: 'us', job: '', startLevel: 'novice1', skillProfile: placement, boost: [] },
    cards, sentences,
    units: Object.fromEntries([...done.map((id, i) => [id, { started: true, done: ago(Math.max(1, Math.round(span - (i + 1) * span / (done.length + 1)))) }]), ...started.map(id => [id, { started: true }])]),
    days,
    skills: long ? { listening: [26, 30], reading: [24, 31], speaking: [20, 27], tones: [21, 28], vocabulary: [28, 32], grammar: [20, 29] }
      : { listening: [41, 48], reading: [30, 44], speaking: [22, 31], tones: [19, 30], vocabulary: [52, 60], grammar: [17, 26] },
    tones: long ? { 1: [28, 30], 2: [24, 30], 3: [20, 29], 4: [27, 31] } : { 1: [18, 20], 2: [13, 20], 3: [9, 19], 4: [17, 21] },
    tests };
}
