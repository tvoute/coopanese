// Pitch tracking and an approximate tone check, all on the phone.
// Input is mono PCM at 16 kHz. This is a coach's hint, not a judge: syllables are
// split by voicing, which is most reliable on single words and short phrases.
//
// Tones are judged by their shape and by their height relative to the speaker's own
// voice in the same recording. How high or low the voice is overall (its register)
// is fitted away, so nobody has to match the pitch of the model speaker.

const SR = 16000, FRAME = 800, HOP = 160, MIN_LAG = 32, MAX_LAG = 276; // 500 Hz .. 58 Hz, so deep voices keep their low tones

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
  const corr = new Float32Array(MAX_LAG + 2);
  for (let i = 0; i < n; i++) {
    if (rms[i] < floor) continue;
    const o = i * HOP; let best = 0, e0 = 0;
    for (let j = 0; j < FRAME - MAX_LAG; j++) e0 += x[o + j] * x[o + j];
    for (let lag = MIN_LAG - 1; lag <= MAX_LAG + 1; lag++) {
      let s = 0, e1 = 0;
      for (let j = 0; j < FRAME - MAX_LAG - 1; j += 2) { const a = x[o + j], b = x[o + j + lag]; s += a * b; e1 += b * b; }
      const r = corr[lag] = s / (Math.sqrt((e0 / 2) * e1) + 1e-9);
      if (lag >= MIN_LAG && lag <= MAX_LAG && r > best) best = r;
    }
    if (best <= 0.55) continue;
    // A voice repeats at one, two, three... periods almost equally well. Take the shortest lag that is
    // nearly as good as the best, so a steady note is never read an octave or more too low.
    let lag = MIN_LAG; while (corr[lag] < best * 0.97) lag++;
    while (lag < MAX_LAG && corr[lag + 1] > corr[lag]) lag++;
    // place the peak between whole samples, so high voices are measured as finely as low ones
    const a = corr[lag - 1], b = corr[lag], c = corr[lag + 1], den = a - 2 * b + c;
    const shift = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
    f0[i] = SR / (lag + shift);
  }
  // median smooth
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
const TONES = [1, 2, 3, 4];
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const T_MEAN = {}, T_DEV = {};
for (const t of TONES) { T_MEAN[t] = mean(TEMPLATES[t]); T_DEV[t] = TEMPLATES[t].map(v => v - T_MEAN[t]); }

const STEP_MIN = 1.25, STEP_MAX = 4.5; // semitones per level: a voice range of 5 to 18 semitones
const STEP_DEFAULT = 2; // assumed when the target cannot show the range (one syllable, or all one tone)
const HEIGHT_W = 1; // weight of height against shape (squared distances, in levels)

function resample(vals, n = 5) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * vals.length / n), b = Math.max(a + 1, Math.floor((i + 1) * vals.length / n));
    let s = 0; for (let j = a; j < b; j++) s += vals[j];
    out.push(s / (b - a));
  }
  return out;
}
function quantile(sorted, q) {
  const p = q * (sorted.length - 1), a = Math.floor(p), b = Math.min(sorted.length - 1, a + 1);
  return sorted[a] + (sorted[b] - sorted[a]) * (p - a);
}
const spread = vals => { const s = vals.slice().sort((a, b) => a - b); return quantile(s, 0.95) - quantile(s, 0.05); };

