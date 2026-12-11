// Question types shared by the starting test, unit checks, level tests and translation drills.
import { html, useState, useEffect, useRef } from './vendor/preact-htm.js';
import { getState, recordSkill } from './store.js';
import { C, person, en, plainHant, shuffle, sample, distractors, unitSentences, unitWords, tiles, segments, wordsUpTo, allowed } from './content.js';
import { parseSyllable, toMarked, similarity, hanziOnly } from './pinyin.js';
import { say, startRecording, canRecord, transcribe, hasAzure, hasDeviceRecognition, listenOnce, stopAudio } from './speech.js';
import { Zh, Icon, Choice, SpeakCheck, ListenBtn, PinyinToggle, pinyinOn, useStore } from './ui.js';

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
  if (mode === 'self' || phase === 'self') return html`<${SelfCheck} q=${q} err=${err} onDone=${onDone} />`;
  if (phase === 'done') return html`<div class="result">
    <p class=${'verdict ' + (out.ok ? 'ok' : 'no')}>${out.ok ? 'Yes, that is it.' : out.none ? 'I did not catch any Chinese.' : 'Not quite.'}</p>
    ${out.heard && html`<p class="heard"><span class="label">Heard</span> <span lang="zh-Hant">${out.heard}</span></p>`}
    <span class="label">Answer</span><${Zh} item=${q.item || q} pinyin="always" />
    <div class="row gap"><${ListenBtn} item=${q.item || { hant: q.hant, pinyin: q.pinyin }} />
      ${!out.ok && html`<button class="btn btn-soft" onClick=${() => { setOut(null); setPhase('idle'); }}><${Icon} name="retry" /> Try again</button>`}</div>
    <button class="btn btn-primary btn-wide" onClick=${() => onDone(out.ok)}>Continue</button>
  </div>`;
  return html`<div class="rec-row">
    ${phase === 'rec' && mode === 'azure'
      ? html`<button class="rec is-on" onClick=${stop} aria-label="Stop"><${Icon} name="stop" size=${30} /></button>`
      : html`<button class=${'rec' + (phase === 'rec' ? ' is-on' : '')} onClick=${start} disabled=${phase !== 'idle'} aria-label="Answer aloud"><${Icon} name="mic" size=${30} /></button>`}
    <p class="rec-hint">${phase === 'rec' ? 'Listening…' : phase === 'working' ? 'Checking…' : 'Tap and say it in Chinese'}</p>
    ${err && html`<p class="note warn">${err}</p>`}
    <button class="btn btn-ghost" onClick=${() => onDone(false)}>I don't know</button>
  </div>`;
}
function SelfCheck({ q, err, onDone }) {
  const [shown, setShown] = useState(false);
  return html`<div class="result">
    ${err && html`<p class="note warn">${err}</p>`}
    ${!shown ? html`<p class="muted">Say it aloud in Chinese, then check yourself.</p><button class="btn btn-primary btn-wide" onClick=${() => { setShown(true); say(person((q.item || q).hant), { id: q.item && q.item.id }); }}>Show the answer</button>`
      : html`<${Zh} item=${q.item || q} pinyin="always" /><${ListenBtn} item=${q.item || { hant: q.hant, pinyin: q.pinyin }} />
        <p class="muted">Did you say it correctly?</p>
        <div class="row gap"><button class="btn btn-soft grow" onClick=${() => onDone(false)}>Not yet</button><button class="btn btn-primary grow" onClick=${() => onDone(true)}>Yes</button></div>`}
  </div>`;
}

function Tile({ p, py, ...rest }) {
  return html`<button class="tile" ...${rest}>${p.us ? p.us.map(u => html`<span class="tile-u">${py && html`<span class="py">${u.p}</span>`}<span class="hz">${u.h}</span></span>`) : p.t}</button>`;
}
function Build({ q, onDone, exam }) {
  const py = !exam && pinyinOn();
  const [pool, setPool] = useState(() => shuffle(tiles(q.item)));
  const [picked, setPicked] = useState([]); const [checked, setChecked] = useState(null);
  const answers = [q.item.hant, ...(q.item.hant_alt || [])].map(h => hanziOnly(person(h)) + person(h).replace(/[^A-Za-z]/g, ''));
  const norm = s => hanziOnly(s) + s.replace(/[^A-Za-z]/g, '');
  const check = () => { const ok = answers.includes(norm(picked.map(p => p.t).join(''))); setChecked(ok); if (ok) say(plainHant(q.item), { id: q.item.id }); };
  return html`<div class="build">
    <div class=${'tray' + (checked === true ? ' ok' : checked === false ? ' no' : '')} lang="zh-Hant">
      ${picked.map(p => html`<${Tile} p=${p} py=${py} disabled=${checked != null} onClick=${() => { setPicked(picked.filter(x => x !== p)); setPool([...pool, p]); }} />`)}
      ${!picked.length && html`<span class="muted">Tap the words in order</span>`}
    </div>
    <div class="tiles" lang="zh-Hant">${pool.map(p => html`<${Tile} p=${p} py=${py} disabled=${checked != null} onClick=${() => { setPool(pool.filter(x => x !== p)); setPicked([...picked, p]); }} />`)}</div>
    ${checked == null ? html`<button class="btn btn-primary btn-wide" disabled=${!picked.length} onClick=${check}>Check</button>`
      : html`<div class="result"><p class=${'verdict ' + (checked ? 'ok' : 'no')}>${checked ? 'Correct.' : 'Not quite. Here is one good answer:'}</p>
          <${Zh} item=${q.item} pinyin="always" /><${ListenBtn} item=${q.item} />
          <button class="btn btn-primary btn-wide" onClick=${() => onDone(checked)}>Continue</button></div>`}
  </div>`;
}

