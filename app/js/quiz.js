// Question types shared by the starting test, unit checks, level tests and translation drills.
import { html, useState, useEffect, useLayoutEffect, useRef } from './vendor/preact-htm.js';
import { getState, recordSkill } from './store.js';
import { C, person, en, plainHant, shuffle, sample, distractors, unitSentences, unitWords, tiles, segments, wordsUpTo, allowed } from './content.js';
import { parseSyllable, toMarked, similarity, hanziOnly } from './pinyin.js';
import { say, startRecording, canRecord, transcribe, hasAzure, hasDeviceRecognition, listenOnce, stopAudio } from './speech.js';
import { Zh, Py, Icon, Choice, ChoiceMark, SpeakCheck, ListenBtn, PinyinToggle, pinyinOn, useStore, useGlide, Dock, Sheet, ToneLine, ToneGlyph, shifts, Progress } from './ui.js';

const SKILL_OF = { tone_choose: 'tones', listen_choose_meaning: 'listening', dialogue_q: 'listening', read_choose_meaning: 'reading', vocab_choose: 'vocabulary',
  grammar_fill: 'grammar', cloze: 'vocabulary', speak_translate: 'speaking', speak_read: 'speaking', build: 'grammar' };
export const skillOf = q => q.skill || SKILL_OF[q.type] || 'reading';

function withAnswer(right, wrong) {
  const options = shuffle([right, ...wrong]);
  return { options, answer: options.indexOf(right) };
}

// ---- generators from lesson content
export function qListen(s, pool) { return { type: 'listen_choose_meaning', item: s, ...withAnswer(en(s), distractors(s, pool, 'en')) }; }
export function qRead(s, pool) { return { type: 'read_choose_meaning', item: s, ...withAnswer(en(s), distractors(s, pool, 'en')) }; }
export function qVocab(w, pool) {
  const wrong = sample(pool.filter(x => x.id !== w.id && x.hant !== w.hant), 3);
  const options = shuffle([w, ...wrong]);
  return { type: 'vocab_choose', en: en(w), options, answer: options.indexOf(w), item: w };
}
export function qTone(w) {
  const syl = w.pinyin.trim().split(/\s+/).map(parseSyllable);
  if (!syl.some(s => s.tone !== 5)) return null;
  const variants = new Set(); let guard = 0;
  while (variants.size < 3 && guard++ < 60) {
    const v = syl.map(s => (s.tone === 5 ? s.text : (Math.random() < (syl.length === 1 ? 1 : 0.6) ? toMarked(s.base, 1 + Math.floor(Math.random() * 4)) : s.text))).join(' ');
    if (v !== w.pinyin.trim()) variants.add(v);
  }
  if (variants.size < 3) return null;
  return { type: 'tone_choose', item: w, ...withAnswer(w.pinyin.trim(), [...variants]) };
}
export function qGap(s, pool) {
  const ws = (s.words || []).map(id => C.wordById[id]).filter(w => w && s.hant.includes(w.hant) && !w.hant.includes('{'));
  if (!ws.length) return null;
  const w = ws[Math.floor(Math.random() * ws.length)];
  const wrong = sample(pool.filter(x => x.hant !== w.hant && !s.hant.includes(x.hant) && (x.pos === w.pos || Math.random() < 0.3)), 3).map(x => x.hant);
  if (wrong.length < 3) return null;
  return { type: 'grammar_fill', hant: person(s.hant).replace(w.hant, '＿＿'), en: en(s), item: s, ...withAnswer(w.hant, wrong) };
}
// Fill the gap in a real lesson sentence. The gap is a whole lesson word: the one asked for, or else
// one the sentence's own unit teaches. Wrong answers are words taught by then, the same kind of word first.
const FUNCTION_WORDS = ['particle', 'measure', 'adv', 'pronoun', 'other'];
export function qCloze(s, wordId) {
  const segs = segments(s), full = plainHant(s);
  const once = segs.filter(x => x.kind === 'word' && x.id && full.split(x.t).length === 2); // a word said twice would give itself away
  let seg;
  if (wordId) seg = once.find(x => x.id === wordId);
  else { const own = once.filter(x => C.wordUnit[x.id] === C.sentUnit[s.id]); const from = own.length ? own : once; seg = from[Math.floor(Math.random() * from.length)]; }
  if (!seg) return null;
  const w = C.wordById[seg.id];
  const pool = wordsUpTo(C.sentUnit[s.id]).filter(x => x.id !== w.id && !x.hant.includes('{') && !full.includes(x.hant) && !x.hant.includes(w.hant) && !w.hant.includes(x.hant));
  const used = new Set([w.hant]), wrong = [];
  for (const x of [...shuffle(pool.filter(x => x.pos === w.pos)), ...shuffle(pool.filter(x => x.pos !== w.pos))]) {
    if (used.has(x.hant)) continue;
    used.add(x.hant); wrong.push(x);
    if (wrong.length === 3) break;
  }
  if (wrong.length < 3) return null;
  const options = shuffle([w, ...wrong]);
  return { type: 'cloze', item: s, word: w, blank: { at: seg.at, n: seg.us.length }, options, answer: options.indexOf(w), skill: FUNCTION_WORDS.includes(w.pos) ? 'grammar' : 'vocabulary' };
}
// Wrong English answers come from the same part of the course, so the choice takes reading and not just guessing the topic.
export function nearSentences(s) {
  const i = C.units.findIndex(u => u.id === C.sentUnit[s.id]);
  return i < 0 ? C.units.flatMap(unitSentences) : C.units.slice(Math.max(0, i - 2), i + 2).flatMap(unitSentences);
}
export function qSpeakRead(s) { return { type: 'speak_read', item: s }; }
export function qSpeakTranslate(s) { return { type: 'speak_translate', item: s, en: en(s), hant: s.hant, hant_alt: s.hant_alt || [], pinyin: s.pinyin }; }
export function qBuild(s) { return { type: 'build', item: s }; }
export function qDialogue(d, u) {
  if (!d.questions || !d.questions.length) return null;
  const k = d.questions[Math.floor(Math.random() * d.questions.length)];
  return { type: 'dialogue_q', lines: d.lines.map(l => C.sentById[l.sentence]).filter(Boolean), q: person(k.q, 'en'), options: k.options.map(o => person(o, 'en')), answer: k.answer, title: d.title };
}

