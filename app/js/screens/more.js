import { html, useState, useRef } from '../vendor/preact-htm.js';
import { getState, update, dayKey, parseDay, streak, LEVELS, resetAll, exportJSON, importJSON, VOICES } from '../store.js';
import { C, levelUnits, levelIndex, person } from '../content.js';
import { estimate, pace, skillProfile, wordTotals, coverage, bestTest } from '../plan.js';
import { buildQuiz, QuizRunner, tally } from '../quiz.js';
import { hasAzure, testAzure, deviceVoiceInfo, say } from '../speech.js';
import { Icon, Header, Progress, Zh, ToneGlyph, nav, useStore, Empty, useTimer, Finish } from '../ui.js';
import { PlanFields, MinutesField, PaceNote, RELATIVES, GOALS } from './onboarding.js';
import { weekDays, daysPractised } from './today.js';

const SkillRow = ({ label, value, text, mark }) => html`<div class="skill-row"><span>${label}</span><${Progress} value=${value || 0} tone=${value == null ? 'none' : value >= 0.75 ? 'accent' : 'soft'} />${mark && html`<i class="skill-mark" style=${{ left: `calc(var(--skill-label) + (100% - var(--skill-label) - var(--skill-num)) * ${mark})` }}></i>`}<b>${text}</b></div>`;
import { feedbackOn } from '../feedback.js';
import { backupReady, backupOn, turnOff } from '../backup.js';
import { useBackup } from './backup.js';

// ---------------- tests
export function TestHub() {
  const st = useStore(); const est = estimate();
  const started = C.units.filter(u => st.units[u.id] && st.units[u.id].started);
  const placed = st.tests.filter(t => t.kind === 'placement').slice(-1)[0];
  return html`<div class="screen"><${Header} title="Tests" sub="Check yourself when you feel ready. Nothing here is required." onBack=${() => nav('/practice')} />
    <section class="panel"><p class="kicker">Level test</p><h2>${est.working.tocfl}</h2>
      <p class="muted">Listening, reading and speaking in the style of the TOCFL exam. Pass at ${est.pass} with ${est.pass}% of the level's words in long-term memory to hold the level.</p>
      <${SkillRow} label="Words" value=${est.working.cov.pct / 100} text=${est.working.cov.pct + '%'} mark=${est.pass / 100} />
      ${est.working.test && html`<p class="muted">Best so far: ${est.working.test.score}</p>`}
      <button class="btn btn-primary btn-wide" disabled=${!est.working.has} onClick=${() => nav('/leveltest/' + est.working.id)}>Take the ${est.working.tocfl} test</button></section>
    <section class="panel"><p class="kicker">Starting skill test</p>
      <p class="muted">${placed ? `Taken ${parseDay(placed.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}. It placed you at ${LEVELS.find(l => l.id === placed.level).tocfl}.` : 'Not taken yet. It sets your starting level and what the lessons lean on.'}</p>
      <button class="btn btn-soft btn-wide" onClick=${() => nav('/placement')}>${placed ? 'Retake it' : 'Take it now'}</button></section>
    <section><div class="section-head"><h2>Unit checks</h2></div>
    ${!started.length && html`<p class="muted">Start a unit to unlock its check.</p>`}
    ${started.length > 0 && html`<div class="group">${started.map(u => { const best = st.tests.filter(t => t.kind === 'unit' && t.unit === u.id).reduce((m, t) => Math.max(m, t.score), -1);
      return html`<button class="row-link" onClick=${() => nav('/check/' + u.id)}><span class=${'unit-num' + (st.units[u.id].done ? ' is-done' : '')}>${st.units[u.id].done ? html`<${Icon} name="check" size=${16} weight=${2.4} />` : u.order || ''}</span>
        <span class="step-text"><b>${person(u.title, 'en')}</b><small>${best >= 0 ? 'Best ' + best : 'Not taken'}</small></span><${Icon} name="chevron-right" size=${20} /></button>`; })}</div>`}</section></div>`;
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
    return html`<${Finish} numeral=${out.score} title=${L.tocfl} primary="See my progress" onPrimary=${() => nav('/progress')}
      body=${pass ? (cov.pct >= 80 ? `Passed, and ${cov.pct}% of the words are in long-term memory. You hold ${L.tocfl}.` : `Passed. The level is yours once ${80 - cov.pct}% more of its words reach long-term memory through reviews.`) : 'You need 80 to pass. The weakest section shows what to practise.'}>
      <div class="group pad">${['listening', 'reading', 'speaking'].filter(k => out[k] != null).map(k => html`<${SkillRow} label=${k[0].toUpperCase() + k.slice(1)} value=${out[k] / 100} text=${out[k]} mark=${0.8} />`)}</div>
      <p class="footnote">This is Coopanese's estimate, modelled on the TOCFL exam. A certificate needs the official test.</p></${Finish}>`; }
  if (pi < 0) return html`<${Finish} sign=${{ hant: '考試', pinyin: 'kǎo shì' }} signEn="test" title=${L.tocfl + ' test'}
    body=${`${parts.map(p => `${p[0]} (${p[1].length})`).join(', ')}. About 10 minutes. Pinyin is hidden in the reading part.`}
    primary="Begin" onPrimary=${() => setPi(0)} more="Not now" onMore=${() => nav('/test')} />`;
  return html`<${QuizRunner} key=${pi} exam questions=${parts[pi][1]} title=${parts[pi][0]} onFinish=${finishPart} onQuit=${() => nav('/test')} />`;
}

