import { html, useState, useEffect, useRef } from './vendor/preact-htm.js';
import { getState, subscribe, update, today, recordSkill, recordTone } from './store.js';
import { units as zhUnits, plainHant, person } from './content.js';
import { applySandhi } from './pinyin.js';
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
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z',
  book: 'M5 4h9a4 4 0 0 1 4 4v12H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
  cards: 'M7 7h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM9 4h8M4 10v6',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  speaker: 'M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  waveform: 'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4',
  swap: 'M4 8h14l-3-3M20 16H6l3 3',
  checklist: 'M4 7l2 2 3-3M4 15l2 2 3-3M12 7h8M12 16h8',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  flame: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  check: 'M5 12l5 5 9-10',
  close: 'M6 6l12 12M18 6L6 18',
  'chevron-left': 'M15 5l-7 7 7 7',
  'chevron-right': 'M9 5l7 7-7 7',
  play: 'M7 5l12 7-12 7z',
  retry: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
  plus: 'M12 5v14M5 12h14',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  stop: 'M7 7h10v10H7z',
  bubble: 'M6 5h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5l-5 4v-4H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z',
  turtle: 'M5 14a7 5 0 0 1 14 0zM19 13l2-1M7 14v3M16 14v3M3 15h2',
};
export function Icon({ name, size = 24 }) {
  return html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONS[name] || ''} /></svg>`;
}

export function Header({ title, sub, onBack, right }) {
  return html`<header class="head">
    ${onBack !== false && html`<button class="icon-btn" aria-label="Back" onClick=${onBack || back}><${Icon} name="chevron-left" /></button>`}
    <div class="head-text"><h1>${title}</h1>${sub && html`<p class="muted">${sub}</p>`}</div>
    ${right}
  </header>`;
}

export function Progress({ value, tone = 'accent' }) {
  return html`<div class="bar" role="progressbar" aria-valuenow=${Math.round(value * 100)} aria-valuemin="0" aria-valuemax="100"><i class=${'fill ' + tone} style=${{ width: Math.round(Math.max(0, Math.min(1, value)) * 100) + '%' }}></i></div>`;
}

export function Ring({ value, size = 96, label, sub }) {
  const r = (size - 12) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return html`<div class="ring" style=${{ width: size + 'px', height: size + 'px' }}>
    <svg width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`}>
      <circle cx=${size / 2} cy=${size / 2} r=${r} class="ring-bg" stroke-width="8" fill="none" />
      <circle cx=${size / 2} cy=${size / 2} r=${r} class="ring-fg" stroke-width="8" fill="none" stroke-linecap="round"
        stroke-dasharray=${c} stroke-dashoffset=${c * (1 - v)} transform=${`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
    <div class="ring-label"><b>${label}</b>${sub && html`<small>${sub}</small>`}</div>
  </div>`;
}

const BLANK = '\u3000'; // a full-width space: the gap is as wide as the character it hides

// Pinyin in practice follows the learner's setting. True when it should be on screen without a tap.
export function pinyinOn() { return getState().settings.pinyin === 'always'; }
// A small switch for the top of a practice screen: shows or hides pinyin everywhere, and remembers it.
let pinyinWhenOn = 'always';
export function PinyinToggle() {
  const mode = useStore().settings.pinyin, on = mode !== 'never';
  const flip = () => update(s => { if (on) { pinyinWhenOn = mode; s.settings.pinyin = 'never'; } else s.settings.pinyin = pinyinWhenOn; });
  return html`<button class=${'py-toggle' + (on ? ' is-on' : '')} aria-pressed=${on} aria-label=${on ? 'Hide pinyin' : 'Show pinyin'} onClick=${flip}>pīn</button>`;
}

// Chinese text with pinyin above each character, coloured by tone.
// pinyin: 'always' | 'tap' | 'never'; left out, it follows the learner's setting.
// marks: optional array per syllable of 'ok' | 'bad' to underline results.
// blank: optional { at, n, filled } leaves a gap over n characters from position `at` (a fill-the-gap question);
//        filled 'ok' | 'no' puts the word back in, marked right or wrong.
export function Zh({ item, size = 'sentence', pinyin, marks, tones, blank }) {
  const coloured = tones != null ? tones : size === 'hero'; // tone colours only on a focus word; sentence pinyin is one grey
  const mode = pinyin || useStore().settings.pinyin;
  const [shown, setShown] = useState(false);
  const us = applySandhi(zhUnits(item));
  const show = mode === 'always' || (mode === 'tap' && shown);
  // trailing punctuation rides with the character before it, so a line never starts with 。 or ！
  const groups = [];
  us.forEach((u, at) => { const prev = groups[groups.length - 1]; if (u.kind === 'punct' && prev && prev.kind === 'syl' && !/[「『（(]/.test(u.h)) prev.tail = (prev.tail || '') + u.h; else groups.push({ ...u, at }); });
  let k = -1;
  return html`<div class=${'zh zh-' + size + (show ? '' : ' zh-nopy') + (coloured ? '' : ' zh-grey')} lang="zh-Hant" onClick=${() => mode === 'tap' && setShown(!shown)}>
    ${groups.map(u => {
      if (u.kind !== 'syl') return html`<span class="zh-u zh-p"><span class="py"> </span><span class="hz">${u.h}</span></span>`;
      k++;
      const m = marks && marks[k];
      const gap = blank && u.at >= blank.at && u.at < blank.at + blank.n;
      if (gap && !blank.filled) return html`<span class="zh-u zh-blank"><span class="py"> </span><span class="hz">${BLANK}${u.tail && html`<span class="zh-tail">${u.tail}</span>`}</span></span>`;
      return html`<span class=${'zh-u' + (m ? ' m-' + m : '') + (gap ? ' zh-fill zh-fill-' + blank.filled : '')}><span class=${'py tone-' + u.tone}>${show ? u.p : ' '}</span><span class="hz">${u.h}${u.tail && html`<span class="zh-tail">${u.tail}</span>`}</span></span>`;
    })}
    ${mode === 'tap' && !shown && html`<span class="tap-hint">tap for pinyin</span>`}
  </div>`;
}

export function ListenBtn({ item, label = 'Listen', big }) {
  const [busy, setBusy] = useState(false);
  const go = async rate => { setBusy(true); await say(plainHant(item), { id: item.id, rate }); setBusy(false); };
  return html`<div class="listen">
    <button class=${'btn ' + (big ? 'btn-primary' : 'btn-soft') + (busy ? ' is-busy' : '')} onClick=${() => go(null)}><${Icon} name="speaker" /> ${label}</button>
    <button class="btn btn-soft btn-square" aria-label="Listen slowly" onClick=${() => go(0.7)}><${Icon} name="turtle" /></button>
  </div>`;
}

export function ToneCurve({ tones, result }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
    const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const n = tones.length || 1, cell = W / n, pad = 10;
    const y = v => H - pad - (v - 1) / 4 * (H - 2 * pad);
    g.lineCap = 'round'; g.lineJoin = 'round';
    tones.forEach((t, i) => {
      const x0 = i * cell + cell * 0.18, x1 = (i + 1) * cell - cell * 0.18;
      if (i) { g.strokeStyle = css('--separator'); g.lineWidth = 1; g.setLineDash([]); g.beginPath(); g.moveTo(i * cell, 4); g.lineTo(i * cell, H - 4); g.stroke(); }
      const tpl = TEMPLATES[t];
      const s = result && result.syllables[i];
      if (s && s.judged && !s.ok) { g.fillStyle = css('--error-soft'); g.fillRect(i * cell + 3, 3, cell - 6, H - 6); }
      if (tpl) {
        g.strokeStyle = css('--tone-' + t); g.lineWidth = 7; g.setLineDash([]);
        g.beginPath(); tpl.forEach((v, j) => { const x = x0 + (x1 - x0) * j / 4; j ? g.lineTo(x, y(v)) : g.moveTo(x, y(v)); }); g.stroke();
      }
      if (s && s.contour.length) {
        g.strokeStyle = css('--text-primary'); g.lineWidth = 3; g.setLineDash([1, 7]);
        g.beginPath(); s.contour.forEach((v, j) => { const x = x0 + (x1 - x0) * j / 4; const yy = y(Math.max(1, Math.min(5, v))); j ? g.lineTo(x, yy) : g.moveTo(x, yy); }); g.stroke(); g.setLineDash([]);
      }
    });
  }, [tones.join(','), result]);
  return html`<canvas class="curve" ref=${ref} aria-label="Tone shapes: the thick coloured line is the target, the dotted line is your voice"></canvas>
    <p class="muted small center">Thick line: the target tone. Dotted line: your voice. A deep or a high voice makes no difference.</p>`;
}

const PASS = { gentle: 55, standard: 70, strict: 82 };
export function passMark() { return PASS[getState().settings.strictness] || 70; }

// Records the learner saying `item`, scores it, and shows what to fix.
// onResult({ score, pass, heard }) fires once per attempt.
export function SpeakCheck({ item, onResult, compact, hideModel }) {
  const [phase, setPhase] = useState('idle'); // idle | rec | working | done | error
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const rec = useRef(null), timer = useRef(null), last = useRef(null);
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
  return html`<div class="speak-check">
    ${!compact && !hideModel && html`<${Zh} item=${item} marks=${marks} tones />`}
    ${compact && res && html`<${Zh} item=${item} marks=${marks} size="small" tones />`}
    <div class="rec-row">
      ${phase === 'rec'
        ? html`<button class="rec is-on" onClick=${stop} aria-label="Stop recording"><${Icon} name="stop" size=${30} /></button>`
        : html`<button class="rec" onClick=${start} disabled=${phase === 'working'} aria-label="Record your voice"><${Icon} name="mic" size=${30} /></button>`}
      <p class="rec-hint">${phase === 'rec' ? 'Listening… tap to finish' : phase === 'working' ? 'Checking…' : res ? 'Tap to try again' : 'Tap and say it aloud'}</p>
    </div>
    ${err && html`<p class="note warn">${err}</p>`}
    ${res && html`<div class="result">
      ${res.score == null
        ? html`<p class="note">I could not hear that clearly. Move somewhere quieter, hold the phone closer and try again.</p>`
        : html`<div class="score-row">
            <div class="seal"><b>${res.score}</b></div>
            <div><p class="headline">${res.pass ? (res.score >= 90 ? 'Excellent' : 'Good, that works') : 'Not quite yet'}</p>
              <p class="muted">${res.az && !res.az.empty ? `Sounds ${res.az.accuracy} · Flow ${res.az.fluency}${res.toneScore != null ? ` · Tones ${res.toneScore}` : ''}` : res.toneScore != null ? 'Tone check only (approximate)' : ''}</p></div>
          </div>`}
      ${res.az && res.az.empty && html`<p class="note">The speech service did not recognise any Chinese in that recording.</p>`}
      ${res.az && res.az.heard && html`<p class="heard"><span class="label">Heard</span> <span lang="zh-Hant">${res.az.heard}</span></p>`}
      ${res.tone.ok && html`<${ToneCurve} tones=${tones} result=${res.tone} />`}
      ${wrongTones.slice(0, 3).map(x => html`<p class="tip"><b lang="zh-Hant">${x.u.h}</b> <span class=${'tone-' + x.s.expected}>${x.u.p}</span> is tone ${x.s.expected}: ${TONE_TIP[x.s.expected]}.${x.s.heard ? ` It sounded like tone ${x.s.heard}.` : ''}</p>`)}
      ${res.note && html`<p class="note warn">${res.note} The tone check below still works.</p>`}
      ${last.current && html`<div class="row gap">
        <button class="btn btn-soft" onClick=${() => { stopAudio(); new Audio(last.current.url).play(); }}><${Icon} name="play" /> My recording</button>
        <button class="btn btn-soft" onClick=${() => say(plainHant(item), { id: item.id })}><${Icon} name="speaker" /> Model</button>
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
    onClick=${() => { setPicked(i); onPick(i === answer, i); }}>${o}</button>`)}</div>`;
}

export function Empty({ title, body, action, onAction }) {
  return html`<div class="empty"><h2>${title}</h2><p class="muted">${body}</p>${action && html`<button class="btn btn-primary" onClick=${onAction}>${action}</button>`}</div>`;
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