// Renders one question. onAnswer(right) fires when the learner moves on.
// exam: a test of reading, so pinyin stays hidden until the answer. Everywhere else pinyin follows the learner's setting.
export function Question({ q, onAnswer, quiet, exam }) {
  useStore(); // redraw when the pinyin switch is flipped
  const [state, setState] = useState(null); // null | { right }
  const py = !exam && pinyinOn();
  useEffect(() => {
    setState(null); window.__coopQ = q; // lets automated tests see the current question
    if (q.type === 'listen_choose_meaning' || q.type === 'tone_choose') say(plainHant(q.item), { id: q.item.id });
    if (q.type === 'dialogue_q') playLines(q.lines);
    return stopAudio;
  }, [q]);
  const done = right => { if (!quiet) recordSkill(skillOf(q), right); onAnswer(right); };
  const pick = right => setState({ right });
  const after = state && html`<div class="result">
    <p class=${'verdict ' + (state.right ? 'ok' : 'no')}>${state.right ? 'Correct.' : 'Not quite.'}</p>
    ${q.item && q.type !== 'vocab_choose' && html`<${Zh} item=${q.item} pinyin="always" /><p class="muted">${en(q.item)}</p>`}
    ${q.type === 'vocab_choose' && html`<${Zh} item=${q.options[q.answer]} pinyin="always" tones />`}
    <button class="btn btn-primary btn-wide" onClick=${() => done(state.right)}>Continue</button>
  </div>`;
  const replay = html`<button class="btn btn-soft" onClick=${() => (q.type === 'dialogue_q' ? playLines(q.lines) : say(plainHant(q.item), { id: q.item.id }))}><${Icon} name="speaker" /> Play again</button>
    ${q.type !== 'dialogue_q' && html`<button class="btn btn-soft btn-square" aria-label="Slowly" onClick=${() => say(plainHant(q.item), { id: q.item.id, rate: 0.7 })}><${Icon} name="turtle" /></button>`}`;
  switch (q.type) {
    case 'listen_choose_meaning': return html`<div class="q"><p class="label">Listen. What does it mean?</p><div class="row gap center">${replay}</div>
      <${Choice} options=${q.options} answer=${q.answer} onPick=${pick} />${after}</div>`;
    case 'dialogue_q': return html`<div class="q"><p class="label">Listen to the conversation</p><div class="row gap center">${replay}</div><p class="headline">${q.q}</p>
      <${Choice} options=${q.options} answer=${q.answer} onPick=${pick} />${state && html`<div class="result"><p class=${'verdict ' + (state.right ? 'ok' : 'no')}>${state.right ? 'Correct.' : 'Not quite.'}</p>
        ${q.lines.map(l => html`<${Zh} item=${l} size="small" pinyin="always" />`)}<button class="btn btn-primary btn-wide" onClick=${() => done(state.right)}>Continue</button></div>`}</div>`;
    case 'tone_choose': return html`<div class="q"><p class="label">Listen. Which tones did you hear?</p><div class="row gap center">${replay}</div>
      <${Choice} options=${q.options} answer=${q.answer} onPick=${pick} />${after}</div>`;
    case 'read_choose_meaning': return html`<div class="q"><p class="label">Read. What does it mean?</p><${Zh} item=${q.item} pinyin=${state ? 'always' : exam ? 'never' : undefined} />
      <${Choice} options=${q.options} answer=${q.answer} onPick=${pick} />${state && html`<div class="result"><p class=${'verdict ' + (state.right ? 'ok' : 'no')}>${state.right ? 'Correct.' : 'Not quite: ' + en(q.item)}</p><${ListenBtn} item=${q.item} /><button class="btn btn-primary btn-wide" onClick=${() => done(state.right)}>Continue</button></div>`}</div>`;
    case 'vocab_choose': return html`<div class="q"><p class="label">Which one means</p><p class="prompt-en">${q.en}</p>
      <div class="choices">${q.options.map((o, i) => html`<button class=${'choice choice-zh' + (state ? (i === q.answer ? ' is-right' : i === state.i ? ' is-wrong' : ' is-dim') : '')} disabled=${!!state}
        onClick=${() => setState({ right: i === q.answer, i })}><span lang="zh-Hant" class="hz">${person(o.hant)}</span><span class="py-plain">${person(o.pinyin, 'pinyin')}</span></button>`)}</div>${after}</div>`;
    case 'grammar_fill': return html`<div class="q"><p class="label">Fill the gap</p><p class="gap-sentence" lang="zh-Hant">${person(q.hant)}</p>${q.en && html`<p class="muted">${person(q.en, 'en')}</p>`}
      <${Choice} zh options=${q.options.map(o => person(o))} answer=${q.answer} onPick=${pick} />${after}</div>`;
    case 'cloze': return html`<div class="q"><p class="label">Complete the sentence</p>
      <${Zh} item=${q.item} pinyin=${state ? 'always' : exam ? 'never' : undefined} blank=${{ ...q.blank, filled: state ? (state.right ? 'ok' : 'no') : null }} />
      <p class="muted center">${en(q.item)}</p>
      <div class=${'choices' + (q.options.every(o => Array.from(o.hant).length <= 4) ? ' choices-grid' : '')}>${q.options.map((o, i) => html`<button class=${'choice choice-word' + (state ? (i === q.answer ? ' is-right' : i === state.i ? ' is-wrong' : ' is-dim') : '')} disabled=${!!state}
        onClick=${() => { setState({ right: i === q.answer, i }); say(plainHant(q.item), { id: q.item.id }); }}>${(py || state) && html`<span class="py-plain">${o.pinyin}</span>`}<span lang="zh-Hant" class="hz">${o.hant}</span></button>`)}</div>
      ${state && html`<div class="result"><p class=${'verdict ' + (state.right ? 'ok' : 'no')}>${state.right ? 'Correct.' : 'Not quite.'}</p>
        <p class="word-line"><b lang="zh-Hant">${q.word.hant}</b> <span class="py-plain">${q.word.pinyin}</span> <span class="muted">${en(q.word)}</span></p>
        <div class="row"><${ListenBtn} item=${q.item} /></div>
        <button class="btn btn-primary btn-wide" onClick=${() => done(state.right)}>Continue</button></div>`}</div>`;
    case 'speak_translate': return html`<div class="q"><p class="label">Say this in Chinese</p><p class="prompt-en">${person(q.en, 'en')}</p><${SayAnswer} q=${q} onDone=${done} /></div>`;
    case 'build': return html`<div class="q"><p class="label">Build this in Chinese</p><p class="prompt-en">${en(q.item)}</p><${Build} q=${q} onDone=${done} exam=${exam} /></div>`;
    case 'speak_read': return html`<${SpeakRead} q=${q} onDone=${done} />`;
    default: return html`<p class="note">Unknown question type ${q.type}</p>`;
  }
}

