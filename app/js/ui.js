import { html, useState, useEffect, useLayoutEffect, useRef } from './vendor/preact-htm.js';
import { getState, subscribe, update, today, recordSkill, recordTone } from './store.js';
import { C, units as zhUnits, plainHant, person } from './content.js';
import { applySandhi, parseSyllable } from './pinyin.js';
import { say, startRecording, canRecord, assess, hasAzure, stopAudio, playClip } from './speech.js';
import { analyzeTones, TEMPLATES } from './pitch.js';

export function useStore() {
  const [, set] = useState(0);
  useEffect(() => subscribe(() => set(x => x + 1)), []);
  return getState();
}
export function nav(path) { location.hash = path; }
export function back() { if (history.length > 1) history.back(); else nav('/today'); }

const ICONS = {
  home: 'M4 11.2 12 4l8 7.2V19a1 1 0 0 1-1 1h-4.2v-5.6H9.2V20H5a1 1 0 0 1-1-1z',
  book: 'M5 5.5A1.5 1.5 0 0 1 6.5 4H18a1 1 0 0 1 1 1v15H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6',
  cards: 'M4 9a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 4h10a2 2 0 0 1 2 2v10',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  speaker: 'M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  waveform: 'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4',
  swap: 'M4 8h14l-3-3M20 16H6l3 3',
  checklist: 'M4 7l2 2 3-3M4 15l2 2 3-3M12 7h8M12 16h8',
  chart: 'M4 17c3 0 4-9 8-9s4 5 8 5M4 20.5h16',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  check: 'M5 12.5l4.5 4.5L19 7',
  close: 'M6 6l12 12M18 6L6 18',
  'chevron-left': 'M15 5l-7 7 7 7',
  'chevron-right': 'M9 5l7 7-7 7',
  play: 'M8 5.5v13l10.5-6.5z',
  retry: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
  plus: 'M12 5v14M5 12h14',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 14.2a6.5 6.5 0 0 1 3 5.8',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  stop: 'M8 8h8v8H8z',
  tilde: 'M6 13.5c1.5-3 3.5-3 6-1.5s4.5 1.5 6-1.5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  bubble: 'M6 5h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5l-5 4v-4H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z',
};
export function Icon({ name, size = 24, weight = 1.8 }) {
  return html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${weight} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONS[name] || ''} /></svg>`;
}

// A sub-screen's top: a round back button that stays put, and a large left-aligned title under it.
export function Header({ title, sub, onBack, right, kicker }) {
  return html`<header class="head">
    <div class="nav">
      ${onBack !== false ? html`<button class="icon-btn" aria-label="Back" onClick=${onBack || back}><${Icon} name="chevron-left" /></button>` : html`<span></span>`}
      <span class="nav-title" aria-hidden="true">${title}</span>
      ${right || html`<span class="nav-pad"></span>`}
    </div>
    <div class="head-text">${kicker && html`<p class="kicker">${kicker}</p>`}<h1>${title}</h1>${sub && html`<p class="lede">${sub}</p>`}</div>
  </header>`;
}

const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// "Fly, don't teleport": when a layout change moves an element marked data-glide (the answers rising above the
// feedback sheet, the tone chart making room for its result), it travels there instead of jumping.
// Presentation only. Positions are read from layout, so a glide in flight never confuses the next one.
export function useGlide() {
  const root = useRef(null), was = useRef(null);
  useLayoutEffect(() => {
    if (!root.current) return;
    const top = e => { let y = 0; for (let x = e; x; x = x.offsetParent) y += x.offsetTop; return y; };
    const now = new Map();
    for (const e of root.current.querySelectorAll('[data-glide]')) {
      const y = top(e), a = was.current && was.current.get(e.dataset.glide); now.set(e.dataset.glide, y);
      if (a != null && Math.abs(a - y) > 1 && e.animate && !calm()) {
        try { e.animate([{ transform: `translateY(${a - y}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.85,.25,1)' }); } catch (err) { /* no motion, same layout */ }
      }
    }
    was.current = now;
  });
  return root;
}

export function Progress({ value, tone = 'accent' }) {
  return html`<div class="bar" role="progressbar" aria-valuenow=${Math.round(value * 100)} aria-valuemin="0" aria-valuemax="100"><i class=${'fill ' + tone} style=${{ transform: `scaleX(${Math.max(0, Math.min(1, value))})` }}></i></div>`;
}

export function Ring({ value, size = 96, label, sub }) {
  const r = (size - 12) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return html`<div class="ring" style=${{ width: size + 'px', height: size + 'px' }}>
    <svg width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`}>
      <circle cx=${size / 2} cy=${size / 2} r=${r} class="ring-bg" stroke-width="6" fill="none" />
      <circle cx=${size / 2} cy=${size / 2} r=${r} class="ring-fg" stroke-width="6" fill="none" stroke-linecap="round"
        stroke-dasharray=${c} stroke-dashoffset=${c * (1 - v)} transform=${`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
    <div class="ring-label"><b>${label}</b>${sub && html`<small>${sub}</small>`}</div>
  </div>`;
}

