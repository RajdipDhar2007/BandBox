/** Effects. Every effect is built from a list of settings, so live playing and offline export sound the same. */
import { clamp, interp } from '../core/util'
export interface P { min: number; max: number; def: number; label: string; unit?: string; log?: boolean; opts?: string[] }
export interface FxInst { in: AudioNode; out: AudioNode; set(k: string, v: number): void; stop?(): void; meter?: () => number }
export interface FxDef { name: string; kind: string; color: string; about: string; params: Record<string, P>; build(c: BaseAudioContext, v: Record<string, number>): FxInst }
export interface FxSlot { id: string; type: string; on: boolean; v: Record<string, number> }

const G = (c: BaseAudioContext, v = 1) => { const g = c.createGain(); g.gain.value = v; return g }
const bq = (c: BaseAudioContext, t: BiquadFilterType, f: number, q = .7, g = 0) => { const b = c.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b }
export const chain = (...n: AudioNode[]) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1] }
const to = (p: AudioParam, v: number, c: BaseAudioContext, k = .02) => p.setTargetAtTime(v, c.currentTime, k)
const lfo = (c: BaseAudioContext, f: number, type: OscillatorType = 'sine') => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o }
const curve = (f: (x: number) => number, n = 4097) => { const a = new Float32Array(new ArrayBuffer(n * 4)); for (let i = 0; i < n; i++) a[i] = f(i / (n - 1) * 2 - 1); return a }
const CURVES = {
  tube: curve(x => { const b = .18, y = Math.tanh(1.6 * x + b) - Math.tanh(b); return y * .86 }),
  drive: curve(x => (x < 0 ? -1 : 1) * (1 - Math.exp(-Math.abs(x) * (x < 0 ? 3.2 : 2.6))) * .9),
  hard: curve(x => Math.max(-.82, Math.min(.88, Math.tanh(4 * x) * 1.02))),
  fuzz: curve(x => { const y = Math.sign(x) * Math.pow(Math.abs(x), .22); return clamp(y * 1.05 - .08, -1, .85) }),
  lead: curve(x => { const a = Math.tanh(5 * x + .12) - .12; return Math.tanh(1.7 * a) * .92 }),
}
const shaper = (c: BaseAudioContext, k: keyof typeof CURVES) => { const w = c.createWaveShaper(); w.curve = CURVES[k]; w.oversample = '4x'; return w }
const DC = (c: BaseAudioContext) => bq(c, 'highpass', 22, .5)

