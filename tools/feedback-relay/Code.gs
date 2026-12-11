/**
 * Coopanese relay. A Google Apps Script web app (free, runs in the owner's Google account). It does two jobs:
 *
 * 1. Feedback. The app's Feedback screen posts a note here; this files it as an issue in a private GitHub
 *    repository, where the feedback check reads it.
 * 2. Progress backup. The app posts a copy of a learner's saved progress under a personal recovery code; this
 *    keeps it as one file per learner (backups/<id>.json) in the same private repository. Every save is a commit,
 *    so earlier copies stay in the repository's history. The file also holds the learner's name and code, so the
 *    owner can look a lost code up.
 *
 * The learner needs no account of any kind. Nothing is stored in Google.
 *
 * Script properties (Project Settings, Script properties). Never put these values in the code or the repository.
 *   GITHUB_TOKEN  a fine-grained token on the private repository only, with "Issues: Read and write" (feedback)
 *                 and "Contents: Read and write" (backup)
 *   GITHUB_REPO   owner/name of the private repository
 *   (the script keeps its own counters here too: DAY, COUNT, BSTATS, BACKUP_READY)
 *
 * Deploy: Deploy, New deployment, Web app, Execute as "Me", Who has access "Anyone".
 * After changing this code: Deploy, Manage deployments, the pencil, Version "New version", Deploy. The address stays the same.
 * The web app address goes in app/js/config.js (FEEDBACK_URL). It is not a secret.
 * Backup stays switched off in the app until testBackup (at the bottom) has run once without an error.
 */
const KINDS = { idea: 'Idea', bug: 'Something broke', content: 'Lesson or word', praise: 'Likes this' };
const MAX_TEXT = 2000;      // characters in one note
const MAX_PER_DAY = 40;     // notes filed per day, so a stranger who finds the address cannot flood the inbox

function doGet() { return out({ ok: true, service: 'coopanese-feedback' }); }

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d && typeof d.op === 'string') return out(backupOp(d));
    if (!d || d.v !== 1 || typeof d.text !== 'string' || !/^[a-z0-9]{8,32}$/.test(String(d.id || ''))) return out({ ok: false, error: 'bad' });
    const text = d.text.trim().slice(0, MAX_TEXT);
    if (text.length < 2) return out({ ok: false, error: 'bad' });
    const kind = KINDS[d.kind] ? d.kind : 'idea';
    const cache = CacheService.getScriptCache();
    if (cache.get('id:' + d.id)) return out({ ok: true, repeat: true }); // the phone retried a note that already arrived
    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      if (cache.get('id:' + d.id)) return out({ ok: true, repeat: true });
      const props = PropertiesService.getScriptProperties();
      const day = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
      const used = props.getProperty('DAY') === day ? Number(props.getProperty('COUNT') || 0) : 0;
      if (used >= MAX_PER_DAY) return out({ ok: false, error: 'limit' });
      fileIssue(props, { id: d.id, kind: kind, text: text, at: cleanValue(d.at), details: cleanDetails(d.details) });
      props.setProperties({ DAY: day, COUNT: String(used + 1) });
      cache.put('id:' + d.id, '1', 21600);
    } finally { lock.releaseLock(); }
    return out({ ok: true });
  } catch (err) {
    console.error(err);
    return out({ ok: false, error: 'failed' });
  }
}

