import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { getState } from '../store.js';
import { Icon, Header, Finish, nav } from '../ui.js';
import { getBackup, subscribeBackup, backupReady, backupOn, turnOn, turnOff, askedLater, saveNow, isSaving, upToDate, checkReady,
  findBackup, applyBackup, localHasProgress, localSummary, showCode, cleanCode, validCode, CODE_LEN } from '../backup.js';

// Signs for the three moments, set like every other finished thing in the app: the words with their tone line.
const SAFE = { hant: '放心', pinyin: 'fàng xīn' }, BACK = { hant: '歡迎回來', pinyin: 'huān yíng huí lái' };

export function useBackup() {
  const [, tick] = useState(0);
  useEffect(() => subscribeBackup(() => tick(x => x + 1)), []);
  return getBackup();
}

function when(ms) {
  if (!ms) return 'not yet';
  const d = new Date(ms), mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + (mins === 1 ? ' minute ago' : ' minutes ago');
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return 'today at ' + time;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) + ' at ' + time;
}
const shareText = code => `My Coopanese recovery code: ${showCode(code)}\nOn a new phone, open Coopanese, tap “I have a recovery code” and type it in.`;

// The code, large enough to copy down, with two ways to get it off the phone.
function CodeCard({ code }) {
  const [said, setSaid] = useState('');
  const copy = async () => { try { await navigator.clipboard.writeText(showCode(code)); setSaid('Copied.'); } catch (e) { setSaid('Could not copy. Write it down instead.'); } };
  const send = async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({ text: shareText(code) }); setSaid('Keep it somewhere you can reach without this phone.'); } catch (e) { /* closed the share sheet */ }
  };
  return html`<div class="group pad code-card">
    <p class="code-big" aria-label=${'Recovery code ' + showCode(code).split('').join(' ')}>${showCode(code)}</p>
    <p class="muted">This code brings your progress back on a new phone. Keep it somewhere other than this phone: a message to yourself, a note, or a screenshot in your photos.</p>
    <div class="pair"><button class="btn btn-soft" onClick=${send}>Send to myself</button><button class="btn btn-soft" onClick=${copy}>Copy</button></div>
    ${said && html`<p class="opt-hint" role="status">${said}</p>`}
  </div>`;
}
const PRIVACY = 'The copy holds your progress, your goal and the names you entered. It is kept privately by the builder of Coopanese and shared with no one. No recordings are part of it.';

// Offered once when the app opens, after backup becomes available.
export function BackupIntro({ onDone }) {
  const [phase, setPhase] = useState('ask'), [arrived, setArrived] = useState(false);
  const b = useBackup();
  const start = async () => { if (phase !== 'ask') return; setPhase('working'); setArrived(await turnOn()); setPhase('done'); };
  if (phase === 'done') return html`<${Finish} sign=${SAFE} signEn="rest easy" title="Backup is on"
    body=${arrived ? 'A copy of your progress is saved, and Coopanese will keep it up to date by itself from now on.' : 'Coopanese will send the first copy as soon as it has a connection, and keep it up to date by itself from then on.'}
    primary="Done" onPrimary=${onDone}>
    <div class="section-head"><h2>Your recovery code</h2></div><${CodeCard} code=${b.code} /></${Finish}>`;
  return html`<${Finish} sign=${SAFE} signEn="rest easy" title="Keep your progress safe"
    body="Right now your progress lives only on this phone. Turn on backup and Coopanese quietly keeps a copy as you learn. If this phone is ever lost or replaced, a personal code brings everything back."
    primary=${phase === 'working' ? 'Turning on…' : 'Turn on backup'} onPrimary=${start} more="Not now" onMore=${() => { askedLater(); onDone(); }}>
    <p class="footnote">${PRIVACY} It is free, and you can stop it in Settings.</p></${Finish}>`;
}

// Settings, Backup.
export function Backup() {
  const b = useBackup(); const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  useEffect(() => { if (!backupReady()) checkReady(); }, []);
  const on = async () => { setBusy(true); const ok = await turnOn(); setBusy(false); setMsg(ok ? '' : 'Backup is on. The first copy goes up as soon as there is a connection.'); };
  const now = async () => { setBusy(true); setMsg(''); try { await saveNow({ force: true }); } catch (e) { setMsg('Could not reach the backup just now. Coopanese will keep trying by itself.'); } setBusy(false); };
  const off = () => { if (confirm('Stop backing up this phone? The copy saved so far is kept, and your code still restores it.')) { turnOff(); setMsg(''); } };
  if (!backupReady() && !backupOn()) return html`<div class="screen backup"><${Header} title="Backup" onBack=${() => nav('/settings')} />
    <p class="note">Automatic backup is not available yet. Your progress is saved on this phone as always.</p></div>`;
  if (!backupOn()) return html`<div class="screen backup"><${Header} title="Backup" onBack=${() => nav('/settings')} sub="Your progress lives only on this phone." />
    <section><div class="group pad"><p>Turn on backup and Coopanese quietly keeps a copy as you learn. If this phone is ever lost or replaced, a personal code brings everything back.</p>
      <p class="opt-hint">${PRIVACY}</p></div>
    <button class=${'btn btn-primary btn-wide btn-lg' + (busy ? ' is-busy' : '')} disabled=${busy} onClick=${on}>${busy ? 'Turning on…' : 'Turn on backup'}</button>
    <button class="btn btn-ghost btn-wide" onClick=${() => nav('/restore')}>I have a recovery code</button></section>
    ${msg && html`<p class="note" role="status">${msg}</p>`}</div>`;
  const fresh = upToDate(), working = busy || isSaving();
  const stale = !fresh && b.errAt && Date.now() - b.errAt > 3 * 86400000;
  return html`<div class="screen backup"><${Header} title="Backup" onBack=${() => nav('/settings')} sub="Coopanese keeps a copy of your progress as you learn. There is nothing you need to do." />
    <section><div class="group pad">
      <div class="backup-state"><span class=${'mark ' + (fresh ? 'ok' : 'no')}><${Icon} name=${fresh ? 'check' : 'tilde'} size=${20} weight=${2.4} /></span>
        <span class="step-text"><b role="status">${working ? 'Saving a copy…' : fresh ? 'Up to date' : b.rev ? 'Changes waiting to be saved' : 'Waiting to send the first copy'}</b>
          <small>${b.rev ? 'Last copy saved ' + when(b.savedAt) : 'It goes as soon as there is a connection.'}</small></span></div>
      ${stale && html`<p class="note warn">The backup has not gone through since ${when(b.errAt)}. Your progress is safe on this phone. Check the connection and tap Back up now.</p>`}
      <button class=${'btn btn-soft btn-wide' + (working ? ' is-busy' : '')} disabled=${working} onClick=${now}>Back up now</button></div></section>
    <section><div class="section-head"><h2>Your recovery code</h2></div><${CodeCard} code=${b.code} /></section>
    <section><div class="group"><button class="row-link" onClick=${() => nav('/restore')}><span class="step-text"><b>Restore from a code</b><small>Bring in progress saved from another phone</small></span><${Icon} name="chevron-right" size=${20} /></button></div>
      <button class="btn btn-ghost btn-wide danger" onClick=${off}>Stop backing up this phone</button></section>
    ${msg && html`<p class="note" role="status">${msg}</p>`}
    <p class="footnote">${PRIVACY}</p></div>`;
}

