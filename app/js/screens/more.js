import { html, useState, useRef } from '../vendor/preact-htm.js';
import { getState, update, dayKey, parseDay, streak, LEVELS, resetAll, exportJSON, importJSON } from '../store.js';
import { C, levelUnits, levelIndex, person } from '../content.js';
import { estimate, pace, skillProfile, wordTotals, coverage, bestTest } from '../plan.js';
import { buildQuiz, QuizRunner, tally } from '../quiz.js';
import { hasAzure, testAzure, deviceVoiceInfo, say } from '../speech.js';
import { Icon, Header, Progress, Ring, nav, useStore, Empty, useTimer } from '../ui.js';
import { PlanFields, MinutesField, PaceNote, RELATIVES } from './onboarding.js';
import { feedbackOn } from '../feedback.js';

// ---------------- tests
export function TestHub() {
  const st = useStore(); const est = estimate();
  const started = C.units.filter(u => st.units[u.id] && st.units[u.id].started);
  const placed = st.tests.filter(t => t.kind === 'placement').slice(-1)[0];
  return html`<div class="screen"><${Header} title="Tests" onBack=${() => nav('/practice')} />
    <section class="card"><p class="label">Level test</p><p class="headline">${est.working.tocfl}</p>
      <p class="muted">Listening, reading and speaking in the style of the TOCFL exam. Pass at ${est.pass} with ${est.pass}% of the level's words in long-term memory to hold the level.</p>
      <div class="skill-row"><span>Words</span><${Progress} value=${est.working.cov.pct / 100} /><b>${est.working.cov.pct}%</b></div>
      ${est.working.test && html`<p class="muted">Best so far: ${est.working.test.score}</p>`}
      <button class="btn btn-primary btn-wide" disabled=${!est.working.has} onClick=${() => nav('/leveltest/' + est.working.id)}>Take the ${est.working.tocfl} test</button></section>
    <section class="card"><p class="label">Starting skill test</p>
      <p class="muted">${placed ? `Taken ${placed.date}. It placed you at ${LEVELS.find(l => l.id === placed.level).tocfl}.` : 'Not taken yet. It sets your starting level and what the lessons lean on.'}</p>
      <button class="btn btn-soft btn-wide" onClick=${() => nav('/placement')}>${placed ? 'Retake it' : 'Take it now'}</button></section>
    <h2>Unit checks</h2>
    ${!started.length && html`<p class="muted">Start a unit to unlock its check.</p>`}
    <div class="stack">${started.map(u => { const best = st.tests.filter(t => t.kind === 'unit' && t.unit === u.id).reduce((m, t) => Math.max(m, t.score), -1);
      return html`<button class="unit-row" onClick=${() => nav('/check/' + u.id)}><span class=${'unit-num' + (st.units[u.id].done ? ' is-done' : '')}>${st.units[u.id].done ? html`<${Icon} name="check" size=${20} />` : u.order || ''}</span>
        <span class="step-text"><b>${person(u.title, 'en')}</b><small>${best >= 0 ? 'Best ' + best : 'Not taken'}</small></span><${Icon} name="chevron-right" /></button>`; })}</div></div>`;
}

