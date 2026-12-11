import { html, useState, useMemo, useEffect } from '../vendor/preact-htm.js';
import { getState, update, today, markStep, recordSkill } from '../store.js';
import { C, person, en, plainHant, unitSentences, unitWords, metSentences, metWords, sentencesFor, shuffle, allowed } from '../content.js';
import { weakest } from '../plan.js';
import { grade, schedule, newCard, dueCards, freshCards, relearning, counts } from '../srs.js';
import { say, stopAudio } from '../speech.js';
import { Question, QuizTop, qListen, qRead, qBuild, qSpeakTranslate, qTone, qCloze, nearSentences } from '../quiz.js';
import { Icon, Header, Zh, ListenBtn, SpeakCheck, nav, useStore, Empty, useTimer, Dock, Finish, shifts, ToneLine, pinyinOn } from '../ui.js';
import { sessionSteps } from './today.js';

// Each way to practise is named by its own Chinese word, set large with its tone line: the app's signature, and a free lesson.
const MODES = [
  ['/cards', { hant: '字卡', pinyin: 'zì kǎ' }, 'Flashcards'],
  ['/translate', { hant: '句子', pinyin: 'jù zi' }, 'Sentences'],
  ['/speak', { hant: '說', pinyin: 'shuō' }, 'Speak'],
  ['/tones', { hant: '聽', pinyin: 'tīng' }, 'Tone ear'],
  ['/test', { hant: '考', pinyin: 'kǎo' }, 'Tests'],
];
export function Practice() {
  const st = useStore(); const c = counts(); const due = dueCards().length + relearning().length;
  const met = metSentences().length;
  const sub = {
    '/cards': due ? `${due} due now` : `${c.known + c.strong + c.learning} words in play`,
    '/translate': met ? 'Fill the gap and translate, both ways' : 'Fill the gap and translate',
    '/speak': 'Say it, see your tones, fix it', '/tones': 'Hear the difference between tones', '/test': 'Skill test, unit checks, level test',
  };
  return html`<div class="screen"><h1 class="large">Practice</h1>
    <div class="mode-grid">${MODES.slice(0, 2).map(([go, zh, title]) => html`<button class="mode mode-lg" onClick=${() => nav(go)}>
      <${Zh} item=${zh} size="card" pinyin="always" contour /><span class="mode-text"><b>${title}</b><small>${sub[go]}</small></span></button>`)}</div>
    <div class="group">${MODES.slice(2).map(([go, zh, title]) => html`<button class="mode mode-row" onClick=${() => nav(go)}>
      <span class="mode-zh"><${Zh} item=${zh} size="small" pinyin="always" /></span><span class="mode-text"><b>${title}</b><small>${sub[go]}</small></span><${Icon} name="chevron-right" size=${20} /></button>`)}</div>
    ${Object.keys(st.cards).length > 0
      ? html`<dl class="facts hub-facts"><div><dt>words met</dt><dd>${c.known + c.strong + c.learning}</dd></div><div><dt>in memory</dt><dd>${c.known + c.strong}</dd></div><div><dt>sentences met</dt><dd>${met}</dd></div></dl>
        <p class="footnote">Each word comes back just before you would forget it${st.settings.cardSentences === 'off' ? '' : ', often inside a sentence'}.</p>`
      : html`<p class="footnote">Start a unit in Learn and its words and sentences show up here.</p>`}</div>`;
}

// When a session was the last thing on today's plan, or carried him past his minutes, its ending says so:
// the day visibly ends, with a see-you-tomorrow instead of another task. Reads the plan; changes nothing.
function dayEnd(key, title, body) {
  const st = getState(), steps = sessionSteps(st);
  const done = steps.length > 0 && steps.every(s => s.done || s.key === key), met = Math.floor(today().sec / 60) >= st.profile.minutes;
  if (!done && !met) return { title, body };
  return { sign: { hant: '明天見', pinyin: 'míng tiān jiàn' }, signEn: 'see you tomorrow', title: `That’s today, ${st.profile.name || 'friend'}.`, body: `${title}. ${body}`, last: true };
}

// ---------------- flashcards
function fmtInterval(d) { return d < 1 ? '1 min' : d < 30 ? Math.round(d) + ' d' : d < 365 ? Math.round(d / 30) + ' mo' : (d / 365).toFixed(1) + ' y'; }

