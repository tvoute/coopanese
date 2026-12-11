import { html, useState } from '../vendor/preact-htm.js';
import { getState, update, dayKey, markStep } from '../store.js';
import { C, levelUnits, unitWords, unitSentences, person, en, allowed } from '../content.js';
import { unitProgress } from '../plan.js';
import { addWords, cardStatus } from '../srs.js';
import { say } from '../speech.js';
import { playLines, buildQuiz, QuizRunner, tally } from '../quiz.js';
import { Icon, Header, Progress, Zh, nav, useStore, Empty, useTimer, Finish } from '../ui.js';
import { nextUnit } from '../plan.js';

export function Learn() {
  const st = useStore();
  if (!C.units.length) return html`<div class="screen"><h1 class="large">Learn</h1><${Empty} title="Lessons are on their way" body=${C.error || 'No units are loaded yet.'} /></div>`;
  const boost = st.profile.boost || []; const now = nextUnit();
  const nowS = now ? st.units[now.id] || {} : {};
  // the family, by the words he will use to their faces: the people the course is for
  const have = st.profile.relatives || [];
  const kin = C.kinship.filter(k => have.includes(k.key) && k.address && k.address.hant && !k.address.hant.includes('{')).slice(0, 4);
  return html`<div class="screen learn"><h1 class="large">Learn</h1>
    <div class="group">
      ${now && html`<button class="row-link resume" onClick=${() => nav('/unit/' + now.id)}>
        <span class="step-text"><span class="kicker">${nowS.started ? 'Carry on' : 'Start here'} · Unit ${now.order || ''}</span><b>${person(now.title, 'en')}</b>
          ${nowS.started ? html`<span class="unit-prog"><${Progress} value=${unitProgress(now)} /><span>${Math.round(unitProgress(now) * 100)}% in memory</span></span>` : html`<small>${person(now.goal, 'en')}</small>`}</span>
        <span class="go" aria-hidden="true"><${Icon} name="arrow" size=${20} /></span></button>`}
      ${C.kinship.length > 0 && html`<button class="row-link kin-row" onClick=${() => nav('/family')}>
        <span class="step-text"><b>What to call everyone</b><small>The right word for each person in her family</small>
          ${kin.length > 0 && html`<span class="kin-line">${kin.map(k => html`<${Zh} item=${k.address} size="small" pinyin="always" />`)}</span>`}</span>
        <${Icon} name="chevron-right" size=${20} /></button>`}
    </div>
    ${C.levels.map(l => {
      const us = levelUnits(l.id); if (!us.length) return null;
      const done = us.filter(u => (st.units[u.id] || {}).done).length;
      return html`<section class="level"><div class="section-head"><h2>${l.tocfl}</h2><span>${done} of ${us.length} · ${l.cefr} · ${l.hsk}</span></div>
        ${l.summary && html`<p class="level-sum">${person(l.summary, 'en')}</p>`}
        <div class="route">${us.map(u => {
          const s = st.units[u.id] || {}; const pr = unitProgress(u); const isNow = now && now.id === u.id;
          return html`<button class=${'unit-row' + (s.done ? ' is-done' : s.started ? ' is-started' : '') + (isNow ? ' is-now' : '')} onClick=${() => nav('/unit/' + u.id)}>
            <span class=${'unit-num' + (s.done ? ' is-done' : '')}>${s.done ? html`<${Icon} name="check" size=${16} weight=${2.4} />` : u.order || ''}</span>
            <span class="step-text"><b>${person(u.title, 'en')}</b><small>${person(u.goal, 'en')}</small>
              ${s.testedOut ? html`<span class="tag">Tested out</span>` : boost.includes(u.id) && !s.done ? html`<span class="tag">Recommended by your test</span>` : s.started && !s.done ? html`<span class="unit-prog"><${Progress} value=${pr} /><span>${isNow ? 'Next up' : 'In progress'}</span></span>` : isNow ? html`<span class="tag tag-now">Next up</span>` : null}</span>
            <${Icon} name="chevron-right" size=${20} /></button>`;
        })}</div></section>`;
    })}</div>`;
}

const STAGE = { unseen: [0, 'Not met yet'], new: [0, 'New'], learning: [1, 'Learning'], strong: [2, 'Strong'], known: [3, 'Known'] };
function Stage({ id }) {
  const [n, label] = STAGE[cardStatus(id)] || STAGE.unseen;
  return html`<span class=${'stage stage-' + n} role="img" aria-label=${label} title=${label}><i></i><i></i><i></i></span>`;
}

