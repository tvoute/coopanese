import { html } from '../vendor/preact-htm.js';
import { today, streak, parseDay, dayKey } from '../store.js';
import { C, person, en, metSentences, unitSentences } from '../content.js';
import { pace, nextUnit, weakest, SKILL_LABEL } from '../plan.js';
import { dueCards, freshCards, relearning } from '../srs.js';
import { say } from '../speech.js';
import { Icon, Progress, Zh, nav, useStore } from '../ui.js';
import { GOALS } from './onboarding.js';
import { feedbackOn } from '../feedback.js';

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? [{ hant: '早安', pinyin: 'zǎo ān' }, 'Good morning'] : h < 18 ? [{ hant: '午安', pinyin: 'wǔ ān' }, 'Good afternoon'] : [{ hant: '晚安', pinyin: 'wǎn ān' }, 'Good evening'];
}

// One short sentence a day to try on his partner: from the units he is working on, a different one each day.
// Only chooses among lesson sentences he has already met; nothing is recorded.
export function lineOfTheDay(st) {
  const started = C.units.filter(u => st.units[u.id] && st.units[u.id].started);
  const pool = started.slice(-2).flatMap(unitSentences).filter(s => { const n = Array.from(s.hant).filter(c => /[\u3400-\u9fff]/.test(c)).length; return n >= 3 && n <= 9; });
  if (!pool.length) return null;
  const d = new Date();
  return pool[Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) % pool.length];
}

// Today's steps, sized to the minutes he chose and tilted toward his weak skills.
export function sessionSteps(st) {
  const m = st.profile.minutes, t = today(), weak = weakest(2);
  const due = dueCards().length + relearning().length, fresh = freshCards().length;
  const unit = nextUnit(); const met = metSentences().length;
  const steps = [];
  if (due + fresh > 0) steps.push({ key: 'cards', icon: 'cards', title: due ? `Review ${due} ${due === 1 ? 'card' : 'cards'}` : `Learn ${Math.min(fresh, st.settings.newPerDay)} new words`,
    sub: due && fresh ? `plus ${Math.min(fresh, st.settings.newPerDay)} new` : 'Flashcards', go: '/cards', min: Math.max(2, Math.round(m * 0.25)) });
  if (unit) steps.push({ key: 'unit:' + unit.id, icon: 'book', title: (st.units[unit.id] && st.units[unit.id].started ? 'Continue: ' : 'New: ') + person(unit.title, 'en'), sub: person(unit.goal, 'en'), go: '/unit/' + unit.id, min: Math.max(3, Math.round(m * 0.3)) });
  if (met) {
    const nSpeak = Math.max(3, Math.round(m / 4) + (weak.includes('speaking') ? 2 : 0));
    const nSent = Math.max(6, Math.round(m / 2));
    steps.push({ key: 'translate', icon: 'swap', title: `Work through ${nSent} sentences`, sub: weak.includes('listening') ? 'Fill the gap and translate, more by ear' : 'Fill the gap and translate, both ways', go: '/translate?n=' + nSent, min: Math.max(3, Math.round(m * 0.3)) });
    steps.push({ key: 'speak', icon: 'mic', title: `Say ${nSpeak} sentences aloud`, sub: 'Pronunciation coach', go: '/speak?n=' + nSpeak, min: Math.max(2, Math.round(m * 0.15)) });
  }
  if (Object.keys(st.cards).length >= 4 && (weak.includes('tones') || m >= 20)) steps.push({ key: 'tones', icon: 'waveform', title: 'Tone ear training', sub: weak.includes('tones') ? 'Extra time for your ear this week' : '10 quick rounds', go: '/tones', min: 2 });
  return steps.map(s => ({ ...s, done: !!t.steps[s.key] }));
}

// The week so far, Monday first: which days had practice, and which met the daily minutes.
export function weekDays(st) {
  const now = new Date(), goal = st.profile.minutes * 60, out = [];
  const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  for (let i = 0; i < 7; i++) {
    const k = dayKey(d), r = st.days[k], on = !!(r && (r.sec >= 60 || r.reviews > 0));
    out.push({ k, letter: 'MTWTFSS'[i], on, met: !!(r && r.sec >= goal), today: k === dayKey(now), future: d > now && k !== dayKey(now) });
    d.setDate(d.getDate() + 1);
  }
  return out;
}
export const daysPractised = st => Object.values(st.days).filter(r => r && (r.sec >= 60 || r.reviews > 0)).length;

