/** Keyboard tones: recorded instruments, a drawbar organ and an analogue-style synth, with pedals, bend and vibrato. */
import { clamp, interp } from '../core/util'
import { freq } from '../core/theory'
import { choose, loadBank, play, type Bank } from './bank'
import { conv, slot, stringsIR, type FxSlot } from './fx'
export interface Tone { id: string; name: string; group: string; about: string; bank?: string; kind: 'hit' | 'hold' | 'organ' | 'synth'; rel?: number; gain?: number; fx?: () => FxSlot[]; syn?: Syn; split?: [string, number, string]; oct?: number; real?: boolean; res?: boolean; velo?: number; undamped?: boolean; tone?: number }
interface Syn { osc: [OscillatorType, number, number][]; cut: number; env: number; q: number; a: number; d: number; s: number; r: number; fd: number; uni?: number; glide?: boolean; vib?: number; noise?: number }
const T = (o: Tone) => o
export const TONES: Tone[] = [
  T({ id: 'grand', name: 'Concert Grand', group: 'Pianos', about: 'A full-size grand recorded at four strengths, with string resonance and hammer noise.', bank: 'grand', kind: 'hit', rel: .28, res: true, real: true }),
  T({ id: 'upright', name: 'Pub Upright', group: 'Pianos', about: 'An old upright with character.', bank: 'upright', kind: 'hit', rel: .25, res: true, real: true }),
  T({ id: 'cp80', name: 'Electric Grand', group: 'Pianos', about: 'Real strings, pickups instead of a soundboard: the 1980s stage piano.', bank: 'cp80', kind: 'hit', rel: .25, real: true, fx: () => [slot('chorus', { mix: .25 })] }),
  T({ id: 'rhodes', name: 'Stage 73', group: 'Electric pianos', about: 'Hammers hit metal tines. Soft is bell-like, hard barks.', bank: 'rhodes', kind: 'hit', rel: .22, real: true, fx: () => [slot('tremolo', { rate: 4.5, depth: .35, stereo: 1 })] }),
  T({ id: 'wurli', name: 'Reed 200', group: 'Electric pianos', about: 'Steel reeds with a bite when you dig in.', bank: 'wurli', kind: 'hit', rel: .2, real: true, fx: () => [slot('tremolo', { rate: 5.6, depth: .3 })] }),
  T({ id: 'fm', name: 'FM Tines', group: 'Electric pianos', about: 'The glassy digital ballad piano.', bank: 'fm', kind: 'hit', rel: .25, real: true, fx: () => [slot('chorus', { mix: .4 })] }),
  T({ id: 'organ', name: 'Drawbar Organ', group: 'Organs', about: 'Nine drawbars, key click, percussion and a rotary speaker. The mod wheel spins it up.', kind: 'organ', rel: .05, fx: () => [slot('rotary', { speed: 0 })] }),
  T({ id: 'pipes', name: 'Pipe Organ', group: 'Organs', about: 'A real church organ.', bank: 'pipes', kind: 'hold', rel: .45, gain: .7, real: true, velo: .1 }),
  T({ id: 'harpsi', name: 'Harpsichord', group: 'Keys', about: 'Plucked strings. Every note is equally loud, as on the real one.', bank: 'harpsi', kind: 'hit', rel: .12, real: true, velo: .15 }),
  T({ id: 'strings', name: 'String Section', group: 'Orchestra', about: 'Cellos below, violins above, with natural vibrato.', bank: 'strings', kind: 'hold', rel: .5, split: ['cello', 57, 'violin'], real: true, gain: .8 }),
  T({ id: 'pizz', name: 'Pizzicato', group: 'Orchestra', about: 'Violins plucked with a finger.', bank: 'pizz', kind: 'hit', rel: .4, real: true, undamped: true }),
  T({ id: 'brass', name: 'Brass Section', group: 'Orchestra', about: 'Trombones below, trumpets above.', bank: 'brass', kind: 'hold', rel: .18, split: ['trombone', 57, 'trumpet'], real: true, gain: .8 }),
  T({ id: 'sax', name: 'Tenor Sax', group: 'Orchestra', about: 'A tenor player holding long notes with vibrato.', bank: 'sax', kind: 'hold', rel: .12, real: true }),
  T({ id: 'flute', name: 'Flute', group: 'Orchestra', about: 'Breathy and round.', bank: 'flute', kind: 'hold', rel: .15, real: true }),
  T({ id: 'clarinet', name: 'Clarinet', group: 'Orchestra', about: 'Woody and dark.', bank: 'clarinet', kind: 'hold', rel: .12, real: true }),
  T({ id: 'harmonica', name: 'Harmonica', group: 'Orchestra', about: 'A ten-hole blues harp.', bank: 'harmonica', kind: 'hold', rel: .1, real: true }),
  T({ id: 'harp', name: 'Concert Harp', group: 'Orchestra', about: 'Plucked strings that ring on.', bank: 'harp', kind: 'hit', rel: 1.4, real: true, undamped: true }),
  T({ id: 'vibes', name: 'Vibraphone', group: 'Mallets', about: 'Metal bars with soft mallets.', bank: 'vibes', kind: 'hit', rel: .4, real: true, fx: () => [slot('tremolo', { rate: 5, depth: .25 })] }),
  T({ id: 'marimba', name: 'Marimba', group: 'Mallets', about: 'Rosewood bars over tubes.', bank: 'marimba', kind: 'hit', real: true, undamped: true }),
  T({ id: 'xylo', name: 'Xylophone', group: 'Mallets', about: 'Dry, bright wood.', bank: 'xylo', kind: 'hit', real: true, undamped: true }),
  T({ id: 'glock', name: 'Glockenspiel', group: 'Mallets', about: 'Tiny steel bars, very high.', bank: 'glock', kind: 'hit', real: true, undamped: true, gain: .7 }),
  T({ id: 'bells', name: 'Tubular Bells', group: 'Mallets', about: 'Church-bell tubes.', bank: 'bells', kind: 'hit', real: true, rel: .8 }),
  T({ id: 'kalimba', name: 'Kalimba', group: 'Mallets', about: 'Thumb piano from Kenya.', bank: 'kalimba', kind: 'hit', real: true, undamped: true }),
  T({ id: 'lead', name: 'Saw Lead', group: 'Synths', about: 'Bright solo voice. Push the mod wheel for vibrato.', kind: 'synth', syn: { osc: [['sawtooth', 0, -6], ['sawtooth', 0, 7], ['square', -12, 0]], cut: 1800, env: 4200, q: 4, a: .004, d: .4, s: .75, r: .15, fd: .35, vib: .1 }, fx: () => [slot('delay', { time: 330, mix: .22 })] }),
  T({ id: 'pad', name: 'Warm Pad', group: 'Synths', about: 'Slow, wide and soft.', kind: 'synth', gain: .7, syn: { osc: [['sawtooth', 0, -9], ['sawtooth', 0, 9], ['triangle', -12, 0]], cut: 500, env: 1400, q: .8, a: .5, d: 1.5, s: .85, r: 1.4, fd: 1.6 }, fx: () => [slot('chorus', { mix: .5, depth: .7 })] }),
  T({ id: 'super', name: 'Super Saws', group: 'Synths', about: 'Seven detuned saws: the festival chord sound.', kind: 'synth', gain: .6, syn: { osc: [['sawtooth', 0, 0]], uni: 7, cut: 4500, env: 5000, q: .7, a: .006, d: .5, s: .8, r: .3, fd: .5 } }),
  T({ id: 'synbrass', name: 'Synth Brass', group: 'Synths', about: 'The 1980s stadium intro.', kind: 'synth', gain: .75, syn: { osc: [['sawtooth', 0, -5], ['sawtooth', 0, 6]], cut: 420, env: 3800, q: 1.2, a: .03, d: .6, s: .8, r: .25, fd: .7 }, fx: () => [slot('chorus', { mix: .35 })] }),
  T({ id: 'pluck', name: 'Pluck', group: 'Synths', about: 'Short and bouncy, made for patterns.', kind: 'synth', syn: { osc: [['sawtooth', 0, -4], ['square', 0, 5]], cut: 260, env: 5200, q: 3, a: .002, d: .28, s: 0, r: .2, fd: .16 }, fx: () => [slot('delay', { time: 375, mix: .3 })] }),
  T({ id: 'synbass', name: 'Synth Bass', group: 'Synths', about: 'Fat, round and low.', kind: 'synth', syn: { osc: [['sawtooth', 0, 0], ['square', -12, 0]], cut: 180, env: 1900, q: 5, a: .003, d: .35, s: .5, r: .09, fd: .22 } }),
  T({ id: 'choir', name: 'Synth Choir', group: 'Synths', about: 'A synthesised ooh and aah.', kind: 'synth', gain: .7, syn: { osc: [['sawtooth', 0, -7], ['sawtooth', 0, 8]], cut: 900, env: 300, q: .7, a: .22, d: 1, s: .9, r: .6, fd: 1, vib: .12, noise: .03 }, fx: () => [slot('chorus', { mix: .5 }), slot('eq', { lm: 6, hm: 7, high: -8 })] }),
]
export const TONE = Object.fromEntries(TONES.map(t => [t.id, t])) as Record<string, Tone>
export const DRAWBARS = [[-12, '16′'], [7, '5⅓′'], [0, '8′'], [12, '4′'], [19, '2⅔′'], [24, '2′'], [28, '1⅗′'], [31, '1⅓′'], [36, '1′']] as const
export interface KeySet { tone: string; layer?: string; splitTone?: string; split?: number; octave: number; transpose: number; bars: number[]; perc: number; bright: number; release: number; res: number; velo: number }
export const keyDefaults = (): KeySet => ({ tone: 'grand', octave: 0, transpose: 0, bars: [8, 8, 8, 0, 0, 0, 0, 0, 2], perc: 1, bright: 0, release: 1, res: .5, velo: 1 })
interface Held { n: number; stop(t: number, soft?: boolean): void; bend(s: number, t: number): void; on: boolean; ped: boolean; sos: boolean; at: number }