// ------------------------------------------------ impulse responses
function fft(re: Float64Array, im: Float64Array, inv = false) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]] } }
  for (let L = 2; L <= n; L <<= 1) { const a = (inv ? 2 : -2) * Math.PI / L, wr = Math.cos(a), wi = Math.sin(a), H = L >> 1; for (let i = 0; i < n; i += L) { let cr = 1, ci = 0; for (let k = 0; k < H; k++) { const p = i + k, q = p + H, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t } } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
}
const cache = new Map<string, AudioBuffer>()
/** A minimum-phase loudspeaker response from a measured-style curve of [Hz, dB] points. */
function cabIR(c: BaseAudioContext, key: string, pts: [number, number][], rip = 1.6): AudioBuffer {
  const id = key + c.sampleRate; const hit = cache.get(id); if (hit) return hit
  const N = 4096, re = new Float64Array(N), im = new Float64Array(N), xs = pts.map(p => Math.log(p[0])), ys = pts.map(p => p[1])
  for (let i = 0; i <= N / 2; i++) { const f = Math.max(12, i * c.sampleRate / N), lf = Math.log(f); let d = interp(lf, xs, ys); if (f > 300) d += rip * (Math.sin(lf * 23 + 1) * .6 + Math.sin(lf * 41 + 2) * .4 + Math.sin(lf * 71) * .3); re[i] = d / 20 * Math.LN10; if (i && i < N / 2) re[N - i] = re[i] }
  fft(re, im, true); for (let i = 1; i < N / 2; i++) { re[i] *= 2; re[N - i] = 0 } im.fill(0); fft(re, im)
  for (let i = 0; i < N; i++) { const m = Math.exp(re[i]); re[i] = m * Math.cos(im[i]); im[i] = m * Math.sin(im[i]) } fft(re, im, true)
  const L = 2048, b = c.createBuffer(1, L, c.sampleRate), d = b.getChannelData(0); let e = 0; for (let i = 0; i < L; i++) { d[i] = re[i] * (i > L * .7 ? .5 + .5 * Math.cos((i / L - .7) / .3 * Math.PI) : 1); e += d[i] * d[i] }
  const k = 1 / Math.sqrt(e); for (let i = 0; i < L; i++) d[i] *= k; cache.set(id, b); return b
}
const CABS: Record<string, [number, number][]> = {
  open112: [[20, -30], [70, -9], [110, 1], [180, 2], [400, -1], [800, -1], [1500, 1], [2500, 5], [3600, 4], [5000, -3], [6500, -13], [9000, -28], [20000, -50]],
  closed412: [[20, -34], [60, -12], [95, 3], [140, 4], [300, 0], [500, -3], [900, -2], [1700, 2], [2600, 5], [3700, 4], [4700, -4], [5800, -16], [8000, -32], [20000, -56]],
  bass810: [[20, -18], [40, -3], [70, 3], [120, 3], [250, 0], [500, -3], [900, 0], [1800, 2], [3000, -1], [4200, -9], [6000, -22], [10000, -36], [20000, -54]],
  body: [[20, -26], [80, -4], [110, 4], [200, 3], [380, -2], [700, 0], [1500, 0], [3000, 1], [6000, 1], [10000, -1], [16000, -6], [20000, -12]],
}
export interface Room { t: number; pre: number; damp: number; early: number; size: number; low: number }
export const ROOMS: Record<string, Room> = {
  booth: { t: .28, pre: 1, damp: 5200, early: .9, size: 4, low: .8 }, room: { t: .7, pre: 5, damp: 6500, early: .9, size: 9, low: 1 }, club: { t: 1.15, pre: 12, damp: 4800, early: .7, size: 17, low: 1.15 },
  plate: { t: 1.9, pre: 8, damp: 8500, early: .15, size: 6, low: .7 }, hall: { t: 2.5, pre: 24, damp: 5200, early: .5, size: 32, low: 1.15 }, arena: { t: 3.4, pre: 42, damp: 3800, early: .45, size: 60, low: 1.25 }, festival: { t: 1.5, pre: 70, damp: 2800, early: .25, size: 110, low: .9 }, cathedral: { t: 5.6, pre: 30, damp: 3400, early: .35, size: 48, low: 1.3 },
}
/** Stereo room response: discrete early reflections, then noise whose highs die away faster than its lows. */
export function roomIR(c: BaseAudioContext, key: string): AudioBuffer {
  const id = 'room' + key + c.sampleRate, hit = cache.get(id); if (hit) return hit
  const r = ROOMS[key] ?? ROOMS.hall, sr = c.sampleRate, n = Math.floor(Math.min(6.5, r.t * 1.25 + r.pre / 1000 + .1) * sr), b = c.createBuffer(2, n, sr); let s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch), p = Math.floor(r.pre / 1000 * sr), l1 = { y: 0 }, l2 = { y: 0 }; let lowS = 0
    for (let i = p; i < n; i++) {
      const t = (i - p) / sr, x = rnd(), a = Math.exp(-2 * Math.PI * Math.max(700, r.damp * Math.exp(-t / r.t * 2.1) + 500) / sr); l1.y = x * (1 - a) + l1.y * a; l2.y = l1.y * (1 - a) + l2.y * a
      lowS += (x - lowS) * .02; const build = Math.min(1, t / (.012 + r.size / 1400)); d[i] = (l2.y * 2.2 + lowS * r.low * .8) * Math.exp(-6.9 * t / r.t) * build
    }
    for (let k = 0; k < 14; k++) { const t = (r.pre * .35 + r.size * (1.1 + k * .72 + Math.abs(rnd()) * .8) / .343 * .34) / 1000, i = Math.floor(t * sr); if (i < n - 8) { const g = r.early * .5 * Math.exp(-k * .19) * (rnd() > 0 ? 1 : -1) * (ch ? .8 + .2 * rnd() : 1); for (let q = 0; q < 6; q++) d[i + q] += g * [.2, .5, .3, .12, .05, .02][q] } }
    let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]; const g = 1 / Math.sqrt(e + 1e-9); for (let i = 0; i < n; i++) d[i] *= g
  }
  cache.set(id, b); return b
}
export function conv(c: BaseAudioContext, b: AudioBuffer) { const k = c.createConvolver(); k.normalize = false; k.buffer = b; return k }
/** Undamped piano strings that ring when the pedal is down. */
export function stringsIR(c: BaseAudioContext) {
  const id = 'strings' + c.sampleRate, hit = cache.get(id); if (hit) return hit; const n = Math.floor(3 * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let k = 21; k < 97; k++) { const f = 440 * 2 ** ((k - 69) / 12) * (1 + (ch ? 1 : -1) * .0002), t60 = interp(k, [21, 60, 96], [5, 3, .9]), w = 2 * Math.PI * f / c.sampleRate, a = Math.exp(-6.9 / t60 / c.sampleRate); let y1 = Math.sin(-w + k * 1.7), y2 = Math.sin(-2 * w + k * 1.7), q = 2 * a * Math.cos(w), r = a * a; const g = interp(k, [21, 50, 96], [.5, 1, .4]); for (let i = 0; i < n; i++) { const y = q * y1 - r * y2; y2 = y1; y1 = y; d[i] += y * g } } let e = 0; for (let i = 0; i < n; i++) { d[i] *= Math.min(1, i / 1400); e += d[i] * d[i] } const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= g }
  cache.set(id, b); return b
}

