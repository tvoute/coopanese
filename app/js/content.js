// Loads the lessons (content/index.json + content/units/*.json) written by the lessons thread.
import { getState, LEVELS } from './store.js';
import { align, isCJK } from './pinyin.js';

export const C = { ready: false, levels: [], units: [], unitById: {}, wordById: {}, sentById: {}, wordUnit: {}, sentUnit: {}, wordSents: {}, kinship: [], audio: {}, placement: null, profileOptions: null, error: '' };

async function getJSON(url, optional) {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return await r.json();
  } catch (e) { if (optional) return null; throw e; }
}

export async function loadContent() {
  try {
    const index = await getJSON('content/index.json');
    const ids = index.levels.flatMap(l => l.units || []);
    const units = (await Promise.all(ids.map(id => getJSON(`content/units/${id}.json`, true)))).filter(Boolean);
    C.kinship = (await getJSON('content/kinship.json', true)) || [];
    C.audio = (await getJSON('audio/manifest.json', true)) || {};
    C.placement = await getJSON('content/placement.json', true);
    C.profileOptions = await getJSON('content/profile.json', true);
    C.levels = index.levels.map(l => ({ ...LEVELS.find(x => x.id === l.id), ...l }));
    C.units = [];
    for (const u of units) {
      u.words = u.words || []; u.sentences = u.sentences || []; u.dialogues = u.dialogues || [];
      u.grammar = u.grammar || []; u.culture = u.culture || []; u.pronunciation = u.pronunciation || [];
      C.unitById[u.id] = u; C.units.push(u);
      for (const w of u.words) { C.wordById[w.id] = w; C.wordUnit[w.id] = u.id; }
      for (const s of u.sentences) { C.sentById[s.id] = s; C.sentUnit[s.id] = u.id; for (const w of s.words || []) (C.wordSents[w] || (C.wordSents[w] = [])).push(s); }
    }
    const order = Object.fromEntries(ids.map((id, i) => [id, i]));
    C.units.sort((a, b) => order[a.id] - order[b.id]);
    C.ready = true;
  } catch (e) { C.error = String(e.message || e); }
  return C;
}

// ---- personalisation
function profileTokens(text, field) {
  if (!text || !text.includes('{')) return text || '';
  return text.replace(/\{(home_country|job)\}/g, (m, k) => profileValue(k, field) || m);
}
// Fill in names and profile answers. field says which form to use: 'hant', 'pinyin' or 'en'.
export function person(text, field = 'hant') {
  const p = getState().profile;
  return profileTokens(text, field).replaceAll('{learner}', p.name || 'Cooper').replaceAll('{partner}', p.partner || (field === 'en' ? 'my fiancée' : '她'));
}
export const en = item => person(item.en, 'en');
const PROFILE_FALLBACK = { home_country: { hant: '美國', pinyin: 'měi guó', en: 'the United States' }, job: { hant: '工程師', pinyin: 'gōng chéng shī', en: 'an engineer' } };
export function profileChoice(kind) {
  const list = (C.profileOptions && (C.profileOptions[kind] || C.profileOptions[kind + 's'])) || [];
  const id = getState().profile[kind] || ((C.profileOptions && C.profileOptions.defaults) || {})[kind];
  return list.find(o => o.id === id) || PROFILE_FALLBACK[kind];
}
function profileValue(kind, field) { const o = profileChoice(kind); return o ? o[field || 'hant'] : ''; }
export function allowed(item) {
  if (!item || !item.requires || !item.requires.length) return true;
  const have = getState().profile.relatives || [];
  return item.requires.some(r => r === 'partner' || have.includes(r)); // any of them
}
export const unitWords = u => u.words.filter(allowed);
export const unitSentences = u => u.sentences.filter(allowed);

export function levelUnits(levelId) { return C.units.filter(u => u.level === levelId); }
export function levelWords(levelId) { return levelUnits(levelId).flatMap(unitWords); }
export function levelIndex(id) { return Math.max(0, LEVELS.findIndex(l => l.id === id)); }

// Rendered units for a sentence or word: hanzi with pinyin above, names substituted.
export function units(item) {
  return align(profileTokens(item.hant, 'hant'), profileTokens(item.pinyin, 'pinyin')).map(u => u.kind === 'name' ? { ...u, h: person(u.h) } : u);
}
export function plainHant(item) { return person(item.hant); }

// A sentence cut into word-sized pieces, each with the pinyin of its characters.
// -> [{ kind: 'word', t, us: [{ h, p, tone }], id?, at } | { kind: 'name', t } | { kind: 'punct', t }]
// `id` is the lesson word the piece is, when it is one. `at` is the piece's first position in units(sentence).
export function segments(sentence) {
  const us = units(sentence);
  const words = (sentence.words || []).map(id => C.wordById[id]).filter(w => w && !w.hant.includes('{')).map(w => ({ w, cs: Array.from(w.hant) })).sort((a, b) => b.cs.length - a.cs.length);
  const out = []; let i = 0;
  while (i < us.length) {
    const u = us[i];
    if (u.kind === 'punct') { out.push({ kind: 'punct', t: u.h }); i++; continue; }
    if (u.kind === 'name') { const t = u.h.replace(/[，。？！、；：「」,.?!;:\s]/g, ''); if (t) out.push({ kind: 'name', t }); i++; continue; }
    const hit = words.find(x => x.cs.every((c, k) => us[i + k] && us[i + k].kind === 'syl' && us[i + k].h === c));
    const n = hit ? hit.cs.length : 1;
    out.push({ kind: 'word', t: us.slice(i, i + n).map(x => x.h).join(''), us: us.slice(i, i + n), id: hit ? hit.w.id : null, at: i });
    i += n;
  }
  return out;
}
// The tappable tiles for building a sentence (words where known, else single characters).
export function tiles(sentence) { return segments(sentence).filter(x => x.kind !== 'punct'); }

// Sentences that use a word and that the learner can be shown: from the word's own unit or any unit he has started.
export function sentencesFor(word) {
  const st = getState().units, home = C.wordUnit[word.id];
  return (C.wordSents[word.id] || []).filter(s => allowed(s) && (C.sentUnit[s.id] === home || (st[C.sentUnit[s.id]] && st[C.sentUnit[s.id]].started)));
}
// Words taught up to and including a unit, for wrong answers that he has a fair chance of knowing.
export function wordsUpTo(unitId) {
  const i = C.units.findIndex(u => u.id === unitId);
  return (i < 0 ? C.units : C.units.slice(0, i + 1)).flatMap(unitWords);
}

export function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function sample(a, n) { return shuffle(a).slice(0, n); }

// Sentences the learner has met (their unit is started), newest units weighted first.
export function metSentences() {
  const st = getState().units;
  return C.units.filter(u => st[u.id] && st[u.id].started).flatMap(unitSentences);
}
export function metWords() {
  const cards = getState().cards;
  return Object.keys(cards).map(id => C.wordById[id]).filter(Boolean);
}
// Wrong answers for multiple choice, drawn from nearby content.
export function distractors(item, pool, key, n = 3) {
  const f = key === 'en' ? 'en' : 'hant';
  const seen = new Set([person(item[key], f)]); const out = [];
  for (const x of shuffle(pool)) {
    const v = person(x[key], f);
    if (!v || seen.has(v)) continue;
    seen.add(v); out.push(v);
    if (out.length === n) break;
  }
  return out;
}
