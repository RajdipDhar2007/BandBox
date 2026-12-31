/** The drum kit: which recording plays for each drum, zone, velocity and pedal position. */
import { clamp, emit } from '../core/util'
import { choose, loadBank, play, type Bank, type Voice } from './bank'
export type Zone = 'center' | 'edge' | 'rimshot' | 'sidestick' | 'rim' | 'shell' | 'bell' | 'bow' | 'tip' | 'pedal' | 'splash' | 'buzz' | 'flam' | 'roll' | 'stir' | 'choke' | ''
export interface Piece { id: string; name: string; gm: number; kind: 'drum' | 'cymbal' | 'hat' | 'perc'; pan: number; gain: number; zones: Zone[]; about: string }
const pc = (id: string, name: string, gm: number, kind: Piece['kind'], pan: number, gain: number, zones: Zone[], about: string): Piece => ({ id, name, gm, kind, pan, gain, zones, about })
export const PIECES: Piece[] = [
  pc('kick', 'Kick drum', 36, 'drum', 0, 1.25, ['center'], 'A 24 inch drum played with a pedal. It carries the low pulse of the band.'),
  pc('snare', 'Snare drum', 38, 'drum', .06, 1.05, ['center', 'edge', 'rimshot', 'sidestick', 'rim', 'shell', 'buzz', 'flam', 'roll', 'stir'], 'Metal wires under the drum buzz with every hit. It usually plays the backbeat.'),
  pc('tom1', 'High tom', 50, 'drum', .28, .95, ['center', 'edge', 'rim'], 'The smallest rack tom, with the highest note. Fills often start here.'),
  pc('tom2', 'Middle tom', 48, 'drum', .08, .95, ['center', 'edge', 'rim'], 'The second rack tom, a step lower.'),
  pc('tom3', 'Low tom', 47, 'drum', -.14, 1, ['center', 'edge', 'rim'], 'A 15 inch tom between the rack and the floor.'),
  pc('floor1', 'Floor tom', 43, 'drum', -.38, 1.05, ['center', 'edge', 'rim'], 'An 18 inch drum on legs. Deep and round.'),
  pc('floor2', 'Low floor tom', 41, 'drum', -.55, 1.1, ['center', 'edge', 'rim'], 'A 22 inch floor tom, the last stop of a long fill.'),
  pc('hat', 'Hi-hat', 42, 'hat', .42, .62, ['tip', 'edge', 'pedal', 'splash'], 'Two cymbals on a pedal. Close them for a tick, open them for a wash.'),
  pc('crash1', 'Crash', 49, 'cymbal', .5, .8, ['bow', 'edge', 'bell'], 'A 17 inch cymbal for accents. Hit the edge for the full crash.'),
  pc('crash2', 'Sizzle crash', 57, 'cymbal', -.34, .78, ['bow', 'edge', 'bell'], 'A crash with rivets that keep sizzling.'),
  pc('splash', 'Splash', 55, 'cymbal', .2, .6, ['edge'], 'A tiny cymbal: quick, bright and gone.'),
  pc('china', 'China', 52, 'cymbal', -.6, .92, ['edge'], 'The upturned edge gives it a trashy bark.'),
  pc('ride', 'Ride', 51, 'cymbal', -.45, .66, ['bow', 'bell', 'edge'], 'A 22 inch cymbal for steady patterns. The bell in the middle rings clear.'),
  pc('ride2', 'Sizzle ride', 59, 'cymbal', -.7, .6, ['bow', 'bell', 'edge'], 'A 19 inch ride with rivets.'),
  pc('stack', 'Stack', 30, 'cymbal', .62, .7, ['edge', 'bow'], 'Three cymbals piled together: short and dirty.'),
  pc('cowbell', 'Cowbell', 56, 'perc', .1, .55, [''], 'More of this is always an option.'), pc('blockhi', 'High wood block', 76, 'perc', .25, .5, [''], 'A hollow block of hardwood.'), pc('blocklo', 'Low wood block', 77, 'perc', .3, .5, [''], 'The larger wood block.'),
  pc('tambourine', 'Tambourine', 54, 'perc', .35, .5, [''], 'Small metal jingles on a frame.'), pc('clap', 'Hand clap', 39, 'perc', 0, 0.45, [''], 'A group of people clapping.'), pc('shaker', 'Shaker', 70, 'perc', .4, .45, [''], 'Beads in a tube.'),
  pc('bongohi', 'High bongo', 60, 'perc', .3, .6, [''], 'The smaller of the two bongos.'), pc('bongolo', 'Low bongo', 61, 'perc', .22, .6, [''], 'The larger bongo.'), pc('conga', 'Conga', 63, 'perc', -.25, .65, [''], 'A tall hand drum.'), pc('tumba', 'Tumba', 64, 'perc', -.35, .7, [''], 'The deepest conga.'),
  pc('timbalehi', 'High timbale', 65, 'perc', .4, .6, [''], 'A metal drum with a cutting ring.'), pc('timbalelo', 'Low timbale', 66, 'perc', .3, .6, [''], 'The lower timbale.'), pc('agogohi', 'High agogo', 67, 'perc', .3, .5, [''], 'A small double bell.'), pc('agogolo', 'Low agogo', 68, 'perc', .3, .5, [''], 'The larger agogo bell.'),
  pc('cabasa', 'Cabasa', 69, 'perc', .4, .45, [''], 'Steel beads twisted around a cylinder.'), pc('guiro', 'Guiro', 73, 'perc', -.3, 0.38, [''], 'A ridged gourd, scraped.'), pc('claves', 'Claves', 75, 'perc', .2, 0.28, [''], 'Two hardwood sticks.'), pc('triangle', 'Triangle', 81, 'perc', .45, .4, [''], 'A bent steel rod.'),
  pc('vibraslap', 'Vibraslap', 58, 'perc', -.3, .5, [''], 'A rattle on a spring.'), pc('sleigh', 'Sleigh bells', 83, 'perc', .3, .45, [''], 'Many small bells on a handle.'), pc('belltree', 'Bell tree', 84, 'perc', .2, .5, [''], 'Nested bells swept with a stick.'), pc('cajon', 'Cajon', 86, 'perc', 0, 0.48, [''], 'A box drum you sit on.'), pc('gong', 'Gong', 87, 'perc', -.2, .8, [''], 'A big bronze disc.'),
]
export const PIECE = Object.fromEntries(PIECES.map(p => [p.id, p])) as Record<string, Piece>
export const pieceIndex = (id: string) => PIECES.findIndex(p => p.id === id)
export const KITS = [{ id: 'rock', name: 'Studio rock', about: 'One kit in a good room, recorded with thirteen microphones', banks: ['kit-studio'] }, { id: 'vintage', name: 'Vintage 24″', about: 'An old, big kit with a rusty edge', banks: ['kit-rock'] }, { id: 'jazz', name: 'Jazz', about: 'Small and warm', banks: ['kit-jazz', 'kit-rock'] }, { id: 'brush', name: 'Brushes', about: 'Wire brushes, soft swing', banks: ['kit-brush', 'kit-jazz', 'kit-rock'] }, { id: 'mallet', name: 'Mallets', about: 'Felt heads, film swells', banks: ['kit-mallet', 'kit-rock'] }, { id: 'e808', name: 'Electronic', about: 'Synthesised drum machine', banks: [] as string[] }]
export const SNARES = [{ id: 'std', name: '14″ main' }, { id: 'tight', name: '14″ tuned high' }, { id: 'dry', name: '14″ taped dry' }, { id: 's10', name: '10″ popcorn' }, { id: 's12', name: '12″ soprano' }, { id: 's13', name: '13″ piccolo' }, { id: 's16', name: '16″ deep' }, { id: 'off', name: 'Snares off' }]
export interface DrumSet { kit: string; snare: string; tune: number; decay: number; levels?: Record<string, number>; tunes?: Record<string, number> }
export const drumDefaults = (): DrumSet => ({ kit: 'rock', snare: 'std', tune: 0, decay: 1, levels: {}, tunes: {} })

