// Automatic backup of saved progress. Once the learner turns it on, a copy of the saved state goes to the relay
// (the same one feedback uses) a little while after anything changes, and again when the app is put away. The
// relay keeps it in a private store under a personal recovery code. On another phone, that code brings it back.
//
// Three promises this file keeps:
//   1. The phone is always the working copy. A backup that fails never gets in the way of learning.
//   2. A restore combines (merge.js) and never replaces: what is on the phone is set aside first and nothing is dropped.
//   3. The backup is never overwritten blindly. Every save names the copy it was built on; if the store holds a
//      different one, the two are combined on the phone and the result is saved.
// The speech key is left out of the copy. Kept apart from the progress save (its own storage key).
import { relayUrl } from './feedback.js';
import { DEMO } from './demo.js';
import { getState, subscribe, replaceState, flush } from './store.js';
import { mergeStates, hasProgress, summarize } from './merge.js';

const KEY = 'coopanese.backup.v1';
const SETTLE = 25 * 1000;      // wait this long after a change before saving
const GAP = 3 * 60 * 1000;     // and save no more often than this while the app is in use
const ASK_AGAIN = 14 * 86400000, MAX_ASKS = 2;
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'; // no 0 1 I L O U: nothing that can be misread
export const CODE_LEN = 12;

// A demo (the address has ?demo) shows sample progress. It must never reach a real backup, in either direction.
const demo = () => DEMO || !!globalThis.__coopDemo;

const BLANK = () => ({ on: false, code: '', rev: '', sig: '', savedAt: 0, ready: false, asked: 0, asks: 0, err: '', errAt: 0 });
let meta = BLANK();
try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved && typeof saved === 'object') meta = { ...meta, ...saved }; } catch (e) { /* start off */ }
const subs = new Set();
function setMeta(patch) { meta = { ...meta, ...patch }; try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* ignore */ } subs.forEach(f => f()); }
export function getBackup() { return meta; }
export function subscribeBackup(f) { subs.add(f); return () => subs.delete(f); }

export function backupReady() { return !demo() && !!relayUrl() && meta.ready; }  // the relay says it can keep backups
export function backupOn() { return !demo() && !!relayUrl() && meta.on && !!meta.code; }
// Whether to offer backup on opening the app: once, and once more two weeks later if the answer was "not now".
export function shouldAsk() {
  return backupReady() && !meta.on && getState().profile.onboarded && meta.asks < MAX_ASKS && Date.now() - meta.asked > ASK_AGAIN;
}
export function askedLater() { setMeta({ asked: Date.now(), asks: meta.asks + 1 }); }

export function cleanCode(text) { return String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
export function validCode(code) { return code.length === CODE_LEN && [...code].every(ch => ALPHABET.includes(ch)); }
export function showCode(code) { return (cleanCode(code).match(/.{1,4}/g) || []).join('-'); }
function newCode() {
  const out = []; const buf = new Uint8Array(1);
  while (out.length < CODE_LEN) { crypto.getRandomValues(buf); if (buf[0] < 240) out.push(ALPHABET[buf[0] % 30]); } // 240 = 8 x 30: every character equally likely
  return out.join('');
}

// What is sent: the saved state without the speech key.
function copyForBackup() {
  const s = JSON.parse(JSON.stringify(getState()));
  if (s.settings) s.settings.azureKey = '';
  return s;
}
// A fingerprint of a copy, to tell whether anything changed since the last save (the stamp moves on every open, so it is left out).
function signature(s) {
  const text = JSON.stringify({ ...s, stamp: 0 }); let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return text.length + ':' + (h >>> 0).toString(36);
}

async function post(body, { keepalive = false } = {}) {
  const text = JSON.stringify(body);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const stop = ctl && setTimeout(() => ctl.abort(), 45000);
  try {
    const res = await fetch(relayUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // a "simple" request: no preflight
      body: text, keepalive: keepalive && text.length < 60000, signal: ctl ? ctl.signal : undefined }); // browsers cap what may outlive the page at 64 KB
    if (!res.ok) throw new Error('relay ' + res.status);
    const out = await res.json().catch(() => null);
    if (!out) throw new Error('relay answered nothing');
    return out;
  } finally { clearTimeout(stop); }
}

// Asks the relay whether it keeps backups yet. Until it says yes, nothing about backup shows in the app.
export async function checkReady() {
  if (demo() || !relayUrl()) return false;
  try { const out = await post({ op: 'hello', v: 1 }); if (!!out.backup !== meta.ready) setMeta({ ready: !!out.backup }); } catch (e) { /* offline: keep what we knew */ }
  return meta.ready;
}

let saving = null, timer = null, retryIn = 60 * 1000;
function plan(wait) { clearTimeout(timer); timer = setTimeout(() => { timer = null; saveNow().catch(() => {}); }, wait); }
function onChange() { if (backupOn() && !timer) plan(Math.max(SETTLE, meta.savedAt + GAP - Date.now())); }