const mix = (c: BaseAudioContext, wet: AudioNode, m: number) => { const i = G(c), o = G(c), d = G(c, 1), w = G(c, m); i.connect(d).connect(o); wet.connect(w).connect(o); return { i, o, d, w } }
const dB = (x: number) => 10 ** (x / 20)
const AMPS = ['Glass Clean', 'Tweed Crunch', 'British Stack', 'Modern Lead', 'Bass Tube', 'Acoustic DI']

/** Measured trim in dB for each amp at gain 1, 4, 7 and 10, so that more gain means more dirt and not more volume. */
const EVEN = [[-5, -9, -12, -14.5], [-12.2, -15, -16.4, -16.7], [-14, -14.1, -14.3, -13.4], [-13.8, -13.4, -12.8, -11.9], [-13.5, -17.2, -20.8, -21.7], [0, -1, -2, -3]]
export const FX: Record<string, FxDef> = {
  amp: {
    name: 'Amp', kind: 'Amp', color: '#c98b3a', about: 'Preamp valve, tone stack, power stage and loudspeaker cabinet.', params: { model: { min: 0, max: 5, def: 0, label: 'Model', opts: AMPS }, gain: { min: 0, max: 10, def: 4, label: 'Gain' }, bass: { min: 0, max: 10, def: 5, label: 'Bass' }, mid: { min: 0, max: 10, def: 5, label: 'Middle' }, treble: { min: 0, max: 10, def: 5, label: 'Treble' }, presence: { min: 0, max: 10, def: 5, label: 'Presence' }, level: { min: 0, max: 10, def: 6, label: 'Master' } },
    build(c, v) {
      const inp = G(c), hp = bq(c, 'highpass', 70, .6), push = bq(c, 'peaking', 750, .6, 0), pre = G(c), dc = DC(c), tight = bq(c, 'highpass', 90, .6), pre2 = G(c), dc2 = DC(c), b = bq(c, 'lowshelf', 130), m = bq(c, 'peaking', 620, .7), t = bq(c, 'highshelf', 2600), pw = shaper(c, 'tube'), pr = bq(c, 'highshelf', 3600), o = G(c), s1 = c.createWaveShaper(), s2 = c.createWaveShaper(); let cab = c.createConvolver(); cab.normalize = false; s1.oversample = s2.oversample = '4x'
      chain(inp, hp, push, pre, s1, dc, tight, pre2, s2, dc2, b, m, t, pw, pr, cab, o)
      const M = [{ s1: 'tube', s2: 'tube', g: [.5, 4], g2: .8, hp: 60, th: 60, p: 0, cab: 'open112', out: 1.5 }, { s1: 'drive', s2: 'tube', g: [.8, 16], g2: 1, hp: 80, th: 90, p: 3, cab: 'open112', out: .95 }, { s1: 'drive', s2: 'drive', g: [1.6, 40], g2: 1.6, hp: 100, th: 130, p: 5, cab: 'closed412', out: .7 }, { s1: 'lead', s2: 'lead', g: [3, 110], g2: 1.8, hp: 130, th: 170, p: 7, cab: 'closed412', out: .56 }, { s1: 'tube', s2: 'tube', g: [.6, 9], g2: 1, hp: 28, th: 28, p: 0, cab: 'bass810', out: 1.15 }, { s1: 'tube', s2: 'tube', g: [.25, .7], g2: .55, hp: 50, th: 40, p: 0, cab: 'body', out: 2.6 }] as const
      const up = () => { const a = M[Math.round(v.model)] ?? M[0], g = a.g[0] * (a.g[1] / a.g[0]) ** (v.gain / 10); s1.curve = CURVES[a.s1]; s2.curve = CURVES[a.s2]; hp.frequency.value = a.hp; tight.frequency.value = a.th; push.gain.value = a.p; to(pre.gain, g, c); to(pre2.gain, a.g2, c); to(b.gain, (v.bass - 5) * 2.4, c); to(m.gain, (v.mid - 5) * 2.2, c); to(t.gain, (v.treble - 5) * 2.2, c); to(pr.gain, (v.presence - 5) * 1.6, c); to(o.gain, (v.level / 6) ** 1.6 * a.out / (1 + v.gain * .035) * dB(interp(v.gain, [1, 4, 7, 10], EVEN[Math.round(v.model)] ?? EVEN[0])), c); const ir = cabIR(c, a.cab, CABS[a.cab]); if (cab.buffer !== ir) { const n = c.createConvolver(); n.normalize = false; n.buffer = ir; pr.disconnect(); pr.connect(n); n.connect(o); try { cab.disconnect() } catch { /* first build */ } cab = n } }
      up(); return { in: inp, out: o, set(k, x) { v[k] = x; up() } }
    },
  },
  comp: {
    name: 'Compressor', kind: 'Dynamics', color: '#3f7fb8', about: 'Evens out loud and quiet notes and adds sustain.', params: { amount: { min: 0, max: 1, def: .45, label: 'Squeeze' }, attack: { min: 1, max: 80, def: 12, label: 'Attack', unit: 'ms' }, release: { min: 40, max: 800, def: 180, label: 'Release', unit: 'ms' }, gain: { min: -6, max: 18, def: 3, label: 'Output', unit: 'dB' } },
    build(c, v) { const k = c.createDynamicsCompressor(), o = G(c); k.knee.value = 8; k.connect(o); const up = () => { to(k.threshold, -6 - v.amount * 34, c); to(k.ratio, 2 + v.amount * 8, c); to(k.attack, v.attack / 1000, c); to(k.release, v.release / 1000, c); to(o.gain, dB(v.gain), c) }; up(); return { in: k, out: o, set(a, x) { v[a] = x; up() }, meter: () => k.reduction } },
  },
  gate: {
    name: 'Noise gate', kind: 'Dynamics', color: '#5d6b7a', about: 'Closes the channel when you stop playing, so hiss disappears.', params: { thresh: { min: -80, max: -20, def: -52, label: 'Threshold', unit: 'dB' } },
    build(c, v) { // a level follower opens the gain through a steep curve
      const i = G(c), a = c.createWaveShaper(), l = bq(c, 'lowpass', 18, .5), g = G(c, 0), sh = c.createWaveShaper(); a.curve = curve(Math.abs); i.connect(g); chain(i, a, l, sh); sh.connect(g.gain); const up = () => { const t = dB(v.thresh) * .64; sh.curve = curve(x => clamp((x - t * .6) / (t * .8 + 1e-6)), 16385) }; up(); return { in: i, out: g, set(k, x) { v[k] = x; up() } }
    },
  },
  eq: {
    name: 'Equaliser', kind: 'Tone', color: '#4f9a7a', about: 'Shape low, middle and high frequencies.', params: { low: { min: -15, max: 15, def: 0, label: 'Low', unit: 'dB' }, lm: { min: -15, max: 15, def: 0, label: 'Low mid', unit: 'dB' }, hm: { min: -15, max: 15, def: 0, label: 'High mid', unit: 'dB' }, high: { min: -15, max: 15, def: 0, label: 'High', unit: 'dB' }, hp: { min: 20, max: 600, def: 20, label: 'Low cut', unit: 'Hz', log: true }, lp: { min: 1500, max: 20000, def: 20000, label: 'High cut', unit: 'Hz', log: true } },
    build(c, v) { const hp = bq(c, 'highpass', 20), a = bq(c, 'lowshelf', 110), b = bq(c, 'peaking', 380, .8), d = bq(c, 'peaking', 2400, .8), e = bq(c, 'highshelf', 7500), lp = bq(c, 'lowpass', 20000); chain(hp, a, b, d, e, lp); const up = () => { to(hp.frequency, v.hp, c); to(a.gain, v.low, c); to(b.gain, v.lm, c); to(d.gain, v.hm, c); to(e.gain, v.high, c); to(lp.frequency, v.lp, c) }; up(); return { in: hp, out: lp, set(k, x) { v[k] = x; up() } } },
  },
  drive: {
    name: 'Overdrive', kind: 'Drive', color: '#3f9b46', about: 'Soft clipping with a mid push. Cleans up when you play softly.', params: { drive: { min: 0, max: 10, def: 4, label: 'Drive' }, tone: { min: 0, max: 10, def: 5, label: 'Tone' }, level: { min: 0, max: 10, def: 5, label: 'Level' } },
    build(c, v) { const i = G(c), hp = bq(c, 'highpass', 320, .5), g = G(c), s = shaper(c, 'drive'), dry = G(c, .5), t = bq(c, 'lowpass', 3000, .5), o = G(c); i.connect(dry).connect(t); chain(i, hp, g, s, t, o); const up = () => { to(g.gain, 1.5 * 22 ** (v.drive / 10), c); to(t.frequency, 900 * 8 ** (v.tone / 10), c); to(o.gain, v.level / 5 * .55, c) }; up(); return { in: i, out: o, set(k, x) { v[k] = x; up() } } },
  },
  dist: {
    name: 'Distortion', kind: 'Drive', color: '#d8742a', about: 'Hard clipping for rock and metal.', params: { drive: { min: 0, max: 10, def: 6, label: 'Distortion' }, tone: { min: 0, max: 10, def: 5, label: 'Filter' }, level: { min: 0, max: 10, def: 5, label: 'Level' } },
    build(c, v) { const hp = bq(c, 'highpass', 110, .6), g = G(c), s = shaper(c, 'hard'), d = DC(c), t = bq(c, 'lowpass', 3500, .6), o = G(c); chain(hp, g, s, d, t, o); const up = () => { to(g.gain, 2 * 45 ** (v.drive / 10), c); to(t.frequency, 1000 * 8 ** (v.tone / 10), c); to(o.gain, v.level / 5 * .34, c) }; up(); return { in: hp, out: o, set(k, x) { v[k] = x; up() } } },
  },
  fuzz: {
    name: 'Fuzz', kind: 'Drive', color: '#b8323c', about: 'Squares the wave into a thick 1960s buzz.', params: { drive: { min: 0, max: 10, def: 6, label: 'Fuzz' }, tone: { min: 0, max: 10, def: 5, label: 'Tone' }, level: { min: 0, max: 10, def: 5, label: 'Volume' } },
    build(c, v) { const lp = bq(c, 'lowpass', 2800, .4), g = G(c), s = shaper(c, 'fuzz'), d = DC(c), sc = bq(c, 'peaking', 700, .6, -6), t = bq(c, 'lowpass', 4000, .5), o = G(c); chain(lp, g, s, d, sc, t, o); const up = () => { to(g.gain, .6 * 40 ** (v.drive / 10), c); to(t.frequency, 700 * 10 ** (v.tone / 10), c); to(o.gain, v.level / 5 * .26, c) }; up(); return { in: lp, out: o, set(k, x) { v[k] = x; up() } } },
  },
  wah: {
    name: 'Wah', kind: 'Tone', color: '#6f6f78', about: 'A moving peak that makes notes talk. Auto follows how hard you play.', params: { mode: { min: 0, max: 2, def: 0, label: 'Mode', opts: ['Auto', 'Pedal', 'Slow sweep'] }, pos: { min: 0, max: 1, def: .4, label: 'Pedal' }, depth: { min: 0, max: 1, def: .7, label: 'Range' } },
    build(c, v) { const i = G(c), f = bq(c, 'bandpass', 500, 4.5), o = G(c, 2.4), a = c.createWaveShaper(), l = bq(c, 'lowpass', 8), e = G(c, 0), w = lfo(c, .45), wg = G(c, 0); a.curve = curve(Math.abs); chain(i, f, o); chain(i, a, l, e); e.connect(f.detune); w.connect(wg).connect(f.detune); const up = () => { const m = Math.round(v.mode); to(e.gain, m === 0 ? v.depth * 22000 : 0, c); to(wg.gain, m === 2 ? v.depth * 1500 : 0, c); to(f.frequency, m === 1 ? 380 * 6 ** (v.pos * v.depth) : m === 2 ? 950 : 420, c, .04) }; up(); return { in: i, out: o, set(k, x) { v[k] = x; up() }, stop() { w.stop() } } },
  },
  chorus: {
    name: 'Chorus', kind: 'Modulation', color: '#4aa6c4', about: 'Copies of the sound drift in time, like several players at once.', params: { rate: { min: .1, max: 6, def: .8, label: 'Rate', unit: 'Hz', log: true }, depth: { min: 0, max: 1, def: .5, label: 'Depth' }, mix: { min: 0, max: 1, def: .5, label: 'Mix' } },
    build(c, v) { const mg = c.createChannelMerger(2), a = c.createDelay(.1), b = c.createDelay(.1), l = lfo(c, .8), l2 = lfo(c, .67), g = G(c), g2 = G(c); a.delayTime.value = .013; b.delayTime.value = .019; l.connect(g).connect(a.delayTime); l2.connect(g2).connect(b.delayTime); const mono = G(c); mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.connect(a).connect(mg, 0, 0); mono.connect(b).connect(mg, 0, 1); const m = mix(c, mg, .5); m.i.connect(mono); const up = () => { to(l.frequency, v.rate, c); to(l2.frequency, v.rate * .83, c); to(g.gain, v.depth * .0048, c); to(g2.gain, v.depth * -.0052, c); to(m.w.gain, v.mix, c); to(m.d.gain, 1 - v.mix * .35, c) }; up(); return { in: m.i, out: m.o, set(k, x) { v[k] = x; up() }, stop() { l.stop(); l2.stop() } } },
  },
  flanger: {
    name: 'Flanger', kind: 'Modulation', color: '#7a5fb0', about: 'A very short moving delay: the jet-plane sweep.', params: { rate: { min: .05, max: 4, def: .25, label: 'Rate', unit: 'Hz', log: true }, depth: { min: 0, max: 1, def: .7, label: 'Depth' }, fb: { min: 0, max: .9, def: .6, label: 'Feedback' }, mix: { min: 0, max: 1, def: .5, label: 'Mix' } },
    build(c, v) { const d = c.createDelay(.05), f = G(c), l = lfo(c, .25), g = G(c); d.delayTime.value = .0042; l.connect(g).connect(d.delayTime); d.connect(f).connect(d); const m = mix(c, d, .5); m.i.connect(d); const up = () => { to(l.frequency, v.rate, c); to(g.gain, v.depth * .0034, c); to(f.gain, Math.min(.88, v.fb), c); to(m.w.gain, v.mix, c); to(m.d.gain, 1 - v.mix * .3, c) }; up(); return { in: m.i, out: m.o, set(k, x) { v[k] = x; up() }, stop() { l.stop() } } },
  },
  phaser: {
    name: 'Phaser', kind: 'Modulation', color: '#e08b2c', about: 'Six moving notches sweep through the sound.', params: { rate: { min: .05, max: 6, def: .5, label: 'Rate', unit: 'Hz', log: true }, depth: { min: 0, max: 1, def: .7, label: 'Depth' }, fb: { min: 0, max: .85, def: .35, label: 'Feedback' }, mix: { min: 0, max: 1, def: .5, label: 'Mix' } },
    build(c, v) { const ap = [320, 560, 900, 1500, 2300, 3400].map(f => bq(c, 'allpass', f, .6)), l = lfo(c, .5), g = G(c), fb = G(c), dl = c.createDelay(.01); dl.delayTime.value = .003; ap.forEach(a => g.connect(a.detune)); l.connect(g); chain(...ap); ap[5].connect(fb).connect(dl).connect(ap[0]); const m = mix(c, ap[5], .5); m.i.connect(ap[0]); const up = () => { to(l.frequency, v.rate, c); to(g.gain, v.depth * 1700, c); to(fb.gain, v.fb, c); to(m.w.gain, v.mix * 1.1, c); to(m.d.gain, 1 - v.mix * .2, c) }; up(); return { in: m.i, out: m.o, set(k, x) { v[k] = x; up() }, stop() { l.stop() } } },
  },
  tremolo: {
    name: 'Tremolo', kind: 'Modulation', color: '#c7b13b', about: 'The volume pulses up and down. Stereo swings it side to side.', params: { rate: { min: .5, max: 14, def: 5, label: 'Rate', unit: 'Hz', log: true }, depth: { min: 0, max: 1, def: .6, label: 'Depth' }, stereo: { min: 0, max: 1, def: 0, label: 'Stereo' } },
    build(c, v) { const i = G(c), g = G(c), p = c.createStereoPanner(), l = lfo(c, 5), a = G(c), b = G(c); chain(i, g, p); l.connect(a).connect(g.gain); l.connect(b).connect(p.pan); const up = () => { to(l.frequency, v.rate, c); to(g.gain, 1 - v.depth * .5 * (1 - v.stereo), c); to(a.gain, v.depth * .5 * (1 - v.stereo), c); to(b.gain, v.depth * v.stereo, c) }; up(); return { in: i, out: p, set(k, x) { v[k] = x; up() }, stop() { l.stop() } } },
  },
  rotary: {
    name: 'Rotary speaker', kind: 'Modulation', color: '#8d5a34', about: 'A spinning horn and drum, as in an organ cabinet. Doppler pitch, volume and pan all turn together.', params: { speed: { min: 0, max: 1, def: 0, label: 'Speed', opts: ['Slow', 'Fast'] }, depth: { min: 0, max: 1, def: .8, label: 'Depth' }, drive: { min: 0, max: 1, def: .2, label: 'Drive' } },
    build(c, v) { const i = G(c), pre = G(c), sh = shaper(c, 'tube'), o = G(c, .95), lo = bq(c, 'lowpass', 800), hi = bq(c, 'highpass', 800), hl = lfo(c, .8), ll = lfo(c, .7); chain(i, pre, sh); const part = (f: AudioNode, l: OscillatorNode, dt: number, am: number, pn: number) => { const d = c.createDelay(.03), a = G(c, .8), p = c.createStereoPanner(), g1 = G(c), g2 = G(c), g3 = G(c), q = c.createDelay(.5); d.delayTime.value = .004; sh.connect(f); chain(f, d, a, p, o); l.connect(g1).connect(d.delayTime); l.connect(g2).connect(a.gain); l.connect(q); q.connect(g3).connect(p.pan); return () => { to(g1.gain, dt * v.depth, c); to(g2.gain, am * v.depth, c); to(g3.gain, pn * v.depth, c); to(q.delayTime, .25 / (v.speed > .5 ? 6.6 : .8), c) } }; const h = part(hi, hl, .00055, .28, .75), w = part(lo, ll, .0003, .16, .35); const up = () => { const f = v.speed > .5; hl.frequency.setTargetAtTime(f ? 6.7 : .8, c.currentTime, f ? .35 : .6); ll.frequency.setTargetAtTime(f ? 5.9 : .66, c.currentTime, f ? 1.4 : 1.6); to(pre.gain, .8 + v.drive * 5, c); to(o.gain, .95 / (1 + v.drive * 1.1), c); h(); w() }; up(); return { in: i, out: o, set(k, x) { v[k] = x; up() }, stop() { hl.stop(); ll.stop() } } },
  },
  crush: {
    name: 'Bit crusher', kind: 'Drive', color: '#5a8f2f', about: 'Fewer volume steps and less treble, like an old game console.', params: { bits: { min: 2, max: 12, def: 5, label: 'Bits' }, tone: { min: 500, max: 16000, def: 6000, label: 'Tone', unit: 'Hz', log: true }, mix: { min: 0, max: 1, def: .7, label: 'Mix' } },
    build(c, v) { const s = c.createWaveShaper(), l = bq(c, 'lowpass', 6000), m = mix(c, l, .7); m.i.connect(s).connect(l); const up = () => { const n = 2 ** v.bits / 2; s.curve = curve(x => Math.round(x * n) / n, 8193); to(l.frequency, v.tone, c); to(m.w.gain, v.mix, c); to(m.d.gain, 1 - v.mix, c) }; up(); return { in: m.i, out: m.o, set(k, x) { v[k] = x; up() } } },
  },
  delay: {
    name: 'Delay', kind: 'Space', color: '#3b6fd1', about: 'Echoes that bounce left and right and get darker.', params: { time: { min: 40, max: 1200, def: 360, label: 'Time', unit: 'ms', log: true }, fb: { min: 0, max: .9, def: .38, label: 'Repeats' }, tone: { min: 600, max: 12000, def: 3800, label: 'Tone', unit: 'Hz', log: true }, mix: { min: 0, max: 1, def: .28, label: 'Mix' } },
    build(c, v) { const a = c.createDelay(2.5), b = c.createDelay(2.5), l = bq(c, 'lowpass', 3800, .3), h2 = bq(c, 'highpass', 140, .4), f = G(c), pa = c.createStereoPanner(), pb = c.createStereoPanner(), w = G(c); pa.pan.value = -.55; pb.pan.value = .55; const m = mix(c, w, .3); chain(m.i, l, h2, a); a.connect(pa).connect(w); a.connect(b); b.connect(pb).connect(w); b.connect(f).connect(l); const up = () => { to(a.delayTime, v.time / 1000, c, .08); to(b.delayTime, v.time / 1000, c, .08); to(f.gain, Math.min(.88, v.fb), c); to(l.frequency, v.tone, c); to(m.w.gain, v.mix * 1.2, c) }; up(); return { in: m.i, out: m.o, set(k, x) { v[k] = x; up() } } },
  },
  reverb: {
    name: 'Reverb', kind: 'Space', color: '#2f8f8b', about: 'Puts the sound in a real-sized space.', params: { room: { min: 0, max: 6, def: 1, label: 'Space', opts: ['Booth', 'Room', 'Club', 'Plate', 'Hall', 'Arena', 'Cathedral'] }, mix: { min: 0, max: 1, def: .25, label: 'Mix' } },
    build(c, v) { let k = c.createConvolver(); const w = G(c), m = mix(c, w, .25), rooms = ['booth', 'room', 'club', 'plate', 'hall', 'arena', 'cathedral']; let cur = ''; const up = () => { const r = rooms[Math.round(v.room)]; if (r !== cur) { cur = r; const n = conv(c, roomIR(c, r)); m.i.connect(n); n.connect(w); try { m.i.disconnect(k) } catch { /* first build */ } k = n } to(m.w.gain, v.mix * 1.3, c); to(m.d.gain, 1 - v.mix * .4, c) }; up(); return { in: m.i, out: m.o, set(a, x) { v[a] = x; up() } } },
  },
}
export const fxDefaults = (t: string, over: Record<string, number> = {}) => ({ ...Object.fromEntries(Object.entries(FX[t].params).map(([k, p]) => [k, p.def])), ...over })
export const slot = (type: string, over: Record<string, number> = {}, on = true): FxSlot => ({ id: Math.random().toString(36).slice(2, 9), type, on, v: fxDefaults(type, over) })
/** A row of effects that can be changed while sound is running. */
export class Rack {
  in: GainNode; out: GainNode; inst: (FxInst & { id: string })[] = []; private c: BaseAudioContext
  constructor(c: BaseAudioContext, slots: FxSlot[]) { this.c = c; this.in = G(c); this.out = G(c); this.load(slots) }
  load(slots: FxSlot[]) {
    this.in.disconnect(); this.inst.forEach(i => { i.out.disconnect(); i.stop?.() })
    this.inst = slots.filter(s => s.on && FX[s.type]).map(s => ({ ...FX[s.type].build(this.c, { ...fxDefaults(s.type), ...s.v }), id: s.id })); let last: AudioNode = this.in; for (const i of this.inst) { last.connect(i.in); last = i.out } last.connect(this.out)
  }
  set(id: string, k: string, v: number) { this.inst.find(i => i.id === id)?.set(k, v) }
}