/** The electronic cymbals. Each has its own metal (partials and pitch), filter, wash and length, so no two sound alike. */
interface Metal { f: number; parts: number[]; cut: number; ml: number; nf: number; nq: number; nt: BiquadFilterType; nl: number; len: number; ping?: number; sizzle?: number; drop?: number; bursts?: number }
const METAL: Record<string, Metal> = {
  hat: { f: 330, parts: [1, 1.48, 1.8, 2.55, 2.63, 3.9], cut: 8200, ml: .5, nf: 9500, nq: .6, nt: 'highpass', nl: .58, len: .05 },
  crash1: { f: 410, parts: [1, 1.34, 1.79, 2.12, 2.71, 3.37], cut: 4600, ml: .17, nf: 7600, nq: .5, nt: 'bandpass', nl: .75, len: 1.7 },
  crash2: { f: 262, parts: [1, 1.41, 1.67, 2.24, 2.9, 3.61], cut: 1700, ml: .15, nf: 2700, nq: .7, nt: 'bandpass', nl: .75, len: 2.5, sizzle: .16 },
  splash: { f: 720, parts: [1, 1.27, 1.62, 2.09, 2.48], cut: 6200, ml: .3, nf: 8200, nq: .9, nt: 'bandpass', nl: .8, len: .36 },
  china: { f: 176, parts: [1, 1.09, 1.52, 1.71, 2.37, 2.93, 4.1], cut: 750, ml: .17, nf: 1700, nq: .8, nt: 'bandpass', nl: .8, len: .85, drop: 1.35 },
  ride: { f: 505, parts: [1, 1.5, 2.67], cut: 6800, ml: .2, nf: 7200, nq: .7, nt: 'bandpass', nl: .3, len: 1.5, ping: 2950 },
  ride2: { f: 348, parts: [1, 1.44, 2.31], cut: 4600, ml: .2, nf: 4800, nq: .8, nt: 'bandpass', nl: .32, len: 1.9, ping: 1980, sizzle: .2 },
  stack: { f: 236, parts: [1, 1.23, 1.94, 2.6], cut: 1500, ml: .2, nf: 2600, nq: 1.1, nt: 'bandpass', nl: 1.1, len: .13, bursts: 3 },
}