function fileIssue(props, n) {
  const token = props.getProperty('GITHUB_TOKEN'), repo = props.getProperty('GITHUB_REPO');
  if (!token || !repo) throw new Error('GITHUB_TOKEN and GITHUB_REPO must be set in Script properties');
  const firstLine = n.text.split('\n')[0].replace(/\s+/g, ' ');
  const title = KINDS[n.kind] + ': ' + (firstLine.length > 70 ? firstLine.slice(0, 69) + '…' : firstLine);
  // The note is a stranger's text as far as GitHub is concerned: keep it from mentioning people or closing a code fence.
  const safe = n.text.replace(/@/g, '@​').replace(/```/g, "'''");
  const meta = Object.assign({ id: n.id, kind: n.kind, at: n.at }, n.details ? { details: n.details } : {});
  const body = safe + '\n\n---\nSent from the Coopanese app.\n\n```json\n' + JSON.stringify(meta, null, 1) + '\n```\n';
  const send = function (labels) {
    return UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/issues', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      payload: JSON.stringify(labels ? { title: title, body: body, labels: labels } : { title: title, body: body }),
    });
  };
  let res = send(['feedback', n.kind]);
  if (res.getResponseCode() === 422) res = send(null); // labels refused: the note matters more than its labels
  if (res.getResponseCode() !== 201) throw new Error('GitHub answered ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
}

function cleanValue(v) { return (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') ? String(v).replace(/[`\r\n]/g, ' ').slice(0, 120) : ''; }
function cleanDetails(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const o = {};
  Object.keys(d).slice(0, 20).forEach(function (k) { o[String(k).replace(/[^A-Za-z0-9_]/g, '').slice(0, 30) || 'x'] = cleanValue(d[k]); });
  return o;
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// Run this once from the editor after setting the Script properties. It asks for permission the first time
// and files one test note, which shows that the token and the repository name are right.
function testRelay() {
  fileIssue(PropertiesService.getScriptProperties(), { id: 'setuptest' + Date.now().toString(36), kind: 'idea', text: 'Setup test from the relay. Safe to close.', at: new Date().toISOString(), details: null });
  console.log('A test note was filed.');
}

// ---------------------------------------------------------------- progress backup
const BACKUP_DIR = 'backups/';
const CODE_RE = /^[2-9A-HJKMNP-TV-Z]{12}$/;   // the app's alphabet: no 0 1 I L O U
const MAX_STATE = 600000;       // characters in one saved copy (a finished course is about half of this)
const MAX_SAVES_DAY = 3000;     // saves a day, all learners together
const MAX_LOADS_DAY = 300;      // restores looked up a day
const MAX_MISSES_DAY = 60;      // wrong codes a day, so codes cannot be guessed
const MAX_NEW_DAY = 10;         // new learners a day
const MAX_LEARNERS = 200;       // learners in all
const MIN_GAP_S = 10;           // seconds between two saves of one learner

function backupOp(d) {
  try {
    const props = PropertiesService.getScriptProperties();
    if (d.op === 'hello') return { ok: true, backup: props.getProperty('BACKUP_READY') === '1' };
    if (d.op !== 'save' && d.op !== 'load') return { ok: false, error: 'bad' };
    if (props.getProperty('BACKUP_READY') !== '1') return { ok: false, error: 'off' };
    const code = String(d.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!CODE_RE.test(code)) return { ok: false, error: 'bad' };
    const id = backupId(code);
    const lock = LockService.getScriptLock(); lock.waitLock(25000);
    try { return d.op === 'load' ? backupLoad(props, id) : backupSave(props, id, code, d); } finally { lock.releaseLock(); }
  } catch (err) {
    console.error(err);
    return { ok: false, error: 'failed' };
  }
}

// The file name comes from the code but does not reveal it.
function backupId(code) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'coopanese-backup:' + code, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, '0'); }).join('').slice(0, 32);
}

