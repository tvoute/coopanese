// Combining two copies of saved progress (this phone's and a backup's) so that nothing either one holds is lost.
// Pure functions with no imports: tools/test-logic.mjs runs them without a browser.
// The rule throughout: for each word, sentence, unit and day, keep whichever copy is further along.

const clone = x => JSON.parse(JSON.stringify(x));
const keys = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];

// When a copy was last really used: the newest review, sentence or practice day (the stamp alone moves whenever the app is opened).
export function lastActive(s) {
  if (!s) return 0; let t = 0;
  for (const c of Object.values(s.cards || {})) if (c && c.last > t) t = c.last;
  for (const r of Object.values(s.sentences || {})) if (r && r.last > t) t = r.last;
  const days = Object.keys(s.days || {}).filter(k => { const d = s.days[k]; return d && (d.sec > 0 || d.reviews > 0); }).sort();
  if (days.length) { const [y, m, d] = days[days.length - 1].split('-').map(Number); t = Math.max(t, new Date(y, m - 1, d, 12).getTime()); }
  return t;
}
export function hasProgress(s) {
  return !!(s && s.profile && (s.profile.onboarded || Object.keys(s.cards || {}).length || Object.keys(s.days || {}).length || (s.tests || []).length));
}
// A few plain numbers that describe a copy, for "is this the right backup?" and for the person who looks after the backups.
export function summarize(s) {
  const cards = Object.values((s && s.cards) || {}), days = Object.values((s && s.days) || {});
  return { words: cards.filter(c => c && c.last).length, unitsDone: Object.values((s && s.units) || {}).filter(u => u && u.done).length,
    days: days.filter(d => d && (d.sec >= 60 || d.reviews > 0)).length, lastActive: lastActive(s) };
}

function pickCard(a, b) {
  if (!a) return b; if (!b) return a;
  if ((a.last || 0) !== (b.last || 0)) return (a.last || 0) > (b.last || 0) ? a : b; // the more recent review knows the word best
  if ((a.reps || 0) !== (b.reps || 0)) return (a.reps || 0) > (b.reps || 0) ? a : b;
  return (a.added || 0) <= (b.added || 0) ? a : b;
}
function pickSentence(a, b) {
  if (!a) return b; if (!b) return a;
  const w = (a.last || 0) !== (b.last || 0) ? ((a.last || 0) > (b.last || 0) ? a : b) : ((a.seen || 0) >= (b.seen || 0) ? a : b);
  const spoken = Math.max(a.spoken || 0, b.spoken || 0);
  return spoken ? { ...w, spoken } : w;
}
function pickUnit(a, b) {
  if (!a) return b; if (!b) return a;
  const u = { ...b, ...a };
  if (a.started || b.started) u.started = a.started || b.started;
  // done holds the day it was finished (or true): keep the earliest day either copy knows
  const done = [a.done, b.done].filter(Boolean);
  if (done.length) u.done = done.filter(d => typeof d === 'string').sort()[0] || done[0];
  return u;
}
function pickDay(a, b) {
  if (!a) return b; if (!b) return a;
  // The two copies usually share history, so adding would count a day twice. The larger number is the safe one.
  const d = { ...b, ...a };
  for (const k of ['sec', 'reviews', 'right', 'spoken']) d[k] = Math.max(a[k] || 0, b[k] || 0);
  d.steps = { ...(b.steps || {}), ...(a.steps || {}) };
  return d;
}
function pickPairs(first, second) { // skills and tones: [right, total] pairs that fade over time, so they cannot be added up
  const out = {};
  for (const k of keys(first, second)) { const x = first && first[k], y = second && second[k]; out[k] = x && x[1] > 0 ? x : (y && y[1] > 0 ? y : (x || y)); }
  return out;
}
function mergeTests(a, b) { // every test either copy has; a test both have is kept once
  const count = list => { const m = new Map(); for (const t of list || []) { const k = JSON.stringify(t); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const ca = count(a), cb = count(b), out = [];
  for (const k of new Set([...ca.keys(), ...cb.keys()])) for (let i = 0; i < Math.max(ca.get(k) || 0, cb.get(k) || 0); i++) out.push(JSON.parse(k));
  return out.map((t, i) => [t, i]).sort((x, y) => String(x[0].date || '').localeCompare(String(y[0].date || '')) || x[1] - y[1]).map(x => x[0]);
}
function each(a, b, pick) { const out = {}; for (const k of keys(a, b)) { const v = pick(a && a[k], b && b[k]); if (v !== undefined && v !== null) out[k] = v; } return out; }

// mine: what is on this phone. theirs: the backup. prefer says whose name, goal and settings win when both have them:
// 'theirs' for a restore the learner asked for, otherwise whichever copy was used more recently.
export function mergeStates(mine, theirs, { prefer } = {}) {
  if (!hasProgress(theirs)) return clone(mine);
  if (!hasProgress(mine)) return clone(theirs);
  const A = clone(mine), B = clone(theirs);
  let first = prefer === 'theirs' ? B : prefer === 'mine' ? A : (lastActive(B) > lastActive(A) ? B : A);
  let second = first === A ? B : A;
  if (!first.profile.onboarded && second.profile.onboarded) [first, second] = [second, first];
  const out = { ...second, ...first };
  out.version = 1;
  out.profile = { ...second.profile, ...first.profile };
  out.settings = { ...second.settings, ...first.settings };
  out.cards = each(A.cards, B.cards, pickCard);
  out.sentences = each(A.sentences, B.sentences, pickSentence);
  out.units = each(A.units, B.units, pickUnit);
  out.days = each(A.days, B.days, pickDay);
  out.skills = pickPairs(first.skills, second.skills);
  out.tones = pickPairs(first.tones, second.tones);
  out.tests = mergeTests(A.tests, B.tests);
  out.stamp = Math.max(A.stamp || 0, B.stamp || 0);
  return out;
}
