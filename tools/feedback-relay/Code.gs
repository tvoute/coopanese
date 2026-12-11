/**
 * Coopanese feedback relay. A Google Apps Script web app (free, runs in the owner's Google account).
 * The app's Feedback screen posts a note here; this files it as an issue in a private GitHub repository,
 * where the daily feedback check reads it. The learner needs no account of any kind.
 *
 * Script properties (Project Settings, Script properties). Never put these values in the code or the repository.
 *   GITHUB_TOKEN  a fine-grained token with "Issues: Read and write" on the feedback repository only
 *   GITHUB_REPO   owner/name of the feedback repository
 *
 * Deploy: Deploy, New deployment, Web app, Execute as "Me", Who has access "Anyone".
 * The web app address goes in app/js/config.js (FEEDBACK_URL). It is not a secret.
 */
const KINDS = { idea: 'Idea', bug: 'Something broke', content: 'Lesson or word', praise: 'Likes this' };
const MAX_TEXT = 2000;      // characters in one note
const MAX_PER_DAY = 40;     // notes filed per day, so a stranger who finds the address cannot flood the inbox

function doGet() { return out({ ok: true, service: 'coopanese-feedback' }); }

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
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