function buildDeck(unitId) {
  const st = getState(); const cards = st.cards;
  let rel = relearning(), due = dueCards(), fresh = freshCards();
  if (unitId) { const ids = new Set(unitWords(C.unitById[unitId] || { words: [] }).map(w => w.id)); rel = rel.filter(i => ids.has(i)); due = due.filter(i => ids.has(i)); fresh = fresh.filter(i => ids.has(i)); }
  else fresh = fresh.slice(0, Math.max(0, st.settings.newPerDay - (today().newWords || 0)));
  if (unitId && !rel.length && !due.length && !fresh.length) due = unitWords(C.unitById[unitId]).map(w => w.id).filter(i => cards[i]); // free practice of the unit
  return [...rel, ...due, ...fresh].filter(i => C.wordById[i] && allowed(C.wordById[i]));
}
// How a card is asked. Word modes: read, listen, speak. Sentence modes put the word to work in a lesson sentence:
// cloze (fill the gap), sread (read it, pick the meaning), sbuild (put it into Chinese).
const WORD_MODES = ['read', 'listen', 'speak'];
const CARD_MIX = {
  off: WORD_MODES,
  some: ['cloze', 'read', 'sbuild', 'listen', 'sread', 'speak'],
  more: ['cloze', 'sbuild', 'read', 'cloze', 'sread', 'listen', 'cloze', 'sbuild', 'speak'],
};
function pickMode(card, weak, mix) {
  if (!card.last) return 'intro';
  const order = (CARD_MIX[mix] || CARD_MIX.some).slice();
  if (weak.includes('listening')) order.push('listen');
  if (weak.includes('speaking')) order.push('speak');
  if (weak.includes('reading')) order.push('read');
  return order[(card.reps + card.lapses + Math.floor(card.added / 1000)) % order.length];
}
// The sentence question for a card, or null when the word has no sentence that fits.
// Each review moves on to the word's next sentence, so he meets it in different company.
function sentenceQuestion(w, card, mode) {
  const ss = sentencesFor(w), k = card.reps + card.lapses, out = getState().settings.translateOut;
  for (let j = 0; j < ss.length; j++) {
    const s = ss[(k + j) % ss.length];
    const q = mode === 'cloze' ? qCloze(s, w.id) : mode === 'sread' ? qRead(s, nearSentences(s)) : out === 'speak' || (out === 'both' && k % 2) ? qSpeakTranslate(s) : qBuild(s);
    if (q && (!q.options || q.options.length >= 2)) return q;
  }
  return null;
}
function cardTask(w, card, weak) {
  const mode = pickMode(card, weak, getState().settings.cardSentences);
  if (WORD_MODES.includes(mode) || mode === 'intro') return { mode };
  const q = sentenceQuestion(w, card, mode);
  return q ? { mode, q } : { mode: WORD_MODES[(card.reps + card.lapses) % WORD_MODES.length] };
}
function noteSentence(id, ok) {
  update(st => { const r = st.sentences[id] || (st.sentences[id] = { seen: 0, right: 0, last: 0 }); r.seen++; if (ok) r.right++; r.last = Date.now(); });
}
const CARD_SKILL = { listen: 'listening', speak: 'speaking', intro: 'vocabulary', read: 'reading', cloze: 'vocabulary', sread: 'reading', sbuild: 'grammar' };

