import { html, useState } from '../vendor/preact-htm.js';
import { getState, update, dayKey, markStep } from '../store.js';
import { C, levelUnits, unitWords, unitSentences, person, en, allowed } from '../content.js';
import { unitProgress, unitDone } from '../plan.js';
import { addWords, cardStatus } from '../srs.js';
import { say } from '../speech.js';
import { playLines, buildQuiz, QuizRunner, tally } from '../quiz.js';
import { Icon, Header, Progress, Zh, nav, useStore, Empty, useTimer } from '../ui.js';

export function Learn() {
  const st = useStore();
  if (!C.units.length) return html`<div class="screen"><h1>Learn</h1><${Empty} title="Lessons are on their way" body=${C.error || 'No units are loaded yet.'} /></div>`;
  const boost = st.profile.boost || [];
  return html`<div class="screen"><h1>Learn</h1>
    ${C.kinship.length > 0 && html`<button class="step" onClick=${() => nav('/family')}><span class="step-icon"><${Icon} name="person" /></span>
      <span class="step-text"><b>What to call everyone</b><small>The right word for each person in her family</small></span><${Icon} name="chevron-right" /></button>`}
    ${C.levels.map(l => {
      const us = levelUnits(l.id); if (!us.length) return null;
      return html`<section><div class="level-head"><h2>${l.tocfl}</h2><span class="muted">${l.cefr} · ${l.hsk}</span></div>
        ${l.summary && html`<p class="muted">${person(l.summary, 'en')}</p>`}
        <div class="stack">${us.map(u => {
          const s = st.units[u.id] || {}; const pr = unitProgress(u);
          return html`<button class="unit-row" onClick=${() => nav('/unit/' + u.id)}>
            <span class=${'unit-num' + (s.done ? ' is-done' : '')}>${s.done ? html`<${Icon} name="check" size=${20} />` : u.order || ''}</span>
            <span class="step-text"><b>${person(u.title, 'en')}</b><small>${person(u.goal, 'en')}</small>
              ${s.testedOut ? html`<span class="pill">Tested out</span>` : boost.includes(u.id) && !s.done ? html`<span class="pill pill-tight">Recommended by your test</span>` : s.started && !s.done ? html`<${Progress} value=${pr} />` : null}</span>
            <${Icon} name="chevron-right" /></button>`;
        })}</div></section>`;
    })}</div>`;
}

