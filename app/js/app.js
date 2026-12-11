import { html, render, useState, useEffect } from './vendor/preact-htm.js';
import { getState, update, VOICES } from './store.js';
import { loadContent, C } from './content.js';
import { Icon, ToneLine, nav, useStore } from './ui.js';
import { audioCtx, wakeSound } from './speech.js';
import { Onboarding } from './screens/onboarding.js';
import { Placement } from './screens/placement.js';
import { Today } from './screens/today.js';
import { Learn, Unit, UnitCheck, Family } from './screens/learn.js';
import { Practice, Cards, Speak, Translate, Tones } from './screens/practice.js';
import { TestHub, LevelTest, ProgressScreen, Settings, applyTheme } from './screens/more.js';
import { Feedback } from './screens/feedback.js';
import { feedbackOn, startFeedback } from './feedback.js';
import { DEMO } from './demo.js';
import { DemoBar, DemoOptions, startDemo } from './screens/demo.js';
import { Backup, BackupIntro, Restore, useBackup } from './screens/backup.js';
import { startBackup, shouldAsk } from './backup.js';

// A setup link (#setup=<base64 json>) carries the speech key so the learner never has to type it.
function readSetupLink() {
  const m = location.hash.match(/^#setup=(.+)$/);
  if (!m) return;
  try {
    const d = JSON.parse(atob(decodeURIComponent(m[1])));
    update(s => { if (d.key) s.settings.azureKey = d.key; if (d.region) s.settings.azureRegion = d.region; if (d.voice && VOICES.some(v => v[0] === d.voice)) s.settings.speaker = d.voice; });
  } catch (e) { console.warn('bad setup link'); }
  history.replaceState(null, '', location.pathname + location.search + '#/today');
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/today';
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { path, parts: path.split('/').filter(Boolean), query };
}

const TABS = [['/today', 'home', 'Today'], ['/learn', 'book', 'Learn'], ['/practice', 'cards', 'Practice'], ['/progress', 'chart', 'Progress']];

function App() {
  const st = useStore();
  const [route, setRoute] = useState(parseHash());
  const [ready, setReady] = useState(C.ready);
  const bk = useBackup(); const [intro, setIntro] = useState(false);
  const calm = ['today', 'learn', 'practice', 'progress', undefined].includes(route.parts[0]); // never in the middle of a lesson
  useEffect(() => { if (ready && calm && !intro && shouldAsk()) setIntro(true); }, [ready, calm, bk.ready, st.profile.onboarded]);
  useEffect(() => {
    const on = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    loadContent().then(() => { startDemo(); setReady(true); });
    const unlock = () => { try { audioCtx(); } catch (e) { /* ignore */ } window.removeEventListener('pointerdown', unlock); };
    window.addEventListener('pointerdown', unlock);
    // an iPhone only lets a page start sound from a finished tap: the first one readies the player (see speech.js)
    const wake = () => { wakeSound(); window.removeEventListener('touchend', wake, true); window.removeEventListener('click', wake, true); };
    window.addEventListener('touchend', wake, true); window.addEventListener('click', wake, true);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (!ready) return html`<div class="splash"><${ToneLine} tones=${[1, 2, 3, 4]} w=${36} h=${30} stroke=${4} /></div>`;
  const demoBar = DEMO && html`<${DemoBar} />`;
  const [a, b] = route.parts;
  if (DEMO && a === 'demo') return html`${demoBar}<main class="app"><${DemoOptions} /></main>`;
  if (!DEMO && a === 'restore') return html`<main class="app"><${Restore} /></main>`; // also the way in on a new phone, before any setup
  if (!st.profile.onboarded) return html`${demoBar}<main class="app"><${Onboarding} /></main>`;
  if (intro) return html`<main class="app"><${BackupIntro} onDone=${() => setIntro(false)} /></main>`; // never in a demo: shouldAsk() is false there
  let view, tabs = false;
  switch (a) {
    case 'learn': view = html`<${Learn} />`; tabs = true; break;
    case 'family': view = html`<${Family} />`; break;
    case 'unit': view = html`<${Unit} key=${b} id=${b} />`; break;
    case 'check': view = html`<${UnitCheck} key=${b} id=${b} />`; break;
    case 'practice': view = html`<${Practice} />`; tabs = true; break;
    case 'cards': view = html`<${Cards} key=${route.query.unit || 'all'} query=${route.query} />`; break;
    case 'speak': view = html`<${Speak} query=${route.query} />`; break;
    case 'translate': view = html`<${Translate} query=${route.query} />`; break;
    case 'tones': view = html`<${Tones} />`; break;
    case 'test': view = html`<${TestHub} />`; break;
    case 'leveltest': view = html`<${LevelTest} key=${b} id=${b} />`; break;
    case 'placement': view = html`<${Placement} />`; break;
    case 'progress': view = html`<${ProgressScreen} />`; tabs = true; break;
    case 'settings': view = html`<${Settings} />`; break;
    case 'backup': view = html`<${Backup} />`; break;
    case 'feedback': view = feedbackOn() ? html`<${Feedback} />` : html`<${Today} />`; tabs = !feedbackOn(); break;
    default: view = html`<${Today} />`; tabs = true;
  }
  const active = '/' + (a || 'today');
  return html`${demoBar}<main class=${'app' + (tabs ? ' has-tabs' : '')}>${view}
    ${tabs && html`<div class="scroll-edge" aria-hidden="true"></div><nav class="tabbar" aria-label="Main">${TABS.map(([go, icon, label]) => html`<button class=${active === go ? 'is-on' : ''} aria-current=${active === go ? 'page' : null} onClick=${() => nav(go)}><${Icon} name=${icon} size=${24} weight=${active === go ? 2.1 : 1.8} /><span>${label}</span></button>`)}</nav>`}
  </main>`;
}

readSetupLink();
applyTheme(getState().settings.theme);
startFeedback();
startBackup();
render(html`<${App} />`, document.getElementById('root'));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
