// The starting skill test. Uses content/placement.json from the lessons thread when present,
// otherwise builds a simpler test from the lessons themselves.
import { html, useState, useRef, useMemo } from '../vendor/preact-htm.js';
import { getState, update, LEVELS, dayKey } from '../store.js';
import { C, levelUnits, levelIndex, unitWords } from '../content.js';
import { SKILL_LABEL } from '../plan.js';
import { Question, buildQuiz, skillOf } from '../quiz.js';
import { Icon, nav, Progress, useTimer } from '../ui.js';

function normalise(it) {
  // placement.json item -> Question shape
  const item = { id: it.audio_id || null, hant: it.hant, pinyin: it.pinyin || '', en: it.en || '' };
  const base = { skill: it.skill, level: it.level, units: it.units || [], id: it.id };
  switch (it.type) {
    case 'tone_choose': case 'listen_choose_meaning': case 'read_choose_meaning': return { ...base, type: it.type, item, options: it.options, answer: it.answer };
    case 'vocab_choose': return { ...base, type: it.type, en: it.en, options: it.options, answer: it.answer };
    case 'grammar_fill': return { ...base, type: it.type, hant: it.hant, en: it.en, options: it.options, answer: it.answer, item: it.hant_full ? { hant: it.hant_full, pinyin: it.pinyin, en: it.en } : null };
    case 'speak_translate': return { ...base, type: it.type, en: it.en, hant: it.hant, hant_alt: it.hant_alt || [], pinyin: it.pinyin, item: { hant: it.hant, pinyin: it.pinyin, en: it.en } };
    default: return null;
  }
}

function buildLevels() {
  const pl = C.placement;
  if (pl && pl.items && pl.items.length) {
    const rules = { items_per_level: 10, pass: 0.8, stop_below: 0.5, ...(pl.rules || {}) };
    const levels = LEVELS.map(l => ({ id: l.id, items: pl.items.filter(i => i.level === l.id).map(normalise).filter(Boolean) })).filter(l => l.items.length);
    return { rules, levels };
  }
  const levels = LEVELS.map(l => {
    const us = levelUnits(l.id);
    const items = us.length ? buildQuiz(us, 10, ['tone', 'listen', 'vocab', 'read', 'gap']).map(q => ({ ...q, level: l.id, units: [] })) : [];
    return { id: l.id, items };
  }).filter(l => l.items.length >= 4);
  return { rules: { pass: 0.8, stop_below: 0.5 }, levels };
}

export function applyPlacement(startLevel, skills, boost) {
  update(s => {
    s.profile.startLevel = startLevel; s.profile.skillProfile = skills; s.profile.boost = boost;
    s.tests.push({ date: dayKey(), kind: 'placement', level: startLevel, skills });
    const start = levelIndex(startLevel); let n = 0;
    for (const u of C.units) {
      if (levelIndex(u.level) >= start || boost.includes(u.id)) continue;
      s.units[u.id] = { started: true, done: dayKey(), testedOut: true };
      // words from tested-out units come back as spaced reviews over the next two weeks, to confirm them
      for (const w of unitWords(u)) {
        if (s.cards[w.id]) continue;
        const due = new Date(); due.setDate(due.getDate() + 1 + (n++ % 14)); due.setHours(4, 0, 0, 0);
        s.cards[w.id] = { reps: 2, interval: 8, ease: 2.5, due: due.getTime(), lapses: 0, last: Date.now(), added: Date.now() };
      }
    }
  });
}

