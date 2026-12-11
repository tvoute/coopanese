import { html, useState } from '../vendor/preact-htm.js';
import { getState, update, dayKey, LEVELS } from '../store.js';
import { C } from '../content.js';
import { pace } from '../plan.js';
import { Icon, Zh, nav } from '../ui.js';
import { backupReady } from '../backup.js';
import { useBackup } from './backup.js';

// The classic first lesson in tones: one syllable, four words.
const FOUR = [['媽', 'mā', 'mother'], ['麻', 'má', 'hemp'], ['馬', 'mǎ', 'horse'], ['罵', 'mà', 'to scold']];

export const RELATIVES = [
  ['mother', 'Her mother'], ['father', 'Her father'], ['older_sister', 'Older sister'], ['younger_sister', 'Younger sister'],
  ['older_brother', 'Older brother'], ['younger_brother', 'Younger brother'], ['grandmother_maternal', "Grandmother (mum's side)"], ['grandfather_maternal', "Grandfather (mum's side)"],
  ['grandmother_paternal', "Grandmother (dad's side)"], ['grandfather_paternal', "Grandfather (dad's side)"], ['aunt', 'Aunts'], ['uncle', 'Uncles'],
  ['cousin', 'Cousins'], ['sibling_spouse', "A sibling's husband or wife"], ['niece_or_nephew', 'Nieces or nephews'], ['child', 'Children'],
];
export const GOALS = {
  novice2: 'Greet everyone, introduce myself and order a drink',
  level1: 'Order a meal with confidence and answer the relatives’ usual questions',
  level2: 'Follow and join simple family conversation',
  level3: 'Tell stories and give opinions',
};

function addMonths(n) { const d = new Date(); d.setMonth(d.getMonth() + n); return dayKey(d); }