// ---------------- progress
// The level as a place on a line, not a badge: solid up to the level held, a soft band across the one in progress.
function LevelLine({ est, target }) {
  const rows = est.rows.filter(r => r.has), n = rows.length; if (!n) return null;
  const held = est.held ? rows.findIndex(r => r.id === est.held.id) + 1 : 0;
  const work = Math.max(held, Math.min(n, rows.findIndex(r => r.id === est.working.id) + 1));
  const pos = k => (k / n) * 100, at = pos(held) + (pos(work) - pos(held)) * est.toward / 100;
  const short = r => r.tocfl.replace('Band A · ', '').replace('Band B · ', '');
  return html`<div class="level-line" role="img" aria-label=${`Estimated between ${held ? short(rows[held - 1]) : 'the start'} and ${short(rows[work - 1])}, ${est.toward} percent of the way`}>
    <div class="ll-track"><i class="ll-held" style=${{ width: pos(held) + '%' }}></i><i class="ll-band" style=${{ left: pos(held) + '%', width: pos(work) - pos(held) + '%' }}></i>
      <i class="ll-fill" style=${{ left: pos(held) + '%', width: at - pos(held) + '%' }}></i><i class="ll-now" style=${{ left: at + '%' }}></i>
      ${rows.map((r, k) => html`<i class=${'ll-stop' + (k + 1 <= held ? ' is-held' : '') + (r.id === target ? ' is-goal' : '')} style=${{ left: pos(k + 1) + '%' }}></i>`)}</div>
    <div class="ll-labels"><span style="left:0">Start</span>${rows.map((r, k) => html`<span class=${r.id === target ? 'is-goal' : ''} style=${{ left: pos(k + 1) + '%' }}>${short(r)}${r.id === target ? html`<small>your goal</small>` : ''}</span>`)}</div>
  </div>`;
}

