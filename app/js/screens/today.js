import { html } from '../vendor/preact-htm.js';
import { today, streak, parseDay, dayKey, daysBetween } from '../store.js';
import { C, person, metSentences } from '../content.js';
import { pace, nextUnit, unitProgress, weakest, SKILL_LABEL, estimate } from '../plan.js';
import { dueCards, freshCards, relearning } from '../srs.js';
import { Icon, Ring, Progress, nav, useStore } from '../ui.js';
import { feedbackOn } from '../feedback.js';

function greeting() { const h = new Date().getHours(); return h < 11 ? ['早安', 'Good morning'] : h < 18 ? ['午安', 'Good afternoon'] : ['晚安', 'Good evening']; }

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
  if (Object.keys(st.cards).length >= 4 && (weak.includes('tones') || m >= 20)) steps.push({ key: 'tones', icon: 'waveform', title: 'Tone ear training', sub: weak.includes('tones') ? 'Your results say tones need work' : '10 quick rounds', go: '/tones', min: 2 });
  return steps.map(s => ({ ...s, done: !!t.steps[s.key] }));
}

export function Today() {
  const st = useStore(); const p = st.profile; const t = today();
  const [zh, enGreet] = greeting(); const pc = pace(); const steps = sessionSteps(st);
  const mins = Math.floor(t.sec / 60); const unit = nextUnit(); const est = estimate();
  const next = steps.find(s => !s.done);
  const dateStr = p.targetDate ? parseDay(p.targetDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  const statusText = { 'on-track': 'On track', tight: 'A little behind', behind: 'Behind the plan', done: 'Goal reached', none: '' }[pc.status];
  return html`<div class="screen">
    <div class="top-row"><div><p class="label">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h1><span lang="zh-Hant" class="hz-title">${zh}</span>, ${p.name || 'friend'}</h1></div>
      <div class="top-actions">${feedbackOn() && html`<button class="icon-btn" aria-label="Send feedback" onClick=${() => nav('/feedback')}><${Icon} name="bubble" /></button>`}
        <button class="icon-btn" aria-label="Settings" onClick=${() => nav('/settings')}><${Icon} name="sliders" /></button></div></div>

    <section class="hero">
      <span class="ghost" lang="zh-Hant" aria-hidden="true">${unit && unit.words[0] ? Array.from(unit.words[0].hant)[0] : '學'}</span>
      <div class="hero-main">
        <${Ring} value=${mins / Math.max(1, p.minutes)} size=${104} label=${mins} sub=${'of ' + p.minutes + ' min'} />
        <div class="hero-text">
          <p class="hero-kicker">${enGreet}</p>
          <p class="hero-title">${mins >= p.minutes ? 'Today is done. 加油!' : next ? next.title : 'All caught up'}</p>
          <div class="hero-stats"><span><${Icon} name="flame" size=${18} /> ${streak()} day${streak() === 1 ? '' : 's'}</span>
            ${pc.daysLeft != null && html`<span><${Icon} name="calendar" size=${18} /> ${pc.daysLeft} days to ${dateStr}</span>`}</div>
        </div>
      </div>
      ${next && html`<button class="btn btn-hero btn-wide" onClick=${() => nav(next.go)}>${t.sec > 30 ? 'Continue' : 'Start today’s session'} <${Icon} name="chevron-right" /></button>`}
    </section>

    ${pc.status !== 'none' && html`<section class="card plan-card" onClick=${() => nav('/progress')}>
      <div class="row between"><span class=${'pill pill-' + pc.status}>${statusText}</span><span class="muted">${pc.done} of ${pc.total} units</span></div>
      <${Progress} value=${pc.total ? pc.done / pc.total : 0} />
      <p class="muted">${pc.status === 'on-track' ? `About ${pc.unitsPerWeek} units a week keeps you on pace for ${est.rows.find(r => r.id === p.targetLevel).tocfl}.`
        : pc.status === 'done' ? 'You finished every unit toward your goal. Keep reviewing and take the level test.'
        : `The goal needs about ${pc.needPerDay} minutes a day. Change the date or the minutes in Settings.`}</p></section>`}

    <h2>Today</h2>
    ${!C.units.length && html`<p class="note">No lessons are loaded yet.</p>`}
    <div class="stack">${steps.map(s => html`<button class=${'step' + (s.done ? ' is-done' : '')} onClick=${() => nav(s.go)}>
      <span class="step-icon">${s.done ? html`<${Icon} name="check" />` : html`<${Icon} name=${s.icon} />`}</span>
      <span class="step-text"><b>${s.title}</b><small>${s.sub}</small></span><span class="muted">${s.min} min</span></button>`)}</div>

    ${unit && unit.mission && html`<section class="card mission"><p class="label">This week’s mission</p><p>${person(unit.mission, 'en')}</p></section>`}
    ${weakest(2).length > 0 && html`<p class="muted small">Leaning on ${weakest(2).map(k => SKILL_LABEL[k].toLowerCase()).join(' and ')} this week, based on your results.</p>`}
  </div>`;
}