export function LevelTest({ id }) {
  useTimer();
  const us = levelUnits(id); const L = LEVELS.find(l => l.id === id);
  const [parts] = useState(() => [
    ['Listening', buildQuiz(us, 8, ['listen', 'dialogue', 'listen', 'tone'])],
    ['Reading', buildQuiz(us, 8, ['read', 'gap', 'read', 'vocab'])],
    ['Speaking', buildQuiz(us, 4, ['speak'])],
  ].filter(p => p[1].length));
  const [pi, setPi] = useState(-1), [out, setOut] = useState(null); const scores = useRef({});
  if (!us.length || !parts.length) return html`<div class="screen"><${Header} title="Level test" /><${Empty} title="No lessons at this level yet" body="" /></div>`;
  const finishPart = results => {
    scores.current[parts[pi][0].toLowerCase()] = tally(results).pct;
    if (pi + 1 < parts.length) return setPi(pi + 1);
    const s = scores.current; const vals = Object.values(s); const score = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    update(st => { st.tests.push({ date: dayKey(), kind: 'level', level: id, ...s, score }); });
    setOut({ ...s, score });
  };
  if (out) { const cov = coverage(id); const pass = out.score >= 80;
    return html`<div class="screen pad"><div class="center-col"><div class=${'seal seal-lg ' + (pass ? 'seal-ok' : 'seal-no')}><b>${out.score}</b></div><h1>${L.tocfl}</h1></div>
      <div class="card">${['listening', 'reading', 'speaking'].filter(k => out[k] != null).map(k => html`<div class="skill-row"><span>${k[0].toUpperCase() + k.slice(1)}</span><${Progress} value=${out[k] / 100} tone=${out[k] >= 80 ? 'success' : 'secondary'} /><b>${out[k]}</b></div>`)}</div>
      <p class="note">${pass ? (cov.pct >= 80 ? `Passed, and ${cov.pct}% of the words are in long-term memory. You hold ${L.tocfl}.` : `Passed. The level is yours once ${80 - cov.pct}% more of its words reach long-term memory through reviews.`) : 'You need 80 to pass. The weakest section shows what to practise.'}${' '}
        This is Coopanese's estimate, modelled on the TOCFL exam. A certificate needs the official test.</p>
      <button class="btn btn-primary btn-wide" onClick=${() => nav('/progress')}>See my progress</button></div>`; }
  if (pi < 0) return html`<div class="screen pad center-col"><div class="seal-big" lang="zh-Hant">考</div><h1>${L.tocfl} test</h1>
    <p class="muted">${parts.map(p => `${p[0]} (${p[1].length})`).join(', ')}. About 10 minutes. Pinyin is hidden in the reading part.</p>
    <button class="btn btn-primary btn-wide" onClick=${() => setPi(0)}>Begin</button><button class="btn btn-ghost btn-wide" onClick=${() => nav('/test')}>Not now</button></div>`;
  return html`<${QuizRunner} key=${pi} exam questions=${parts[pi][1]} title=${parts[pi][0]} onFinish=${finishPart} onQuit=${() => nav('/test')} />`;
}