export function Today() {
  const st = useStore(); const p = st.profile; const t = today();
  const [zh, enGreet] = greeting(); const pc = pace(); const steps = sessionSteps(st);
  const mins = Math.floor(t.sec / 60); const unit = nextUnit();
  const next = steps.find(s => !s.done), at = steps.indexOf(next);
  const met = mins >= p.minutes, allDone = steps.length > 0 && !next;
  const fmt = k => parseDay(k).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const week = weekDays(st), weekOn = week.filter(d => d.on).length, run = streak(), all = daysPractised(st);
  const weak = weakest(2), line = lineOfTheDay(st);
  // The hero names the step plainly: a unit by its own title, anything else by what he will do.
  const isUnit = next && next.key.startsWith('unit:');
  const heroTitle = next ? (isUnit ? person(unit.title, 'en') : next.title) : '';
  const heroSub = next ? (isUnit ? next.sub : next.key === 'cards' ? (next.sub === 'Flashcards' ? 'Your reviews, timed for just before you would forget.' : `Your reviews, ${next.sub}.`) : next.sub + '.') : '';
  // The day is one route: finished steps ticked, the next one opened in place with the one button, the rest waiting below.
  const doneN = steps.filter(s => s.done).length;
  const route = open => html`<ol class="plan">${steps.map((s, i) => {
    const u = s.key.startsWith('unit:') && C.unitById[s.key.slice(5)]; // a unit shows by its own name: no "Continue:" above a Continue button
    const mark = html`<span class="step-mark">${s.done ? html`<${Icon} name="check" size=${16} weight=${2.4} />` : i + 1}</span>`;
    if (open && s === next) return html`<li class="plan-step is-next is-open">${mark}<div class="plan-open">
      <p class="kicker">${t.sec > 30 || at > 0 ? 'Next' : 'Start here'} · about ${s.min} min</p>
      <h2>${heroTitle}</h2>
      <p class="now-sub">${heroSub}</p>
      <button class="btn btn-primary btn-wide btn-lg" onClick=${() => nav(s.go)}>${t.sec > 30 ? 'Continue' : 'Start today’s session'}<${Icon} name="arrow" size=${20} /></button></div></li>`;
    return html`<li class=${'plan-step' + (s.done ? ' is-done' : s === next ? ' is-next' : '')}><button class="plan-row" onClick=${() => nav(s.go)}>${mark}
      <span class="step-text"><b>${u ? person(u.title, 'en') : s.title}</b></span><span class="step-min">${s.done ? 'Done' : s.min + ' min'}</span></button></li>`; })}</ol>`;
  return html`<div class="screen today">
    <header class="today-head">
      <div><p class="today-date">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 class="greet" aria-label=${`${enGreet}, ${p.name || 'friend'}`}><${Zh} item=${zh} size="title" pinyin="always" contour draw /><span class="greet-name">, ${p.name || 'friend'}</span></h1></div>
      <div class="top-actions">${feedbackOn() && html`<button class="icon-btn" aria-label="Send feedback" onClick=${() => nav('/feedback')}><${Icon} name="bubble" size=${22} /></button>`}
        <button class="icon-btn" aria-label="Settings" onClick=${() => nav('/settings')}><${Icon} name="sliders" size=${22} /></button></div>
    </header>

    ${!C.units.length && html`<p class="note">No lessons are loaded yet.</p>`}
    ${next && !met && html`<section class="now is-plan">
      ${route(true)}
      <div class="now-meter"><${Progress} value=${mins / Math.max(1, p.minutes)} /><span>${doneN} of ${steps.length} ${steps.length === 1 ? 'step' : 'steps'} · ${mins} of ${p.minutes} min</span></div>
    </section>`}
    ${(met || allDone) && html`<section class="now is-done">
      <${Zh} item=${{ hant: '好了', pinyin: 'hǎo le' }} size="card" pinyin="always" contour />
      <p class="kicker">${mins} ${mins === 1 ? 'minute' : 'minutes'} today${t.reviews ? ` · ${t.reviews} reviews` : ''}</p>
      <h2>That’s today, ${p.name || 'friend'}.</h2>
      <p class="now-sub">${allDone ? 'Every step is finished. It will all be here tomorrow.' : `You reached your ${p.minutes} minutes. Anything more is a bonus, and it will keep until tomorrow.`}</p>
      ${next && html`<button class="btn btn-soft btn-wide" onClick=${() => nav(next.go)}>One more: ${heroTitle} · ${next.min} min</button>`}
      <div class="now-meter"><${Progress} value=${Math.min(1, mins / Math.max(1, p.minutes))} /><span>${met ? `${p.minutes} minute goal met` : `${mins} of ${p.minutes} min today`}</span></div>
    </section>`}

    ${line && html`<button class="aside say-line" onClick=${() => say(person(line.hant), { id: line.id })}>
      <span class="aside-text"><span class="kicker">A line to try on ${p.partner || 'her'} today</span>
        <${Zh} item=${line} size="small" pinyin="always" /><span class="muted">${en(line)}</span></span>
      <span class="round" aria-hidden="true"><${Icon} name="speaker" size=${22} /></span></button>`}

    ${steps.length > 0 && (met || allDone) && html`<section>
      <div class="section-head"><h2>Today’s session</h2><span>${doneN} of ${steps.length} done</span></div>
      <div class="now is-plan is-flat">${route(false)}</div>
    </section>`}

    <section>
      <div class="section-head"><h2>This week</h2><span>${weekOn} of 7 days</span></div>
      <div class="week" role="img" aria-label=${`Practised on ${weekOn} of 7 days this week`}>${week.map(d => html`<div class=${'day' + (d.on ? ' is-on' : '') + (d.met ? ' is-met' : '') + (d.today ? ' is-today' : '') + (d.future ? ' is-future' : '')}><i></i><span>${d.letter}</span></div>`)}</div>
      <p class="footnote">${all > 0 ? `${all} ${all === 1 ? 'day' : 'days'} of practice so far${run > 1 ? `, ${run} in a row` : ''}. A day off never undoes them.` : 'Your first day starts whenever you are ready.'}${weak.length > 0 ? ` The plan leans on ${weak.map(k => SKILL_LABEL[k].toLowerCase()).join(' and ')} this week, based on your results.` : ''}</p>
    </section>

    ${pc.status !== 'none' && html`<section>
      <div class="section-head"><h2>The goal</h2>${pc.daysLeft != null && html`<span>${pc.daysLeft} days to go</span>`}</div>
      <button class="goal" onClick=${() => nav('/progress')}>
        <p class="goal-title">${GOALS[p.targetLevel] || 'Reach my level'}</p>
        <p class="muted">${p.targetDate ? 'By ' + fmt(p.targetDate) : 'No date set'} · ${pc.done} of ${pc.total} units</p>
        <${Progress} value=${pc.total ? pc.done / pc.total : 0} />
        <p class="goal-pace">${pc.status === 'on-track' ? `On pace. About ${pc.unitsPerWeek} units a week gets you there.`
          : pc.status === 'done' ? 'Every unit toward your goal is finished. Keep reviewing and take the level test.'
          : `At ${p.minutes} minutes a day you would arrive around ${fmt(pc.finishDate)}. To make ${fmt(p.targetDate)}, it is about ${pc.needPerDay} minutes a day.`}</p>
      </button>
      ${(pc.status === 'tight' || pc.status === 'behind') && html`<button class="btn btn-ghost link" onClick=${() => nav('/settings')}>Adjust the date or the minutes<${Icon} name="chevron-right" size=${16} /></button>`}
    </section>`}

    ${unit && unit.mission && html`<section class="aside mission"><p class="kicker">This week’s mission</p><p class="mission-text">${person(unit.mission, 'en')}</p></section>`}
  </div>`;
}
