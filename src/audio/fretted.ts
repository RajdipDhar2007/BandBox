/** Guitar and bass. Each string is one voice, as on the real thing: a new note on a string stops the old one. */
import { clamp } from '../core/util'
import { BASS, GUITAR } from '../core/theory'
import { choose, loadBank, play, type Bank, type Voice, type Zone } from './bank'
import { slot, type FxSlot } from './fx'
export type Tech = 'pick' | 'finger' | 'mute' | 'harm' | 'hammer' | 'pull' | 'slide' | 'ghost' | 'slap' | 'pop' | 'tap'
export interface Axe { id: string; name: string; about: string; bank: string; kind: 'guitar' | 'bass'; body: string; fx: () => FxSlot[] }
export const AXES: Axe[] = [
  { id: 'emily', name: 'Humbucker Electric', about: 'Thick pickups that love a loud amplifier.', bank: 'gtr-emily', kind: 'guitar', body: 'solid', fx: () => [slot('comp', { amount: .3, gain: 2 }), slot('amp', { model: 1, gain: 5 }), slot('reverb', { room: 1, mix: .16 })] },
  { id: 'gretsch', name: 'Hollow-body Electric', about: 'Twang and air: rockabilly, country and indie.', bank: 'gtr-gretsch', kind: 'guitar', body: 'hollow', fx: () => [slot('amp', { model: 0, gain: 4, treble: 5.5 }), slot('tremolo', { rate: 5, depth: .4 }, false), slot('reverb', { room: 3, mix: .22 })] },
  { id: 'acoustic', name: 'Acoustic', about: 'Steel strings on a hollow wooden body, recorded with a microphone.', bank: 'gtr-acoustic', kind: 'guitar', body: 'acoustic', fx: () => [slot('comp', { amount: .25, gain: 2 }), slot('eq', { low: -1, high: 2.5 }), slot('reverb', { room: 1, mix: .2 })] },
  { id: 'jazz', name: 'Jazz Bass', about: 'Roundwound strings with growl.', bank: 'bass-jazz', kind: 'bass', body: 'bass', fx: () => [slot('comp', { amount: .5, gain: 3 }), slot('amp', { model: 4, gain: 4 })] },
  { id: 'modern', name: 'Modern Bass', about: 'Clear, long notes for rock and pop.', bank: 'bass-modern', kind: 'bass', body: 'bass2', fx: () => [slot('comp', { amount: .55, gain: 3 }), slot('amp', { model: 4, gain: 5.5, treble: 6 })] },
  { id: 'flat', name: 'Flatwound Bass', about: 'Soft thump for soul and Motown-style lines.', bank: 'bass-flat', kind: 'bass', body: 'bass', fx: () => [slot('comp', { amount: .45, gain: 3 }), slot('amp', { model: 4, gain: 3, treble: 3.5 })] },
  { id: 'upright', name: 'Upright Bass', about: 'A 1958 double bass, plucked.', bank: 'bass-upright', kind: 'bass', body: 'bass', fx: () => [slot('comp', { amount: .35, gain: 3 }), slot('reverb', { room: 1, mix: .14 })] },
]
export const AXE = Object.fromEntries(AXES.map(a => [a.id, a])) as Record<string, Axe>
export const TUNINGS: Record<string, { name: string; off: number[] }> = { std: { name: 'Standard', off: [0, 0, 0, 0, 0, 0] }, dropd: { name: 'Drop D', off: [-2, 0, 0, 0, 0, 0] }, half: { name: 'Half step down', off: [-1, -1, -1, -1, -1, -1] }, openg: { name: 'Open G', off: [-2, -2, 0, 0, 0, -2] }, dadgad: { name: 'DADGAD', off: [-2, 0, 0, 0, -2, -2] } }
export interface FretSet { axe: string; tuning: string; capo: number; pickup: number; tone: number; tech: Tech; noise: number; /** The knob on the instrument, before the amplifier. */ volume?: number; /** How far each tuning peg is turned, in semitones. */ pegs?: number[] }
export const fretDefaults = (kind: 'guitar' | 'bass'): FretSet => ({ axe: kind === 'guitar' ? 'emily' : 'jazz', tuning: 'std', capo: 0, pickup: .5, tone: 1, tech: kind === 'guitar' ? 'pick' : 'finger', noise: .6 })
interface Str { v?: Voice; n: number; fret: number; bend: number; base: number; at: number; tech: Tech; vel: number; peg: number; vg?: GainNode }

