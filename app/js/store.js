// Saved state. Everything lives in localStorage on the phone. backup.js keeps a private copy of it off the phone
// once the learner turns that on; nothing here depends on it.
import { storageKey } from './demo.js';
const KEY = storageKey('coopanese.v1'); // a demo (?demo) keeps its own copy and never reads a learner's
const SAFE = KEY + '.before-restore';

export const LEVELS = [
  { id: 'novice1', tocfl: 'Novice 1', cefr: 'pre-A1', hsk: 'HSK 1' },
  { id: 'novice2', tocfl: 'Novice 2', cefr: 'pre-A1', hsk: 'HSK 2' },
  { id: 'level1', tocfl: 'Band A · Level 1', cefr: 'A1', hsk: 'HSK 3' },
  { id: 'level2', tocfl: 'Band A · Level 2', cefr: 'A2', hsk: 'HSK 4' },
  { id: 'level3', tocfl: 'Band B · Level 3', cefr: 'B1', hsk: 'HSK 5' },
];

// The Azure voice that reads the Chinese aloud. The choice is saved as settings.speaker. Saved progress from before
// the choice was offered carries settings.voice instead: that was the old female default unless someone changed it,
// so it moves to the male default, and a voice that was picked on purpose is kept (see merge below).
export const MALE_VOICE = 'zh-TW-YunJheNeural';
export const VOICES = [[MALE_VOICE, 'Male'], ['zh-TW-HsiaoChenNeural', 'Female 1'], ['zh-TW-HsiaoYuNeural', 'Female 2']];
const OLD_DEFAULT_VOICE = 'zh-TW-HsiaoChenNeural';

const DEFAULTS = () => ({
  version: 1,
  profile: { onboarded: false, name: '', partner: '', relatives: [], targetDate: '', targetLevel: 'level2', minutes: 15, startDate: '', home_country: '', job: '', startLevel: 'novice1', skillProfile: null, boost: [] },
  settings: { newPerDay: 8, pinyin: 'always', rate: 1, strictness: 'standard', translateOut: 'tiles', cardSentences: 'some', azureKey: '', azureRegion: '', speaker: MALE_VOICE, theme: 'auto' },
  cards: {},      // wordId -> { reps, interval, ease, due, lapses, last, added }
  sentences: {},  // sentenceId -> { seen, right, last }
  units: {},      // unitId -> { started, done }
  days: {},       // 'YYYY-MM-DD' -> { sec, reviews, right, spoken, steps:{} }
  skills: { listening: [0, 0], reading: [0, 0], speaking: [0, 0], tones: [0, 0], vocabulary: [0, 0], grammar: [0, 0] }, // [right, total], decayed
  tones: { 1: [0, 0], 2: [0, 0], 3: [0, 0], 4: [0, 0] },
  tests: [],      // { date, kind, level, unit, listening, reading, speaking, score }
  stamp: 0,       // when anything here last changed (ms); a backup uses it to tell which copy is the more recent
});

function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (saved[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && ['profile', 'settings', 'skills', 'tones'].includes(k)) base[k] = { ...base[k], ...saved[k] };
    else base[k] = saved[k];
  }
  const old = saved.settings;
  if (old && typeof old === 'object' && old.speaker === undefined && old.voice && old.voice !== OLD_DEFAULT_VOICE && VOICES.some(v => v[0] === old.voice)) base.settings.speaker = old.voice;
  if (!VOICES.some(v => v[0] === base.settings.speaker)) base.settings.speaker = MALE_VOICE;
  delete base.settings.voice;
  return base;
}

let state = DEFAULTS();
try { state = merge(DEFAULTS(), JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { /* start fresh */ }

const subs = new Set();
let timer = null;
function persist() {
  clearTimeout(timer);
  timer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); } }, 150);
}
export function getState() { return state; }
export function update(fn) { fn(state); state.stamp = Date.now(); persist(); subs.forEach(f => f()); }
export function subscribe(f) { subs.add(f); return () => subs.delete(f); }
export function flush() { clearTimeout(timer); try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } }
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

// Swaps in a whole saved state (a restored or combined backup). With keep, what was on the phone until now is
// set aside first under its own key, so a restore can always be undone by hand.
export function replaceState(next, keep = false) {
  if (!next || next.version !== 1 || !next.profile) throw new Error('Not a Coopanese backup');
  flush();
  if (keep) { try { localStorage.setItem(SAFE, JSON.stringify({ at: new Date().toISOString(), state })); } catch (e) { /* no room: go on, the backup copy still exists */ } }
  state = merge(DEFAULTS(), JSON.parse(JSON.stringify(next))); flush(); subs.forEach(f => f());
}
export function resetAll() { state = DEFAULTS(); flush(); subs.forEach(f => f()); }
// Replace everything with a ready-made state (a demo's sample learner).
export function loadState(data) { state = merge(DEFAULTS(), data); flush(); subs.forEach(f => f()); }
export function exportJSON() { return JSON.stringify(state, null, 1); }
export function importJSON(text) {
  const data = JSON.parse(text);
  if (!data || data.version !== 1 || !data.profile) throw new Error('Not a Coopanese backup');
  state = merge(DEFAULTS(), data); flush(); subs.forEach(f => f());
}

// ---- dates
export function dayKey(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function parseDay(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
export function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 86400000); }

export function today() {
  const k = dayKey();
  if (!state.days[k]) state.days[k] = { sec: 0, reviews: 0, right: 0, spoken: 0, steps: {} };
  return state.days[k];
}
export function addTime(sec) { if (sec > 0) update(() => { today().sec += sec; }); }
export function markStep(name) {
  if (today().steps[name]) return; // safe to call while rendering: it changes state once, on the next tick
  today().steps[name] = true; queueMicrotask(() => update(() => {}));
}

export function streak() {
  let n = 0; const d = new Date();
  const active = k => state.days[k] && (state.days[k].sec >= 60 || state.days[k].reviews > 0);
  if (!active(dayKey(d))) d.setDate(d.getDate() - 1);
  while (active(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// Rolling skill accuracy: old results fade so the bar follows recent form.
export function recordSkill(skill, right) {
  update(s => { const v = s.skills[skill] || (s.skills[skill] = [0, 0]); v[0] = v[0] * 0.97 + (right ? 1 : 0); v[1] = v[1] * 0.97 + 1; });
}
export function skillPct(skill) { const v = state.skills[skill] || [0, 0]; return v[1] < 3 ? null : Math.round(100 * v[0] / v[1]); }
export function recordTone(tone, ok) {
  if (!state.tones[tone]) return;
  update(s => { const v = s.tones[tone]; v[0] = v[0] * 0.98 + (ok ? 1 : 0); v[1] = v[1] * 0.98 + 1; });
}
