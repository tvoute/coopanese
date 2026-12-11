import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { Icon, Header, Finish, nav } from '../ui.js';
import { KINDS, MAX_LEN, sendNote, getNotes, subscribeNotes, loadReplies, flushOutbox } from '../feedback.js';
import { DEMO } from '../demo.js';

const kindLabel = k => (KINDS.find(x => x[0] === k) || KINDS[0])[1];
// The sign-off after a note, set like every other finished thing in the app: the words with their tone line.
const THANKS = { hant: '謝謝', pinyin: 'xiè xie' }, LATER = { hant: '等一下', pinyin: 'děng yī xià' };
const when = iso => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function Feedback() {
  const [kind, setKind] = useState('idea'), [text, setText] = useState(''), [withDetails, setWithDetails] = useState(true);
  const [phase, setPhase] = useState('write'), [last, setLast] = useState(null); // write | sending | done
  const [, tick] = useState(0), [replies, setReplies] = useState({});
  useEffect(() => { loadReplies().then(setReplies); flushOutbox(); return subscribeNotes(() => tick(x => x + 1)); }, []);
  const ready = text.trim().length >= 3;
  const send = async () => { if (!ready || phase === 'sending') return; setPhase('sending'); const n = await sendNote({ kind, text, withDetails }); setLast(n); setText(''); setKind('idea'); setPhase('done'); };

  if (phase === 'done') return html`<${Finish} sign=${last.sent ? THANKS : LATER} signEn=${last.sent ? 'thank you' : 'in a moment'}
    title=${last.sent ? 'Sent' : 'Saved'}
    body=${last.sent ? 'Your note is with the builder of Coopanese. Changes arrive in the app by themselves.' : 'It could not go out just now. Your note is kept on this phone and will send itself the next time Coopanese is open and online.'}
    primary="Done" onPrimary=${() => nav('/today')} more="Write another" onMore=${() => setPhase('write')}>${DEMO && html`<p class="note">Demo: this is what a learner sees, but the note was not sent anywhere.</p>`}</${Finish}>`;

  const notes = getNotes();
  // A demo shows what an answer looks like, under its oldest note.
  const replyTo = n => replies[n.id] || (DEMO && n === notes[notes.length - 1] ? { text: 'Thanks, this is fixed in the latest update. (A sample reply: this is how an answer to a note appears.)' } : null);
  return html`<div class="screen feedback"><${Header} title="Feedback" onBack=${() => nav('/today')} sub="Tell the builder of Coopanese what to fix, add or keep. It goes straight there, and every note is read." />
    ${DEMO && html`<p class="note">Demo: notes written here stay on this device and are not sent.</p>`}
    <section><div class="group pad">
      <div class="field"><span class="label" id="fb-kind">What is it about?</span>
        <div class="chips wrap" role="group" aria-labelledby="fb-kind">${KINDS.map(([k, l]) => html`<button class=${'chip' + (kind === k ? ' is-on' : '')} aria-pressed=${kind === k} onClick=${() => setKind(k)}>${l}</button>`)}</div></div>
      <label class="field"><span class="label">Your note</span>
        <textarea rows="6" maxlength=${MAX_LEN} value=${text} placeholder=${kind === 'bug' ? 'What happened, and where in the app?' : kind === 'content' ? 'Which word or sentence, and what is off?' : kind === 'praise' ? 'What should stay just as it is?' : 'What would make Coopanese better for you?'}
          onInput=${e => setText(e.target.value)}></textarea></label>
      <label class="switch-row"><span class="switch-text"><b>Include app details</b><small>Your level, app version and phone type. No names and no recordings.</small></span>
        <input type="checkbox" class="switch" checked=${withDetails} onChange=${e => setWithDetails(e.target.checked)} /></label>
    </div>
    <button class=${'btn btn-primary btn-wide btn-lg' + (phase === 'sending' ? ' is-busy' : '')} disabled=${!ready || phase === 'sending'} onClick=${send}>${phase === 'sending' ? 'Sending…' : 'Send'}</button></section>
    ${notes.length > 0 && html`<section><div class="section-head"><h2>Your notes</h2></div>
      <div class="group">${notes.map(n => html`<div class="fb-note" key=${n.id}>
        <p class="fb-meta"><span>${kindLabel(n.kind)} · ${when(n.at)}</span><span class=${n.sent ? 'fb-sent' : 'fb-waiting'}>${n.sent ? html`<${Icon} name="check" size=${14} weight=${2.4} />Sent` : 'Waiting to send'}</span></p>
        <p class="fb-text">${n.text}</p>
        ${replyTo(n) && html`<div class="note fb-reply"><span class="label">Reply${replyTo(n).date ? ' · ' + when(replyTo(n).date) : ''}</span><p>${replyTo(n).text}</p></div>`}
      </div>`)}</div></section>`}
  </div>`;
}