export function PlanFields({ p, set }) {
  const presets = [[3, '3 months'], [6, '6 months'], [12, '1 year']];
  return html`
    <div class="opt"><label class="field"><span class="label">Date to aim for</span>
      <input type="date" value=${p.targetDate} min=${dayKey()} onInput=${e => set({ targetDate: e.target.value })} /></label>
    <div class="chips">${presets.map(([m, l]) => html`<button class=${'chip' + (p.targetDate === addMonths(m) ? ' is-on' : '')} aria-pressed=${p.targetDate === addMonths(m)} onClick=${() => set({ targetDate: addMonths(m) })}>${l}</button>`)}</div></div>
    <div class="opt"><span class="label">By then I want to</span>
    <div class="options" role="radiogroup">${Object.entries(GOALS).map(([id, text]) => html`<button role="radio" aria-checked=${p.targetLevel === id} class=${'option' + (p.targetLevel === id ? ' is-on' : '')} onClick=${() => set({ targetLevel: id })}>
      <span class="option-text"><b>${text}</b><small>${LEVELS.find(l => l.id === id).tocfl} · ${LEVELS.find(l => l.id === id).cefr}</small></span><i class="radio"></i></button>`)}</div></div>`;
}
export function MinutesField({ p, set }) {
  return html`<div class="opt minutes"><span class="label">Minutes a day</span>
    <p class="minutes-num"><span class="numeral">${p.minutes}</span> <span class="muted">minutes a day</span></p>
    <input type="range" min="5" max="90" step="5" value=${p.minutes} onInput=${e => set({ minutes: Number(e.target.value) })} aria-label="Minutes a day" style=${{ '--v': (p.minutes - 5) / 85 }} />
    <div class="chips">${[5, 10, 15, 20, 30, 45].map(m => html`<button class=${'chip' + (p.minutes === m ? ' is-on' : '')} aria-pressed=${p.minutes === m} onClick=${() => set({ minutes: m })}>${m}</button>`)}</div></div>`;
}
export function PaceNote() {
  if (!C.ready) return null;
  const pc = pace(); const p = getState().profile;
  if (pc.status === 'none' || pc.status === 'done') return null;
  const fmt = k => new Date(k + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  // said plainly, without alarm: both numbers, and the choice stays his
  return html`<p class=${'note' + (pc.status === 'on-track' ? ' ok' : '')}>${pc.status === 'on-track'
    ? `That fits. ${pc.left} units in ${pc.daysLeft} days is about ${pc.unitsPerWeek} a week, and ${p.minutes} minutes a day covers it.`
    : `At ${p.minutes} minutes a day you would get there around ${fmt(pc.finishDate)}. About ${pc.needPerDay} minutes a day reaches it by ${fmt(p.targetDate)}. Either is fine, and you can change it any time.`}</p>`;
}

export function Onboarding() {
  const [step, setStep] = useState(0);
  useBackup(); // the way back in for someone with a recovery code shows once the relay says backup exists
  const st = getState(); const p = st.profile;
  const set = patch => update(s => Object.assign(s.profile, patch));
  const kin = Object.fromEntries((C.kinship || []).map(k => [k.key, k.label_en]));
  const opts = C.profileOptions || {};
  const countries = opts.home_country || opts.home_countries || [], jobs = opts.job || opts.jobs || [];
  const steps = ['welcome', 'names', 'family', ...(countries.length || jobs.length ? ['about'] : []), 'goal', 'minutes', 'start'];
  const name = steps[step];
  const next = () => { setStep(Math.min(steps.length - 1, step + 1)); window.scrollTo(0, 0); };
  const toggle = key => set({ relatives: p.relatives.includes(key) ? p.relatives.filter(k => k !== key) : [...p.relatives, key] });
  const finish = test => {
    update(s => { s.profile.onboarded = true; s.profile.startDate = dayKey(); if (!s.profile.targetDate) s.profile.targetDate = addMonths(6); });
    nav(test ? '/placement' : '/today');
  };
  const canNext = name !== 'names' || p.name.trim();
  return html`<div class=${'onb onb-' + name}>
    ${step > 0 && html`<div class="onb-top"><button class="icon-btn" aria-label="Back" onClick=${() => setStep(step - 1)}><${Icon} name="chevron-left" /></button>
      <div class="dots" role="img" aria-label=${`Step ${step} of ${steps.length - 1}`}>${steps.slice(1).map((s, i) => html`<i class=${i < step ? 'on' : ''}></i>`)}</div><span class="nav-pad"></span></div>`}
    <div class="onb-body" key=${name}>
    ${name === 'welcome' && html`<div class="welcome"><div class="welcome-sign"><${Zh} item=${{ hant: '大家好', pinyin: 'dà jiā hǎo' }} size="hero" pinyin="always" contour draw />
        <p class="welcome-gloss">“Hello, everyone.” The first thing you will say to her family, in the three tones it takes: falling, high, low.</p></div>
      <h1>Coopanese</h1>
      <p class="lead">Mandarin the way it is spoken in Taiwan, for the family you are joining.</p>
      <p class="muted">A few questions first, so the lessons are about your people and your timeline.</p></div>`}
    ${name === 'names' && html`<h1>Who is learning?</h1><p class="lede">Lessons use these names in the sentences you practise.</p>
      <div class="group pad"><label class="field"><span class="label">Your first name</span><input type="text" value=${p.name} placeholder="Cooper" autocomplete="given-name" onInput=${e => set({ name: e.target.value })} /></label>
      <label class="field"><span class="label">Your fiancée's or partner's name</span><input type="text" value=${p.partner} placeholder="Her name, in English or Chinese" onInput=${e => set({ partner: e.target.value })} /></label></div>`}
    ${name === 'family' && html`<h1>Who will you be talking to?</h1><p class="lede">Pick everyone in her family you expect to meet. You will learn what to call each of them, and lessons skip people who are not there.</p>
      <div class="chips wrap">${RELATIVES.map(([k, l]) => html`<button class=${'chip' + (p.relatives.includes(k) ? ' is-on' : '')} aria-pressed=${p.relatives.includes(k)} onClick=${() => toggle(k)}>${kin[k] || l}</button>`)}</div>`}
    ${name === 'about' && html`<h1>About you</h1><p class="lede">The first things relatives ask. Your answers go into your self-introduction.</p>
      ${countries.length > 0 && html`<div class="opt"><span class="label">Where are you from?</span><div class="chips wrap">${countries.map(o => html`<button class=${'chip' + (p.home_country === o.id ? ' is-on' : '')} aria-pressed=${p.home_country === o.id} onClick=${() => set({ home_country: o.id })}>${o.en}</button>`)}</div></div>`}
      ${jobs.length > 0 && html`<div class="opt"><span class="label">What do you do?</span><div class="chips wrap">${jobs.map(o => html`<button class=${'chip' + (p.job === o.id ? ' is-on' : '')} aria-pressed=${p.job === o.id} onClick=${() => set({ job: o.id })}>${o.en}</button>`)}</div></div>`}`}
    ${name === 'goal' && html`<h1>What are you aiming for?</h1><p class="lede">A trip, a holiday dinner, the wedding. A date makes the plan real.</p><${PlanFields} p=${p} set=${set} />`}
    ${name === 'minutes' && html`<h1>How much time each day?</h1><p class="lede">Short and daily beats long and rare. You can change this any time.</p><${MinutesField} p=${p} set=${set} /><${PaceNote} />`}
    ${name === 'start' && html`<h1>Find your starting point</h1>
      <p class="lede">A short skill test checks your tones, listening, reading, vocabulary and speaking. It sets where you start and what the lessons lean on. It stops as soon as it gets hard.</p>
      <div class="four-tones">${FOUR.map(([hant, pinyin, en]) => html`<div><${Zh} item=${{ hant, pinyin }} size="card" pinyin="always" contour draw /><span>${en}</span></div>`)}</div>
      <p class="muted small four-note">One syllable, four tones, four different words. Coopanese draws the shape of each tone wherever you meet a word, and again when you say it.</p>`}
    </div>
    ${name !== 'start' ? html`<div class="dock onb-foot"><button class="btn btn-primary btn-wide btn-lg" disabled=${!canNext} onClick=${next}>${name === 'welcome' ? 'Get started' : 'Continue'}</button>
        ${name === 'welcome' && backupReady() && html`<button class="btn btn-ghost btn-wide" onClick=${() => nav('/restore')}>I have a recovery code</button>`}</div>`
      : html`<div class="dock onb-foot"><button class="btn btn-primary btn-wide btn-lg" onClick=${() => finish(true)}>Take the skill test</button>
      <button class="btn btn-ghost btn-wide" onClick=${() => finish(false)}>Start from the very beginning</button></div>`}
  </div>`;
}