// A mixed set of questions from some units. kinds: array of generator names with weights via repetition.
export function buildQuiz(unitsIn, n, kinds = ['listen', 'read', 'vocab', 'gap', 'tone']) {
  const sents = unitsIn.flatMap(unitSentences), words = unitsIn.flatMap(unitWords);
  const allS = C.units.flatMap(unitSentences), allW = Object.values(C.wordById);
  const out = []; let guard = 0;
  const S = shuffle(sents), W = shuffle(words); let si = 0, wi = 0;
  while (out.length < n && guard++ < n * 8) {
    const kind = kinds[out.length % kinds.length];
    const s = S.length ? S[si++ % S.length] : null, w = W.length ? W[wi++ % W.length] : null;
    let q = null;
    if (kind === 'listen' && s) q = qListen(s, allS);
    if (kind === 'read' && s) q = qRead(s, allS);
    if (kind === 'vocab' && w) q = qVocab(w, allW);
    if (kind === 'gap' && s) q = qCloze(s) || qGap(s, allW);
    if (kind === 'tone' && w) q = qTone(w);
    if (kind === 'speak' && s) q = qSpeakRead(s);
    if (kind === 'dialogue') { const ds = unitsIn.flatMap(u => u.dialogues.filter(allowed).map(d => qDialogue(d, u))).filter(Boolean); q = ds.length ? ds[Math.floor(Math.random() * ds.length)] : (s ? qListen(s, allS) : null); }
    if (q && q.options && q.options.length < 2) q = null;
    if (q) out.push(q);
  }
  return out;
}

// ---- answering by voice: say Chinese, compare with accepted answers
export function matchSpoken(heardList, q) {
  const targets = [q.hant, ...(q.hant_alt || [])].map(t => person(t));
  const need = { gentle: 0.7, standard: 0.8, strict: 0.92 }[getState().settings.strictness] || 0.8;
  let best = 0, heard = '';
  for (const h of heardList) for (const t of targets) { const s = similarity(h, t); if (s > best) { best = s; heard = h; } }
  return { ok: best >= need, best, heard: heard || heardList[0] || '' };
}

