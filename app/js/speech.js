// Voice out (model audio) and voice in (recording, scoring).
// Out: bundled lesson audio -> Azure neural Taiwan voice -> the phone's own zh-TW voice.
// In:  Azure pronunciation assessment (zh-TW) when a key is set; otherwise the
//      on-phone tone check and, where the browser offers it, built-in recognition.
import { getState, update } from './store.js';
import { C } from './content.js';
import { hanziOnly } from './pinyin.js';

let ctx = null;
export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function hasAzure() { const s = getState().settings; return !!(s.azureKey && s.azureRegion); }

// ---------- speaking (model audio)
let current = null;
export function stopAudio() {
  if (current) { try { current.pause(); } catch (e) { /* ignore */ } current = null; }
  if (window.speechSynthesis) speechSynthesis.cancel();
}
function playUrl(url, rate) {
  return new Promise((resolve, reject) => {
    const a = new Audio(url); current = a; a.playbackRate = rate; a.preservesPitch = true;
    a.onended = () => resolve(true); a.onerror = () => reject(new Error('audio'));
    a.play().catch(reject);
  });
}
const ttsCache = new Map();
function xml(s) { return s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])); }
async function azureTTS(text) {
  const s = getState().settings; const key = s.voice + '|' + text;
  if (ttsCache.has(key)) return ttsCache.get(key);
  let cache = null;
  try { cache = await caches.open('coopanese-tts-v1'); const hit = await cache.match('/tts/' + encodeURIComponent(key)); if (hit) { const u = URL.createObjectURL(await hit.blob()); ttsCache.set(key, u); return u; } } catch (e) { /* no cache storage */ }
  const ssml = `<speak version="1.0" xml:lang="zh-TW"><voice name="${xml(s.voice)}">${xml(text)}</voice></speak>`;
  const r = await fetch(`https://${s.azureRegion}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST', body: ssml,
    headers: { 'Ocp-Apim-Subscription-Key': s.azureKey, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3' },
  });
  if (!r.ok) throw new Error('Azure voice ' + r.status);
  const blob = await r.blob();
  try { if (cache) await cache.put('/tts/' + encodeURIComponent(key), new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } })); } catch (e) { /* ignore */ }
  const u = URL.createObjectURL(blob); ttsCache.set(key, u); return u;
}
function pickVoice(lang) {
  const vs = speechSynthesis.getVoices();
  const want = lang.toLowerCase();
  const m = vs.filter(v => v.lang.replace('_', '-').toLowerCase() === want);
  return m.find(v => /premium|enhanced/i.test(v.name)) || m[0] || (lang === 'zh-TW' ? vs.find(v => /^zh/i.test(v.lang)) : null) || null;
}
function deviceTTS(text, rate, lang) {
  return new Promise((resolve, reject) => {
    if (!window.speechSynthesis) return reject(new Error('no voice'));
    const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate * 0.9;
    const v = pickVoice(lang); if (v) u.voice = v;
    u.onend = () => resolve(true); u.onerror = e => reject(new Error(e.error || 'voice'));
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    setTimeout(() => resolve(false), 15000);
  });
}
if (window.speechSynthesis) speechSynthesis.getVoices();

// Say Chinese text. `id` is a word or sentence id, used to find bundled audio.
export async function say(text, { id = null, rate = null } = {}) {
  stopAudio();
  const r = rate || getState().settings.rate || 1;
  try { if (id && C.audio[id]) return await playUrl('audio/' + C.audio[id], r); } catch (e) { /* fall through */ }
  if (hasAzure()) { try { return await playUrl(await azureTTS(text), r); } catch (e) { console.warn(e); } }
  try { return await deviceTTS(text, r, 'zh-TW'); } catch (e) { console.warn(e); return false; }
}
export function sayEnglish(text) { stopAudio(); return deviceTTS(text, 1, 'en-US').catch(() => false); }
export function deviceVoiceInfo() {
  if (!window.speechSynthesis) return 'none';
  const v = pickVoice('zh-TW'); return v ? `${v.name} (${v.lang})` : 'none';
}

// ---------- recording
function to16k(chunks, rate) {
  let len = 0; for (const c of chunks) len += c.length;
  const all = new Float32Array(len); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  if (rate === 16000) return all;
  const ratio = rate / 16000, n = Math.floor(len / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(len, Math.floor((i + 1) * ratio));
    let s = 0; for (let j = a; j < b; j++) s += all[j];
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}
function wav(samples) {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}

export function canRecord() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }

export async function startRecording() {
  stopAudio();
  const ac = audioCtx();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  const src = ac.createMediaStreamSource(stream);
  const proc = ac.createScriptProcessor(4096, 1, 1);
  const mute = ac.createGain(); mute.gain.value = 0;
  const chunks = []; let level = 0;
  proc.onaudioprocess = e => {
    const d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d));
    let s = 0; for (let i = 0; i < d.length; i += 8) s += d[i] * d[i];
    level = Math.sqrt(s / (d.length / 8));
  };
  src.connect(proc); proc.connect(mute); mute.connect(ac.destination);
  const started = Date.now();
  return {
    level: () => level,
    stop() {
      proc.disconnect(); src.disconnect(); mute.disconnect(); stream.getTracks().forEach(t => t.stop());
      const samples = to16k(chunks, ac.sampleRate); const blob = wav(samples);
      return { samples, blob, url: URL.createObjectURL(blob), seconds: (Date.now() - started) / 1000 };
    },
  };
}

// ---------- Azure: pronunciation assessment and plain recognition (zh-TW)
function b64(obj) { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); }
async function azureRecognize(blob, referenceText) {
  const s = getState().settings;
  const headers = { 'Ocp-Apim-Subscription-Key': s.azureKey, 'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000', Accept: 'application/json' };
  if (referenceText) headers['Pronunciation-Assessment'] = b64({ ReferenceText: referenceText, GradingSystem: 'HundredMark', Granularity: 'Phoneme', Dimension: 'Comprehensive', EnableMiscue: true });
  const r = await fetch(`https://${s.azureRegion}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=zh-TW&format=detailed`, { method: 'POST', headers, body: blob });
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'The speech key was not accepted.' : r.status === 429 ? 'The free speech allowance is used up for now.' : 'Speech service error ' + r.status);
  return r.json();
}
const pa = o => (o && o.PronunciationAssessment) || o || {};

