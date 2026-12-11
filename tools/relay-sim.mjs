// Runs the real relay script (tools/feedback-relay/Code.gs) outside Google, against a pretend GitHub kept in memory.
// Used by tools/test-relay.mjs and tools/walk-backup.mjs, so the backup is tested with the relay's own code.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import path from 'node:path';

const SRC = fs.readFileSync(path.resolve(import.meta.dirname, 'feedback-relay/Code.gs'), 'utf8');
const blobSha = text => crypto.createHash('sha1').update('blob ' + Buffer.byteLength(text) + '\0').update(text).digest('hex');
const signed = buf => [...buf].map(b => (b > 127 ? b - 256 : b)); // Apps Script hands bytes back signed

export function makeRelay({ ready = true, canWrite = true } = {}) {
  const files = new Map();      // path -> { text, sha }
  const history = [];           // every commit: { path, message, text }
  const issues = [];
  const props = new Map([['GITHUB_TOKEN', 'test-token'], ['GITHUB_REPO', 'someone/private']]);
  const cache = new Map();
  const sim = { files, history, issues, props, cache, canWrite, clock: 0, down: false };

  const answer = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  function github(url, opt) {
    if (sim.down) throw new Error('Address unavailable');
    const m = url.match(/^https:\/\/api\.github\.com\/repos\/someone\/private\/(issues|contents\/(.+))$/);
    if (!m || opt.headers.Authorization !== 'Bearer test-token') return answer(404, { message: 'Not Found' });
    const method = String(opt.method || 'get').toLowerCase();
    if (m[1] === 'issues') { issues.push(JSON.parse(opt.payload)); return answer(201, { number: issues.length }); }
    const p = m[2], had = files.get(p);
    if (method === 'get') return had ? answer(200, { sha: had.sha, encoding: 'base64', content: Buffer.from(had.text).toString('base64').replace(/(.{60})/g, '$1\n') }) : answer(404, { message: 'Not Found' });
    if (method === 'put') {
      if (!sim.canWrite) return answer(403, { message: 'Resource not accessible by personal access token' });
      const body = JSON.parse(opt.payload);
      if (had && !body.sha) return answer(422, { message: 'Invalid request. "sha" wasn\'t supplied.' });
      if (had && body.sha !== had.sha) return answer(409, { message: p + ' does not match ' + body.sha });
      if (!had && body.sha) return answer(404, { message: 'Not Found' });
      const text = Buffer.from(body.content, 'base64').toString('utf8'), sha = blobSha(text);
      files.set(p, { text, sha }); history.push({ path: p, message: body.message, text });
      return answer(had ? 200 : 201, { content: { sha } });
    }
    return answer(405, {});
  }
  const service = {
    console: { log() {}, error() {} },
    UrlFetchApp: { fetch: github },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (props.has(k) ? props.get(k) : null), setProperty: (k, v) => { props.set(k, String(v)); },
      setProperties: o => { for (const k of Object.keys(o)) props.set(k, String(o[k])); }, deleteProperty: k => { props.delete(k); } }) },
    CacheService: { getScriptCache: () => ({
      get: k => { const e = cache.get(k); return e && e.until > Date.now() + sim.clock ? e.v : null; },
      put: (k, v, sec) => { cache.set(k, { v, until: Date.now() + sim.clock + sec * 1000 }); } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, value) => signed(crypto.createHash(alg).update(value, 'utf8').digest()),
      base64Encode: value => Buffer.from(value, 'utf8').toString('base64'),
      base64Decode: text => signed(Buffer.from(text, 'base64')),
      newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes.map(b => (b + 256) % 256)).toString('utf8') }),
      formatDate: d => new Date(d.getTime() + sim.clock).toISOString().slice(0, 10),
    },
  };
  const ctx = vm.createContext(service);
  vm.runInContext(SRC + '\nthis.doPost = doPost; this.doGet = doGet; this.testBackup = testBackup; this.testRelay = testRelay;', ctx);
  // What the app does: post a body, read the JSON that comes back.
  sim.post = body => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);
  sim.testBackup = () => ctx.testBackup();
  sim.later = seconds => { sim.clock += seconds * 1000; };   // moves the relay's clock on (its cache and its day counters)
  sim.backupFile = () => { const hit = [...files.entries()].filter(([p]) => p.startsWith('backups/') && !p.endsWith('setup-check.json')); return hit.length === 1 ? JSON.parse(hit[0][1].text) : null; };
  sim.backupFiles = () => [...files.entries()].filter(([p]) => p.startsWith('backups/') && !p.endsWith('setup-check.json')).map(([p, f]) => ({ path: p, ...JSON.parse(f.text) }));
  if (ready) sim.testBackup();
  return sim;
}