// ---------------- progress
export function ProgressScreen() {
  const st = useStore(); const est = estimate(); const pc = pace(); const wt = wordTotals(); const sp = skillProfile();
  const p = st.profile;
  const days = []; const d = new Date(); d.setDate(d.getDate() - 34);
  for (let i = 0; i < 35; i++) { const k = dayKey(d); const sec = st.days[k] ? st.days[k].sec : 0; days.push({ k, sec, future: false }); d.setDate(d.getDate() + 1); }
  const goalSec = p.minutes * 60;
  const tones = [1, 2, 3, 4].map(t => ({ t, v: st.tones[t][1] >= 3 ? st.tones[t][0] / st.tones[t][1] : null }));
  const week = days.slice(-7).reduce((a, x) => a + x.sec, 0);
  const fmt = k => parseDay(k).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return html`<div class="screen"><h1>Progress</h1>
    <section class="hero hero-level">
      <span class="ghost" lang="zh-Hant" aria-hidden="true">級</span>
      <p class="hero-kicker">Estimated level</p>
      <p class="hero-level-name">${est.held ? est.held.tocfl : 'Working toward ' + est.working.tocfl}</p>
      <div class="hero-stats"><span>CEFR ${est.held ? est.held.cefr : 'pre-A1'}</span><span>about ${(est.held || est.working).hsk}${est.held ? '' : ' in progress'}</span><span>TOCFL</span></div>
      <div class="hero-bar"><${Progress} value=${est.toward / 100} tone="hero" /><span>${est.toward}% of the way to ${est.working.tocfl}</span></div>
    </section>
    <p class="muted small">An estimate from your word reviews and level tests, mapped to Taiwan's TOCFL scale with CEFR and HSK equivalents. Official scores come only from the exam.</p>

    <section class="card stats"><div class="stat"><b class="numeral">${wt.known + wt.strong}</b><small>words known</small></div>
      <div class="stat"><b class="numeral">${wt.learning}</b><small>learning</small></div>
      <div class="stat"><b class="numeral">${streak()}</b><small>day streak</small></div></section>

    <h2>Levels</h2>
    <section class="card">${est.rows.filter(r => r.has).map(r => html`<div class="level-row"><div class="row between"><b>${r.tocfl}</b><span class="muted">${r.cefr} · ${r.hsk}</span></div>
      <div class="skill-row"><span>Words</span><${Progress} value=${r.cov.pct / 100} tone=${r.cov.pct >= 80 ? 'success' : 'accent'} /><b>${r.cov.known}/${r.cov.total}</b></div>
      <div class="skill-row"><span>Test</span><${Progress} value=${r.test ? r.test.score / 100 : 0} tone=${r.test && r.test.score >= 80 ? 'success' : 'accent'} /><b>${r.test ? r.test.score : '–'}</b></div></div>`)}
      ${!est.rows.some(r => r.has) && html`<p class="muted">Levels appear when lessons are loaded.</p>`}</section>

    <h2>Strengths and weaknesses</h2>
    <section class="card">${sp.map(s => html`<div class="skill-row"><span>${s.label}</span><${Progress} value=${s.value || 0} tone=${s.value == null ? 'accent' : s.value >= 0.75 ? 'success' : 'secondary'} /><b>${s.pct == null ? '–' : s.pct}</b></div>`)}
      <p class="muted small">From your starting test and recent practice. Lessons give extra time to anything under 75.</p></section>

    <h2>Tones</h2>
    <section class="card tone-grid">${tones.map(x => html`<div class="tone-cell"><span class=${'tone-badge tone-' + x.t}>${x.t}</span><b>${x.v == null ? '–' : Math.round(x.v * 100) + '%'}</b><small>${['high', 'rising', 'low', 'falling'][x.t - 1]}</small></div>`)}</section>

    <h2>Plan</h2>
    <section class="card"><div class="row between"><span>${p.targetDate ? 'Aiming for ' + fmt(p.targetDate) : 'No date set'}</span><button class="btn btn-ghost" onClick=${() => nav('/settings')}>Change</button></div>
      <${Progress} value=${pc.total ? pc.done / pc.total : 0} /><p class="muted">${pc.done} of ${pc.total} units done. ${pc.status === 'done' ? '' : `About ${Math.round(pc.minutesLeft / 60)} hours of study left; at ${p.minutes} minutes a day you finish around ${fmt(pc.finishDate)}.`}</p>
      <p class="muted">This week: ${Math.round(week / 60)} minutes.</p>
      <div class="heat">${days.map(x => html`<i title=${x.k} class=${x.sec >= goalSec ? 'h3' : x.sec >= goalSec / 2 ? 'h2' : x.sec > 0 ? 'h1' : ''}></i>`)}</div><p class="muted small">Last five weeks. Darker means the daily goal was met.</p></section>
  </div>`;
}