// ---------------- the tone line: Coopanese's signature
// Every tone has a shape on a 1 (low) to 5 (high) scale. The same shapes are drawn small under a word,
// and large as the target band of the speaking chart, so the learner meets one picture of each tone everywhere.
const smooth = pts => {
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
};
const NEUTRAL = [2.6, 2.6]; // the neutral tone is short and light: a brief mid dash
export function tonePath(tone, x0, x1, y) {
  const tpl = TEMPLATES[tone];
  if (!tpl) { const m = (x0 + x1) / 2, w = (x1 - x0) * 0.16; return `M${(m - w).toFixed(1)} ${y(NEUTRAL[0]).toFixed(1)} L${(m + w).toFixed(1)} ${y(NEUTRAL[1]).toFixed(1)}`; }
  return smooth(tpl.map((v, j) => [x0 + (x1 - x0) * j / (tpl.length - 1), y(v)]));
}
// One tone shape. Everywhere in the app a tone is drawn the same way: a soft band in the tone's colour.
// `draw` lets it stroke itself on. `voice` (a recorded contour) is the learner's own line, drawn over the band in ink.
export function ToneGlyph({ tone, w = 36, h = 28, stroke = 3.5, draw, delay = 0, voice }) {
  const band = Math.max(5, stroke * 2), pad = band / 2 + 0.5, y = v => h - pad - (Math.max(0.6, Math.min(5.4, v)) - 1) / 4 * (h - 2 * pad);
  const heard = voice && voice.length > 1;
  return html`<svg class=${'tone-glyph tone-' + tone + (draw && !heard ? ' is-draw' : '') + (heard ? ' has-voice' : '')} width=${w} height=${h} viewBox=${`0 0 ${w} ${h}`} aria-hidden="true">
    <path class="tg-tone" d=${tonePath(tone, pad + 1, w - pad - 1, y)} pathLength="1" fill="none" stroke="currentColor" stroke-width=${band} stroke-linecap="round" stroke-linejoin="round" style=${draw && !heard ? { animationDelay: delay + 'ms' } : null} />
    ${heard && html`<path class="tg-voice" pathLength="1" fill="none" d=${smooth(voice.map((v, j) => [pad + 1 + (w - 2 * pad - 2) * j / (voice.length - 1), y(v)]))} />`}</svg>`;
}
// The tone line of a word or phrase: one shape per syllable, as it is spoken (after tone changes).
export function ToneLine({ item, tones, w = 30, h = 24, stroke = 3, draw }) {
  const ts = tones || applySandhi(zhUnits(item)).filter(u => u.kind === 'syl').map(u => u.spoken);
  return html`<span class="tone-line" aria-hidden="true">${ts.map((t, i) => html`<${ToneGlyph} tone=${t} w=${w} h=${h} stroke=${stroke} draw=${draw} delay=${i * 140} />`)}</span>`;
}

const GLYPH = { wide: { w: 64, h: 34, stroke: 4.5 }, hero: { w: 46, h: 34, stroke: 4 }, title: { w: 34, h: 26, stroke: 3.5 }, card: { w: 30, h: 24, stroke: 3 }, sentence: { w: 22, h: 17, stroke: 2.5 }, small: { w: 20, h: 16, stroke: 2.5 } };
const BLANK = '\u3000'; // a full-width space: the gap is as wide as the character it hides

// Pinyin in practice follows the learner's setting. True when it should be on screen without a tap.
export function pinyinOn() { return getState().settings.pinyin === 'always'; }
// A small switch for the top of a practice screen: shows or hides pinyin everywhere, and remembers it.
let pinyinWhenOn = 'always';
export function PinyinToggle() {
  const mode = useStore().settings.pinyin, on = mode !== 'never';
  const flip = () => update(s => { if (on) { pinyinWhenOn = mode; s.settings.pinyin = 'never'; } else s.settings.pinyin = pinyinWhenOn; });
  return html`<button class=${'py-toggle' + (on ? ' is-on' : '')} aria-pressed=${on} aria-label=${on ? 'Hide pinyin' : 'Show pinyin'} onClick=${flip}><span>pīn</span><i></i></button>`;
}