export class Fretted {
  bank: Bank | null = null; strs: Str[]; tuning: number[]; private bus: GainNode; private tone: BiquadFilterNode; private pk: BiquadFilterNode; private lfo: OscillatorNode; private lg: GainNode; bar = 0; vibV = 0
  constructor(public c: BaseAudioContext, public out: AudioNode, public set: FretSet, public kind: 'guitar' | 'bass') {
    const t = kind === 'guitar' ? GUITAR : BASS; this.tuning = [...t]; this.strs = t.map(() => ({ n: 0, fret: -1, bend: 0, base: 0, at: 0, tech: 'pick', vel: 0, peg: 0 })); this.bus = c.createGain(); this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.Q.value = .5; this.pk = c.createBiquadFilter(); this.pk.type = 'peaking'; this.pk.Q.value = .8; this.bus.connect(this.pk).connect(this.tone).connect(out)
    this.lfo = c.createOscillator(); this.lfo.frequency.value = 5.6; this.lg = c.createGain(); this.lg.gain.value = 0; this.lfo.connect(this.lg); this.lfo.start(); this.apply()
  }
  apply() { const s = this.set, base = this.kind === 'guitar' ? GUITAR : BASS, off = TUNINGS[s.tuning]?.off ?? TUNINGS.std.off; this.tuning = base.map((n, i) => n + (this.kind === 'guitar' ? off[i] : s.tuning === 'dropd' && i === 0 ? -2 : s.tuning === 'half' ? -1 : 0) + s.capo); const t = this.c.currentTime; this.tone.frequency.setTargetAtTime(500 * 38 ** s.tone, t, .02); this.pk.frequency.setTargetAtTime(this.kind === 'guitar' ? 400 + s.pickup * 2600 : 200 + s.pickup * 1300, t, .02); this.pk.gain.setTargetAtTime(3.5, t, .02); this.bus.gain.setTargetAtTime((s.volume ?? 1) ** 1.8, t, .02)
    this.strs.forEach((st, i) => { const p = s.pegs?.[i] ?? 0; if (p !== st.peg) { st.base += (p - st.peg) * 100; st.peg = p; if (st.v && !st.v.done) st.v.src.detune.setTargetAtTime(st.base + (st.bend + this.bar) * 100, t, .02) } }) }
  async load() { this.apply(); this.bank = await loadBank(AXE[this.set.axe]?.bank ?? AXES[0].bank) }
  async ready() { await this.load(); await this.bank!.ready }
  /** pos: where along the string it is plucked, 0 near the neck, 1 at the bridge. */
  pluck(s: number, fret: number, v = .7, at = this.c.currentTime, tech: Tech = this.set.tech, pos = .45): boolean {
    const b = this.bank, st = this.strs[s]; if (!b || !st) return false; v = clamp(v, .03, 1); const n = this.tuning[s] + fret, legato = tech === 'hammer' || tech === 'pull' || tech === 'slide' || tech === 'tap'
    if (tech === 'slide' && st.v && !st.v.done && Math.abs(st.fret - fret) < 13 && at - st.at < 5) { const d = Math.min(.16, .035 + Math.abs(fret - st.fret) * .012), p = st.v.src.detune; p.cancelScheduledValues(at); p.setValueAtTime(st.base + st.bend * 100 + this.bar * 100, at); st.base += (fret - st.fret) * 100; p.linearRampToValueAtTime(st.base + st.bend * 100 + this.bar * 100, at + d); this.noise('squeak', at, .12 * v); st.fret = fret; st.n = n; return true }
    st.v?.stop(at, legato ? .035 : .05)
    let art = 's', gain = .62 * v ** 1.35, rate = 1, note = n, cut: number | undefined = 3000 + 15000 * v ** .8, hp: number | undefined, attack = .001, skip = 0, lay = v
    if (tech === 'mute') { if (b.arts.has('mute')) { art = 'mute'; gain *= 1.1 } else cut = 900 + 2200 * v }
    else if (tech === 'ghost') { if (b.arts.has('ghost')) art = 'ghost'; else if (b.arts.has('mute')) art = 'mute'; cut = 1500; gain *= .7 }
    else if (tech === 'harm') { const add = ({ 12: 12, 7: 19, 5: 24, 19: 19, 24: 24, 4: 28, 9: 28, 16: 28 } as Record<number, number>)[fret]; note = add ? this.tuning[s] + add : n + 12; hp = 300; cut = 6000; gain *= .75; lay = .3 }
    else if (legato) { if (tech !== 'pull' && b.arts.has('hammer')) art = 'hammer'; else { attack = .008; skip = .015 } gain *= tech === 'tap' ? 1 : .85; lay = v * .7 }
    else if (tech === 'slap') { cut = 19500; gain *= 1.15; lay = Math.max(.8, v); this.noise('slapnoise', at, .3 * v) } else if (tech === 'pop') { cut = 19500; hp = 180; gain *= 1.15; lay = 1 } else if (tech === 'finger') cut = Math.min(cut, 2600 + 9000 * v)
    const z: Zone | null = choose(b, art, lay, note) ?? choose(b, 's', lay, note); if (!z) return false
    rate = 2 ** ((note - z.n!) / 12); const vo = play(this.c, z, this.pluckEq(pos, tech, at), { at, gain, rate, cut, hp, attack, skip }); if (tech === 'mute' && art === 's') vo.stop(at + .12 + .1 * v, .22)
    Object.assign(st, { v: vo, n, fret, bend: 0, base: st.peg * 100, at, tech, vel: v }); if (this.bar || st.peg) vo.src.detune.setValueAtTime((this.bar + st.peg) * 100, at); this.lg.connect(vo.src.detune); return true
  }
  /** Near the bridge the string is stiff and bright; over the neck it is round. */
  private pluckEq(pos: number, tech: Tech, at: number): AudioNode { const d = (pos - .45) * (tech === 'slap' ? .3 : 1); if (Math.abs(d) < .04 && tech !== 'slap' && tech !== 'pop') return this.bus; const lo = this.c.createBiquadFilter(), hi = this.c.createBiquadFilter(); lo.type = 'lowshelf'; hi.type = 'highshelf'; lo.frequency.value = 260; hi.frequency.value = 1900; lo.gain.setValueAtTime(-d * 13 + (tech === 'slap' ? 4 : 0), at); hi.gain.setValueAtTime(d * 13 + (tech === 'slap' || tech === 'pop' ? 6 : 0), at); lo.connect(hi).connect(this.bus); return lo }
  noise(a: string, at: number, g: number) { const z = this.bank && choose(this.bank, a, .5); if (z && this.set.noise) play(this.c, z, this.bus, { at, gain: g * this.set.noise }) }
  bend(s: number, semis: number, at = this.c.currentTime, k = .012) { const st = this.strs[s]; if (!st?.v || st.v.done) return; st.bend = semis; st.v.src.detune.setTargetAtTime(st.base + (semis + this.bar) * 100, at, k) }
  whammy(semis: number, at = this.c.currentTime) { this.bar = semis; for (const st of this.strs) if (st.v && !st.v.done) st.v.src.detune.setTargetAtTime(st.base + (st.bend + semis) * 100, at, .015) }
  vibrato(v: number, at = this.c.currentTime) { this.vibV = v; this.lg.gain.setTargetAtTime(v * 38, at, .08) }
  mute(s: number, at = this.c.currentTime, quiet = false) { const st = this.strs[s]; if (!st?.v || st.v.done) return; st.v.stop(at, .09); if (!quiet && this.bank?.arts.has('rel') && at - st.at < 6) { const z = choose(this.bank, 'rel', .5, st.n); if (z) play(this.c, z, this.bus, { at, gain: .08 * st.vel * this.set.noise, rate: 2 ** ((st.n - z.n!) / 12) }) } }
  strum(frets: number[], v: number, at: number, down = true, spread = .018, tech: Tech = this.set.tech, pos = .45) { const L = frets.map((f, i) => [i, f]).filter(x => x[1] >= 0); if (!down) L.reverse(); L.forEach(([s, f], i) => this.pluck(s, f, clamp(v * (1 - i * .025) * (.94 + Math.random() * .1)), at + i * spread * (1.15 - v * .5), tech, pos)); frets.forEach((f, i) => { if (f < 0) this.mute(i, at, true) }) }
  stop(at: number) { this.strs.forEach((_, i) => this.mute(i, at, true)); this.whammy(0, at) }
  dispose() { try { this.lfo.stop() } catch { /* stopped */ } this.bus.disconnect() }
}
