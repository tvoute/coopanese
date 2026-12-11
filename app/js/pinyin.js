// Pinyin parsing, hanzi/pinyin alignment and tone sandhi.
// Content rules (contracts/content-format.md): tone marks, one space-separated
// syllable per character, citation tones, Taiwan readings.

const MARKS = {
  'ā': ['a', 1], 'á': ['a', 2], 'ǎ': ['a', 3], 'à': ['a', 4],
  'ē': ['e', 1], 'é': ['e', 2], 'ě': ['e', 3], 'è': ['e', 4],
  'ī': ['i', 1], 'í': ['i', 2], 'ǐ': ['i', 3], 'ì': ['i', 4],
  'ō': ['o', 1], 'ó': ['o', 2], 'ǒ': ['o', 3], 'ò': ['o', 4],
  'ū': ['u', 1], 'ú': ['u', 2], 'ǔ': ['u', 3], 'ù': ['u', 4],
  'ǖ': ['ü', 1], 'ǘ': ['ü', 2], 'ǚ': ['ü', 3], 'ǜ': ['ü', 4],
  'ń': ['n', 2], 'ň': ['n', 3], 'ǹ': ['n', 4], 'ḿ': ['m', 2],
};
const SYL_RE = /^[a-zA-Züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿ]+$/;
const CJK_RE = /[㐀-鿿豈-﫿]/;
const PUNCT_RE = /^[\s，。？！、；：「」『』（）,.?!;:"'()…—\-~·]+$/;

export function isCJK(ch) { return CJK_RE.test(ch); }
export function isPunct(s) { return PUNCT_RE.test(s); }

// "nǐ" -> { text:'nǐ', base:'ni', tone:3 }. Unmarked syllables are neutral (5).
export function parseSyllable(text) {
  let base = '', tone = 5;
  for (const ch of text.normalize('NFC').toLowerCase()) {
    if (MARKS[ch]) { base += MARKS[ch][0]; tone = MARKS[ch][1]; } else base += ch;
  }
  return { text, base, tone };
}

function splitHant(hant) {
  // -> segments: {t:'cjk',s} | {t:'tok',s:'{learner}'} | {t:'punct',s} | {t:'latin',s}
  const out = [];
  let i = 0;
  const chars = Array.from(hant);
  while (i < chars.length) {
    const ch = chars[i];
    if (ch === '{') {
      const j = chars.indexOf('}', i);
      if (j > i) { out.push({ t: 'tok', s: chars.slice(i, j + 1).join('') }); i = j + 1; continue; }
    }
    if (isCJK(ch)) { out.push({ t: 'cjk', s: ch }); i++; continue; }
    // a mark inside a Latin word ("Wi-Fi") belongs to the word
    const inWord = k => /[A-Za-z0-9]/.test(chars[k - 1] || '') && /[A-Za-z0-9]/.test(chars[k + 1] || '');
    if (isPunct(ch) && !inWord(i)) { if (ch.trim()) out.push({ t: 'punct', s: ch }); i++; continue; }
    let j = i, s = '';
    while (j < chars.length && !isCJK(chars[j]) && chars[j] !== '{' && !(isPunct(chars[j]) && chars[j].trim() && !inWord(j))) { s += chars[j]; j++; }
    if (s.trim()) out.push({ t: 'latin', s: s.trim() });
    i = j;
  }
  return out;
}

// Align a hant string with its pinyin string.
// Returns units: { h, p?, base?, tone?, kind:'syl'|'punct'|'name' }
export function align(hant, pinyin) {
  const segs = splitHant(hant || '');
  const toks = (pinyin || '').trim().split(/\s+/).filter(Boolean);
  let pi = 0;
  const units = [];
  const skipPunct = () => { while (pi < toks.length && isPunct(toks[pi])) pi++; };
  for (const seg of segs) {
    if (seg.t === 'cjk') {
      skipPunct();
      const tok = toks[pi];
      if (tok && SYL_RE.test(tok)) { const s = parseSyllable(tok); units.push({ h: seg.s, p: tok, base: s.base, tone: s.tone, kind: 'syl' }); pi++; }
      else units.push({ h: seg.s, p: '', base: '', tone: 5, kind: 'syl' });
    } else if (seg.t === 'punct') {
      if (pi < toks.length && isPunct(toks[pi])) pi++;
      units.push({ h: seg.s, kind: 'punct' });
    } else {
      skipPunct();
      const n = seg.t === 'tok' ? 1 : seg.s.split(/\s+/).length;
      pi = Math.min(toks.length, pi + n);
      units.push({ h: seg.s, kind: 'name' });
    }
  }
  return units;
}

const NUMERALS = '一二三四五六七八九十百千零兩';

// Returns a copy of the units with `spoken` tone added (after sandhi) on syllables.
export function applySandhi(units) {
  const out = units.map(u => ({ ...u, spoken: u.tone }));
  // phrases are runs of syllables between punctuation or names
  let run = [];
  const flush = () => {
    for (let i = 0; i < run.length; i++) {
      const u = run[i], next = run[i + 1], prev = run[i - 1];
      if (!next) continue;
      if (u.h === '不' && u.tone === 4 && next.tone === 4) u.spoken = 2;
      if (u.h === '一' && u.tone === 1) {
        const numeric = NUMERALS.includes(next.h) || (prev && (NUMERALS.includes(prev.h) || prev.h === '第'));
        if (!numeric) u.spoken = next.tone === 4 ? 2 : (next.tone === 5 ? (next.h === '個' ? 2 : 4) : 4);
      }
    }
    // third-tone sandhi: in a run of 3rd tones every one but the last rises
    for (let i = 0; i < run.length - 1; i++) {
      if (run[i].spoken === 3 && run[i + 1].tone === 3) run[i].spoken = 2;
    }
    run = [];
  };
  for (const u of out) { if (u.kind === 'syl') run.push(u); else flush(); }
  flush();
  return out;
}

export function syllables(hant, pinyin) {
  return applySandhi(align(hant, pinyin)).filter(u => u.kind === 'syl');
}

// Numbered form for comparing: "ni3 hao3"
export function toNumbered(pinyin) {
  return (pinyin || '').trim().split(/\s+/).filter(t => SYL_RE.test(t)).map(t => { const s = parseSyllable(t); return s.base + s.tone; }).join(' ');
}

// Strip everything but hanzi, for comparing recognised speech with a target.
export function hanziOnly(s) { return Array.from(s || '').filter(isCJK).join(''); }

// Taiwan speakers merge zh/ch/sh with z/c/s and often -ing/-eng with -in/-en.
// Used to decide whether two syllables "sound the same" in gentle mode.
export function looseBase(base) {
  return base.replace(/^zh/, 'z').replace(/^ch/, 'c').replace(/^sh/, 's').replace(/ing$/, 'in').replace(/eng$/, 'en');
}

// base + tone -> marked syllable ("hao", 3 -> "hǎo"), for building tone quiz options.
const VOWEL_MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ' };
export function toMarked(base, tone) {
  if (tone === 5 || !tone) return base;
  let idx = base.indexOf('a');
  if (idx < 0) idx = base.indexOf('e');
  if (idx < 0) idx = base.indexOf('ou') >= 0 ? base.indexOf('ou') : -1;
  if (idx < 0) { for (let i = base.length - 1; i >= 0; i--) if (VOWEL_MARKS[base[i]]) { idx = i; break; } }
  if (idx < 0) return base;
  return base.slice(0, idx) + VOWEL_MARKS[base[idx]][tone - 1] + base.slice(idx + 1);
}

// Similarity of two hanzi strings, 0..1 (longest common subsequence over the longer length).
export function similarity(a, b) {
  a = hanziOnly(a); b = hanziOnly(b);
  if (!a.length || !b.length) return 0;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return dp[a.length][b.length] / Math.max(a.length, b.length);
}