// expected: array of spoken tones (1-5) for the syllables of the target.
// Returns { ok, reason?, syllables:[{expected, heard, ok, judged, contour}], track:[levels or null],
//   register:{ mid, step } } where contour and track are on the 1-5 scale of TEMPLATES, and register
//   is what was fitted for this recording: the middle of the voice (semitones re 100 Hz) and the
//   semitones per level.
// Nothing about the voice is remembered between recordings. A remembered range once made the score
// depend on speaking at the same pitch as before (for example after imitating the model voice), so
// each recording now stands on its own. The price: in a word with only one tone in it, a level tone
// said high cannot be told from one said low, and the learner gets the benefit of the doubt.
export function analyzeTones(samples, expected, strictness = 'standard') {
  const { f0 } = trackPitch(samples);
  const semi = Array.from(f0, f => (f ? st(f) : null));
  let voiced = 0; for (const v of semi) if (v != null) voiced++;
  if (voiced < Math.max(6, expected.length * 4)) return { ok: false, reason: 'quiet', syllables: [], track: [] };

  const runs = voicedRuns(f0);
  const n = expected.length;
  let spans;
  if (runs.length === n) spans = runs;
  else {
    // spread the voiced frames evenly over the syllables
    const idx = []; for (const [a, b] of runs) for (let i = a; i < b; i++) idx.push(i);
    if (idx.length < n * 4) return { ok: false, reason: 'short', syllables: [], track: [] };
    spans = [];
    for (let k = 0; k < n; k++) spans.push([idx[Math.floor(k * idx.length / n)], idx[Math.min(idx.length - 1, Math.floor((k + 1) * idx.length / n) - 1)] + 1]);
  }

  // each syllable as five pitch points, in semitones
  const syl = spans.map(([a, b], k) => {
    const seg = []; for (let i = a; i < b; i++) if (semi[i] != null) seg.push(semi[i]);
    const exp = expected[k];
    if (seg.length < 3) return { expected: exp, span: [a, b], pts: null, judged: false };
    // trim the edges, where pitch tracking is least stable
    const cut = Math.floor(seg.length * 0.1); const core = seg.slice(cut, seg.length - cut);
    const pts = resample(core.length >= 5 ? core : seg, 5);
    return { expected: exp, span: [a, b], pts, avg: mean(pts), judged: !!TEMPLATES[exp] };
  });
  const judged = syl.filter(s => s.judged);

  // How wide this speaker's voice moves: semitones per level. Taken from the recording itself
  // when the target has enough high-against-low contrast to show it.
  const obs = [], want = [];
  for (const s of judged) { obs.push(...s.pts); want.push(...TEMPLATES[s.expected]); }
  const wantSpread = want.length ? spread(want) : 0;
  let step = STEP_DEFAULT;
  if (wantSpread >= 1.5) step = Math.max(STEP_MIN, Math.min(STEP_MAX, spread(obs) / wantSpread));
  else if (obs.length) step = Math.max(step, (Math.max(...obs) - Math.min(...obs)) / 4.6);

  // Shape distances do not depend on register, so work them out once.
  for (const s of judged) {
    s.shape = {};
    for (const t of TONES) { let e = 0; for (let j = 0; j < 5; j++) e += ((s.pts[j] - s.avg) / step - T_DEV[t][j]) ** 2; s.shape[t] = e / 5; }
  }
  const dist2 = (s, t, mid) => s.shape[t] + HEIGHT_W * (3 + (s.avg - mid) / step - T_MEAN[t]) ** 2;

  // Where the middle of this speaker's voice is (level 3), in semitones. Try every plausible
  // register and keep the one under which the recording makes most sense: each syllable is
  // either the expected tone, or a slip to another tone (which costs a little extra).
  const margin = { gentle: 0.9, standard: 0.5, strict: 0.2 }[strictness] ?? 0.5;
  const slip = (margin + 0.1) ** 2;
  const heardPts = syl.flatMap(x => x.pts || []);
  let mid = heardPts.length ? mean(heardPts) : 0;
  if (judged.length) {
    const avgs = judged.map(s => s.avg);
    const from = Math.min(...avgs) - 2.2 * step, to = Math.max(...avgs) + 2.2 * step;
    let bestCost = Infinity;
    for (let m = from; m <= to; m += 0.1) {
      let cost = 0;
      for (const s of judged) {
        let other = Infinity; for (const t of TONES) if (t !== s.expected) other = Math.min(other, dist2(s, t, m));
        cost += Math.min(dist2(s, s.expected, m), other + slip);
      }
      if (cost < bestCost - 1e-9) { bestCost = cost; mid = m; }
    }
  }

  const level = v => 3 + (v - mid) / step;
  const track = semi.map(v => (v == null ? null : level(v)));
  const syllables = syl.map(s => {
    const contour = s.pts ? s.pts.map(level) : [];
    if (!s.judged) return { expected: s.expected, heard: null, ok: true, judged: false, contour, span: s.span };
    const d = {}; for (const t of TONES) d[t] = Math.sqrt(dist2(s, t, mid));
    const heard = TONES.reduce((x, y) => (d[y] < d[x] ? y : x));
    return { expected: s.expected, heard, ok: d[s.expected] <= d[heard] + margin, judged: true, contour, span: s.span };
  });
  return { ok: true, syllables, track, register: { mid, step }, exact: runs.length === n };
}