export class Drums {
  banks: Bank[] = []; snares: Bank | null = null; perc: Bank | null = null; china: Bank | null = null; rock: Bank | null = null; live = new Map<string, Voice[]>(); hat = 0
  constructor(public c: BaseAudioContext, public out: AudioNode, public set: DrumSet) {}
  async load() {
    const k = KITS.find(k => k.id === this.set.kit) ?? KITS[0]; const jobs: Promise<any>[] = []
    // everything at once; a kit still plays when only the extras (percussion, China, other snares) are missing
    jobs.push(Promise.all(k.banks.map(b => loadBank(b))).then(b => { this.banks = b }))
    if (/^s1/.test(this.set.snare)) jobs.push(loadBank('kit-snares').then(b => { this.snares = b })); if (this.set.snare === 'off') jobs.push(loadBank('kit-jazz').then(b => { this.snares = b })); if (this.set.snare === 'tight' || this.set.snare === 'dry') jobs.push(loadBank('kit-rock').then(b => { this.snares = b })); jobs.push(loadBank('kit-china').then(b => { this.china = b }).catch(() => {}), loadBank('perc').then(b => { this.perc = b }).catch(() => {})); await Promise.all(jobs)
  }
  async ready() { await this.load(); await Promise.all([...this.banks, this.snares, this.perc, this.china].map(b => b?.ready)) }
  /** hat: 0 closed tight, 1 wide open. */
  pedal(v: number, at: number, silent = false) { const was = this.hat; this.hat = clamp(v); if (was > .3 && v < .12) { this.cut('hat', at, .07); if (!silent) this.hit('hat', 'pedal', clamp(.35 + (was - v) * .4), at) } else if (v < was) this.live.get('hat')?.forEach(x => { if (!x.done && v < .5) x.stop(at, .25 + v) }) }
  cut(id: string, at: number, rel: number) { this.live.get(id)?.forEach(v => v.stop(at, rel)); this.live.set(id, []) }
  choke(id: string, at: number) { if (!this.live.get(id)?.some(v => !v.done && v.end > at)) return false; this.cut(id, at, .09); return true }
  chokeAll(at: number) { for (const p of PIECES) if (p.kind !== 'drum') this.choke(p.id, at) }
  private art(id: string, z: Zone, v: number): string[] {
    const s = this.set.snare
    if (id === 'snare') {
      if (z === 'stir') return ['sn.stir', 'sn.buzz', 'sn.center']; if (z === 'buzz' || z === 'flam' || z === 'roll') return ['sn.' + z, 'sn.center']
      if (['rock', 'vintage'].includes(this.set.kit) || this.set.kit === 'mallet' && z !== 'center') {
        if (s === 'tight') return [{ center: 'sn.tight', edge: 'sn.tight', rimshot: 'sn.tightrim', sidestick: 'sn.tightside' }[z as string] ?? 'sn.' + z, 'sn.center']
        if (s === 'dry') return [{ center: 'sn.dry', edge: 'sn.dry', rimshot: 'sn.dryrim' }[z as string] ?? 'sn.' + z, 'sn.center']
      }
      return ['sn.' + z, z === 'rim' || z === 'shell' ? 'sn.sidestick' : 'sn.center']
    }
    if (id === 'hat') { if (z === 'pedal') return ['hh.pedal']; if (z === 'splash') return ['hh.splash', 'hh.open']; const o = this.hat, n = o < .06 ? 'tight' : o < .16 ? 'closed' : o < .32 ? 'loose' : o < .52 ? 'quarter' : o < .74 ? 'half' : 'open'; const alt = { tight: ['hh.closed'], closed: ['hh.tight'], loose: ['hh.quarter', 'hh.tight'], quarter: ['hh.half'], half: ['hh.open'], open: ['hh.half'] }[n]!; return [...(z === 'edge' ? [`hh.${n}edge`, ...(n === 'closed' ? ['hh.tightedge'] : n === 'half' ? ['hh.openedge'] : [])] : []), 'hh.' + n, ...alt] }
    if (z === 'rim') return [id.startsWith('floor') ? 'floorrim' : 'tomrim', 'tomrim']
    if (id === 'ride' || id === 'ride2') return z === 'choke' ? [id + '.choke'] : [`${id}.${z || 'bow'}`, `${id}.bow`]
    if (id === 'china') return ['china']
    if (id === 'stack') return z === 'bow' ? ['stack.mid', 'stack'] : ['stack']
    if (z === 'choke') return [id + '.choke', id]
    if (id === 'crash1' && z !== 'edge' && v < .9) return ['crash1.bow', 'crash1']
    if (id === 'crash2' && (z === 'bell' || z === 'bow') && v < .8) return ['crash2.' + z, 'crash2']
    return [id]
  }
  hit(id: string, z: Zone = '', v = .7, at = this.c.currentTime, pos = 0): boolean {
    const p = PIECE[id]; if (!p) return false; v = clamp(v, .02, 1); if (!z) z = p.kind === 'hat' ? 'tip' : p.kind === 'cymbal' ? p.zones[0] : p.kind === 'drum' ? 'center' : ''
    const lvl = (this.set.levels?.[id] ?? 1) * p.gain * (id === 'hat' && this.set.kit !== 'e808' ? .72 : 1) * .7, tune = this.set.tune + (this.set.tunes?.[id] ?? 0)
    if (id === 'hat') { const o = z === 'pedal' ? 0 : this.hat; if (o < .5) this.cut('hat', at, o < .2 ? .05 : .16) }
    const e808 = this.set.kit === 'e808'; if (e808 && p.kind !== 'perc' && !(id === 'china' && this.china)) return this.synth(id, z, v, at, lvl, p.pan, tune)
    // felt and wire touch the China more softly than a stick: a gentler take, a slower start, a rounder tone
    const touch = id !== 'china' ? null : this.set.kit === 'mallet' ? { v: .6, attack: .045, cut: 5200 } : this.set.kit === 'brush' ? { v: .55, attack: .007, cut: 10500 } : null
    const arts = this.art(id, z, v); let zn = null
    const from = p.kind === 'perc' ? [this.perc] : id === 'china' ? [this.china, ...this.banks] : id === 'snare' && this.set.snare !== 'std' && this.snares && !['brush', 'mallet'].includes(this.set.kit) ? [this.snares, ...this.banks] : this.banks
    for (const b of from) {
      if (!b) continue; let list = arts
      if (b === this.snares && b.name !== 'kit-rock') { const s = this.set.snare; list = s === 'off' ? [arts[0].replace('sn.', 'off.'), 'off.center'] : z === 'rimshot' && s === 's13' ? ['s13.rimshot'] : z === 'center' || z === 'edge' || z === 'rimshot' ? [s] : [] }
      for (const a of list) if ((zn = choose(b, a, v * (touch?.v ?? 1)))) break; if (zn) break
      // the small kits have no tom of that size: retune the nearest one they own
    }
    if (!zn) return false
    const cym = p.kind === 'cymbal' || p.kind === 'hat', rate = 2 ** ((tune + (Math.random() - .5) * (cym ? .12 : .1) + (this.set.snare !== 'std' && z === 'edge' ? .3 : 0)) / 12), g = lvl * .9 * v ** 1.55 * (.97 + Math.random() * .06)
    // Drums speak with less attack and more ring towards the edge; crashes only open up at the edge.
    const edge = z === 'edge' && p.kind === 'drum' && id !== 'snare', cut = p.kind === 'drum' ? 3500 + 16000 * v ** .7 * (edge ? .5 : 1) : id.startsWith('crash') && z === 'bow' ? 6500 + 5000 * v : 19500
    const vo = play(this.c, zn, this.out, { at, gain: g * (z === 'bell' && !zn.a.includes('bell') ? .5 : 1) * (z === 'bow' && id === 'crash1' && zn.a === 'crash1' ? .7 : 1), rate: rate * (z === 'bell' && !zn.a.includes('bell') ? 1.18 : 1), pan: -p.pan, cut: touch?.cut ?? cut, hp: edge ? 90 + pos * 60 : id === 'snare' && z === 'edge' ? 170 : undefined, attack: touch?.attack ?? .0008 })
    // The rimshot of this kit is the drum itself plus the crack of the hoop.
    if (id === 'snare' && z === 'rimshot' && this.set.snare === 'std' && this.set.kit === 'rock') { const b = this.banks[0], q = b && choose(b, 'sn.center', Math.max(.8, v)); if (q) play(this.c, q, this.out, { at, gain: g * .7, rate, pan: -p.pan }) }
    if (e808 && id === 'china') vo.stop(at + .55 * this.set.decay, .5) // the machine cuts its sample short
    if (this.set.decay < 1 && !cym) vo.stop(at + zn.d * this.set.decay * .4, zn.d * this.set.decay * .5)
    const l = (this.live.get(id) ?? []).filter(x => !x.done && x.end > at); if (l.length > 5) l.shift()!.stop(at, .3); l.push(vo); this.live.set(id, l); return true
  }
  private noise?: AudioBuffer
  private synth(id: string, z: Zone, v: number, at: number, lvl: number, pan: number, tune: number) {
    const c = this.c, k = 2 ** (tune / 12), g = c.createGain(), p = c.createStereoPanner(), D = this.set.decay; p.pan.value = -pan; g.connect(p).connect(this.out); const A = lvl * v ** 1.4
    if (!this.noise) { this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
    const tone = (f0: number, f1: number, dt: number, len: number, a: number, type: OscillatorType = 'sine') => { const o = c.createOscillator(), e = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0 * k, at); o.frequency.exponentialRampToValueAtTime(f1 * k, at + dt); e.gain.setValueAtTime(a * A, at); e.gain.exponentialRampToValueAtTime(.0004, at + len); o.connect(e).connect(g); o.start(at); o.stop(at + len + .02) }
    const hiss = (f: number, q: number, len: number, a: number, type: BiquadFilterType = 'highpass') => { const s = c.createBufferSource(), b = c.createBiquadFilter(), e = c.createGain(); s.buffer = this.noise!; b.type = type; b.frequency.value = f; b.Q.value = q; e.gain.setValueAtTime(a * A, at); e.gain.exponentialRampToValueAtTime(.0004, at + len); s.connect(b).connect(e).connect(g); s.start(at, Math.random()); s.stop(at + len + .02); return { stop: (t: number, r: number) => { e.gain.cancelScheduledValues(t); e.gain.setTargetAtTime(0, t, r / 4) }, done: false, end: at + len } as any as Voice }
    if (id === 'kick') { tone(150, 48, .06, .75 * D, .95); tone(320, 98, .035, .22 * D, .3); hiss(3000, 1, .012, .4) }
    else if (id === 'snare') { if (z === 'sidestick' || z === 'rim' || z === 'shell') { tone(1700, 1650, .01, .05, .4, 'triangle'); hiss(1500, 2, .03, .3, 'bandpass') } else { tone(240, 185, .03, .16 * D, .5); tone(410, 330, .03, .1, .25); hiss(1400, .6, .24 * D, .5) } }
    else if (/tom|floor/.test(id)) { const f = { tom1: 210, tom2: 170, tom3: 140, floor1: 105, floor2: 82 }[id]!; tone(f * 1.5, f, .07, .5 * D, .7); hiss(900, .7, .04, .12) }
    else {
      const m = { ...METAL[id] }, bell = z === 'bell', soft = z === 'bow' || z === 'tip', ends: ((t: number, r: number) => void)[] = []
      if (id === 'hat') { m.len = z === 'pedal' ? .045 : z === 'splash' ? .35 : .05 + this.hat * .6; if (z === 'pedal') { m.cut = 4200; m.nf = 5200 } else if (soft) m.nl *= .7 }
      const len = m.len * (bell ? .8 : soft && id !== 'hat' ? .75 : 1) * Math.min(1.4, .4 + D * .6), fade = (e: GainNode) => ends.push((t, r) => { const q = e.gain; if (q.cancelAndHoldAtTime) q.cancelAndHoldAtTime(t); else { const now = q.value; q.cancelScheduledValues(t); q.setValueAtTime(now, t) } q.setTargetAtTime(0, t, r / 4) })
      // the metal: clashing square waves behind a filter
      const e = c.createGain(), hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = bell ? 1400 : m.cut; hp.Q.value = .9; const mv = m.ml * (bell ? .5 : soft ? .7 : 1); e.gain.setValueAtTime(A * mv, at); e.gain.exponentialRampToValueAtTime(A * mv * .3, at + len * .22); e.gain.exponentialRampToValueAtTime(.0004, at + len); hp.connect(e).connect(g); fade(e)
      for (const r of m.parts) { const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(m.f * r * k * (m.drop ?? 1), at); if (m.drop) o.frequency.exponentialRampToValueAtTime(m.f * r * k, at + .09); o.connect(hp); o.start(at); o.stop(at + len + .02) }
      // the ping of the stick: clear on a ride, a real note on any bell
      const ping = bell ? (m.ping || m.f * 2.2) * .62 : m.ping; if (ping) for (const [r, q] of bell ? [[1, .34], [1.504, .24], [2.76, .1]] : [[1, .3], [1.47, .14]]) { const o = c.createOscillator(), pe = c.createGain(), pl = bell ? Math.max(.7, len) : len * .5; o.type = 'triangle'; o.frequency.value = ping * r * k; pe.gain.setValueAtTime(A * q, at); pe.gain.exponentialRampToValueAtTime(.0004, at + pl); o.connect(pe).connect(g); o.start(at); o.stop(at + pl + .02); fade(pe) }
      // the wash
      const wash = (d: number, l: number, f: number, q: number, a: number, type: BiquadFilterType, flutter = 0) => { const n = c.createBufferSource(), nb = c.createBiquadFilter(), ne = c.createGain(); n.buffer = this.noise!; n.loop = true; nb.type = type; nb.frequency.value = f; nb.Q.value = q; ne.gain.setValueAtTime(0, at); ne.gain.setValueAtTime(A * a, at + d); ne.gain.exponentialRampToValueAtTime(.0004, at + d + l); n.connect(nb); if (flutter) { const am = c.createGain(), lf = c.createOscillator(), lg = c.createGain(); am.gain.value = .5; lf.type = 'square'; lf.frequency.value = flutter; lg.gain.value = .5; lf.connect(lg).connect(am.gain); lf.start(at); lf.stop(at + d + l + .02); nb.connect(am).connect(ne) } else nb.connect(ne); ne.connect(g); n.start(at, Math.random()); n.stop(at + d + l + .02); fade(ne) }
      if (!bell) { if (m.bursts) for (let i = 0; i < m.bursts; i++) wash(i * .017, len * (i === m.bursts - 1 ? 1 : .3), m.nf, m.nq, m.nl, m.nt); else wash(0, len, m.nf, m.nq, m.nl * (soft && id !== 'hat' ? .45 : 1), m.nt) }
      if (m.sizzle) wash(.02, len * 1.15, 9500, .7, m.sizzle, 'highpass', 31)
      const end = at + len * 1.2 + .1, old = (this.live.get(id) ?? []).filter(x => x.end > at); if (old.length > 3) old.shift()!.stop(at, .1); this.live.set(id, [...old, { stop: (t: number, r: number) => ends.forEach(f => f(t, r)), done: false, end } as any as Voice])
    }
    return true
  }
  stop(at: number) { for (const k of this.live.keys()) this.cut(k, at, .12) }
}
export const drumHitVisual = (id: string, z: Zone, v: number) => emit('vis', { inst: 'drums', id, z, v })