const WHY = {
  code: `A recovery code has ${CODE_LEN} letters and numbers. It never uses 0, 1 or the letters I, L, O and U.`,
  none: 'No backup matches that code. Check each character against the one you saved.',
  limit: 'Too many tries for today. Please try again tomorrow.',
  offline: 'Could not reach the backup just now. Check the connection and try again.',
  off: 'Backup is not available yet.',
};

// Typing a recovery code: on a new phone (reached from the first screen) or from Settings.
export function Restore() {
  const [text, setText] = useState(''), [phase, setPhase] = useState('type'), [found, setFound] = useState(null), [why, setWhy] = useState(''), [res, setRes] = useState(null);
  const started = getState().profile.onboarded, mine = localHasProgress();
  const code = cleanCode(text).slice(0, CODE_LEN);
  const look = async () => {
    if (phase === 'looking') return; setWhy('');
    if (!validCode(code)) return setWhy(WHY.code);
    setPhase('looking'); const out = await findBackup(code);
    if (!out.ok) { setWhy(WHY[out.error] || 'Something went wrong. Please try again in a little while.'); return setPhase('type'); }
    setFound(out); setPhase('found');
  };
  const bring = () => { setRes(applyBackup(found)); setPhase('done'); window.scrollTo(0, 0); };
  if (phase === 'done') return html`<${Finish} sign=${BACK} signEn="welcome back" title=${res.combined ? 'Everything is together' : 'Everything is back'}
    body=${res.combined ? 'The backup and what was on this phone are now one. Nothing was removed, and Coopanese keeps backing it up by itself.' : 'Your words, units, tests and plan are on this phone again, and Coopanese keeps backing them up by itself.'}
    primary="Continue" onPrimary=${() => nav('/today')} />`;
  const s = found && found.summary, here = mine && localSummary();
  return html`<div class="screen backup restore"><${Header} title="Restore your progress" onBack=${() => nav(started ? '/backup' : '/today')} sub="Type the recovery code you saved when you turned on backup." />
    ${phase !== 'found' && html`<section><div class="group pad">
      <label class="field"><span class="label">Recovery code</span>
        <input class="code-input" type="text" value=${showCode(code)} placeholder="XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck=${false} inputmode="text" enterkeyhint="go"
          onInput=${e => { setText(e.target.value); setWhy(''); }} onKeyDown=${e => { if (e.key === 'Enter') look(); }} /></label>
      ${why && html`<p class="note warn" role="alert">${why}</p>`}</div>
      <button class=${'btn btn-primary btn-wide btn-lg' + (phase === 'looking' ? ' is-busy' : '')} disabled=${code.length < CODE_LEN || phase === 'looking'} onClick=${look}>${phase === 'looking' ? 'Looking…' : 'Find my backup'}</button>
      <p class="footnote">Lost the code? Ask the person who set Coopanese up for you. They can look it up.</p></section>`}
    ${phase === 'found' && html`<section><div class="group pad">
      <p class="kicker">Found it</p><h2 class="found-name">${found.name ? found.name + '’s progress' : 'Your progress'}</h2>
      <dl class="facts"><div><dt>words met</dt><dd>${s.words}</dd></div><div><dt>units done</dt><dd>${s.unitsDone}</dd></div><div><dt>days of practice</dt><dd>${s.days}</dd></div></dl>
      <p class="muted">Last saved ${found.savedAt ? when(new Date(found.savedAt).getTime()) : 'some time ago'}.</p>
      ${mine && html`<p class="note">This phone already has progress of its own (${here.words} ${here.words === 1 ? 'word' : 'words'} met). Restoring combines the two. Nothing is removed, and the name, goal and settings come from the backup.</p>`}</div>
      <button class="btn btn-primary btn-wide btn-lg" onClick=${bring}>${mine ? 'Combine and restore' : 'Restore'}</button>
      <button class="btn btn-ghost btn-wide" onClick=${() => { setFound(null); setPhase('type'); }}>Use a different code</button></section>`}
  </div>`;
}