export function Unit({ id }) {
  const st = useStore(); const u = C.unitById[id];
  const [tab, setTab] = useState('words');
  if (!u) return html`<div class="screen"><${Header} title="Unit" /><${Empty} title="This unit is not available" body="" /></div>`;
  const words = unitWords(u), sents = unitSentences(u), s = st.units[u.id] || {};
  const L = C.levels.find(l => l.id === u.level);
  const start = () => {
    addWords(words.map(w => w.id));
    update(x => { x.units[u.id] = { ...(x.units[u.id] || {}), started: true }; });
    markStep('unit:' + u.id);
    nav('/cards?unit=' + u.id);
  };
  const tabs = [['words', 'Words'], ['sentences', 'Sentences'], ...(u.dialogues.length ? [['talk', 'Dialogue']] : []), ...(u.grammar.length || u.pronunciation.length || u.culture.length ? [['notes', 'Notes']] : [])];
  return html`<div class="screen unit">
    <${Header} title=${person(u.title, 'en')} sub=${person(u.goal, 'en')} kicker=${`Unit ${u.order || ''}${L ? ' · ' + L.tocfl : ''} · ${words.length} words, ${sents.length} sentences`} onBack=${() => nav('/learn')} />
    <button class="btn btn-primary btn-wide btn-lg" onClick=${start}>${s.started ? 'Practise words' : 'Start this unit'}</button>
    ${s.started && html`<div class="trio">
      <button class="action" onClick=${() => nav('/translate?unit=' + u.id)}><${Icon} name="swap" size=${22} /><span>Sentences</span></button>
      <button class="action" onClick=${() => nav('/speak?unit=' + u.id)}><${Icon} name="mic" size=${22} /><span>Speak</span></button>
      <button class=${'action' + (s.done ? ' is-done' : '')} aria-label=${s.done ? 'Unit check passed. Take it again' : 'Take the unit check'} onClick=${() => nav('/check/' + u.id)}><${Icon} name=${s.done ? 'check' : 'checklist'} size=${22} /><span>${s.done ? 'Check passed' : 'Unit check'}</span></button></div>`}
    ${u.mission && html`<section class="aside mission"><p class="kicker">Mission</p><p class="mission-text">${person(u.mission, 'en')}</p></section>`}
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => html`<button role="tab" aria-selected=${tab === k} class=${tab === k ? 'is-on' : ''} onClick=${() => setTab(k)}>${l}</button>`)}</div>
    ${tab === 'words' && html`<div class="list words">${words.map(w => html`<button class="word-row" onClick=${() => say(person(w.hant), { id: w.id })}>
      <${Zh} item=${w} size="small" pinyin="always" tones /><span class="word-en">${en(w)}${w.note ? html`<small>${person(w.note, 'en')}</small>` : ''}</span>
      <${Stage} id=${w.id} /></button>`)}</div>
      <p class="footnote">Tap a word to hear it. The bars show memory: one is learning, two is strong, three is known for three weeks or more.</p>`}
    ${tab === 'sentences' && html`<div class="list">${sents.map(x => html`<button class="sent-row" onClick=${() => say(person(x.hant), { id: x.id })}>
      <${Zh} item=${x} size="small" pinyin="always" /><span class="muted">${en(x)}</span></button>`)}</div><p class="footnote">Tap a sentence to hear it.</p>`}
    ${tab === 'talk' && u.dialogues.filter(allowed).map(d => html`<section class="talk"><div class="talk-head"><div><h3>${person(d.title, 'en')}</h3><p class="muted">${person(d.setting, 'en')}</p></div>
      <button class="round" aria-label="Play dialogue" onClick=${() => playLines(d.lines.map(l => C.sentById[l.sentence]).filter(Boolean))}><${Icon} name="play" size=${22} /></button></div>
      ${d.lines.map(l => { const x = C.sentById[l.sentence]; if (!x) return null; const me = /^you$/i.test(l.speaker);
        return html`<button class=${'line' + (me ? ' line-me' : '')} onClick=${() => say(person(x.hant), { id: x.id })}><span class="speaker">${me ? (st.profile.name || 'You') : /^partner$/i.test(l.speaker) ? (st.profile.partner || 'Partner') : l.speaker}</span><${Zh} item=${x} size="small" pinyin="always" /><span class="muted">${en(x)}</span></button>`; })}
      <button class="btn btn-soft btn-wide" onClick=${() => nav('/speak?unit=' + u.id + '&dialogue=' + d.id)}><${Icon} name="mic" size=${20} /> Practise my lines</button></section>`)}
    ${tab === 'notes' && html`
      ${u.pronunciation.map(n => html`<section class="notecard"><p class="kicker">Pronunciation</p><h3>${person(n.title, 'en')}</h3><p>${person(n.body, 'en')}</p>
        <div class="chips wrap">${(n.examples || []).map(i => C.wordById[i]).filter(Boolean).map(w => html`<button class="chip" lang="zh-Hant" onClick=${() => say(w.hant, { id: w.id })}>${w.hant}</button>`)}</div></section>`)}
      ${u.grammar.map(g => html`<section class="notecard"><p class="kicker">Grammar</p><h3>${person(g.title, 'en')}</h3>${g.pattern && html`<p class="pattern" lang="zh-Hant">${g.pattern}</p>`}<p>${person(g.explanation, 'en')}</p>
        ${(g.examples || []).map(i => C.sentById[i]).filter(Boolean).map(x => html`<button class="eg" onClick=${() => say(person(x.hant), { id: x.id })}><${Zh} item=${x} size="small" pinyin="always" /><span class="muted">${en(x)}</span></button>`)}</section>`)}
      ${u.culture.map(c => html`<section class="notecard"><p class="kicker">Culture</p><h3>${person(c.title, 'en')}</h3><p>${person(c.body, 'en')}</p></section>`)}`}
  </div>`;
}