// ---------------- settings
export function Settings() {
  const st = useStore(); const p = st.profile, s = st.settings;
  const setP = patch => update(x => Object.assign(x.profile, patch)); const setS = patch => update(x => Object.assign(x.settings, patch));
  const [msg, setMsg] = useState(''); const file = useRef(null);
  const seg = (key, opts) => html`<div class="seg">${opts.map(([v, l]) => html`<button class=${s[key] === v ? 'is-on' : ''} onClick=${() => { setS({ [key]: v }); if (key === 'theme') applyTheme(v); }}>${l}</button>`)}</div>`;
  const test = async () => { setMsg('Checking…'); try { await testAzure(); setMsg('The speech service is connected.'); say('你好，很高興認識你。'); } catch (e) { setMsg(e.message || 'Could not reach the speech service.'); } };
  const backup = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportJSON()], { type: 'application/json' })); a.download = 'coopanese-backup-' + dayKey() + '.json'; a.click(); };
  const restore = async e => { const f = e.target.files[0]; if (!f) return; try { importJSON(await f.text()); setMsg('Backup restored.'); } catch (err) { setMsg(err.message); } };
  const toggle = key => setP({ relatives: p.relatives.includes(key) ? p.relatives.filter(k => k !== key) : [...p.relatives, key] });
  return html`<div class="screen"><${Header} title="Settings" onBack=${() => nav('/today')} />
    <h2>Goal</h2><section class="card"><${PlanFields} p=${p} set=${setP} /><${MinutesField} p=${p} set=${setP} /><${PaceNote} /></section>

    <h2>Difficulty</h2><section class="card">
      <span class="label">New words a day</span><div class="chips">${[3, 5, 8, 12, 20].map(n => html`<button class=${'chip' + (s.newPerDay === n ? ' is-on' : '')} onClick=${() => setS({ newPerDay: n })}>${n}</button>`)}</div>
      <span class="label">Pinyin on cards and drills</span>${seg('pinyin', [['always', 'Shown'], ['tap', 'On tap'], ['never', 'Hidden']])}
      <span class="label">Sentences in flashcards</span>${seg('cardSentences', [['off', 'None'], ['some', 'Some'], ['more', 'More']])}
      <span class="label">Voice speed</span>${seg('rate', [[0.8, 'Slower'], [1, 'Normal'], [1.15, 'Faster']])}
      <span class="label">Pronunciation check</span>${seg('strictness', [['gentle', 'Gentle'], ['standard', 'Standard'], ['strict', 'Strict']])}
      <span class="label">English to Chinese answers</span>${seg('translateOut', [['tiles', 'Word tiles'], ['both', 'Mixed'], ['speak', 'Spoken']])}</section>

    <h2>You and the family</h2><section class="card">
      <label class="field"><span class="label">Your name</span><input type="text" value=${p.name} onInput=${e => setP({ name: e.target.value })} /></label>
      <label class="field"><span class="label">Partner's name</span><input type="text" value=${p.partner} onInput=${e => setP({ partner: e.target.value })} /></label>
      <span class="label">Relatives you will meet</span><div class="chips wrap">${RELATIVES.map(([k, l]) => html`<button class=${'chip' + (p.relatives.includes(k) ? ' is-on' : '')} onClick=${() => toggle(k)}>${l}</button>`)}</div></section>

    <h2>Voice and scoring</h2><section class="card">
      <p class="muted">${hasAzure() ? 'Connected to Azure Speech: Taiwan voices and scored pronunciation.' : 'Without a speech key the app uses the phone’s own voice and the on-phone tone check. Add a free Azure Speech key for natural Taiwan voices and scored pronunciation.'}</p>
      <label class="field"><span class="label">Azure Speech key</span><input type="password" value=${s.azureKey} autocomplete="off" onInput=${e => setS({ azureKey: e.target.value.trim() })} /></label>
      <label class="field"><span class="label">Region (for example eastus)</span><input type="text" value=${s.azureRegion} autocapitalize="off" autocomplete="off" onInput=${e => setS({ azureRegion: e.target.value.trim().toLowerCase() })} /></label>
      <span class="label">Voice</span>${seg('voice', [['zh-TW-HsiaoChenNeural', 'HsiaoChen'], ['zh-TW-HsiaoYuNeural', 'HsiaoYu'], ['zh-TW-YunJheNeural', 'YunJhe']])}
      <button class="btn btn-soft btn-wide" disabled=${!hasAzure()} onClick=${test}>Test the connection</button>
      <p class="muted small">Phone voice: ${deviceVoiceInfo() === 'none' ? 'no Taiwan Mandarin voice found. Add one under Settings, Accessibility, Spoken Content, Voices, Chinese.' : deviceVoiceInfo()}</p></section>

    <h2>Appearance</h2><section class="card">${seg('theme', [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']])}</section>

    ${feedbackOn() && html`<h2>Feedback</h2><section class="card"><p class="muted">Tell the builder of Coopanese what to fix, add or keep. It goes straight there.</p>
      <button class="btn btn-soft btn-wide" onClick=${() => nav('/feedback')}><${Icon} name="bubble" /> Send feedback</button></section>`}

    <h2>Your data</h2><section class="card"><p class="muted">Progress is saved on this phone only. Keep a backup before changing phones.</p>
      <div class="row gap"><button class="btn btn-soft grow" onClick=${backup}>Save a backup</button><button class="btn btn-soft grow" onClick=${() => file.current.click()}>Restore</button></div>
      <input type="file" accept="application/json" ref=${file} style="display:none" onChange=${restore} />
      <button class="btn btn-ghost btn-wide danger" onClick=${() => { if (confirm('Erase all progress on this phone? This cannot be undone.')) { resetAll(); nav('/'); } }}>Erase all progress</button></section>
    ${msg && html`<p class="note toast" onClick=${() => setMsg('')}>${msg}</p>`}
    <p class="muted small center">Coopanese · lessons ${C.units.length} units · ${Object.keys(C.wordById).length} words</p>
  </div>`;
}

export function applyTheme(v) { if (v === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', v); }
