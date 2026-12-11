// The demo's own controls: a strip above every screen and one options screen. Only ever drawn in a demo (?demo).
import { html, useState } from '../vendor/preact-htm.js';
import { Icon, Header, nav } from '../ui.js';
import { C } from '../content.js';
import { resetAll, loadState, getState, update } from '../store.js';
import { DEMO, SAMPLES, buildSample, loadedSample, markSample, realAppUrl, samplePartnerDue, samplePartnerDone } from '../demo.js';

// Start the demo again as one of the sample learners. Replaces whatever the demo held; a learner's progress is in other storage.
export function startSample(kind) {
  const data = buildSample(kind, C);
  if (data) loadState(data); else resetAll();
  markSample(kind); samplePartnerDone();
}
// First visit: begin as the learner three weeks in, the most telling place to look around from.
export function startDemo() {
  if (!DEMO) return;
  if (!loadedSample()) return startSample('weeks');
  if (samplePartnerDue()) { if (getState().profile.partner === 'Mei') update(s => { s.profile.partner = 'Ashlee'; }); samplePartnerDone(); } // a demo from before the sample's fiancée was renamed
}

// Opened from a Home Screen icon: there is no address bar, so nowhere to leave to.
const installed = () => !!(navigator.standalone || (globalThis.matchMedia && matchMedia('(display-mode: standalone)').matches));
const sampleTitle = () => { const s = loadedSample(); return (SAMPLES.find(x => x.id === (s && s.kind)) || SAMPLES[1]).title; };

export function DemoBar() {
  return html`<button class="demo-bar" onClick=${() => nav('/demo')}><span><b>Demo</b> · ${sampleTitle()}</span><span class="demo-bar-go">Options<${Icon} name="chevron-right" size=${14} weight=${2.2} /></span></button>`;
}

export function DemoOptions() {
  const [, tick] = useState(0); const cur = loadedSample();
  const pick = id => { startSample(id); tick(x => x + 1); nav('/today'); };
  return html`<div class="screen demo"><${Header} title="Demo" onBack=${() => nav('/today')} sub="A sample learner for looking around. Nothing here touches anyone's real progress, and feedback notes written here are not sent." />
    <section><div class="section-head"><h2>Sample learner</h2></div>
      <div class="group">${SAMPLES.map(s => html`<button class="row-link" key=${s.id} aria-pressed=${!!cur && cur.kind === s.id} onClick=${() => pick(s.id)}>
        <span class=${'unit-num' + (cur && cur.kind === s.id ? ' is-done' : '')}>${cur && cur.kind === s.id && html`<${Icon} name="check" size=${16} weight=${2.4} />`}</span>
        <span class="step-text"><b>${s.title}</b><small>${s.body}</small></span><${Icon} name="chevron-right" size=${20} /></button>`)}</div>
      <p class="footnote">Choosing one starts it fresh, dated back from today. Choose the same one again to start over.</p></section>
    ${!installed() && html`<section><div class="section-head"><h2>On your Home Screen</h2></div><div class="group pad">
      <p class="muted">On an iPhone, open this page in Safari, tap Share, then Add to Home Screen. The icon is named Coopanese Demo and always opens the demo.</p></div></section>
    <section><div class="section-head"><h2>The real app</h2></div><div class="group pad">
      <p class="muted">Leaving opens Coopanese the way a learner gets it on this device: your own empty start, and feedback notes that really are sent. Open the demo link again to come back; the demo is kept as you left it.</p>
      <button class="btn btn-soft btn-wide" onClick=${() => { location.href = realAppUrl(); }}>Leave the demo</button></div></section>`}
  </div>`;
}
