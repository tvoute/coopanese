import { html, useState, useEffect, useRef } from './vendor/preact-htm.js';
import { getState, subscribe, update, today, recordSkill, recordTone } from './store.js';
import { units as zhUnits, plainHant, person } from './content.js';
import { applySandhi, parseSyllable } from './pinyin.js';
import { say, startRecording, canRecord, assess, hasAzure, stopAudio } from './speech.js';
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
  turtle: 'M5 14a7 5 0 0 1 14 0zM19 13l2-1M7 14v3M16 14v3M3 15h2',
  tilde: 'M6 13.5c1.5-3 3.5-3 6-1.5s4.5 1.5 6-1.5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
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
// One tone shape, drawn in its colour. `draw` lets it stroke itself on.
export function ToneGlyph({ tone, w = 36, h = 28, stroke = 3.5, draw, delay = 0 }) {
  const pad = stroke / 2 + 1, y = v => h - pad - (v - 1) / 4 * (h - 2 * pad);
  return html`<svg class=${'tone-glyph tone-' + tone + (draw ? ' is-draw' : '')} width=${w} height=${h} viewBox=${`0 0 ${w} ${h}`} aria-hidden="true">
    <path d=${tonePath(tone, pad + 1, w - pad - 1, y)} pathLength="1" fill="none" stroke="currentColor" stroke-width=${stroke} stroke-linecap="round" stroke-linejoin="round" style=${draw ? { animationDelay: delay + 'ms' } : null} /></svg>`;
}
// The tone line of a word or phrase: one shape per syllable, as it is spoken (after tone changes).
export function ToneLine({ item, tones, w = 30, h = 24, stroke = 3, draw }) {
  const ts = tones || applySandhi(zhUnits(item)).filter(u => u.kind === 'syl').map(u => u.spoken);
  return html`<span class="tone-line" aria-hidden="true">${ts.map((t, i) => html`<${ToneGlyph} tone=${t} w=${w} h=${h} stroke=${stroke} draw=${draw} delay=${i * 140} />`)}</span>`;
}

const GLYPH = { hero: { w: 46, h: 34, stroke: 4 }, title: { w: 34, h: 26, stroke: 3.5 }, card: { w: 30, h: 24, stroke: 3 }, sentence: { w: 22, h: 17, stroke: 2.5 }, small: { w: 20, h: 16, stroke: 2.5 } };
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