export function ProgressScreen() {
  const st = useStore(); const est = estimate(); const pc = pace(); const wt = wordTotals(); const sp = skillProfile();
  const p = st.profile;
  // five whole weeks ending with this one, Monday first
  const days = []; const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 28); const todayK = dayKey();
  for (let i = 0; i < 35; i++) { const k = dayKey(d); const r = st.days[k]; days.push({ k, sec: r ? r.sec : 0, on: !!(r && (r.sec >= 60 || r.reviews > 0)), future: k > todayK, today: k === todayK }); d.setDate(d.getDate() + 1); }
  const goalSec = p.minutes * 60;
  const tones = [1, 2, 3, 4].map(t => ({ t, v: st.tones[t][1] >= 3 ? st.tones[t][0] / st.tones[t][1] : null }));
  const week = weekDays(st).reduce((a, x) => a + ((st.days[x.k] || {}).sec || 0), 0);
  const fmt = k => parseDay(k).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const inMemory = wt.known + wt.strong, met = inMemory + wt.learning, rest = Math.max(0, wt.total - met);
  const run = streak(), all = daysPractised(st);
  const L = C.levels.find(l => l.id === est.working.id);
  const weakTone = tones.filter(x => x.v != null).sort((a, b) => a.v - b.v)[0];
  return html`<div class="screen progress"><h1 class="large">Progress</h1>
    <section class="level-now">
      <p class="kicker">Estimated level</p>
      <h2 class="level-name">${est.held ? est.held.tocfl : 'Working toward ' + est.working.tocfl}</h2>
      <p class="muted">CEFR ${est.held ? est.held.cefr : 'pre-A1'} · about ${(est.held || est.working).hsk}${est.held ? '' : ' in progress'}</p>
      <${LevelLine} est=${est} target=${p.targetLevel} />
      <p class="footnote">${est.toward}% of the way to ${est.working.tocfl}. An estimate from your word reviews and level tests, mapped to Taiwan's TOCFL scale with CEFR and HSK equivalents. Official scores come only from the exam.</p>
    </section>

    <section>
      <div class="section-head"><h2>Words</h2><span>${wt.total} in the course</span></div>
      <div class="bignum"><b class="numeral">${inMemory}</b><span>in long-term memory, out of ${met} you have met</span></div>
      <div class="stack-bar" role="img" aria-label=${`${wt.known} known, ${wt.strong} strong, ${wt.learning} learning, ${rest} still to come`}>
        ${[['known', wt.known], ['strong', wt.strong], ['learning', wt.learning], ['rest', rest]].filter(x => x[1] > 0).map(([k, n]) => html`<i class=${'sb-' + k} style=${{ flexGrow: n }}></i>`)}</div>
      <div class="legend"><span><i class="sb-known"></i><b>${wt.known}</b> known</span><span><i class="sb-strong"></i><b>${wt.strong}</b> strong</span><span><i class="sb-learning"></i><b>${wt.learning}</b> learning</span></div>
      <p class="footnote">Known means a word has stayed with you for three weeks or more. Strong, for one week.</p>
    </section>

    <section>
      <div class="section-head"><h2>Rhythm</h2><span>the last five weeks</span></div>
      <div class="heat"><div class="heat-head">${'MTWTFSS'.split('').map(l => html`<span>${l}</span>`)}</div>
        <div class="heat-grid">${days.map(x => html`<i title=${x.k} class=${(x.future ? 'is-future' : x.sec >= goalSec ? 'h3' : x.on ? 'h1' : '') + (x.today ? ' is-today' : '')}></i>`)}</div></div>
      <p class="footnote">${all} ${all === 1 ? 'day' : 'days'} of practice so far${run > 1 ? `, ${run} in a row` : ''}. This week: ${Math.round(week / 60)} minutes. A filled dot met the daily goal, a ring is some practice, and a gap is just a gap.</p>
    </section>

    <section>
      <div class="section-head"><h2>Tones</h2><span>how often your voice lands</span></div>
      <div class="tone-grid">${tones.map(x => html`<div class="tone-cell"><${ToneGlyph} tone=${x.t} w=${44} h=${36} stroke=${4} /><b>${x.v == null ? '–' : Math.round(x.v * 100) + '%'}</b><small>Tone ${x.t}</small><small>${['high', 'rising', 'low', 'falling'][x.t - 1]}</small></div>`)}</div>
      ${weakTone && weakTone.v < 0.75 && html`<p class="footnote">Tone ${weakTone.t} is the one to listen for. ${['Keep it high and level.', 'Start mid and rise.', 'Stay low; in Taiwan it rarely rises at the end.', 'Start high and fall fast.'][weakTone.t - 1]}</p>`}
    </section>

    <section>
      <div class="section-head"><h2>Skills</h2><span>the line marks 75</span></div>
      <div class="group pad">${sp.map(s => html`<${SkillRow} label=${s.label} value=${s.value} text=${s.pct == null ? '–' : s.pct} mark=${0.75} />`)}</div>
      <p class="footnote">From your starting test and recent practice. Lessons give extra time to anything under 75.</p>
    </section>

    <section>
      <div class="section-head"><h2>Levels</h2><span>words · best test</span></div>
      <div class="group">${est.rows.filter(r => r.has).map(r => html`<div class=${'level-row' + (r.id === est.working.id ? ' is-now' : '')}><div class="level-row-head"><b>${r.tocfl}</b><span>${r.cefr} · ${r.hsk}</span></div>
        <${SkillRow} label="Words" value=${r.cov.pct / 100} text=${`${r.cov.known}/${r.cov.total}`} mark=${est.pass / 100} />
        <${SkillRow} label="Test" value=${r.test ? r.test.score / 100 : null} text=${r.test ? r.test.score : '–'} mark=${est.pass / 100} /></div>`)}
        ${!est.rows.some(r => r.has) && html`<p class="muted">Levels appear when lessons are loaded.</p>`}</div>
      ${L && L.can_do && L.can_do.length > 0 && html`<details class="cando"><summary>What ${est.working.tocfl} means<${Icon} name="chevron-right" size=${18} /></summary><ul>${L.can_do.map(c => html`<li>${person(c, 'en')}</li>`)}</ul></details>`}
    </section>

    <section>
      <div class="section-head"><h2>Plan</h2><button class="btn btn-ghost link" onClick=${() => nav('/settings')}>Change<${Icon} name="chevron-right" size=${16} /></button></div>
      <div class="goal goal-static">
        <p class="goal-title">${GOALS[p.targetLevel] || 'Reach my level'}</p>
        <p class="muted">${p.targetDate ? 'Aiming for ' + fmt(p.targetDate) : 'No date set'}</p>
        <${Progress} value=${pc.total ? pc.done / pc.total : 0} />
        <p class="goal-pace">${pc.done} of ${pc.total} units done. ${pc.status === 'done' ? '' : `About ${Math.round(pc.minutesLeft / 60)} hours of study left; at ${p.minutes} minutes a day you finish around ${fmt(pc.finishDate)}.`}</p>
      </div>
    </section>
  </div>`;
}