function SayAnswer({ q, onDone }) {
  const [phase, setPhase] = useState('idle'); const [out, setOut] = useState(null); const [err, setErr] = useState('');
  const rec = useRef(null), timer = useRef(null);
  useEffect(() => () => { clearTimeout(timer.current); if (rec.current) { try { rec.current.stop(); } catch (e) { /* ignore */ } } }, []);
  const mode = hasAzure() && canRecord() ? 'azure' : hasDeviceRecognition() ? 'device' : 'self';
  const finish = r => { setOut(r); setPhase('done'); };
  const start = async () => {
    setErr('');
    try {
      if (mode === 'azure') { rec.current = await startRecording(); setPhase('rec'); timer.current = setTimeout(stop, 10000); }
      else { setPhase('rec'); const alts = await listenOnce('zh-TW'); finish(alts.length ? matchSpoken(alts, q) : { ok: false, heard: '', none: true }); }
    } catch (e) { setErr('I could not use the microphone. You can check yourself instead.'); setPhase('self'); }
  };
  const stop = async () => {
    clearTimeout(timer.current); if (!rec.current) return;
    const r = rec.current.stop(); rec.current = null; setPhase('working');
    try { const t = await transcribe(r); finish(t ? matchSpoken([t], q) : { ok: false, heard: '', none: true }); }
    catch (e) { setErr(e.message + ' You can check yourself instead.'); setPhase('self'); }
  };
  const item = q.item || { hant: q.hant, pinyin: q.pinyin };
  if (mode === 'self' || phase === 'self') return html`<${SelfCheck} q=${q} err=${err} onDone=${onDone} />`;
  const mic = html`<div class="speak-check"><div class="rec-row">
    ${phase === 'rec' && mode === 'azure'
      ? html`<button class="rec is-on" onClick=${stop} aria-label="Stop"><${Icon} name="stop" size=${30} /></button>`
      : html`<button class=${'rec' + (phase === 'rec' ? ' is-on' : '')} onClick=${start} disabled=${phase !== 'idle'} aria-label="Answer aloud"><${Icon} name="mic" size=${30} /></button>`}
    </div><p class="rec-hint">${phase === 'rec' ? 'Listening…' : phase === 'working' ? 'Checking…' : phase === 'done' ? ' ' : 'Tap and say it in Chinese'}</p>
    ${err && html`<p class="note warn">${err}</p>`}</div>`;
  if (phase === 'done') return html`${mic}
    <${Sheet} right=${out.ok} title=${out.ok ? 'Yes, that is it' : out.none ? 'I did not catch any Chinese' : 'Not quite'} item=${item} onContinue=${() => onDone(out.ok)}
      before=${!out.ok && html`<button class="btn btn-soft btn-wide" onClick=${() => { setOut(null); setPhase('idle'); }}><${Icon} name="retry" size=${20} /> Try again</button>`}>
      ${out.heard && html`<p class="heard"><span class="label">Heard</span> <span lang="zh-Hant">${out.heard}</span></p>`}
      <span class="label">Answer</span><${Zh} item=${item} size="small" pinyin="always" />
    </${Sheet}>`;
  return html`${mic}<${Dock}><button class="btn btn-ghost btn-wide" onClick=${() => onDone(false)}>I don't know</button></${Dock}>`;
}
function SelfCheck({ q, err, onDone }) {
  const [shown, setShown] = useState(false);
  const item = q.item || { hant: q.hant, pinyin: q.pinyin };
  return html`<div class="self-check">
      ${err && html`<p class="note warn">${err}</p>`}
      ${!shown ? html`<p class="muted center">Say it aloud in Chinese, then check yourself.</p>`
        : html`<div class="answer-card"><${Zh} item=${item} pinyin="always" /><div class="row center"><${ListenBtn} item=${item} /></div></div>`}
    </div>
    <${Dock}>${!shown ? html`<button class="btn btn-primary btn-wide btn-lg" onClick=${() => { setShown(true); say(person(item.hant), { id: q.item && q.item.id }); }}>Show the answer</button>`
      : html`<p class="dock-q">Did you say it correctly?</p>
        <div class="pair"><button class="btn btn-soft btn-lg" onClick=${() => onDone(false)}>Not yet</button><button class="btn btn-primary btn-lg" onClick=${() => onDone(true)}>Yes</button></div>`}</${Dock}>`;
}