export class Keys {
  banks = new Map<string, Bank>(); held: Held[] = []; sus = false; soft = false; sost = false; bendV = 0; modV = 0; private bus: GainNode; private tone: BiquadFilterNode; private res: GainNode; private lfo: OscillatorNode; private lg: GainNode; private strings?: ConvolverNode
  constructor(public c: BaseAudioContext, public out: AudioNode, public set: KeySet) {
    this.bus = c.createGain(); this.tone = c.createBiquadFilter(); this.tone.type = 'highshelf'; this.tone.frequency.value = 2200; this.bus.connect(this.tone).connect(out); this.res = c.createGain(); this.res.gain.value = 0; this.bus.connect(this.res)
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 5.4; this.lg = c.createGain(); this.lg.gain.value = 0; this.lfo.connect(this.lg); this.lfo.start(); this.apply()
  }
  apply() { this.tone.gain.setTargetAtTime(this.set.bright, this.c.currentTime, .03); const t = TONE[this.set.tone]; if (t?.res && !this.strings) { this.strings = conv(this.c, stringsIR(this.c)); this.res.connect(this.strings).connect(this.out) } }
  tones() { return [this.set.tone, this.set.layer, this.set.splitTone].filter(Boolean) as string[] }
  async load() { this.apply(); await Promise.all(this.tones().map(async t => { const b = TONE[t]?.bank; if (b) this.banks.set(b, await loadBank(b)) })) }
  async ready() { await this.load(); await Promise.all([...this.banks.values()].map(b => b.ready)) }
  on(n: number, v = .7, at = this.c.currentTime) {
    v = clamp(.6 + (v - .6) * this.set.velo, .02, 1); const s = this.set, low = s.splitTone && n < (s.split ?? 54)
    this.held.filter(h => h.n === n && h.on).forEach(h => { h.on = false; h.stop(at, true) })
    const t = low ? s.splitTone! : s.tone; this.voice(TONE[t], n, v, at); if (s.layer && !low) this.voice(TONE[s.layer], n, v * .85, at)
    if (this.held.length > 72) { this.held.sort((a, b) => a.at - b.at).splice(0, this.held.length - 72).forEach(h => h.stop(at, true)) }
  }
  off(n: number, at = this.c.currentTime) { for (const h of this.held) if (h.n === n && h.on) { h.on = false; if (this.sus || h.sos) h.ped = true; else this.end(h, at) } }
  private end(h: Held, at: number) { h.stop(at); this.held = this.held.filter(x => x !== h) }
  sustain(on: boolean, at = this.c.currentTime) {
    if (on === this.sus) return; this.sus = on; const res = TONE[this.set.tone]?.res; this.res.gain.setTargetAtTime(on && res ? this.set.res * .22 : 0, at, on ? .05 : .09)
    if (res && this.set.tone === 'grand') { const b = this.banks.get('grand'), z = b && choose(b, on ? 'pedD' : 'pedU', .5); if (z) play(this.c, z, this.bus, { at, gain: .1 }) }
    if (!on) for (const h of [...this.held]) if (h.ped && !h.sos) this.end(h, at)
  }
  sostenuto(on: boolean, at = this.c.currentTime) { this.sost = on; if (on) this.held.forEach(h => { if (h.on) h.sos = true }); else for (const h of [...this.held]) { h.sos = false; if (!h.on && !this.sus) this.end(h, at) } }
  bend(s: number, at = this.c.currentTime) { this.bendV = s; this.held.forEach(h => h.bend(s, at)) }
  mod(v: number, at = this.c.currentTime) { this.modV = v; this.lg.gain.setTargetAtTime(v * 45, at, .05) }
  private voice(t: Tone | undefined, n0: number, v: number, at: number) {
    if (!t) return; const n = n0 + this.set.transpose + (t.oct ?? 0), g = (t.gain ?? 1), h: Held = { n: n0, on: true, ped: false, sos: false, at, stop() {}, bend() {} }
    if (t.kind === 'organ') this.organ(h, n, v, at); else if (t.kind === 'synth') this.synth(h, t, n, v, at, g)
    else {
      const b = this.banks.get(t.bank!); if (!b) return; const art = t.split ? (n < t.split[1] ? t.split[0] : t.split[2]) : 's', z = choose(b, art, this.soft ? v * .6 : v, n); if (!z) return
      const rate = 2 ** ((n - z.n!) / 12), lv = t.velo !== undefined ? 1 - t.velo + v * t.velo : v ** 1.5, layer = (z.v + 1) / b.layers.get(art)!
      const vo = play(this.c, z, this.bus, { at, gain: .92 * g * lv * (this.soft ? .75 : 1), rate, cut: t.velo === undefined && layer > v + .12 ? 2500 + 14000 * v : this.soft ? 6000 : undefined, attack: t.kind === 'hold' ? .02 + (1 - v) * .05 : .001 }); this.lg.connect(vo.src.detune)
      if (this.bendV) vo.src.detune.setValueAtTime(this.bendV * 100, at)
      const rel = (t.undamped || (t.res && n > 88) ? 2.4 : (t.rel ?? .3) * (t.res ? interp(n, [21, 60, 88], [1.7, 1, .7]) : 1)) * this.set.release
      h.bend = (s, w) => vo.src.detune.setTargetAtTime(s * 100, w, .012); h.stop = (w, soft) => { vo.stop(w, soft ? Math.max(rel, .35) : rel); if (!soft && t.id === 'grand' && n <= 88) { const r = choose(b, 'rel', .5, n), th = choose(b, 'thump', .5); if (r) play(this.c, r, this.bus, { at: w, gain: .1 * v * clamp(1 - (w - at) / 6), rate: 2 ** ((n - r.n!) / 12) }); if (th) play(this.c, th, this.bus, { at: w, gain: .05 }) } }
    }
    this.held.push(h)
  }
  private organ(h: Held, n: number, v: number, at: number) {
    const c = this.c, g = c.createGain(), os: OscillatorNode[] = [], tot = this.set.bars.reduce((a, b) => a + b, 0) || 1; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.5 / Math.max(1.6, Math.sqrt(tot / 5)), at + .004); g.connect(this.bus)
    this.set.bars.forEach((b, i) => { if (!b) return; let k = n + DRAWBARS[i][0]; while (k > 113) k -= 12; while (k < 24) k += 12; const o = c.createOscillator(), a = c.createGain(); o.frequency.value = freq(k) * (1 + (Math.random() - .5) * .0006); a.gain.value = 10 ** ((b - 8) * 3 / 20) * .32 * interp(k, [24, 60, 113], [1.15, 1, .6]); o.connect(a).connect(g); this.lg.connect(o.detune); o.start(at); os.push(o) })
    if (this.set.perc && !this.held.some(x => x.on)) { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = freq(n + (this.set.perc > 1 ? 19 : 12)); a.gain.setValueAtTime(.3, at); a.gain.exponentialRampToValueAtTime(.001, at + .32); o.connect(a).connect(this.bus); o.start(at); o.stop(at + .35) }
    { const o = c.createOscillator(), a = c.createGain(); o.type = 'square'; o.frequency.value = 2600 + Math.random() * 1200; a.gain.setValueAtTime(.022 + v * .02, at); a.gain.exponentialRampToValueAtTime(.0005, at + .007); o.connect(a).connect(this.bus); o.start(at); o.stop(at + .01) }
    h.bend = (s, w) => os.forEach(o => o.detune.setTargetAtTime(s * 100, w, .012)); h.stop = w => { g.gain.setTargetAtTime(0, w, .009); os.forEach(o => { try { o.stop(w + .08) } catch { /* stopped */ } }); if (os[0]) os[0].onended = () => g.disconnect() }
  }
  private synth(h: Held, t: Tone, n: number, v: number, at: number, gain: number) {
    const c = this.c, s = t.syn!, g = c.createGain(), f = c.createBiquadFilter(), src: (OscillatorNode | AudioBufferSourceNode)[] = [], N = s.uni ?? 1, F = freq(n), k = Math.min(1.6, .55 + n / 110); f.type = 'lowpass'; f.Q.value = s.q
    const top = Math.min(17000, (s.cut + s.env * (.35 + v * .75)) * k + F), base = Math.min(15000, s.cut * k + F * .6); f.frequency.setValueAtTime(s.a > .1 ? base : top, at); if (s.a > .1) f.frequency.linearRampToValueAtTime(top, at + s.a); f.frequency.setTargetAtTime(base + (top - base) * s.s * .5, at + s.a, s.fd)
    const p = gain * .17 * (.35 + .65 * v) / Math.sqrt(s.osc.length * N / 2); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(p, at + s.a); g.gain.setTargetAtTime(p * s.s, at + s.a, s.d / 2.5); f.connect(g).connect(this.bus)
    for (const [ty, semi, det] of s.osc) for (let i = 0; i < N; i++) { const o = c.createOscillator(); o.type = ty; o.frequency.value = F * 2 ** (semi / 12); const d = det + (N > 1 ? (i - (N - 1) / 2) * 7.5 + (Math.random() - .5) * 3 : (Math.random() - .5) * 2); o.detune.setValueAtTime(d + this.bendV * 100, at); (o as any)._d = d; this.lg.connect(o.detune); if (N > 1) { const pn = c.createStereoPanner(); pn.pan.value = (i / (N - 1) - .5) * 1.5; o.connect(pn).connect(f) } else o.connect(f); o.start(at); src.push(o) }
    if (s.vib) { const l = c.createOscillator(), a = c.createGain(); l.frequency.value = 5.2; a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(s.vib * 100, at + .7); l.connect(a); src.forEach(o => a.connect(o.detune)); l.start(at); src.push(l) }
    h.bend = (b, w) => src.forEach(o => { if ((o as any)._d !== undefined) o.detune.setTargetAtTime((o as any)._d + b * 100, w, .012) })
    h.stop = w => { const r = s.r * this.set.release; w = Math.max(w, at + .01); const q = g.gain as any; q.cancelAndHoldAtTime ? q.cancelAndHoldAtTime(w) : q.cancelScheduledValues(w); q.setTargetAtTime(0, w, r / 3); src.forEach(o => { try { o.stop(w + r * 2 + .05) } catch { /* stopped */ } }); src[0].onended = () => { g.disconnect(); f.disconnect() } }
  }
  stop(at: number) { this.sus = false; this.sost = false; this.res.gain.setTargetAtTime(0, at, .05); [...this.held].forEach(h => h.stop(at)); this.held = []; this.bend(0, at) }
  dispose() { try { this.lfo.stop() } catch { /* stopped */ } this.bus.disconnect(); this.strings?.disconnect() }
}