// Chinese text with pinyin above each character, coloured by tone.
// pinyin: 'always' | 'tap' | 'never'; left out, it follows the learner's setting.
// marks: optional array per syllable of 'ok' | 'bad' to underline results.
// blank: optional { at, n, filled } leaves a gap over n characters from position `at` (a fill-the-gap question);
//        filled 'ok' | 'no' puts the word back in, marked right or wrong.
// contour: draws the tone line under the characters (shown and hidden with the pinyin).
export function Zh({ item, size = 'sentence', pinyin, marks, tones, blank, contour, draw }) {
  const coloured = tones != null ? tones : true; // colour means tone, everywhere: pinyin carries it, characters stay ink
  const mode = pinyin || useStore().settings.pinyin;
  const [shown, setShown] = useState(false);
  const us = applySandhi(zhUnits(item));
  const show = mode === 'always' || (mode === 'tap' && shown);
  // trailing punctuation rides with the character before it, so a line never starts with 。 or ！
  const groups = [];
  us.forEach((u, at) => { const prev = groups[groups.length - 1]; if (u.kind === 'punct' && prev && prev.kind === 'syl' && !/[「『（(]/.test(u.h)) prev.tail = (prev.tail || '') + u.h; else groups.push({ ...u, at }); });
  let k = -1;
  const big = size === 'hero';
  return html`<div class=${'zh zh-' + size + (show ? '' : ' zh-nopy') + (coloured ? '' : ' zh-grey') + (mode === 'tap' ? ' zh-tap' : '') + (big && groups.filter(g => g.kind === 'syl').length > 2 ? ' zh-long' : '') + (big && groups.filter(g => g.kind === 'syl').length > 4 ? ' zh-xlong' : '')} lang="zh-Hant" onClick=${() => mode === 'tap' && setShown(!shown)}>
    ${groups.map(u => {
      if (u.kind !== 'syl') return html`<span class="zh-u zh-p"><span class="py"> </span><span class="hz">${u.h}</span></span>`;
      k++;
      const m = marks && marks[k];
      const gap = blank && u.at >= blank.at && u.at < blank.at + blank.n;
      if (gap && !blank.filled) return html`<span class="zh-u zh-blank"><span class="py"> </span><span class="hz">${BLANK}${u.tail && html`<span class="zh-tail">${u.tail}</span>`}</span></span>`;
      return html`<span class=${'zh-u' + (m ? ' m-' + m : '') + (gap ? ' zh-fill zh-fill-' + blank.filled : '')}><span class=${'py tone-' + u.tone}>${show ? u.p : ' '}</span><span class="hz">${u.h}${u.tail && html`<span class="zh-tail">${u.tail}</span>`}</span>${contour && html`<span class="ct">${show && html`<${ToneGlyph} tone=${u.spoken} ...${GLYPH[size] || GLYPH.sentence} draw=${draw} delay=${k * 140} />`}</span>`}</span>`;
    })}
    ${mode === 'tap' && !shown && html`<span class="tap-hint">tap for pinyin</span>`}
  </div>`;
}

// Syllables whose tone changes when the phrase is spoken (the two thirds, 一 and 不).
export function shifts(item) { return applySandhi(zhUnits(item)).filter(u => u.kind === 'syl' && u.spoken !== u.tone); }

// A plain pinyin string, each syllable in its tone's colour.
export function Py({ text, cls = 'py-plain' }) {
  return html`<span class=${cls}>${(text || '').trim().split(/\s+/).map((t, i) => html`${i ? ' ' : ''}<span class=${'tone-' + parseSyllable(t).tone}>${t}</span>`)}</span>`;
}

// Listening controls: a speaker and a slower turtle. With a label the speaker becomes a pill.
export function ListenBtn({ item, label, big }) {
  const [busy, setBusy] = useState(false);
  const go = async rate => { setBusy(true); await say(plainHant(item), { id: item.id, rate }); setBusy(false); };
  return html`<div class="listen">
    ${label ? html`<button class=${'btn ' + (big ? 'btn-primary' : 'btn-soft') + (busy ? ' is-busy' : '')} onClick=${() => go(null)}><${Icon} name="speaker" size=${22} /> ${label}</button>`
      : html`<button class=${'round' + (busy ? ' is-busy' : '')} aria-label="Listen" onClick=${() => go(null)}><${Icon} name="speaker" size=${22} /></button>`}
    <button class="round" aria-label="Listen slowly" onClick=${() => go(0.7)}><${Icon} name="turtle" size=${22} /></button>
  </div>`;
}

// The speaking chart. Each syllable gets a column: the tone to aim for is a soft band in its colour,
// and after a recording the learner's own voice is drawn on top as one ink line. Heights are relative
// to the speaker's own voice, so the picture is the same for a deep voice and a high one.
export function ToneCurve({ tones, result, units, compact }) {
  const n = tones.length || 1, W = 350, top = 12, plot = compact ? 62 : 84, bottom = top + plot;
  const cw = Math.min(W / n, 78), x0 = (W - cw * n) / 2;
  const labels = units && units.length === tones.length;
  const H = bottom + (labels ? 54 : 10);
  const y = v => bottom - 6 - (Math.max(0.5, Math.min(5.5, v)) - 1) / 4 * (plot - 12);
  const inset = cw * (n > 6 ? 0.14 : 0.2);
  const drawn = result && result.ok;
  const band = Math.max(6, Math.min(13, cw * 0.3)).toFixed(1); // a long sentence gets slimmer bands, so the shapes stay apart
  return html`<figure class=${'tone-chart' + (drawn ? ' has-voice' : '')}>
    <svg viewBox=${`0 0 ${W} ${H}`} style=${{ '--band': band }} role="img" aria-label=${drawn ? 'Tone chart: the soft coloured shapes are the tones to aim for, the dark line is your voice' : 'Tone chart: the soft coloured shapes are the tones to aim for'}>
      <line class="tc-rule" x1=${x0} x2=${x0 + cw * n} y1=${y(5)} y2=${y(5)} /><line class="tc-rule" x1=${x0} x2=${x0 + cw * n} y1=${y(1)} y2=${y(1)} />
      ${tones.map((t, i) => {
        const a = x0 + i * cw + inset, b = x0 + (i + 1) * cw - inset, s = drawn && result.syllables[i];
        const miss = s && s.judged && !s.ok;
        return html`<g class=${'tc-col tone-' + t + (miss ? ' is-miss' : s && s.judged ? ' is-ok' : '')}>
          ${miss && html`<rect class="tc-wash" x=${x0 + i * cw + 3} y=${top - 6} width=${cw - 6} height=${plot + 12} rx="14" />`}
          <path class="tc-target" d=${tonePath(t, a, b, y)} />
          ${s && s.contour.length > 1 && html`<path class="tc-voice" pathLength="1" style=${{ animationDelay: 120 + i * 110 + 'ms' }} d=${smooth(s.contour.map((v, j) => [a + (b - a) * j / (s.contour.length - 1), y(v)]))} />`}
          ${labels && html`<text class="tc-hz" x=${x0 + (i + 0.5) * cw} y=${bottom + 28} text-anchor="middle" lang="zh-Hant">${units[i].h}</text>`}
          ${labels && s && s.judged && (miss
            ? html`<circle class="tc-dot" cx=${x0 + (i + 0.5) * cw} cy=${bottom + 43} r="3.2" />`
            : html`<path class="tc-tick" d=${`M${x0 + (i + 0.5) * cw - 5} ${bottom + 43} l3.6 3.6 l6.4 -7.2`} />`)}
        </g>`;
      })}
    </svg>
    <figcaption>${drawn ? 'Shaded: the tone to aim for. Line: your voice. A deep or a high voice makes no difference.' : 'The shaded shapes are the tones to aim for. Your voice is drawn on top.'}</figcaption>
  </figure>`;
}

const PASS = { gentle: 55, standard: 70, strict: 82 };
export function passMark() { return PASS[getState().settings.strictness] || 70; }

// Records the learner saying `item`, scores it, and shows what to fix.
// onResult({ score, pass, heard }) fires once per attempt.
export function SpeakCheck({ item, onResult, compact, hideModel }) {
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
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.current.scrollIntoView({ block: 'end', behavior: calm ? 'auto' : 'smooth' });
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

  if (!canRecord()) return html`<p class="note warn">This browser cannot record audio. Open Coopanese in Safari on the iPhone.</p>`;
  const judgedN = res && res.tone.ok ? res.tone.syllables.filter(s => s.judged).length : 0;
  const hint = phase === 'rec' ? 'Listening… tap to finish' : phase === 'working' ? 'Checking…' : res ? 'Tap to try again' : 'Tap and say it aloud';
  const playMine = () => { stopAudio(); new Audio(last.current.url).play(); };
  const compare = async () => { stopAudio(); await say(plainHant(item), { id: item.id }); if (last.current) new Audio(last.current.url).play(); };
  const recBtn = phase === 'rec'
    ? html`<button class="rec is-on" onClick=${stop} aria-label="Stop recording"><${Icon} name="stop" size=${compact ? 24 : 30} /></button>`
    : html`<button class=${'rec' + (phase === 'working' ? ' is-working' : '')} onClick=${start} disabled=${phase === 'working'} aria-label="Record your voice"><${Icon} name="mic" size=${compact ? 24 : 30} /></button>`;
  return html`<div class=${'speak-check' + (compact ? ' is-compact' : '')}>
    ${!compact && !hideModel && html`<${Zh} item=${item} marks=${marks} />`}
    ${!compact && html`<${ToneCurve} tones=${tones} units=${us} result=${res && res.tone} />`}
    ${compact
      ? html`<div class="rec-row">${recBtn}<p class="rec-hint">${hint}</p></div>`
      : html`<div class="rec-row">
          <button class="round round-lg" aria-label="Listen to the model" onClick=${() => say(plainHant(item), { id: item.id })}><${Icon} name="speaker" /></button>
          ${recBtn}
          <button class="round round-lg" aria-label="Listen slowly" onClick=${() => say(plainHant(item), { id: item.id, rate: 0.7 })}><${Icon} name="turtle" /></button>
        </div><p class="rec-hint">${hint}</p>`}
    ${err && html`<p class="note warn">${err}</p>`}
    ${res && html`<div class="speak-result" ref=${box}>
      ${res.score == null
        ? html`<p class="note">I could not hear that clearly. Move somewhere quieter, hold the phone closer and try again.</p>`
        : html`<div class="sr-head">
            <span class=${'mark ' + (res.pass ? 'ok' : 'no')}><${Icon} name=${res.pass ? 'check' : 'tilde'} size=${20} weight=${2.4} /></span>
            <div class="sr-text"><p class="sr-word">${res.pass ? (res.score >= 90 ? 'Excellent' : 'Good, that works') : 'Not quite yet'}</p>
              <p class="muted small">${judgedN ? `${judgedN - wrongTones.length} of ${judgedN} ${judgedN === 1 ? 'tone' : 'tones'} clear` : ''}${res.az && !res.az.empty ? `${judgedN ? ' · ' : ''}Sounds ${res.az.accuracy} · Flow ${res.az.fluency}` : judgedN ? ' · tone check only' : ''}</p></div>
            <b class="sr-score" aria-label=${(res.az && !res.az.empty ? 'Score ' : 'Score about ') + res.score}>${!(res.az && !res.az.empty) && html`<i>≈</i>`}${res.score}</b>
          </div>`}
      ${res.az && res.az.empty && html`<p class="note">The speech service did not recognise any Chinese in that recording.</p>`}
      ${res.az && res.az.heard && html`<p class="heard"><span class="label">Heard</span> <span lang="zh-Hant">${res.az.heard}</span></p>`}
      ${compact && res.tone.ok && html`<${ToneCurve} compact tones=${tones} units=${us} result=${res.tone} />`}
      ${wrongTones.slice(0, compact ? 1 : 2).map(x => html`<p class="tip"><${ToneGlyph} tone=${x.s.expected} w=${24} h=${20} stroke=${3} /><span><b lang="zh-Hant">${x.u.h}</b> <span class=${'tone-' + x.s.expected}>${x.u.p}</span> is tone ${x.s.expected}: ${TONE_TIP[x.s.expected]}.${x.s.heard ? ` It sounded like tone ${x.s.heard}.` : ''}</span></p>`)}
      ${res.note && html`<p class="note warn">${res.note} The tone check still works.</p>`}
      ${last.current && html`<div class="row gap">
        <button class="btn btn-soft grow" onClick=${compare}><${Icon} name="play" size=${20} /> Model, then you</button>
        <button class="btn btn-soft" onClick=${playMine}>Just you</button>
      </div>`}
    </div>`}
  </div>`;
}

export function Choice({ options, answer, onPick, zh }) {
  const [picked, setPicked] = useState(null);
  useEffect(() => setPicked(null), [options.join('|')]);
  return html`<div class="choices">${options.map((o, i) => html`<button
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