export function UnitCheck({ id }) {
  useTimer();
  const u = C.unitById[id];
  const [qs] = useState(() => (u ? buildQuiz([u], 8, ['listen', 'read', 'vocab', 'gap', 'tone', 'listen', 'read', 'dialogue']) : []));
  const [out, setOut] = useState(null);
  if (!u || !qs.length) return html`<div class="screen"><${Header} title="Unit check" /><${Empty} title="Nothing to check yet" body="This unit has no sentences loaded." /></div>`;
  const finish = results => {
    const t = tally(results); const pass = t.pct >= 70;
    update(s => { s.tests.push({ date: dayKey(), kind: 'unit', unit: id, score: t.pct }); if (pass) s.units[id] = { ...(s.units[id] || {}), started: true, done: (s.units[id] && s.units[id].done) || dayKey() }; });
    setOut({ ...t, pass });
  };
  if (out) return html`<${Finish} numeral=${out.pct} title=${out.pass ? 'Unit complete' : out.pct >= 50 ? 'Nearly there' : 'Not yet'}
    body=${`${out.right} of ${out.total} correct. ${out.pass ? 'The words stay in your reviews so they stick.' : 'You need 70 to pass. A round of flashcards and speaking will get you there.'}`}
    primary=${out.pass ? 'Next unit' : 'Back to the unit'} onPrimary=${() => nav(out.pass ? '/learn' : '/unit/' + id)} />`;
  return html`<${QuizRunner} questions=${qs} title=${person(u.title, 'en')} onFinish=${finish} onQuit=${() => nav('/unit/' + id)} />`;
}

export function Family() {
  const st = useStore(); const have = st.profile.relatives || [];
  const rows = C.kinship.filter(k => k.key === 'partner' || have.includes(k.key));
  const term = (label, t) => t && t.hant && html`<button class="term" onClick=${() => say(person(t.hant), {})}><span class="term-when">${label}</span><${Zh} item=${t} size="small" pinyin="always" tones /><span class="muted">${person(t.en, 'en')}</span></button>`;
  return html`<div class="screen family"><${Header} title="What to call everyone" sub="The right word for each person in her family. Tap any line to hear it." onBack=${() => nav('/learn')} />
    ${rows.length <= 1 && html`<p class="note">Pick the relatives you will meet in Settings and they appear here.</p>`}
    ${rows.map(k => html`<section class="kin"><h2>${k.label_en}</h2>
      <div class="group">${k.by_name ? html`<p class="term term-plain">Just use their first name.</p>` : term('Say to them', k.address)}
      ${term('After the wedding', k.address_after_marriage)}${term('Talking about them', k.refer)}${term('About them, after the wedding', k.refer_after_marriage)}
      ${(k.variants || []).map(v => term(v.when_en, v))}</div>
      ${k.note_en && html`<p class="footnote">${person(k.note_en, 'en')}</p>`}</section>`)}
    <button class="btn btn-soft btn-wide" onClick=${() => nav('/settings')}>Change who is in the family</button></div>`;
}