// Tiles fly between the bank and the answer line instead of jumping.
function useFlip(dep) {
  const root = useRef(null), before = useRef(null);
  const snap = () => { if (root.current) before.current = new Map([...root.current.querySelectorAll('[data-k]')].map(e => [e.dataset.k, e.getBoundingClientRect()])); };
  useLayoutEffect(() => {
    const was = before.current; before.current = null;
    if (!was || !root.current || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const e of root.current.querySelectorAll('[data-k]')) {
      const a = was.get(e.dataset.k); if (!a || !e.animate) continue;
      const b = e.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (dx || dy) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }, [dep]);
  return [root, snap];
}
const tileFace = (p, py) => p.us ? p.us.map(u => html`<span class="tile-u">${py && html`<span class=${'py tone-' + u.tone}>${u.p}</span>`}<span class="hz">${u.h}</span></span>`) : p.t;
function Tile({ p, py, ...rest }) {
  return html`<button class="tile" data-k=${p.k} ...${rest}>${tileFace(p, py)}</button>`;
}
function Build({ q, onDone, exam }) {
  const py = !exam && pinyinOn();
  const [pool, setPool] = useState(() => shuffle(tiles(q.item)).map((p, k) => ({ ...p, k })));
  const [picked, setPicked] = useState([]); const [checked, setChecked] = useState(null);
  const [root, snap] = useFlip(picked);
  const bank = useRef(pool).current; // the bank keeps each tile's place, so nothing shifts under the thumb as words are picked
  const answers = [q.item.hant, ...(q.item.hant_alt || [])].map(h => hanziOnly(person(h)) + person(h).replace(/[^A-Za-z]/g, ''));
  const norm = s => hanziOnly(s) + s.replace(/[^A-Za-z]/g, '');
  const check = () => { const ok = answers.includes(norm(picked.map(p => p.t).join(''))); setChecked(ok); if (ok) say(plainHant(q.item), { id: q.item.id }); };
  return html`<div class="build" ref=${root}>
    <div class=${'tray' + (checked === true ? ' ok' : checked === false ? ' no' : '')} lang="zh-Hant">
      ${picked.map(p => html`<${Tile} key=${p.k} p=${p} py=${py} disabled=${checked != null} onClick=${() => { snap(); setPicked(picked.filter(x => x !== p)); setPool([...pool, p]); }} />`)}
      ${!picked.length && html`<span class="tray-hint">Tap the words in order</span>`}
    </div>
    <div class=${'tiles' + (checked != null ? ' is-done' : '')} lang="zh-Hant">${bank.map(p => pool.includes(p)
      ? html`<${Tile} key=${p.k} p=${p} py=${py} disabled=${checked != null} onClick=${() => { snap(); setPool(pool.filter(x => x !== p)); setPicked([...picked, p]); }} />`
      : html`<span class="tile-slot" key=${'s' + p.k} aria-hidden="true"><span>${tileFace(p, py)}</span></span>`)}</div>
  </div>
  ${checked == null ? html`<${Dock}><button class="btn btn-primary btn-wide btn-lg" disabled=${!picked.length} onClick=${check}>Check</button></${Dock}>`
    : html`<${Sheet} right=${checked} title=${checked ? 'Correct' : 'Not quite'} item=${q.item} onContinue=${() => onDone(checked)}>
        ${!checked && html`<span class="label">One good answer</span>`}<${Zh} item=${q.item} size="small" pinyin="always" />${checked && html`<p class="muted">${en(q.item)}</p>`}</${Sheet}>`}`;
}

// Renders one question. onAnswer(right) fires when the learner moves on.
// exam: a test of reading, so pinyin stays hidden until the answer. Everywhere else pinyin follows the learner's setting.
// onSkip: shows a quiet "I don't know" under a multiple-choice question (the starting test uses it).
// again: a line for the feedback sheet when a missed question will return (flashcards use it).
export function Question({ q, onAnswer, quiet, exam, onSkip, again }) {
  useStore(); // redraw when the pinyin switch is flipped
  const [state, setState] = useState(null); // null | { right }
  const glide = useGlide(); // the question and the answers travel, not jump, when the feedback sheet takes its place
  const qc = 'q' + (state ? ' is-answered' : '');
  const py = !exam && pinyinOn();
  useEffect(() => {
    setState(null); window.__coopQ = q; // lets automated tests see the current question
    if (q.type === 'listen_choose_meaning' || q.type === 'tone_choose') say(plainHant(q.item), { id: q.item.id });
    if (q.type === 'dialogue_q') playLines(q.lines);
    return stopAudio;
  }, [q]);
  // on a short screen the sheet would sit over the last answers: bring them up into view above it
  useEffect(() => { if (state && document.documentElement.scrollHeight > window.innerHeight + 2) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [state]);
  const done = right => { if (!quiet) recordSkill(skillOf(q), right); onAnswer(right); };
  const pick = right => setState({ right });
  const cls = i => (state ? (i === q.answer ? ' is-right' : i === state.i ? ' is-wrong' : ' is-dim') : '');
  // The feedback sheet. `body` is what the learner should take away: the right answer, said plainly.
  const sheet = (body, item = q.item) => state
    ? html`<${Sheet} right=${state.right} item=${item} onContinue=${() => done(state.right)}>${body}${!state.right && again && html`<p class="sheet-note">${again}</p>`}</${Sheet}>`
    : onSkip ? html`<${Dock}><button class="btn btn-ghost btn-wide" onClick=${onSkip}>I don't know</button></${Dock}>` : html`<div class="dock-space"></div>`;
  const answerLine = q.item && html`<${Zh} item=${q.item} size="small" pinyin="always" /><p class="muted">${en(q.item)}</p>`;
  const player = html`<div class="player" data-glide="stage">
    <button class="big-play" aria-label="Play again" onClick=${() => (q.type === 'dialogue_q' ? playLines(q.lines) : say(plainHant(q.item), { id: q.item.id }))}><${Icon} name="speaker" size=${34} /></button>
    ${q.type !== 'dialogue_q' && html`<button class="round" aria-label="Slowly" onClick=${() => say(plainHant(q.item), { id: q.item.id, rate: 0.7 })}><${Icon} name="turtle" size=${22} /></button>`}</div>`;
  switch (q.type) {
    case 'listen_choose_meaning': return html`<div class=${qc} ref=${glide}><p class="label">Listen. What does it mean?</p><div class="stage">${player}</div>
      <${Choice} options=${q.options} answer=${q.answer} onPick=${pick} /></div>${sheet(answerLine)}`;
    case 'dialogue_q': return html`<div class=${qc} ref=${glide}><p class="label">Listen to the conversation</p><div class="stage">${player}<p class="prompt-en">${q.q}</p></div>
      <${Choice} options=${q.options} answer=${q.answer} onPick=${pick} /></div>
      ${sheet(html`<div class="sheet-lines">${q.lines.map(l => html`<${Zh} item=${l} size="small" pinyin="always" />`)}</div>`, null)}`;
    case 'tone_choose': return html`<div class=${qc} ref=${glide}><p class="label">Listen. Which tones did you hear?</p><div class="stage">${player}</div>
      <div class="choices choices-grid" data-glide="choices">${q.options.map((o, i) => html`<button class=${'choice choice-tone' + cls(i)} disabled=${!!state} onClick=${() => setState({ right: i === q.answer, i })}>
        <${ToneLine} tones=${o.trim().split(/\s+/).map(t => parseSyllable(t).tone)} w=${40} h=${34} stroke=${4} /><${Py} text=${o} cls="py-opt" /><${ChoiceMark} /></button>`)}</div></div>
      ${sheet(html`<${Zh} item=${q.item} size="small" pinyin="always" />${q.item.en && html`<p class="muted">${en(q.item)}</p>`}
        ${shifts(q.item).slice(0, 1).map(u => html`<p class="tip"><${ToneGlyph} tone=${u.spoken} w=${24} h=${20} stroke=${3} /><span>Said in a phrase, <b lang="zh-Hant">${u.h}</b> shifts to tone ${u.spoken} here. It is still written <span class=${'tone-' + u.tone}>${u.p}</span>.</span></p>`)}`)}`;
    case 'read_choose_meaning': return html`<div class=${qc} ref=${glide}><p class="label">Read. What does it mean?</p><div class="stage"><div class="stage-in" data-glide="stage"><${Zh} item=${q.item} pinyin=${state ? 'always' : exam ? 'never' : undefined} /></div></div>
      <${Choice} options=${q.options} answer=${q.answer} onPick=${pick} /></div>
      ${sheet(state && !state.right && html`<span class="label">It means</span><p class="sheet-answer">${en(q.item)}</p>`)}`;
    case 'vocab_choose': return html`<div class=${qc} ref=${glide}><p class="label">Which one means</p><div class="stage"><p class="prompt-en" data-glide="stage">${q.en}</p></div>
      <div class="choices" data-glide="choices">${q.options.map((o, i) => html`<button class=${'choice choice-zh' + cls(i)} disabled=${!!state}
        onClick=${() => setState({ right: i === q.answer, i })}><span lang="zh-Hant" class="hz">${person(o.hant)}</span><${Py} text=${person(o.pinyin, 'pinyin')} /><${ChoiceMark} /></button>`)}</div></div>
      ${sheet(html`<${Zh} item=${q.options[q.answer]} size="small" pinyin="always" /><p class="muted">${q.en}</p>`, q.options[q.answer])}`;
    case 'grammar_fill': return html`<div class=${qc} ref=${glide}><p class="label">Fill the gap</p><div class="stage"><div class="stage-in" data-glide="stage"><p class="gap-sentence" lang="zh-Hant">${person(q.hant)}</p>${q.en && html`<p class="muted center">${person(q.en, 'en')}</p>`}</div></div>
      <${Choice} zh options=${q.options.map(o => person(o))} answer=${q.answer} onPick=${pick} /></div>${sheet(answerLine)}`;
    case 'cloze': return html`<div class=${qc} ref=${glide}><p class="label">Complete the sentence</p>
      <div class="stage"><div class="stage-in" data-glide="stage"><${Zh} item=${q.item} pinyin=${state ? 'always' : exam ? 'never' : undefined} blank=${{ ...q.blank, filled: state ? (state.right ? 'ok' : 'no') : null }} />
      <p class="muted center">${en(q.item)}</p></div></div>
      <div class=${'choices' + (q.options.every(o => Array.from(o.hant).length <= 4) ? ' choices-grid' : '')} data-glide="choices">${q.options.map((o, i) => html`<button class=${'choice choice-word' + cls(i)} disabled=${!!state}
        onClick=${() => { setState({ right: i === q.answer, i }); say(plainHant(q.item), { id: q.item.id }); }}>${(py || state) && html`<${Py} text=${o.pinyin} />`}<span lang="zh-Hant" class="hz">${o.hant}</span><${ChoiceMark} /></button>`)}</div></div>
      ${sheet(html`<p class="word-line"><b lang="zh-Hant">${q.word.hant}</b><${Py} text=${q.word.pinyin} /><span class="muted">${en(q.word)}</span></p>`)}`;
    case 'speak_translate': return html`<div class="q"><p class="label">Say this in Chinese</p><div class="stage"><p class="prompt-en">${person(q.en, 'en')}</p></div></div><${SayAnswer} q=${q} onDone=${done} />`;
    case 'build': return html`<div class="q q-build"><p class="label">Build this in Chinese</p><div class="stage"><p class="prompt-en">${en(q.item)}</p></div></div><${Build} q=${q} onDone=${done} exam=${exam} />`;
    case 'speak_read': return html`<${SpeakRead} q=${q} onDone=${done} />`;
    default: return html`<p class="note">Unknown question type ${q.type}</p>`;
  }
}

function SpeakRead({ q, onDone }) {
  const [res, setRes] = useState(null);
  useEffect(() => setRes(null), [q]);
  return html`<div class="q q-speak"><p class="label">Read this aloud</p><p class="prompt-en">${en(q.item)}</p>
    <${SpeakCheck} item=${q.item} onResult=${setRes} nextLabel="Continue" onNext=${() => onDone(res ? !!res.pass : false, res)} /></div>`;
}

let playing = 0;
export async function playLines(lines) {
  const me = ++playing;
  for (const l of lines) { if (me !== playing) return; await say(plainHant(l), { id: l.id }); await new Promise(r => setTimeout(r, 350)); }
}

// Runs a list of questions and reports per-skill results.
export function QuizRunner({ questions, onFinish, title, onQuit, exam }) {
  const [i, setI] = useState(0); const results = useRef([]);
  const q = questions[i];
  const answer = right => {
    results.current.push({ skill: skillOf(q), right, q });
    if (i + 1 >= questions.length) onFinish(results.current); else setI(i + 1);
  };
  if (!q) return null;
  return html`<div class="quiz">
    <${QuizTop} onClose=${onQuit} value=${i / questions.length} count=${`${i + 1}/${questions.length}`} toggle=${!exam} />
    ${title && html`<p class="kicker">${title}</p>`}
    <${Question} key=${i} q=${q} onAnswer=${answer} exam=${exam} />
  </div>`;
}

// The top of every practice screen: a way out, how far along, and the pinyin switch.
export function QuizTop({ onClose, value, count, toggle = true }) {
  return html`<div class="quiz-top"><button class="icon-btn" aria-label="Close" onClick=${onClose}><${Icon} name="close" size=${22} /></button>
    <${Progress} value=${value} /><span class="count">${count}</span>${toggle && html`<${PinyinToggle} />`}</div>`;
}

export function tally(results) {
  const by = {};
  for (const r of results) { const b = by[r.skill] || (by[r.skill] = [0, 0]); b[1]++; if (r.right) b[0]++; }
  const right = results.filter(r => r.right).length;
  return { by, right, total: results.length, pct: results.length ? Math.round(100 * right / results.length) : 0 };
}
