// Pitch tracking and an approximate tone check, all on the phone.
// Input is mono PCM at 16 kHz. This is a coach's hint, not a judge: syllables are
// split by voicing, which is most reliable on single words and short phrases.

const SR = 16000, FRAME = 640, HOP = 160, MIN_LAG = 32, MAX_LAG = 230; // 500 Hz .. 70 Hz

export function trackPitch(x) {
  const n = Math.max(0, Math.floor((x.length - FRAME) / HOP));
  const f0 = new Float32Array(n), rms = new Float32Array(n);
  let maxRms = 0;
  for (let i = 0; i < n; i++) {
    const o = i * HOP; let e = 0;
    for (let j = 0; j < FRAME; j++) e += x[o + j] * x[o + j];
    rms[i] = Math.sqrt(e / FRAME); if (rms[i] > maxRms) maxRms = rms[i];
  }
  const floor = Math.max(0.004, maxRms * 0.12);
  for (let i = 0; i < n; i++) {
    if (rms[i] < floor) continue;
    const o = i * HOP; let best = 0, bestLag = 0, e0 = 0;
    for (let j = 0; j < FRAME - MAX_LAG; j++) e0 += x[o + j] * x[o + j];
    for (let lag = MIN_LAG; lag <= MAX_LAG; lag++) {
      let s = 0, e1 = 0;
      for (let j = 0; j < FRAME - MAX_LAG; j += 2) { const a = x[o + j], b = x[o + j + lag]; s += a * b; e1 += b * b; }
      const r = s / (Math.sqrt((e0 / 2) * e1) + 1e-9);
      if (r > best * 1.02) { best = r; bestLag = lag; } // prefer shorter lags against octave drops
    }
    if (best > 0.55 && bestLag) f0[i] = SR / bestLag;
  }
  // median smooth, and drop isolated jumps of more than half an octave
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!f0[i]) continue;
    const w = [];
    for (let k = -2; k <= 2; k++) if (f0[i + k]) w.push(f0[i + k]);
    w.sort((a, b) => a - b); out[i] = w[w.length >> 1];
  }
  return { f0: out, hop: HOP / SR };
}

const st = hz => 12 * Math.log2(hz / 100);

function voicedRuns(f0) {
  const runs = []; let start = -1, gap = 0;
  for (let i = 0; i <= f0.length; i++) {
    const v = i < f0.length && f0[i] > 0;
    if (v) { if (start < 0) start = i; gap = 0; }
    else if (start >= 0) { gap++; if (gap > 4 || i === f0.length) { const end = i - gap + 1; if (end - start >= 5) runs.push([start, end]); start = -1; gap = 0; } }
  }
  return runs;
}

// Target shapes on a 1 (low) to 5 (high) scale. Taiwan third tone is usually low without the final rise.
export const TEMPLATES = {
  1: [4.5, 4.5, 4.5, 4.5, 4.5],
  2: [2.5, 2.7, 3.2, 4.0, 4.6],
  3: [2.3, 1.7, 1.3, 1.2, 1.4],
  4: [4.8, 4.2, 3.4, 2.4, 1.5],
};

function resample(vals, n = 5) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * vals.length / n), b = Math.max(a + 1, Math.floor((i + 1) * vals.length / n));
    let s = 0; for (let j = a; j < b; j++) s += vals[j];
    out.push(s / (b - a));
  }
  return out;
}
function distance(c, t) {
  const mc = c.reduce((a, b) => a + b) / c.length, mt = t.reduce((a, b) => a + b) / t.length;
  let shape = 0; for (let i = 0; i < c.length; i++) shape += ((c[i] - mc) - (t[i] - mt)) ** 2;
  return Math.sqrt(shape / c.length) + 0.6 * Math.abs(mc - mt);
}

// expected: array of spoken tones (1-5) for the syllables of the target.
// voice: saved { n, lo, hi } range of the learner in semitones, or null.
// Returns { ok, reason?, syllables:[{expected, heard, ok, judged, contour}], track:[levels or null], range }
export function analyzeTones(samples, expected, voice, strictness = 'standard') {
  const { f0 } = trackPitch(samples);
  const vals = []; for (const f of f0) if (f) vals.push(st(f));
  if (vals.length < Math.max(6, expected.length * 4)) return { ok: false, reason: 'quiet', syllables: [], track: [] };
  const sorted = vals.slice().sort((a, b) => a - b);
  let lo = sorted[Math.floor(sorted.length * 0.05)], hi = sorted[Math.floor(sorted.length * 0.95)];
  if (voice && voice.n >= 3) { lo = Math.min(lo, voice.lo); hi = Math.max(hi, voice.hi); }
  if (hi - lo < 5) { const mid = (hi + lo) / 2; lo = mid - 2.5; hi = mid + 2.5; }
  const level = s => Math.max(0.5, Math.min(5.5, 1 + 4 * (s - lo) / (hi - lo)));
  const track = Array.from(f0, f => (f ? level(st(f)) : null));

  let runs = voicedRuns(f0);
  const n = expected.length;
  let spans;
  if (runs.length === n) spans = runs;
  else {
    // spread the voiced frames evenly over the syllables
    const idx = []; for (const [a, b] of runs) for (let i = a; i < b; i++) idx.push(i);
    if (idx.length < n * 4) return { ok: false, reason: 'short', syllables: [], track };
    spans = [];
    for (let k = 0; k < n; k++) spans.push([idx[Math.floor(k * idx.length / n)], idx[Math.min(idx.length - 1, Math.floor((k + 1) * idx.length / n) - 1)] + 1]);
  }
  const margin = { gentle: 0.9, standard: 0.5, strict: 0.2 }[strictness] ?? 0.5;
  const syllables = spans.map(([a, b], k) => {
    const seg = []; for (let i = a; i < b; i++) if (track[i] != null) seg.push(track[i]);
    const exp = expected[k];
    if (seg.length < 3) return { expected: exp, heard: null, ok: true, judged: false, contour: [], span: [a, b] };
    // trim the edges, where pitch tracking is least stable
    const cut = Math.floor(seg.length * 0.1); const core = seg.slice(cut, seg.length - cut);
    const contour = resample(core.length >= 5 ? core : seg, 5);
    if (exp === 5) return { expected: exp, heard: null, ok: true, judged: false, contour, span: [a, b] };
    const d = {}; for (const t of [1, 2, 3, 4]) d[t] = distance(contour, TEMPLATES[t]);
    const heard = [1, 2, 3, 4].reduce((x, y) => (d[y] < d[x] ? y : x));
    return { expected: exp, heard, ok: d[exp] <= d[heard] + margin, judged: true, contour, span: [a, b] };
  });
  return { ok: true, syllables, track, range: { lo, hi }, exact: runs.length === n };
}