function SpeakRead({ q, onDone }) {
  const [res, setRes] = useState(null);
  useEffect(() => setRes(null), [q]);
  return html`<div class="q"><p class="label">Read this aloud</p><p class="muted">${en(q.item)}</p>
    <${SpeakCheck} item=${q.item} onResult=${setRes} />
    <div class="row gap"><${ListenBtn} item=${q.item} label="Model" />
      <button class="btn btn-primary grow" onClick=${() => onDone(res ? !!res.pass : false, res)}>${res ? 'Continue' : 'Skip'}</button></div></div>`;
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
    <div class="quiz-top"><button class="icon-btn" aria-label="Close" onClick=${onQuit}><${Icon} name="close" /></button>
      <div class="bar"><i class="fill accent" style=${{ width: (100 * i / questions.length) + '%' }}></i></div><span class="muted">${i + 1}/${questions.length}</span>${!exam && html`<${PinyinToggle} />`}</div>
    ${title && html`<p class="label center">${title}</p>`}
    <${Question} key=${i} q=${q} onAnswer=${answer} exam=${exam} />
  </div>`;
}

export function tally(results) {
  const by = {};
  for (const r of results) { const b = by[r.skill] || (by[r.skill] = [0, 0]); b[1]++; if (r.right) b[0]++; }
  const right = results.filter(r => r.right).length;
  return { by, right, total: results.length, pct: results.length ? Math.round(100 * right / results.length) : 0 };
}
