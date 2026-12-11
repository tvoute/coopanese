// Feedback notes. A note is kept on the phone first, then posted to the relay; if the phone is offline it
// waits and is sent the next time the app is open with a connection. Kept apart from the progress save
// (its own storage key), so backups and restores never touch it.
import { FEEDBACK_URL } from './config.js';
import { getState } from './store.js';
import { C } from './content.js';
import { estimate } from './plan.js';
import { DEMO, storageKey } from './demo.js';

const KEY = storageKey('coopanese.feedback.v1');
const KEEP = 20, MAX_TRIES = 12;
export const MAX_LEN = 2000;
export const KINDS = [['idea', 'An idea'], ['bug', 'Something broke'], ['content', 'A lesson or word'], ['praise', 'Something I like']];

// Tests set globalThis.__coopFeedbackUrl: a stand-in relay, or '' to switch feedback off.
const relay = () => globalThis.__coopFeedbackUrl !== undefined ? globalThis.__coopFeedbackUrl : FEEDBACK_URL;
export const relayUrl = relay; // the progress backup (backup.js) talks to the same relay
export function feedbackOn() { return !!relay(); }

let notes = [];
try { const saved = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(saved)) notes = saved; } catch (e) { /* start empty */ }
const subs = new Set();
function save() { try { localStorage.setItem(KEY, JSON.stringify(notes)); } catch (e) { /* ignore */ } subs.forEach(f => f()); }
export function getNotes() { return notes; }
export function subscribeNotes(f) { subs.add(f); return () => subs.delete(f); }

function newId() { const a = new Uint8Array(9); crypto.getRandomValues(a); return Array.from(a, x => x.toString(36).padStart(2, '0')).join(''); }

// What "Include app details" sends: enough to reproduce a problem, nothing that names anyone.
export async function appDetails() {
  const st = getState(); const d = {};
  try { d.build = (await (await fetch('precache.json')).json()).version; } catch (e) { d.build = 'unknown'; }
  try { const est = estimate(); d.level = est.working.tocfl; } catch (e) { /* lessons not loaded */ }
  d.unitsDone = Object.values(st.units).filter(u => u.done).length + ' of ' + C.units.length;
  d.wordsSeen = Object.keys(st.cards).length;
  d.pinyin = st.settings.pinyin; d.cardSentences = st.settings.cardSentences; d.theme = st.settings.theme;
  d.speech = st.settings.azureKey ? 'azure' : 'phone';
  const ua = navigator.userAgent || '';
  d.device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : 'computer';
  const os = ua.match(/OS (\d+[_.]\d+)/); if (os) d.os = os[1].replace('_', '.');
  d.homeScreen = !!(navigator.standalone || (globalThis.matchMedia && matchMedia('(display-mode: standalone)').matches));
  d.screen = innerWidth + 'x' + innerHeight;
  return d;
}

async function post(n) {
  if (DEMO) { await new Promise(r => setTimeout(r, 500)); return; } // a demo shows the whole screen but sends nothing
  const res = await fetch(relay(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // a "simple" request: no preflight
    body: JSON.stringify({ v: 1, id: n.id, kind: n.kind, text: n.text, at: n.at, details: n.details || null }) });
  if (!res.ok) throw new Error('relay ' + res.status);
  const out = await res.json().catch(() => null);
  if (!out || !out.ok) throw new Error((out && out.error) || 'relay refused');
}

let flushing = null;
// Sends every waiting note, oldest first. Safe to call often.
export function flushOutbox() {
  if (!feedbackOn()) return Promise.resolve();
  if (flushing) return flushing;
  flushing = (async () => {
    for (const n of [...notes].reverse()) {
      if (n.sent || (n.tries || 0) >= MAX_TRIES) continue;
      try { await post(n); n.sent = true; } catch (e) { n.tries = (n.tries || 0) + 1; save(); break; } // offline or relay down: try again later
      save();
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

// Keeps the note, tries to send it now. Resolves to the note; note.sent says whether it went.
export async function sendNote({ kind, text, withDetails }) {
  const n = { id: newId(), kind, text: text.trim().slice(0, MAX_LEN), at: new Date().toISOString(), details: withDetails ? await appDetails() : null, sent: false, tries: 0 };
  notes = [n, ...notes].slice(0, KEEP); save();
  await flushOutbox();
  return n;
}

// Replies ship with the app (feedback/replies.json: { "<note id>": { "date": "YYYY-MM-DD", "text": "..." } }).
let replies = null;
export async function loadReplies() {
  if (replies) return replies;
  try { replies = await (await fetch('feedback/replies.json')).json(); } catch (e) { replies = {}; }
  return replies;
}

export function startFeedback() {
  if (!feedbackOn() || DEMO) return;
  setTimeout(flushOutbox, 4000);
  addEventListener('online', flushOutbox);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flushOutbox(); });
}