export function Cards({ query }) {
  useTimer();
  useStore();
  const unitId = query.unit || null;
  const [deck, setDeck] = useState(() => buildDeck(unitId));
  const [i, setI] = useState(0), [shown, setShown] = useState(false), [spoke, setSpoke] = useState(null), [stats, setStats] = useState({ n: 0, right: 0 });
  const weak = useMemo(() => weakest(2), []);
  const id = deck[i]; const w = id && C.wordById[id]; const card = (id && getState().cards[id]) || newCard();
  const { mode, q } = useMemo(() => (w ? cardTask(w, card, weak) : { mode: 'read' }), [id, i]);
  useEffect(() => { setShown(mode === 'intro'); setSpoke(null); if (w && (mode === 'listen' || mode === 'intro')) say(person(w.hant), { id: w.id }); return stopAudio; }, [id, i]);
  if (!deck.length) return html`<div class="screen"><${Header} title="Flashcards" onBack=${() => nav('/practice')} /><${Empty} title="Nothing due right now" body="New words arrive when you start a unit, and reviews come back when your memory needs them." action="Go to Learn" onAction=${() => nav('/learn')} /></div>`;
  if (!w) {
    markStep('cards');
    const sentences = unitId ? unitSentences(C.unitById[unitId] || { sentences: [] }).length : metSentences().length;
    const next = nextDue();
    const end = dayEnd('cards', 'Cards done', 'They come back just before you would forget them. Nothing more to do here today.');
    return html`<${Finish} ...${end}
      facts=${[[stats.n, 'reviewed'], [stats.right, 'remembered'], next]}
      onPrimary=${() => nav(unitId ? '/unit/' + unitId : '/today')}
      more=${sentences > 0 && !end.last ? (unitId ? 'One more: use them in sentences' : 'One more: practise sentences') : null} onMore=${() => nav(unitId ? '/translate?unit=' + unitId : '/translate')} />`;
  }
  const answer = g => {
    const wasNew = !card.last;
    grade(id, g, CARD_SKILL[mode] || 'reading');
    if (wasNew) update(() => { const t = today(); t.newWords = (t.newWords || 0) + 1; });
    setStats({ n: stats.n + 1, right: stats.right + (g >= 2 ? 1 : 0) });
    if (g === 0) setDeck([...deck, id]); // see it again before the session ends
    setI(i + 1);
  };
  const example = w.example && C.sentById[w.example];
  const hint = g => fmtInterval(schedule(card, g).interval || 0);
  const reveal = () => { if (shown) return; setShown(true); if (mode !== 'listen') say(person(w.hant), { id: w.id }); };
  const top = html`<${QuizTop} onClose=${() => nav(unitId ? '/unit/' + unitId : '/practice')} value=${i / deck.length} count=${`${deck.length - i} left`} />`;
  // A sentence card marks itself: right counts as Good. A missed gap means the word slipped (Again);
  // a missed translation only slows the word down (Hard), since the slip may be elsewhere in the sentence.
  if (q) return html`<div class="quiz">${top}
    <${Question} key=${id + ':' + i} q=${q} quiet again=${mode === 'cloze' ? 'This word comes back before the session ends.' : null} onAnswer=${ok => { noteSentence(q.item.id, ok); answer(ok ? 2 : mode === 'cloze' ? 0 : 1); }} /></div>`;
  return html`<div class="quiz">${top}
    <div class=${'flash' + (shown ? ' is-shown' : '') + ' flash-' + mode} key=${id + ':' + i} onClick=${reveal}>
      <p class="label">${{ intro: 'New word', read: 'Read it. What does it mean?', listen: 'Listen. What is it?', speak: 'Say it in Chinese' }[mode]}</p>
      <div class="flash-face">
      ${mode === 'speak' && !shown ? html`<p class="prompt-en big">${en(w)}</p>`
        : mode === 'listen' && !shown ? html`<div class="listen-face"><button class="big-play" aria-label="Play" onClick=${e => { e.stopPropagation(); say(person(w.hant), { id: w.id }); }}><${Icon} name="speaker" size=${40} /></button>
            ${pinyinOn() && html`<${ToneLine} item=${w} w=${46} h=${34} stroke=${4} draw />`}</div>`
        : html`<${Zh} item=${w} size="hero" pinyin=${shown ? 'always' : undefined} contour voice=${spoke && spoke.tone} />`}
      </div>
      ${shown ? html`<div class="flash-back" onClick=${e => e.stopPropagation()}>
        <p class=${'meaning' + (en(w).length > 22 ? ' is-long' : '')}>${en(w)}</p>${w.note && html`<p class="muted">${person(w.note, 'en')}</p>`}
        ${w.hans && w.hans !== w.hant && html`<p class="muted small">You may know it as <span lang="zh-Hans">${w.hans}</span> in Simplified.</p>`}
        ${shifts(w).slice(0, 1).map(u => html`<p class="muted small">Said aloud, <span lang="zh-Hant">${u.h}</span> shifts to tone ${u.spoken} here, as the line under it shows.</p>`)}
        <div class="row center"><${ListenBtn} item=${w} label="Listen" /></div>
        ${example && html`<button class="example" onClick=${() => say(person(example.hant), { id: example.id })}><${Zh} item=${example} size="small" pinyin="always" /><span class="muted">${en(example)}</span></button>`}
      </div>` : html`<p class="flash-cue">${mode === 'speak' ? 'Say it, or tap to show' : 'Tap to show'}</p>`}
      ${(shown || mode === 'speak') && html`<div class="flash-say" onClick=${e => e.stopPropagation()}><${SpeakCheck} key=${id + ':' + i} item=${w} compact onResult=${r => { setSpoke(r); if (mode === 'speak') setShown(true); }} /></div>`}
    </div>
    <${Dock}>
      ${!shown ? html`<button class="btn btn-primary btn-wide btn-lg" onClick=${reveal}>Show answer</button>`
        : mode === 'intro' ? html`<button class="btn btn-primary btn-wide btn-lg" onClick=${() => answer(2)}>Got it</button>`
        : html`<p class="dock-q">${spoke && spoke.score != null ? (spoke.pass ? 'Pronunciation passed. Did you remember it?' : 'Worth saying once more. Did you remember it?') : 'How well did you remember it?'}</p>
          <div class="grades">
            <button class="grade g-again" onClick=${() => answer(0)}><b>Again</b><small>soon</small></button>
            <button class="grade g-hard" onClick=${() => answer(1)}><b>Hard</b><small>${hint(1)}</small></button>
            <button class="grade g-good" onClick=${() => answer(2)}><b>Got it</b><small>${hint(2)}</small></button>
            <button class="grade g-easy" onClick=${() => answer(3)}><b>Easy</b><small>${hint(3)}</small></button>
          </div>`}
    </${Dock}>
  </div>`;
}
// When the next reviews fall due, for the end of a session: a count for tomorrow, or the day they return.
function nextDue() {
  const cards = Object.values(getState().cards).filter(c => c.reps > 0);
  const end = new Date(); end.setHours(23, 59, 59, 999); const t0 = end.getTime(), day = 86400000;
  const tomorrow = cards.filter(c => c.due > t0 && c.due <= t0 + day).length;
  if (tomorrow) return [tomorrow, 'due tomorrow'];
  const later = cards.filter(c => c.due > t0).map(c => c.due).sort((a, b) => a - b)[0];
  if (!later) return ['0', 'due tomorrow'];
  const n = Math.ceil((later - t0) / day);
  return [n + ' d', 'until the next review'];
}