// Counters for the day, kept in one property. Returns false when a limit is reached.
function backupCount(props, what, limit) {
  const day = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
  let s = {}; try { s = JSON.parse(props.getProperty('BSTATS') || '{}'); } catch (e) { s = {}; }
  if (s.day !== day) s = { day: day, learners: s.learners || 0 };
  if ((s[what] || 0) >= limit) return false;
  s[what] = (s[what] || 0) + 1;
  props.setProperty('BSTATS', JSON.stringify(s));
  return true;
}
function backupSeen(props, what) { // today's count so far (the number of learners is not a daily count)
  try {
    const s = JSON.parse(props.getProperty('BSTATS') || '{}');
    if (what !== 'learners' && s.day !== Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd')) return 0;
    return s[what] || 0;
  } catch (e) { return 0; }
}

function gh(props, method, path, payload) {
  const token = props.getProperty('GITHUB_TOKEN'), repo = props.getProperty('GITHUB_REPO');
  if (!token || !repo) throw new Error('GITHUB_TOKEN and GITHUB_REPO must be set in Script properties');
  const opt = { method: method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' } };
  if (payload) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(payload); }
  return UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/contents/' + path, opt);
}
// Reads one backup file. Returns null when there is none, otherwise { rev, file }.
function backupRead(props, id) {
  const res = gh(props, 'get', BACKUP_DIR + id + '.json');
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error('GitHub answered ' + res.getResponseCode() + ' on read: ' + res.getContentText().slice(0, 200));
  const j = JSON.parse(res.getContentText());
  const text = Utilities.newBlob(Utilities.base64Decode(String(j.content || '').replace(/\s/g, ''))).getDataAsString('UTF-8');
  return { rev: j.sha, file: JSON.parse(text) };
}

function backupLoad(props, id) {
  if (backupSeen(props, 'misses') >= MAX_MISSES_DAY || !backupCount(props, 'loads', MAX_LOADS_DAY)) return { ok: false, error: 'limit' };
  const got = backupRead(props, id);
  if (!got) { backupCount(props, 'misses', MAX_MISSES_DAY); return { ok: false, error: 'none' }; }
  return { ok: true, rev: got.rev, savedAt: got.file.savedAt || '', name: got.file.name || '', state: got.file.state };
}

// A save names the copy it was built on (base). If the store holds a different copy, nothing is written and that
// copy is sent back, so the phone can combine the two. A backup is never replaced blindly.
function backupSave(props, id, code, d) {
  const state = d.state;
  if (!state || typeof state !== 'object' || state.version !== 1 || !state.profile || typeof state.profile !== 'object') return { ok: false, error: 'bad' };
  if (JSON.stringify(state).length > MAX_STATE) return { ok: false, error: 'big' };
  const cache = CacheService.getScriptCache();
  if (cache.get('bs:' + id)) return { ok: false, error: 'slow' };
  if (!backupCount(props, 'saves', MAX_SAVES_DAY)) return { ok: false, error: 'limit' };
  const base = typeof d.base === 'string' && /^[0-9a-f]{40}$/.test(d.base) ? d.base : '';
  const conflict = function (got) { return { ok: false, error: 'conflict', rev: got.rev, savedAt: got.file.savedAt || '', state: got.file.state }; };
  let isNew = false;
  if (!base) {
    const got = backupRead(props, id);
    if (got) return conflict(got);          // the phone does not know this copy yet
    if (backupSeen(props, 'learners') >= MAX_LEARNERS || !backupCount(props, 'created', MAX_NEW_DAY)) return { ok: false, error: 'limit' };
    isNew = true;
  }
  const name = String(d.name || state.profile.name || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40);
  const file = { v: 1, id: id, name: name, code: code, savedAt: new Date().toISOString(), summary: cleanDetails(d.summary), state: state };
  const body = { message: 'Backup: ' + (name || 'learner') + ' (' + id.slice(0, 6) + ')', content: Utilities.base64Encode(JSON.stringify(file), Utilities.Charset.UTF_8) };
  if (base) body.sha = base;
  const res = gh(props, 'put', BACKUP_DIR + id + '.json', body);
  const status = res.getResponseCode();
  if (status === 409 || status === 422) {   // the store moved on since this phone last saved
    const got = backupRead(props, id);
    if (got) return conflict(got);
    throw new Error('GitHub answered ' + status + ' on save: ' + res.getContentText().slice(0, 200));
  }
  if (status !== 200 && status !== 201) throw new Error('GitHub answered ' + status + ' on save: ' + res.getContentText().slice(0, 200));
  if (isNew) { try { const s = JSON.parse(props.getProperty('BSTATS') || '{}'); s.learners = (s.learners || 0) + 1; props.setProperty('BSTATS', JSON.stringify(s)); } catch (e) { /* a count only */ } }
  cache.put('bs:' + id, '1', MIN_GAP_S);
  return { ok: true, rev: JSON.parse(res.getContentText()).content.sha, savedAt: file.savedAt };
}

// Run this once from the editor after adding "Contents: Read and write" to the token. It writes a small test file
// to the private repository and reads it back. Only when that works does the app start offering backup.
function testBackup() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty('BACKUP_READY');
  const path = BACKUP_DIR + 'setup-check.json';
  const before = gh(props, 'get', path);
  const body = { message: 'Backup setup check', content: Utilities.base64Encode(JSON.stringify({ checked: new Date().toISOString() }), Utilities.Charset.UTF_8) };
  if (before.getResponseCode() === 200) body.sha = JSON.parse(before.getContentText()).sha;
  const res = gh(props, 'put', path, body);
  if (res.getResponseCode() !== 200 && res.getResponseCode() !== 201) {
    throw new Error('The backup store is NOT ready. GitHub answered ' + res.getResponseCode() + '. The usual cause: the token does not have "Contents: Read and write" on the repository yet. ' + res.getContentText().slice(0, 200));
  }
  const after = gh(props, 'get', path);
  if (after.getResponseCode() !== 200) throw new Error('The test file was written but could not be read back. GitHub answered ' + after.getResponseCode() + '.');
  props.setProperty('BACKUP_READY', '1');
  console.log('The backup store works. Backup is now switched on.');
}