async function save(opts) {
  flush();
  // An unfinished start has nothing worth keeping, and must never be written over a real backup.
  if (!getState().profile.onboarded) return false;
  let copy = copyForBackup(), sig = signature(copy);
  if (sig === meta.sig && meta.rev && !opts.force) return true;
  const send = (base, state) => post({ op: 'save', v: 1, code: meta.code, base: base || null, name: state.profile.name || '', summary: summarize(state), state }, opts);
  let out = await send(meta.rev, copy);
  if (!out.ok && out.error === 'conflict' && out.state && out.rev) {
    // The store holds a copy this phone did not build on (another phone, or a save whose answer never arrived).
    // Combine the two here, keep the result on the phone, and save that.
    const key = getState().settings.azureKey;
    const merged = mergeStates(getState(), out.state);
    merged.settings.azureKey = key;
    replaceState(merged, true);
    copy = copyForBackup(); sig = signature(copy);
    out = await send(out.rev, copy);
  }
  if (!out.ok || !out.rev) throw new Error(out.error || 'failed');
  setMeta({ rev: out.rev, sig, savedAt: Date.now(), err: '', errAt: 0 });
  return true;
}
// Saves now if anything changed. Safe to call often; resolves true when the backup is up to date.
export function saveNow(opts = {}) {
  if (!backupOn()) return Promise.resolve(false);
  if (saving) return saving;
  saving = save(opts).then(ok => { retryIn = 60 * 1000; return ok; }, e => {
    const err = e && e.name === 'AbortError' ? 'timeout' : (e && e.message) || 'failed';
    setMeta({ err, errAt: meta.errAt || Date.now() });
    if (!timer) plan(retryIn); retryIn = Math.min(retryIn * 2, 30 * 60 * 1000); // offline or relay busy: try again, less and less often
    throw e;
  }).finally(() => { saving = null; subs.forEach(f => f()); });
  subs.forEach(f => f()); // a screen showing the backup follows a save from start to end
  return saving;
}
export function isSaving() { return !!saving; }
export function upToDate() { return backupOn() && !!meta.rev && signature(copyForBackup()) === meta.sig; }

// Turns backup on for this phone: makes the personal code and sends the first copy straight away.
// Resolves true when that copy has arrived; false means it is on and the copy will go when there is a connection.
export async function turnOn() {
  if (demo() || !relayUrl()) return false;
  if (!meta.on || !meta.code) setMeta({ on: true, code: newCode(), rev: '', sig: '', savedAt: 0, err: '', errAt: 0 });
  try { return await saveNow({ force: true }); } catch (e) { return false; }
}
// Stops backing up this phone. The copy already in the store stays there and the code still restores it.
export function turnOff() { clearTimeout(timer); timer = null; setMeta({ on: false, code: '', rev: '', sig: '', savedAt: 0, err: '', errAt: 0 }); }

// Looks a backup up by its code. Resolves { ok, state, rev, savedAt, name, summary } or { ok: false, error }.
// error: 'code' (not a possible code), 'none' (no backup under it), 'limit', 'offline', or what the relay said.
export async function findBackup(text) {
  const code = cleanCode(text);
  if (demo() || !relayUrl()) return { ok: false, error: 'off' };
  if (!validCode(code)) return { ok: false, error: 'code' };
  let out;
  try { out = await post({ op: 'load', v: 1, code }); } catch (e) { return { ok: false, error: 'offline' }; }
  if (!out.ok) return { ok: false, error: out.error === 'bad' ? 'off' : out.error || 'failed' };
  if (!out.state || out.state.version !== 1 || !out.state.profile) return { ok: false, error: 'none' };
  return { ok: true, code, state: out.state, rev: out.rev, savedAt: out.savedAt, name: out.name || out.state.profile.name || '', summary: summarize(out.state) };
}
// Brings a found backup onto this phone. If the phone already has progress the two are combined (the backup's
// name, goal and settings win) and what was here is set aside first. From then on this phone backs up under that code.
export function applyBackup(found) {
  const mine = getState(), had = hasProgress(mine), key = mine.settings.azureKey, region = mine.settings.azureRegion;
  const merged = mergeStates(mine, found.state, { prefer: 'theirs' });
  if (key) { merged.settings.azureKey = key; merged.settings.azureRegion = region || merged.settings.azureRegion; } // the copy never carries the key
  replaceState(merged, had);
  clearTimeout(timer); timer = null;
  // On a phone that had nothing, what is here now is the backup itself. A combined copy is new and still has to be saved.
  setMeta({ on: true, code: found.code, rev: found.rev || '', sig: had ? '' : signature(copyForBackup()), savedAt: had ? 0 : Date.now(), ready: true, err: '', errAt: 0 });
  if (had) saveNow().catch(() => {}); // the combined copy is new: keep it too
  return { combined: had };
}
export function localSummary() { return summarize(getState()); }
export function localHasProgress() { return hasProgress(getState()); }

export function startBackup() {
  if (demo() || !relayUrl()) return;
  subscribe(onChange);
  const wake = () => { if (backupOn() && !upToDate()) saveNow().catch(() => {}); };
  setTimeout(async () => { if (!meta.ready) await checkReady(); wake(); }, getState().profile.onboarded ? 2500 : 0); // a new phone asks at once: the first screen offers a restore
  addEventListener('online', wake);
  // Putting the app away is the moment that matters most: send what changed before the phone suspends the page.
  const leave = () => { if (backupOn() && !upToDate()) saveNow({ keepalive: true }).catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else wake(); });
  addEventListener('pagehide', leave);
}