// ---------------- speak
function speakQueue(query) {
  const st = getState();
  if (query.unit && C.unitById[query.unit]) {
    const u = C.unitById[query.unit];
    if (query.dialogue) { const d = u.dialogues.find(x => x.id === query.dialogue); if (d) return d.lines.filter(l => /^you$/i.test(l.speaker)).map(l => C.sentById[l.sentence]).filter(Boolean); }
    return shuffle(unitSentences(u)).slice(0, Number(query.n) || 8);
  }
  const met = metSentences();
  const seen = s => (st.sentences[s.id] ? st.sentences[s.id].spoken || 0 : 0);
  return shuffle(met).sort((a, b) => seen(a) - seen(b)).slice(0, Number(query.n) || 6);
}
export function Speak({ query }) {
  useTimer();
  const [queue] = useState(() => speakQueue(query));
  const [i, setI] = useState(0), [res, setRes] = useState(null), [scores, setScores] = useState([]);
  const s = queue[i];
  useEffect(() => { setRes(null); if (s) say(plainHant(s), { id: s.id }); return stopAudio; }, [i]);
  if (!queue.length) return html`<div class="screen"><${Header} title="Speak" onBack=${() => nav('/practice')} /><${Empty} title="No sentences yet" body="Start a unit and its sentences appear here for speaking practice." action="Go to Learn" onAction=${() => nav('/learn')} /></div>`;
  if (!s) {
    markStep('speak');
    const got = scores.filter(x => x != null); const avg = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : null;
    const partner = getState().profile.partner;
    return html`<${Finish} ...${dayEnd('speak', 'Speaking done', avg == null ? 'You practised without scoring this time. Saying it aloud still counts.' : `Each sentence you say aloud makes the next one easier to reach for.${partner ? ` Try one on ${partner} tonight.` : ''}`)}
      facts=${avg == null ? [[queue.length, queue.length === 1 ? 'sentence' : 'sentences']] : [[queue.length, queue.length === 1 ? 'sentence' : 'sentences'], [got.length, 'scored'], [avg, 'average score']]}
      onPrimary=${() => nav(query.unit ? '/unit/' + query.unit : '/today')} />`;
  }
  const next = () => {
    update(st => { const r = st.sentences[s.id] || (st.sentences[s.id] = { seen: 0, right: 0, last: 0 }); r.spoken = (r.spoken || 0) + 1; r.last = Date.now(); });
    setScores([...scores, res ? res.score : null]); setI(i + 1);
  };
  return html`<div class="quiz">
    <${QuizTop} onClose=${() => nav(query.unit ? '/unit/' + query.unit : '/practice')} value=${i / queue.length} count=${`${i + 1}/${queue.length}`} />
    <div class="q q-speak"><p class="label">Listen, then say it</p>
      <p class="prompt-en">${en(s)}</p>
      <${SpeakCheck} key=${s.id} item=${s} onResult=${setRes} onNext=${next} /></div>
  </div>`;
}