// Score a recording against the target text. Returns
// { source:'azure', heard, score, accuracy, fluency, completeness, chars:[{h, score, error}] }
export async function assess(recording, targetHant) {
  const ref = hanziOnly(targetHant) ? targetHant.replace(/[{}]/g, '') : targetHant;
  const j = await azureRecognize(recording.blob, ref);
  const best = (j.NBest && j.NBest[0]) || null;
  if (!best || j.RecognitionStatus !== 'Success') return { source: 'azure', heard: '', score: 0, accuracy: 0, fluency: 0, completeness: 0, chars: [], empty: true };
  const top = pa(best); const chars = [];
  for (const w of best.Words || []) {
    const p = pa(w); const err = p.ErrorType || 'None';
    const syl = (w.Syllables || []).map(x => pa(x).AccuracyScore);
    const hs = Array.from(w.Word || '');
    hs.forEach((h, i) => chars.push({ h, score: Math.round(syl.length === hs.length && syl[i] != null ? syl[i] : (p.AccuracyScore ?? 0)), error: err }));
  }
  return { source: 'azure', heard: best.Display || best.Lexical || '', score: Math.round(top.PronScore ?? top.AccuracyScore ?? 0), accuracy: Math.round(top.AccuracyScore ?? 0),
    fluency: Math.round(top.FluencyScore ?? 0), completeness: Math.round(top.CompletenessScore ?? 0), chars };
}

export async function transcribe(recording) {
  const j = await azureRecognize(recording.blob, null);
  const best = (j.NBest && j.NBest[0]) || null;
  return best ? (best.Display || best.Lexical || '') : (j.DisplayText || '');
}

export async function testAzure() {
  // one second of silence is enough to prove the key and region work
  const j = await azureRecognize(wav(new Float32Array(16000)), null);
  return j && j.RecognitionStatus ? j.RecognitionStatus : 'ok';
}

// ---------- the phone's own recognition (fallback; not available everywhere)
export function hasDeviceRecognition() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
export function listenOnce(lang = 'zh-TW', ms = 9000) {
  return new Promise((resolve, reject) => {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return reject(new Error('no recognition'));
    const r = new R(); r.lang = lang; r.interimResults = false; r.maxAlternatives = 3;
    let done = false; const fin = (v, err) => { if (done) return; done = true; try { r.stop(); } catch (e) { /* ignore */ } err ? reject(err) : resolve(v); };
    r.onresult = e => fin(Array.from(e.results[0]).map(a => a.transcript));
    r.onerror = e => fin(null, new Error(e.error || 'recognition'));
    r.onend = () => fin([]);
    try { r.start(); } catch (e) { fin(null, e); }
    setTimeout(() => fin([]), ms);
  });
}

// Remember the learner's pitch range so single words can be judged against it.
export function learnVoice(range) {
  if (!range) return;
  update(s => {
    const v = s.voice;
    if (!v.n) { v.lo = range.lo; v.hi = range.hi; } else { v.lo = v.lo * 0.8 + range.lo * 0.2; v.hi = v.hi * 0.8 + range.hi * 0.2; }
    v.n++;
  });
}