export function Placement() {
  useTimer();
  const plan = useMemo(buildLevels, []);
  const [li, setLi] = useState(0), [qi, setQi] = useState(0), [phase, setPhase] = useState('intro'), [out, setOut] = useState(null);
  const res = useRef([]);
  if (!plan.levels.length) return html`<div class="screen pad"><p class="note">The skill test needs lessons, and none are loaded yet.</p><button class="btn btn-primary" onClick=${() => nav('/today')}>Continue</button></div>`;
  const level = plan.levels[li], q = level && level.items[qi];
  const total = plan.levels.reduce((n, l) => n + l.items.length, 0);

  const finish = startLevel => {
    const by = {};
    for (const r of res.current) { const b = by[r.skill] || (by[r.skill] = [0, 0]); b[1]++; if (r.right) b[0]++; }
    const skills = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, Math.round(100 * v[0] / v[1]) / 100]));
    const start = levelIndex(startLevel);
    const boost = [...new Set(res.current.filter(r => !r.right).flatMap(r => r.units || []))].filter(id => C.unitById[id] && levelIndex(C.unitById[id].level) < start);
    applyPlacement(startLevel, skills, boost);
    setOut({ startLevel, skills, boost, answered: res.current.length }); setPhase('done');
  };
  const answer = right => {
    res.current.push({ skill: skillOf(q), right, level: level.id, units: q.units });
    const mine = res.current.filter(r => r.level === level.id);
    const acc = mine.filter(r => r.right).length / mine.length;
    const last = qi + 1 >= level.items.length;
    if (!last && mine.length >= 5 && acc < plan.rules.stop_below) return finish(level.id);
    if (!last) return setQi(qi + 1);
    if (acc < plan.rules.pass) return finish(level.id);
    if (li + 1 < plan.levels.length) { setLi(li + 1); setQi(0); return; }
    const nextId = LEVELS[Math.min(LEVELS.length - 1, levelIndex(level.id) + 1)].id;
    finish(levelUnits(nextId).length ? nextId : level.id);
  };

  if (phase === 'intro') return html`<div class="screen pad center-col">
    <div class="seal-big" lang="zh-Hant">測</div><h1>Skill test</h1>
    <p class="muted">About ${Math.min(10, Math.max(3, Math.round(total / 6)))} minutes at most. Some questions play audio and a few ask you to speak, so find a quiet spot. Guessing is fine, and “I don't know” is a useful answer.</p>
    <button class="btn btn-primary btn-wide" onClick=${() => setPhase('run')}>Begin</button>
    <button class="btn btn-ghost btn-wide" onClick=${() => nav('/today')}>Not now</button></div>`;

  if (phase === 'done') {
    const L = LEVELS.find(l => l.id === out.startLevel);
    const rows = Object.entries(out.skills).sort((a, b) => b[1] - a[1]);
    const weak = rows.filter(r => r[1] < 0.75).map(r => SKILL_LABEL[r[0]] || r[0]);
    return html`<div class="screen pad">
      <p class="label">Your starting point</p><h1>${L.tocfl}</h1><p class="muted">${L.cefr} · about ${L.hsk}</p>
      <div class="card">${rows.map(([k, v]) => html`<div class="skill-row"><span>${SKILL_LABEL[k] || k}</span><${Progress} value=${v} tone=${v >= 0.75 ? 'success' : 'secondary'} /><b>${Math.round(v * 100)}</b></div>`)}</div>
      <p class="note">${weak.length ? `Lessons will lean on ${(weak.length > 2 ? weak.slice(0, -1).join(', ') + ' and ' + weak.slice(-1) : weak.join(' and ')).toLowerCase()}: you will see more of those drills each day.` : 'Nicely balanced. Lessons will keep all the skills moving together.'}
        ${out.boost.length ? ` ${out.boost.length} earlier ${out.boost.length === 1 ? 'unit is' : 'units are'} kept on your list to patch the gaps the test found.` : ''}
        ${levelIndex(out.startLevel) > 0 ? ' Words from the levels you skipped will come back as quick reviews to confirm them.' : ''}</p>
      <button class="btn btn-primary btn-wide" onClick=${() => nav('/today')}>See my plan</button></div>`;
  }
  const doneCount = res.current.length;
  return html`<div class="quiz">
    <div class="quiz-top"><button class="icon-btn" aria-label="Close" onClick=${() => nav('/today')}><${Icon} name="close" /></button>
      <div class="bar"><i class="fill accent" style=${{ width: (100 * doneCount / total) + '%' }}></i></div><span class="muted">${LEVELS.find(l => l.id === level.id).tocfl}</span></div>
    <${Question} key=${li + '-' + qi} q=${q} onAnswer=${answer} quiet exam />
    ${!['speak_translate', 'speak_read', 'build'].includes(q.type) && html`<button class="btn btn-ghost btn-wide" onClick=${() => answer(false)}>I don't know</button>`}
  </div>`;
}