// ---------------- sentences: fill the gap, and translate both ways, by eye and by ear
function sentenceQueue(query) {
  const st = getState(); const weak = weakest(2);
  const unit = query.unit && C.unitById[query.unit];
  const n = Number(query.n) || 8;
  // least practised first, and a sentence he got wrong comes back sooner
  const need = s => { const r = st.sentences[s.id]; return r ? (r.seen || 0) - 2 * ((r.seen || 0) - (r.right || 0)) : 0; };
  const rank = list => shuffle(list).sort((a, b) => need(a) - need(b));
  let picks;
  if (unit) picks = rank(unitSentences(unit)).slice(0, n);
  else {
    // half from the units he is working on now, half from everything he has met
    const started = C.units.filter(u => st.units[u.id] && st.units[u.id].started);
    const now = rank(started.slice(-2).flatMap(unitSentences)).slice(0, Math.ceil(n / 2));
    const rest = rank(started.flatMap(unitSentences).filter(s => !now.includes(s))).slice(0, n - now.length);
    picks = shuffle([...now, ...rest]);
  }
  const out = st.settings.translateOut; // tiles | speak | both
  const zh = k => (out === 'tiles' ? 'build' : out === 'speak' ? 'say' : k % 2 ? 'say' : 'build');
  const modes = ['gap', 'read', zh(0), 'gap', 'hear', zh(1), 'gap', 'read'];
  if (weak.includes('listening')) modes.splice(2, 0, 'hear');
  if (weak.includes('reading')) modes.splice(4, 0, 'read');
  if (query.mode) modes.splice(0, modes.length, query.mode);
  return picks.map((s, i) => {
    const m = modes[i % modes.length];
    return (m === 'gap' && qCloze(s)) || (m === 'read' || m === 'gap' ? qRead(s, nearSentences(s)) : m === 'hear' ? qListen(s, nearSentences(s)) : m === 'say' ? qSpeakTranslate(s) : qBuild(s));
  });
}
export function Translate({ query }) {
  useTimer();
  const [qs] = useState(() => sentenceQueue(query));
  const [i, setI] = useState(0), [right, setRight] = useState(0);
  if (!qs.length) return html`<div class="screen"><${Header} title="Sentences" onBack=${() => nav('/practice')} /><${Empty} title="No sentences yet" body="Start a unit and its sentences appear here." action="Go to Learn" onAction=${() => nav('/learn')} /></div>`;
  const q = qs[i];
  if (!q) {
    markStep('translate');
    return html`<${Finish} ...${dayEnd('translate', 'Sentences done', right === qs.length ? 'A clean round. The ones you know well will come up less often.' : 'The ones you missed come back sooner next time.')}
      facts=${[[qs.length, qs.length === 1 ? 'sentence' : 'sentences'], [right, 'correct']]}
      onPrimary=${() => nav(query.unit ? '/unit/' + query.unit : '/today')} />`;
  }
  const answer = ok => {
    update(st => { const r = st.sentences[q.item.id] || (st.sentences[q.item.id] = { seen: 0, right: 0, last: 0 }); r.seen++; if (ok) r.right++; r.last = Date.now(); const t = today(); t.reviews++; if (ok) t.right++; });
    if (ok) setRight(right + 1); setI(i + 1);
  };
  return html`<div class="quiz">
    <${QuizTop} onClose=${() => nav(query.unit ? '/unit/' + query.unit : '/practice')} value=${i / qs.length} count=${`${i + 1}/${qs.length}`} />
    <${Question} key=${i} q=${q} onAnswer=${answer} /></div>`;
}

// ---------------- tone ear training
export function Tones() {
  useTimer();
  const [qs] = useState(() => {
    const words = metWords().length >= 6 ? metWords() : Object.values(C.wordById);
    return shuffle(words.filter(w => Array.from(w.hant).length <= 2 && !w.hant.includes('{'))).map(qTone).filter(Boolean).slice(0, 10);
  });
  const [i, setI] = useState(0), [right, setRight] = useState(0);
  if (!qs.length) return html`<div class="screen"><${Header} title="Tone ear" onBack=${() => nav('/practice')} /><${Empty} title="No words yet" body="Start a unit first." action="Go to Learn" onAction=${() => nav('/learn')} /></div>`;
  const q = qs[i];
  if (!q) {
    markStep('tones');
    return html`<${Finish} ...${dayEnd('tones', 'Tone ear done', 'Tone 2 against tone 3 is the hardest pair for everyone, including native speakers. It sharpens fast with short daily rounds.')}
      facts=${[[qs.length, 'rounds'], [right, 'heard right']]} onPrimary=${() => nav('/today')} />`;
  }
  return html`<div class="quiz">
    <${QuizTop} onClose=${() => nav('/practice')} value=${i / qs.length} count=${`${i + 1}/${qs.length}`} toggle=${false} />
    <${Question} key=${i} q=${q} onAnswer=${ok => { if (ok) setRight(right + 1); setI(i + 1); }} /></div>`;
}