// Trailing punctuation rides with the character before it, so a line never starts with 。 or ！
function tailGroups(us) {
  const groups = [];
  us.forEach((u, at) => { const prev = groups[groups.length - 1]; if (u.kind === 'punct' && prev && (prev.kind === 'syl' || prev.kind === 'name') && !/[「『（(]/.test(u.h)) prev.tail = (prev.tail || '') + u.h; else groups.push({ ...u, at }); });
  return groups;
}
// Lines break between words and never inside one (咖啡 stays whole). Display only: the lessons' own words, longest first.
let LEXICON = null;
function wordGroups(groups, blank) {
  if (!LEXICON && C.ready) { LEXICON = new Set(); for (const w of Object.values(C.wordById)) { const n = Array.from(w.hant || '').length; if (n > 1 && n <= 4 && !w.hant.includes('{')) LEXICON.add(w.hant); } }
  const inGap = g => !!blank && g.kind === 'syl' && g.at >= blank.at && g.at < blank.at + blank.n;
  const out = []; let i = 0;
  while (i < groups.length) {
    const g = groups[i]; let n = 1;
    if (inGap(g)) { while (i + n < groups.length && inGap(groups[i + n]) && !groups[i + n - 1].tail) n++; }
    else if (g.kind === 'syl' && LEXICON) for (let k = 4; k > 1; k--) {
      const run = groups.slice(i, i + k);
      if (run.length === k && run.every((x, j) => x.kind === 'syl' && !inGap(x) && (j === k - 1 || !x.tail)) && LEXICON.has(run.map(x => x.h).join(''))) { n = k; break; }
    }
    out.push({ gap: inGap(g), us: groups.slice(i, i + n) }); i += n;
  }
  return out;
}

const punct = t => html`<span class="zh-u zh-p"><span class="py"> </span><span class="hz">${t}</span></span>`;
// Chinese text with pinyin above each character, coloured by tone.
// pinyin: 'always' | 'tap' | 'never'; left out, it follows the learner's setting.
// marks: optional array per syllable of 'ok' | 'bad' to underline results.
// blank: optional { at, n, filled } leaves a gap over n characters from position `at` (a fill-the-gap question);
//        filled 'ok' | 'no' puts the word back in, marked right or wrong.
// contour: draws the tone line under the characters (shown and hidden with the pinyin).
// voice: a tone result from the microphone; each syllable's recorded line is drawn over its shape.
export function Zh({ item, size = 'sentence', pinyin, marks, tones, blank, contour, draw, voice }) {
  const coloured = tones != null ? tones : true; // colour means tone, everywhere: pinyin carries it, characters stay ink
  const mode = pinyin || useStore().settings.pinyin;
  const [shown, setShown] = useState(false);
  const us = applySandhi(zhUnits(item));
  const show = mode === 'always' || (mode === 'tap' && shown);
  // trailing punctuation rides with the character before it, so a line never starts with 。 or ！
  const groups = tailGroups(us);
  let k = -1;
  const big = size === 'hero', nSyl = groups.filter(g => g.kind === 'syl').length;
  const glyph = big ? (nSyl <= 2 ? GLYPH.wide : GLYPH.hero) : GLYPH[size] || GLYPH.sentence; // under one or two large characters the band is drawn wider
  return html`<div class=${'zh zh-' + size + (show ? '' : ' zh-nopy') + (coloured ? '' : ' zh-grey') + (mode === 'tap' ? ' zh-tap' : '') + (contour && (show || (voice && voice.ok)) && (size === 'hero' || size === 'title' || size === 'card') ? ' zh-stave' : '') + (big && groups.filter(g => g.kind === 'syl').length > 2 ? ' zh-long' : '') + (big && groups.filter(g => g.kind === 'syl').length > 4 ? ' zh-xlong' : '') + (size === 'sentence' ? (nSyl <= 5 ? ' zh-brief' : nSyl > 8 ? ' zh-lengthy' : '') : '')} lang="zh-Hant" onClick=${() => mode === 'tap' && setShown(!shown)}>
    ${wordGroups(groups, blank).map(w => { const last = w.us[w.us.length - 1]; const units = w.us.map(u => {
      if (u.kind !== 'syl') return punct(u.h);
      k++;
      const m = marks && marks[k];
      const gap = w.gap;
      const heard = voice && voice.ok && voice.syllables[k] && voice.syllables[k].contour;
      if (gap && !blank.filled) return html`<span class="zh-u zh-blank"><span class="py"> </span><span class="hz">${BLANK}</span></span>`;
      return html`<span class=${'zh-u' + (m ? ' m-' + m : '') + (gap ? ' zh-fill zh-fill-' + blank.filled : '')}><span class=${'py tone-' + u.tone}>${show ? u.p : ' '}</span><span class="hz">${u.h}</span>${contour && html`<span class="ct">${(show || heard) && html`<${ToneGlyph} tone=${u.spoken} ...${glyph} draw=${draw} delay=${k * 140} voice=${heard} />`}</span>`}</span>`;
    });
      // punctuation sits in the same unbreakable group as the word before it, at its own full width, outside the gap box
      return html`<span class="zh-w">${w.gap ? html`<span class=${'zh-gap' + (blank.filled ? ' is-' + blank.filled : '')}>${units}</span>` : units}${last.tail && punct(last.tail)}</span>`; })}
    ${mode === 'tap' && !shown && html`<span class="tap-hint">tap for pinyin</span>`}
  </div>`;
}

// Syllables whose tone changes when the phrase is spoken (the two thirds, 一 and 不).
export function shifts(item) { return applySandhi(zhUnits(item)).filter(u => u.kind === 'syl' && u.spoken !== u.tone); }

// A plain pinyin string, each syllable in its tone's colour.
export function Py({ text, cls = 'py-plain' }) {
  return html`<span class=${cls}>${(text || '').trim().split(/\s+/).map((t, i) => html`${i ? ' ' : ''}<span class=${'tone-' + parseSyllable(t).tone}>${t}</span>`)}</span>`;
}

// Listening controls: a speaker, and the word Slow for the slower reading. With a label the speaker becomes a pill.
export function ListenBtn({ item, label, big }) {
  const [busy, setBusy] = useState(false);
  const go = async rate => { setBusy(true); await say(plainHant(item), { id: item.id, rate }); setBusy(false); };
  return html`<div class="listen">
    ${label ? html`<button class=${'btn ' + (big ? 'btn-primary' : 'btn-soft btn-sm') + (busy ? ' is-busy' : '')} onClick=${() => go(null)}><${Icon} name="speaker" size=${20} /> ${label}</button>`
      : html`<button class=${'round' + (busy ? ' is-busy' : '')} aria-label="Listen" onClick=${() => go(null)}><${Icon} name="speaker" size=${22} /></button>`}
    <button class="btn btn-soft btn-sm" aria-label="Listen slowly" onClick=${() => go(0.7)}>Slow</button>
  </div>`;
}

// The speaking chart is a stave. Each syllable gets a column: the tone to aim for is a soft band in its colour,
// with the pinyin and the character under it. After a recording the learner's own voice is drawn on top as one
// ink line, with a tick or a "once more" wave beneath. Heights are relative to the speaker's own voice, so the
// picture is the same for a deep voice and a high one. A long sentence runs on to a second or third stave.
function staveRows(cols) {
  const size = list => list.reduce((n, c) => n + c.wf, 0);
  const total = size(cols), PER_ROW = total <= 14 ? 7 : total <= 18 ? 9 : 8, R = Math.ceil(total / PER_ROW); if (R <= 1) return [cols];
  const rows = []; let start = 0;
  for (let r = 1; r < R; r++) {
    const ideal = start + Math.round((cols.length - start) / (R - r + 1)); let cut = ideal, best = 1e9;
    for (let c = Math.max(start + 1, ideal - 2); c <= Math.min(cols.length - 1, ideal + 2); c++) {
      if (size(cols.slice(start, c)) > PER_ROW || size(cols.slice(c)) > PER_ROW * (R - r)) continue;
      const cost = Math.abs(c - ideal) - (cols[c - 1].tail ? 2.5 : 0) + (cols[c].inWord ? 4 : 0); // break after a comma, never inside a word
      if (cost < best) { best = cost; cut = c; }
    }
    rows.push(cols.slice(start, cut)); start = cut;
  }
  rows.push(cols.slice(start)); return rows;
}
// cols: [{ kind: 'syl' | 'name', h, p, tone, spoken, tail, inWord, k (syllable index), wf (width in columns) }]
// focus: the syllable the hint under the chart talks about. It alone gets a wash; other misses carry only a small mark.
export function ToneCurve({ cols, result, marks, showPy = true, focus }) {
  const rows = staveRows(cols), W = 350, widest = Math.max(...rows.map(r => r.reduce((n, c) => n + c.wf, 0)));
  // a name (Mei, Cooper) is plain text in the line: it takes the room its letters need, and the syllables share the rest
  const nameW = c => Math.min(180, Array.from(c.h).length * 11.5 + 22);
  const colW = c => (c.kind === 'syl' ? cw : nameW(c));
  const cw = Math.min(92, ...rows.map(r => (W - r.reduce((n, c) => n + (c.kind === 'syl' ? 0 : nameW(c)), 0)) / Math.max(1, r.filter(c => c.kind === 'syl').length)));
  const short = typeof innerHeight === 'number' && innerHeight < 720; // a small phone gets a lower stave, so the result still fits one screen
  const plot = rows.length === 1 ? (short ? 84 : widest <= 4 ? 128 : widest <= 6 ? 116 : 104) : rows.length === 2 ? (short ? 56 : 68) : (short ? 46 : 54);
  const big = cw >= 58, pyH = showPy ? (big ? 20 : 18) : 0, hzH = big ? 30 : 24;
  const rowH = plot + 38 + hzH + pyH, gap = 10, H = rows.length * rowH + (rows.length - 1) * gap;
  const drawn = result && result.ok;
  const band = Math.max(7, Math.min(14, cw * 0.3)).toFixed(1); // slimmer bands when the columns are narrow, so the shapes stay apart
  const small = cw < 48;
  const moved = cols.filter((c, i) => c.kind === 'syl' && c.spoken !== c.tone && cols.findIndex(x => x.kind === 'syl' && x.h === c.h && x.spoken !== x.tone) === i); // tones that change in speech, each character once
  return html`<figure class=${'tone-chart' + (drawn ? ' has-voice' : '') + (rows.length > 1 ? ' is-multi' : '')}>
    <svg viewBox=${`0 0 ${W} ${H}`} style=${{ '--band': band }} role="img" aria-label=${drawn ? 'Tone chart: the soft coloured shapes are the tones to aim for, the dark line is your voice' : 'Tone chart: the soft coloured shapes are the tones to aim for'}>
      ${rows.map((row, r) => {
        const top = r * (rowH + gap) + 8, bottom = top + plot;
        const y = v => bottom - 6 - (Math.max(0.5, Math.min(5.5, v)) - 1) / 4 * (plot - 12);
        const inset = cw * (cw < 50 ? 0.14 : 0.2);
        let x = (W - row.reduce((n, c) => n + colW(c), 0)) / 2;
        return html`<g><line class="tc-rule" x1="0" x2=${W} y1=${top - 3} y2=${top - 3} /><line class="tc-rule" x1="0" x2=${W} y1=${bottom + 3} y2=${bottom + 3} />
          ${row.map(c => {
            const x0 = x, w = colW(c), mid = x0 + w / 2; x += w;
            const base = bottom + 12 + pyH + hzH - 2;
            if (c.kind !== 'syl') return html`<text class=${'tc-name' + (big ? ' is-big' : '')} x=${mid} y=${base - 2} text-anchor="middle">${c.h}${c.tail && html`<tspan class="tc-tail" dx="2" lang="zh-Hant">${c.tail}</tspan>`}</text>`;
            const a = x0 + inset, b = x0 + w - inset, s = drawn && result.syllables[c.k], m = marks && marks[c.k];
            const miss = m === 'bad' || (s && s.judged && !s.ok), hit = !miss && (m === 'ok' || (s && s.judged));
            return html`<g class=${'tc-col tone-' + c.spoken + (miss ? ' is-miss' : hit ? ' is-ok' : '')}>
              ${miss && c.k === focus && html`<rect class="tc-wash" x=${x0 + 2} y=${top} width=${w - 4} height=${plot} rx="12" />`}
              <path class="tc-target" d=${tonePath(c.spoken, a, b, y)} />
              ${s && s.contour.length > 1 && html`<path class="tc-voice" pathLength="1" style=${{ animationDelay: 120 + c.k * 90 + 'ms' }} d=${smooth(s.contour.map((v, j) => [a + (b - a) * j / (s.contour.length - 1), y(v)]))} />`}
              ${showPy && html`<text class=${'tc-py tone-' + c.tone + (small ? ' is-small' : big ? ' is-big' : '')} x=${mid} y=${bottom + 12 + (big ? 15 : 13)} text-anchor="middle" textLength=${small && c.p.length * 6.5 > cw - 2 ? (cw - 3).toFixed(1) : null} lengthAdjust="spacingAndGlyphs">${c.p}</text>`}
              <text class=${'tc-hz' + (big ? ' is-big' : '')} x=${mid} y=${base} text-anchor="middle" lang="zh-Hant">${c.h}</text>
              ${c.tail && html`<text class="tc-tail" x=${mid + (big ? 15 : 12)} y=${base} lang="zh-Hant">${c.tail}</text>`}
              ${miss ? html`<path class="tc-again" d=${`M${mid - 6} ${base + 15} q3 -5.5 6 -2 t6 -2`} />`
                : hit ? html`<path class="tc-tick" d=${`M${mid - 5} ${base + 13} l3.6 3.6 l6.4 -7.2`} />` : null}
            </g>`;
          })}</g>`;
      })}
    </svg>
    <figcaption>${drawn ? html`<span class="key"><i class="key-band"></i>the tone to aim for</span><span class="key"><i class="key-line"></i>your voice</span>`
      : moved.length && showPy ? html`Follow the shaded shapes. Said in this phrase, ${moved.length === 1 ? html`<span lang="zh-Hant">${moved[0].h}</span> shifts to tone ${moved[0].spoken}` : html`${moved.slice(0, 3).map((c, i, l) => html`${i ? (i === l.length - 1 ? ' and ' : ', ') : ''}<span lang="zh-Hant">${c.h}</span>`)} shift tone`}, so the shape differs from the mark.`
      : 'Follow the shaded shapes. Your voice is drawn over them as a line, and a deep or a high voice makes no difference.'}</figcaption>
  </figure>`;
}

const PASS = { gentle: 55, standard: 70, strict: 82 };
export function passMark() { return PASS[getState().settings.strictness] || 70; }

// Records the learner saying `item`, scores it, and shows what to fix.
// onResult({ score, pass, heard }) fires once per attempt.
// compact: the one-line form inside a flashcard (the card draws the voice under its own character).
// onNext + nextLabel: the full form owns the bottom bar, so the microphone is the one primary control until there is
// a result, and Skip / Next sits beside it. onResult({ score, pass, heard, tone }) fires once per attempt.
export function SpeakCheck({ item, onResult, compact, onNext, nextLabel = 'Next' }) {
  const pyMode = useStore().settings.pinyin; const [pyShown, setPyShown] = useState(false);
  const glide = useGlide();
  const [phase, setPhase] = useState('idle'); // idle | rec | working | done | error
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const rec = useRef(null), timer = useRef(null), last = useRef(null), box = useRef(null);
  const us = applySandhi(zhUnits(item)).filter(u => u.kind === 'syl');
  const tones = us.map(u => u.spoken);
  useEffect(() => { setPhase('idle'); setRes(null); setErr(''); return () => { clearTimeout(timer.current); if (rec.current) { try { rec.current.stop(); } catch (e) { /* ignore */ } rec.current = null; } stopAudio(); }; }, [item.id]);

  const start = async () => {
    setErr('');
    try { rec.current = await startRecording(); setPhase('rec'); timer.current = setTimeout(stop, Math.max(5000, us.length * 900 + 3000)); }
    catch (e) { setErr('Coopanese needs the microphone. Allow it in Safari settings, then try again.'); setPhase('error'); }
  };
  const stop = async () => {
    clearTimeout(timer.current);
    if (!rec.current) return;
    const r = rec.current.stop(); rec.current = null; last.current = r; setPhase('working');
    const st = getState();
    const tone = analyzeTones(r.samples, tones, st.settings.strictness);
    let az = null, note = '';
    if (hasAzure()) { try { az = await assess(r, plainHant(item)); } catch (e) { note = e.message; } }
    const judged = tone.ok ? tone.syllables.filter(s => s.judged) : [];
    const toneScore = judged.length ? Math.round(100 * judged.filter(s => s.ok).length / judged.length) : null;
    let score;
    if (az && !az.empty) score = toneScore == null ? az.score : Math.round(az.score * 0.7 + toneScore * 0.3);
    else if (az && az.empty) score = 0;
    else score = toneScore;
    if (tone.ok) judged.forEach(s => recordTone(s.expected, s.ok));
    const out = { tone, az, toneScore, score, note, pass: score != null && score >= passMark(), heard: az ? az.heard : '' };
    setRes(out); setPhase('done');
    if (score != null) { recordSkill('speaking', out.pass); update(() => { today().spoken++; }); }
    onResult && onResult(out);
  };
  // bring the result into view above the pinned button, so nobody has to hunt for it
  useEffect(() => {
    if (!res || !box.current) return;
    if (box.current.getBoundingClientRect().bottom > window.innerHeight - 120) box.current.scrollIntoView({ block: 'end', behavior: calm() ? 'auto' : 'smooth' });
  }, [res]);
  const marks = res && us.map((u, i) => {
    const t = res.tone.ok && res.tone.syllables[i];
    const a = res.az && !res.az.empty && res.az.chars.find((c, j) => c.h === u.h && (res.az.chars.length !== us.length || j === i));
    if (a && (a.score < 60 || a.error === 'Mispronunciation' || a.error === 'Omission')) return 'bad';
    if (t && t.judged && !t.ok) return 'bad';
    if ((a && a.score >= 60) || (t && t.judged && t.ok)) return 'ok';
    return null;
  });
  const wrongTones = res && res.tone.ok ? res.tone.syllables.map((s, i) => ({ s, u: us[i] })).filter(x => x.s.judged && !x.s.ok) : [];
  const TONE_TIP = { 1: 'keep it high and level', 2: 'start mid and rise', 3: 'stay low', 4: 'start high and fall fast' };

  // the chart's columns: every syllable with the punctuation that follows it, and a name (Mei, Cooper) as plain text
  const cols = []; let k = 0;
  for (const u of tailGroups(applySandhi(zhUnits(item)))) {
    if (u.kind === 'syl') cols.push({ ...u, k: k++, wf: 1 });
    else if (u.kind === 'name') cols.push({ ...u, wf: Math.max(1, Math.min(4, Math.ceil(Array.from(u.h).length * 0.3))) });
  }
  let c = 0; for (const w of wordGroups(cols, null)) w.us.forEach((u, j) => { cols[c++].inWord = j > 0; });

  if (!canRecord()) return html`${!compact && html`<div class="speak-check"><div class="speak-stage"><${ToneCurve} cols=${cols} showPy=${pyMode !== 'never'} /></div>
    <p class="note warn">This browser cannot record audio. Open Coopanese in Safari on the iPhone.</p></div>`}
    ${compact && html`<p class="note warn">This browser cannot record audio. Open Coopanese in Safari on the iPhone.</p>`}
    ${onNext && html`<${Dock}><button class="btn btn-soft btn-wide btn-lg" onClick=${onNext}>Skip</button></${Dock}>`}`;
  const judgedN = res && res.tone.ok ? res.tone.syllables.filter(s => s.judged).length : 0;
  const hint = phase === 'rec' ? 'Listening… tap to finish' : phase === 'working' ? 'Checking…' : res ? 'Tap to try again' : 'Tap and say it aloud';
  const playMine = () => { playClip(last.current.url); };
  const compare = async () => { const mine = last.current; await say(plainHant(item), { id: item.id }); if (mine && last.current === mine) playClip(mine.url); };
  const size = compact ? 24 : 30;
  const recBtn = phase === 'rec'
    ? html`<button class="rec is-on" onClick=${stop} aria-label="Stop recording"><${Icon} name="stop" size=${size} /></button>`
    : html`<button class=${'rec' + (phase === 'working' ? ' is-working' : '') + (res ? ' is-again' : '')} onClick=${start} disabled=${phase === 'working'} aria-label=${res ? 'Record again' : 'Record your voice'}><${Icon} name="mic" size=${size} /></button>`;
  const exact = res && res.az && !res.az.empty;
  const word = res && res.score != null && (res.pass ? (res.score >= 90 ? 'Excellent' : 'Good, that works') : 'Not quite yet');
  const clearN = judgedN - wrongTones.length;
  const counted = !judgedN ? '' : !wrongTones.length ? (judgedN === 1 ? 'The tone is clear' : `All ${judgedN} tones clear`) : clearN ? `${clearN} clear, ${wrongTones.length} to say again` : `${wrongTones.length} to say again`;
  const detail = res && res.score != null && `${counted}${exact ? `${judgedN ? ' · ' : ''}Sounds ${res.az.accuracy} · Flow ${res.az.fluency}` : judgedN ? ' · tones only' : ''}`;
  const score = res && res.score != null && html`<span class="sr-score seal" aria-label=${(exact ? 'Score ' : 'Score about ') + res.score}>${!exact && html`<i>≈</i>`}<b>${res.score}</b></span>`;
  const tip = wrongTones.slice(0, 1).map(x => html`<p class="tip"><${ToneGlyph} tone=${x.s.expected} w=${26} h=${20} stroke=${3} /><span>${wrongTones.length > 1 ? 'First, ' : ''}<b lang="zh-Hant">${x.u.h}</b> <span class=${'tone-' + x.u.tone}>${x.u.p}</span> ${x.u.tone !== x.s.expected ? `is said as tone ${x.s.expected} here` : `is tone ${x.s.expected}`}: ${TONE_TIP[x.s.expected]}.${x.s.heard ? ` It sounded like tone ${x.s.heard}.` : ''}</span></p>`);
  const notes = res && html`
    ${res.score == null && html`<p class="note">I could not hear that clearly. Move somewhere quieter, hold the phone closer and try again.</p>`}
    ${res.az && res.az.empty && html`<p class="note">The speech service did not recognise any Chinese in that recording.</p>`}
    ${res.az && res.az.heard && html`<p class="heard"><span class="label">Heard</span> <span lang="zh-Hant">${res.az.heard}</span></p>`}`;
  const playback = res && last.current && html`<div class="playback">
    <button class="btn btn-soft grow" onClick=${compare}><${Icon} name="play" size=${18} /> Model, then you</button>
    <button class="btn btn-soft" onClick=${playMine}>Just you</button></div>`;

  // inside a flashcard: one row, and the result takes the place of the invitation
  if (compact) return html`<div class="speak-check is-compact">
    <div class="rec-row">${recBtn}
      ${word ? html`<div class="sr-text" role="status"><p class="sr-word"><span class=${'mark ' + (res.pass ? 'ok' : 'no')}><${Icon} name=${res.pass ? 'check' : 'tilde'} size=${14} weight=${2.6} /></span>${word}</p><p class="muted small">${exact ? `Sounds ${res.az.accuracy} · Flow ${res.az.fluency}` : judgedN ? counted : 'Tap to try again'}</p></div>${score}`
        : html`<div class="sr-text"><p class="sr-word">${phase === 'rec' ? 'Listening…' : phase === 'working' ? 'Checking…' : 'Your turn'}</p><p class="muted small">${phase === 'rec' ? 'Tap to finish' : phase === 'working' ? ' ' : res ? 'Tap to try again' : 'Tap and say it aloud'}</p></div>`}
    </div>
    ${err && html`<p class="note warn">${err}</p>`}
    ${res && html`<div class="speak-result result" ref=${box}>${notes}${tip}${res.note && html`<p class="note warn">${res.note} The tone check still works.</p>`}${playback}</div>`}
  </div>`;

  const tapPy = pyMode === 'tap' && !pyShown && !res;
  return html`<div class=${'speak-check' + (res ? ' has-result' : '')} ref=${glide}>
    <div class="speak-stage" data-glide="chart" onClick=${() => pyMode === 'tap' && setPyShown(!pyShown)}>
      <${ToneCurve} cols=${cols} result=${res && res.tone} marks=${marks} focus=${wrongTones.length ? us.indexOf(wrongTones[0].u) : null} showPy=${pyMode === 'always' || !!res || (pyMode === 'tap' && pyShown)} />
      ${tapPy && html`<span class="tap-hint">tap for pinyin</span>`}
    </div>
    ${err && html`<p class="note warn">${err}</p>`}
    ${res && html`<div class="speak-result result" ref=${box}>
      ${word && html`<div class="sr-head" role="status">
        <span class=${'mark ' + (res.pass ? 'ok' : 'no')}><${Icon} name=${res.pass ? 'check' : 'tilde'} size=${20} weight=${2.4} /></span>
        <div class="sr-text"><p class="sr-word">${word}</p><p class="muted small">${detail}</p></div>${score}</div>`}
      ${notes}${tip}
      ${res.note && html`<p class="note warn">${res.note} The tone check still works.</p>`}
      ${playback}
    </div>`}
  </div>
  <${Dock}>
    <p class="rec-hint">${hint}</p>
    <div class="speak-bar">
      <div class="sb-side">
        <button class="round" aria-label="Listen to the model" onClick=${() => say(plainHant(item), { id: item.id })}><${Icon} name="speaker" size=${22} /></button>
        <button class="btn btn-soft btn-sm" aria-label="Listen slowly" onClick=${() => say(plainHant(item), { id: item.id, rate: 0.7 })}>Slow</button>
      </div>
      ${recBtn}
      <div class="sb-side sb-end">${onNext && html`<button class=${'btn ' + (res ? 'btn-primary' : 'btn-ghost')} onClick=${onNext}>${res ? nextLabel : 'Skip'}</button>`}</div>
    </div>
  </${Dock}>`;
}

export function Choice({ options, answer, onPick, zh }) {
  const [picked, setPicked] = useState(null);
  useEffect(() => setPicked(null), [options.join('|')]);
  return html`<div class="choices" data-glide="choices">${options.map((o, i) => html`<button
    class=${'choice' + (picked != null ? (i === answer ? ' is-right' : i === picked ? ' is-wrong' : ' is-dim') : '')}
    lang=${zh ? 'zh-Hant' : null} disabled=${picked != null}
    onClick=${() => { setPicked(i); onPick(i === answer, i); }}><span class="choice-t">${o}</span><${ChoiceMark} /></button>`)}</div>`;
}
// The tick or the "not quite" wave that sits in a chosen answer, so colour is never the only signal.
export function ChoiceMark() {
  return html`<span class="choice-mark" aria-hidden="true"><span class="cm-ok"><${Icon} name="check" size=${18} weight=${2.4} /></span><span class="cm-no"><${Icon} name="tilde" size=${18} weight=${2.4} /></span></span>`;
}

// The bottom of a practice screen: one pinned place for the primary action.
export function Dock({ children }) { return html`<div class="dock">${children}</div>`; }
// The feedback sheet rises at the thumb. Its Continue button sits exactly where the primary action was.
export function Sheet({ right, title, children, onContinue, label = 'Continue', item, before }) {
  return html`<div class="dock has-sheet"><div class=${'sheet ' + (right ? 'ok' : 'no')}>
    <div class="sheet-head"><span class=${'mark ' + (right ? 'ok' : 'no')}><${Icon} name=${right ? 'check' : 'tilde'} size=${20} weight=${2.4} /></span>
      <p class=${'verdict ' + (right ? 'ok' : 'no')} role="status">${title || (right ? 'Correct' : 'Not quite')}</p>${item && html`<${ListenBtn} item=${item} />`}</div>
    ${children && html`<div class="sheet-body">${children}</div>`}
    ${before}
    <button class="btn btn-primary btn-wide btn-lg" onClick=${onContinue}>${label}</button>
  </div></div>`;
}

// The end of a session: it says so, gives up to three facts, and offers one way out.
const SIGN_OFF = { hant: '好了', pinyin: 'hǎo le' };
export function Finish({ sign = SIGN_OFF, signEn = 'all done', numeral, title, body, facts, primary = 'Done', onPrimary, more, onMore, children }) {
  return html`<div class="screen finish">
    <div class="finish-main">
      ${numeral != null ? html`<p class="finish-num">${numeral}</p>` : html`<div class="finish-sign"><${Zh} item=${sign} size="hero" pinyin="always" contour draw /><p class="muted small">${signEn}</p></div>`}
      <h1>${title}</h1>
      ${body && html`<p class="lede">${body}</p>`}
      ${facts && facts.length > 0 && html`<dl class="facts">${facts.map(([v, l]) => html`<div><dt>${l}</dt><dd>${v}</dd></div>`)}</dl>`}
      ${children}
    </div>
    <div class="dock"><button class="btn btn-primary btn-wide btn-lg" onClick=${onPrimary}>${primary}</button>
      ${more && html`<button class="btn btn-ghost btn-wide" onClick=${onMore}>${more}</button>`}</div>
  </div>`;
}

export function Empty({ title, body, action, onAction }) {
  return html`<div class="empty"><${ToneLine} tones=${[1, 2, 3, 4]} /><h2>${title}</h2><p class="muted">${body}</p>${action && html`<button class="btn btn-primary" onClick=${onAction}>${action}</button>`}</div>`;
}

// Counts active seconds on a practice screen toward today's minutes.
export function useTimer() {
  useEffect(() => {
    let last = Date.now(), acc = 0, lastTouch = Date.now();
    const touch = () => { lastTouch = Date.now(); };
    window.addEventListener('pointerdown', touch);
    const iv = setInterval(() => {
      const now = Date.now();
      if (!document.hidden && now - lastTouch < 60000) acc += (now - last) / 1000;
      last = now;
      if (acc >= 10) { const add = Math.floor(acc); acc -= add; update(() => { today().sec += add; }); }
    }, 2000);
    return () => { clearInterval(iv); window.removeEventListener('pointerdown', touch); if (acc >= 1) update(() => { today().sec += Math.floor(acc); }); };
  }, []);
}
export { person };
