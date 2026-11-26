// Pacing toward the target date, and the estimated proficiency level.
import { getState, LEVELS, dayKey, daysBetween } from './store.js';
import { C, levelUnits, levelWords, levelIndex, unitWords } from './content.js';
import { MATURE_DAYS, KNOWN_DAYS } from './srs.js';

const REVIEW_FACTOR = 2;  // a unit's minutes are the first pass; reviews and drills take about the same again
const PASS = 80;

export function unitMinutes(u) { return (u.minutes || 20) * REVIEW_FACTOR; }

export function unitProgress(u) {
  const st = getState(); const words = unitWords(u);
  if (!words.length) return st.units[u.id] && st.units[u.id].done ? 1 : 0;
  let score = 0;
  for (const w of words) {
    const c = st.cards[w.id];
    if (!c) continue;
    score += c.interval >= MATURE_DAYS ? 1 : c.last ? 0.6 : 0.2;
  }
  return Math.min(1, score / words.length);
}
export function unitDone(u) { const s = getState().units[u.id]; return !!(s && s.done); }

export function unitsToTarget() {
  const target = levelIndex(getState().profile.targetLevel);
  return C.units.filter(u => levelIndex(u.level) <= target);
}
export function nextUnit() {
  return unitsToTarget().find(u => !unitDone(u)) || C.units.find(u => !unitDone(u)) || null;
}

export function pace() {
  const p = getState().profile;
  const all = unitsToTarget();
  const left = all.filter(u => !unitDone(u));
  const minutesLeft = Math.round(left.reduce((s, u) => s + unitMinutes(u) * (1 - 0.6 * unitProgress(u)), 0));
  const todayK = dayKey();
  const daysLeft = p.targetDate ? Math.max(1, daysBetween(todayK, p.targetDate)) : null;
  const needPerDay = daysLeft ? Math.ceil(minutesLeft / daysLeft) : null;
  const daysAtPace = Math.ceil(minutesLeft / Math.max(1, p.minutes));
  const finish = new Date(); finish.setDate(finish.getDate() + daysAtPace);
  let status = 'none';
  if (!left.length) status = 'done';
  else if (daysLeft !== null) status = needPerDay <= p.minutes ? 'on-track' : needPerDay <= p.minutes * 1.5 ? 'tight' : 'behind';
  const coreLeft = left.filter(u => u.core).length;
  return { total: all.length, done: all.length - left.length, left: left.length, minutesLeft, daysLeft, needPerDay, daysAtPace, finishDate: dayKey(finish), status, coreLeft,
    unitsPerWeek: daysLeft ? Math.max(0.1, Math.round(10 * left.length / (daysLeft / 7)) / 10) : null };
}

// Coverage of a level's word list: share of words in long-term memory.
export function coverage(levelId) {
  const st = getState(); const words = levelWords(levelId);
  if (!words.length) return { pct: 0, known: 0, total: 0 };
  let known = 0;
  for (const w of words) { const c = st.cards[w.id]; if (c && c.interval >= MATURE_DAYS) known++; }
  return { pct: Math.round(100 * known / words.length), known, total: words.length };
}
export function bestTest(levelId) {
  const t = getState().tests.filter(x => x.kind === 'level' && x.level === levelId);
  return t.length ? t.reduce((a, b) => (b.score > a.score ? b : a)) : null;
}

// Estimated level: the highest level whose vocabulary coverage and level test both pass.
// The 80% threshold is Coopanese's own rule of thumb, not an official TOCFL rule.
export function estimate() {
  const st = getState();
  let held = -1;
  const placed = st.tests.filter(t => t.kind === 'placement').slice(-1)[0];
  if (placed) held = levelIndex(placed.level) - 1;
  const rows = LEVELS.map((l, i) => {
    const cov = coverage(l.id); const test = bestTest(l.id);
    const has = levelUnits(l.id).length > 0;
    const pass = has && cov.pct >= PASS && test && test.score >= PASS;
    return { ...l, i, cov, test, has, pass };
  });
  for (const r of rows) { if (r.pass && r.i === held + 1) held = r.i; }
  const working = rows[Math.min(rows.length - 1, held + 1)];
  const toward = Math.round(working.cov.pct * 0.6 + (working.test ? Math.min(100, working.test.score) : 0) * 0.4);
  return { held: held >= 0 ? rows[held] : null, working, toward, rows, pass: PASS };
}

export function wordTotals() {
  const st = getState(); let known = 0, strong = 0, learning = 0;
  for (const id of Object.keys(st.cards)) {
    const c = st.cards[id];
    if (c.interval >= KNOWN_DAYS) known++; else if (c.interval >= MATURE_DAYS) strong++; else if (c.last) learning++;
  }
  return { known, strong, learning, total: Object.keys(C.wordById).length };
}

// Strengths and weaknesses: the starting test's profile blended with recent practice.
export const SKILLS = ['tones', 'listening', 'reading', 'vocabulary', 'grammar', 'speaking'];
export const SKILL_LABEL = { tones: 'Tones', listening: 'Listening', reading: 'Reading', vocabulary: 'Vocabulary', grammar: 'Grammar', speaking: 'Speaking' };
export function skillProfile() {
  const st = getState(); const base = st.profile.skillProfile || {};
  return SKILLS.map(k => {
    const v = st.skills[k] || [0, 0];
    const recent = v[1] >= 3 ? v[0] / v[1] : null;
    const placed = base[k] != null ? base[k] : null;
    // recent practice takes over from the test result as evidence builds up
    const w = recent == null ? 0 : Math.min(1, v[1] / 20);
    const value = placed == null ? recent : recent == null ? placed : placed * (1 - w) + recent * w;
    return { key: k, label: SKILL_LABEL[k], value, pct: value == null ? null : Math.round(value * 100) };
  });
}
export function weakest(n = 2) {
  return skillProfile().filter(s => s.value != null && s.value < 0.75).sort((a, b) => a.value - b.value).slice(0, n).map(s => s.key);
}