export function Unit({ id }) {
  const st = useStore(); const u = C.unitById[id];
  const [tab, setTab] = useState('words');
  if (!u) return html`<div class="screen"><${Header} title="Unit" /><${Empty} title="This unit is not available" body="" /></div>`;
  const words = unitWords(u), sents = unitSentences(u), s = st.units[u.id] || {};
  const start = () => {
    addWords(words.map(w => w.id));
    update(x => { x.units[u.id] = { ...(x.units[u.id] || {}), started: true }; });
    markStep('unit:' + u.id);
    nav('/cards?unit=' + u.id);
  };
  const tabs = [['words', 'Words'], ['sentences', 'Sentences'], ...(u.dialogues.length ? [['talk', 'Dialogue']] : []), ...(u.grammar.length || u.pronunciation.length || u.culture.length ? [['notes', 'Notes']] : [])];
  return html`<div class="screen">
    <${Header} title=${person(u.title, 'en')} sub=${person(u.goal, 'en')} onBack=${() => nav('/learn')} />
    <div class="row gap wrap">
      <button class="btn btn-primary grow" onClick=${start}>${s.started ? 'Practise words' : 'Start this unit'}</button>
      ${s.started && html`<button class="btn btn-soft" onClick=${() => nav('/speak?unit=' + u.id)}><${Icon} name="mic" /> Speak</button>
        <button class="btn btn-soft" onClick=${() => nav('/translate?unit=' + u.id)}><${Icon} name="swap" /> Translate</button>`}
    </div>
    ${s.started && html`<button class=${'btn btn-wide ' + (s.done ? 'btn-soft' : 'btn-outline')} onClick=${() => nav('/check/' + u.id)}><${Icon} name="checklist" /> ${s.done ? 'Unit check passed. Take it again' : 'Take the unit check'}</button>`}
    ${u.mission && html`<section class="card mission"><p class="label">Mission</p><p>${person(u.mission, 'en')}</p></section>`}
    <div class="tabs">${tabs.map(([k, l]) => html`<button class=${tab === k ? 'is-on' : ''} onClick=${() => setTab(k)}>${l}</button>`)}</div>
    ${tab === 'words' && html`<div class="list">${words.map(w => html`<button class="word-row" onClick=${() => say(person(w.hant), { id: w.id })}>
      <${Zh} item=${w} size="small" pinyin="always" tones /><span class="word-en">${en(w)}${w.note ? html`<small>${person(w.note, 'en')}</small>` : ''}</span>
      <span class=${'dot dot-' + cardStatus(w.id)} title=${cardStatus(w.id)}></span></button>`)}</div>`}
    ${tab === 'sentences' && html`<div class="list">${sents.map(x => html`<button class="sent-row" onClick=${() => say(person(x.hant), { id: x.id })}>
      <${Zh} item=${x} size="small" pinyin="always" /><span class="muted">${en(x)}</span></button>`)}</div>`}
    ${tab === 'talk' && u.dialogues.filter(allowed).map(d => html`<section class="card"><div class="row between"><div><p class="headline">${person(d.title, 'en')}</p><p class="muted">${person(d.setting, 'en')}</p></div>
      <button class="btn btn-soft btn-square" aria-label="Play dialogue" onClick=${() => playLines(d.lines.map(l => C.sentById[l.sentence]).filter(Boolean))}><${Icon} name="play" /></button></div>
      ${d.lines.map(l => { const x = C.sentById[l.sentence]; if (!x) return null; const me = /^you$/i.test(l.speaker);
        return html`<div class=${'line' + (me ? ' line-me' : '')} onClick=${() => say(person(x.hant), { id: x.id })}><span class="label">${me ? (st.profile.name || 'You') : /^partner$/i.test(l.speaker) ? (st.profile.partner || 'Partner') : l.speaker}</span><${Zh} item=${x} size="small" pinyin="always" /><span class="muted">${en(x)}</span></div>`; })}
      <button class="btn btn-soft btn-wide" onClick=${() => nav('/speak?unit=' + u.id + '&dialogue=' + d.id)}><${Icon} name="mic" /> Practise my lines</button></section>`)}
    ${tab === 'notes' && html`
      ${u.pronunciation.map(n => html`<section class="card"><p class="label">Pronunciation</p><p class="headline">${person(n.title, 'en')}</p><p>${person(n.body, 'en')}</p>
        <div class="chips wrap">${(n.examples || []).map(i => C.wordById[i]).filter(Boolean).map(w => html`<button class="chip" lang="zh-Hant" onClick=${() => say(w.hant, { id: w.id })}>${w.hant}</button>`)}</div></section>`)}
      ${u.grammar.map(g => html`<section class="card"><p class="label">Grammar</p><p class="headline">${person(g.title, 'en')}</p>${g.pattern && html`<p class="pattern" lang="zh-Hant">${g.pattern}</p>`}<p>${person(g.explanation, 'en')}</p>
        ${(g.examples || []).map(i => C.sentById[i]).filter(Boolean).map(x => html`<div class="line" onClick=${() => say(person(x.hant), { id: x.id })}><${Zh} item=${x} size="small" pinyin="always" /><span class="muted">${en(x)}</span></div>`)}</section>`)}
      ${u.culture.map(c => html`<section class="card"><p class="label">Culture</p><p class="headline">${person(c.title, 'en')}</p><p>${person(c.body, 'en')}</p></section>`)}`}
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
  if (out) return html`<div class="screen pad center-col"><div class=${'seal ' + (out.pass ? 'seal-ok' : 'seal-no') + ' seal-lg'}><b>${out.pct}</b></div>
    <h1>${out.pass ? 'Unit complete' : 'Nearly there'}</h1><p class="muted">${out.right} of ${out.total} correct. ${out.pass ? 'The words stay in your reviews so they stick.' : 'You need 70 to pass. A round of flashcards and speaking will get you there.'}</p>
    <button class="btn btn-primary btn-wide" onClick=${() => nav(out.pass ? '/learn' : '/unit/' + id)}>${out.pass ? 'Next unit' : 'Back to the unit'}</button></div>`;
  return html`<${QuizRunner} questions=${qs} title=${person(u.title, 'en')} onFinish=${finish} onQuit=${() => nav('/unit/' + id)} />`;
}

export function Family() {
  const st = useStore(); const have = st.profile.relatives || [];
  const rows = C.kinship.filter(k => k.key === 'partner' || have.includes(k.key));
  const term = (label, t) => t && t.hant && html`<div class="line" onClick=${() => say(person(t.hant), {})}><span class="label">${label}</span><${Zh} item=${t} size="small" pinyin="always" tones /><span class="muted">${person(t.en, 'en')}</span></div>`;
  return html`<div class="screen"><${Header} title="What to call everyone" sub="Tap any line to hear it" onBack=${() => nav('/learn')} />
    ${rows.length <= 1 && html`<p class="note">Pick the relatives you will meet in Settings and they appear here.</p>`}
    ${rows.map(k => html`<section class="card"><p class="headline">${k.label_en}</p>
      ${k.by_name ? html`<p class="muted">Just use their first name.</p>` : term('Say to them', k.address)}
      ${term('After the wedding', k.address_after_marriage)}${term('Talking about them', k.refer)}${term('About them, after the wedding', k.refer_after_marriage)}
      ${(k.variants || []).map(v => term(v.when_en, v))}
      ${k.note_en && html`<p class="muted small">${k.note_en}</p>`}</section>`)}
    <button class="btn btn-soft btn-wide" onClick=${() => nav('/settings')}>Change who is in the family</button></div>`;
}