// ---------------- settings
export function Settings() {
  const st = useStore(); const p = st.profile, s = st.settings;
  const setP = patch => update(x => Object.assign(x.profile, patch)); const setS = patch => update(x => Object.assign(x.settings, patch));
  const [msg, setMsg] = useState(''); const file = useRef(null); const bk = useBackup();
  const lastCopy = bk.savedAt ? new Date(bk.savedAt).toLocaleString(undefined, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  const seg = (key, opts) => html`<div class="seg">${opts.map(([v, l]) => html`<button class=${s[key] === v ? 'is-on' : ''} aria-pressed=${s[key] === v} onClick=${() => { setS({ [key]: v }); if (key === 'theme') applyTheme(v); }}>${l}</button>`)}</div>`;
  const pickVoice = v => { setS({ speaker: v }); if (hasAzure()) say('你好，很高興認識你。'); };
  const test = async () => { setMsg('Checking…'); try { await testAzure(); setMsg('The speech service is connected.'); say('你好，很高興認識你。'); } catch (e) { setMsg(e.message || 'Could not reach the speech service.'); } };
  const backup = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportJSON()], { type: 'application/json' })); a.download = 'coopanese-backup-' + dayKey() + '.json'; a.click(); };
  const restore = async e => { const f = e.target.files[0]; if (!f) return; try { importJSON(await f.text()); setMsg('Backup restored.'); } catch (err) { setMsg(err.message); } };
  const toggle = key => setP({ relatives: p.relatives.includes(key) ? p.relatives.filter(k => k !== key) : [...p.relatives, key] });
  const opt = (label, control, hint) => html`<div class="opt"><span class="label">${label}</span>${control}${hint && html`<p class="opt-hint">${hint}</p>`}</div>`;
  return html`<div class="screen settings"><${Header} title="Settings" onBack=${() => nav('/today')} />
    <section><div class="section-head"><h2>Goal</h2></div><div class="group pad"><${PlanFields} p=${p} set=${setP} /><${MinutesField} p=${p} set=${setP} /><${PaceNote} /></div></section>

    <section><div class="section-head"><h2>Practice</h2></div><div class="group pad">
      ${opt('New words a day', html`<div class="seg">${[3, 5, 8, 12, 20].map(n => html`<button class=${s.newPerDay === n ? 'is-on' : ''} aria-pressed=${s.newPerDay === n} onClick=${() => setS({ newPerDay: n })}>${n}</button>`)}</div>`)}
      ${opt('Pinyin on cards and drills', seg('pinyin', [['always', 'Shown'], ['tap', 'On tap'], ['never', 'Hidden']]), 'The pīn switch on a practice screen flips this too.')}
      ${opt('Sentences in flashcards', seg('cardSentences', [['off', 'None'], ['some', 'Some'], ['more', 'More']]))}
      ${opt('Voice speed', seg('rate', [[0.8, 'Slower'], [1, 'Normal'], [1.15, 'Faster']]))}
      ${opt('Pronunciation check', seg('strictness', [['gentle', 'Gentle'], ['standard', 'Standard'], ['strict', 'Strict']]))}
      ${opt('English to Chinese answers', seg('translateOut', [['tiles', 'Word tiles'], ['both', 'Mixed'], ['speak', 'Spoken']]))}</div></section>

    <section><div class="section-head"><h2>You and the family</h2></div><div class="group pad">
      <label class="field"><span class="label">Your name</span><input type="text" value=${p.name} onInput=${e => setP({ name: e.target.value })} /></label>
      <label class="field"><span class="label">Partner's name</span><input type="text" value=${p.partner} onInput=${e => setP({ partner: e.target.value })} /></label>
      ${opt('Relatives you will meet', html`<div class="chips wrap">${RELATIVES.map(([k, l]) => html`<button class=${'chip' + (p.relatives.includes(k) ? ' is-on' : '')} aria-pressed=${p.relatives.includes(k)} onClick=${() => toggle(k)}>${l}</button>`)}</div>`)}</div></section>

    <section><div class="section-head"><h2>Voice and scoring</h2></div><div class="group pad">
      <p class="muted">${hasAzure() ? 'Connected to Azure Speech: Taiwan voices and scored pronunciation.' : 'Without a speech key the app uses the phone’s own voice and the on-phone tone check. Add a free Azure Speech key for natural Taiwan voices and scored pronunciation.'}</p>
      ${opt('Voice', html`<div class="seg">${VOICES.map(([v, l]) => html`<button class=${s.speaker === v ? 'is-on' : ''} aria-pressed=${s.speaker === v} onClick=${() => pickVoice(v)}>${l}</button>`)}</div>`,
        hasAzure() ? 'Tap one to hear it.' : 'These voices need the speech key below. Until it is added, the phone’s own voice reads aloud, and an iPhone has only a female one for Taiwan Mandarin.')}
      <label class="field"><span class="label">Azure Speech key</span><input type="password" value=${s.azureKey} autocomplete="off" onInput=${e => setS({ azureKey: e.target.value.trim() })} /></label>
      <label class="field"><span class="label">Region (for example eastus)</span><input type="text" value=${s.azureRegion} autocapitalize="off" autocomplete="off" onInput=${e => setS({ azureRegion: e.target.value.trim().toLowerCase() })} /></label>
      <button class="btn btn-soft btn-wide" disabled=${!hasAzure()} onClick=${test}>Test the connection</button>
      <p class="opt-hint">Phone voice: ${deviceVoiceInfo() === 'none' ? 'no Taiwan Mandarin voice found. Add one under Settings, Accessibility, Spoken Content, Voices, Chinese.' : deviceVoiceInfo()}</p></div></section>

    <section><div class="section-head"><h2>Appearance</h2></div><div class="group pad">${seg('theme', [['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']])}</div></section>

    ${feedbackOn() && html`<section><div class="section-head"><h2>Feedback</h2></div><div class="group pad"><p class="muted">Tell the builder of Coopanese what to fix, add or keep. It goes straight there.</p>
      <button class="btn btn-soft btn-wide" onClick=${() => nav('/feedback')}><${Icon} name="bubble" size=${20} />Send feedback</button></div></section>`}

    ${(backupReady() || backupOn()) && html`<section><div class="section-head"><h2>Backup</h2></div><div class="group pad">
      <p class="muted">${backupOn() ? (lastCopy ? `Coopanese keeps a copy of your progress by itself. Last copy saved ${lastCopy}.` : 'Backup is on. The first copy goes up as soon as there is a connection.') : 'Your progress lives only on this phone. Turn on backup so a lost or new phone does not cost you your work.'}</p>
      <button class=${'btn btn-wide ' + (backupOn() ? 'btn-soft' : 'btn-primary')} onClick=${() => nav('/backup')}>${backupOn() ? 'Backup and recovery code' : 'Turn on backup'}</button></div></section>`}

    <section><div class="section-head"><h2>Your data</h2></div><div class="group pad"><p class="muted">${backupOn() ? 'You can also keep a copy as a file.' : 'Progress is saved on this phone only. Keep a backup before changing phones.'}</p>
      <div class="pair"><button class="btn btn-soft" onClick=${backup}>${backupOn() ? 'Save a file' : 'Save a backup'}</button><button class="btn btn-soft" onClick=${() => file.current.click()}>${backupOn() ? 'Restore a file' : 'Restore'}</button></div>
      <input type="file" accept="application/json" ref=${file} style="display:none" onChange=${restore} />
      <button class="btn btn-ghost btn-wide danger" onClick=${() => { if (confirm(backupOn() ? 'Erase all progress on this phone? Backup stops on this phone, and the copy saved so far is kept: your recovery code still restores it.' : 'Erase all progress on this phone? This cannot be undone.')) { if (backupOn()) turnOff(); resetAll(); nav('/'); } }}>Erase all progress</button></div></section>
    ${msg && html`<p class="note toast" role="status" onClick=${() => setMsg('')}>${msg}</p>`}
    <p class="footnote center">Coopanese · ${C.units.length} units · ${Object.keys(C.wordById).length} words</p>
  </div>`;
}

const THEME_COLOR = { light: '#F5F4F0', dark: '#0F1012' };
export function applyTheme(v) {
  if (v === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', v);
  // the status bar area follows the theme chosen in Settings, not only the phone's
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { const own = /dark/.test(m.media) ? 'dark' : 'light'; m.content = THEME_COLOR[v === 'auto' ? own : v]; });
}
