/** The running sound system: mixing desk, one rig per track, the clock, the metronome and live playing. */
import { clamp, emit, on, settings, save } from '../core/util'
import { keep } from './bank'
import { Drums, PIECE, type Zone } from './drums'
import { Keys } from './keys'
import { AXE, Fretted, type Tech } from './fretted'
import { conv, FX, Rack, roomIR, chain } from './fx'
import { clipLen, GM, project, songEnd, trackOf, type Clip, type Ctl, type Kind, type Note, type Project, type Track } from '../studio/project'
export const buffers = new Map<string, AudioBuffer>()
const G = (c: BaseAudioContext, v = 1) => { const g = c.createGain(); g.gain.value = v; return g }
export const fader = (v: number) => v <= 0 ? 0 : (v / .8) ** 2.2

/** Buses and master section. Used live and again for export. */
export class Desk {
  in: GainNode; rev: GainNode; dly: GainNode; out: GainNode; master: Rack; vol: GainNode; private k: ConvolverNode; private kOut: GainNode; private room = ''; limit: DynamicsCompressorNode; delay: ReturnType<typeof FX.delay.build>
  constructor(public c: BaseAudioContext, p: Project) {
    this.in = G(c); this.rev = G(c); this.dly = G(c); this.out = G(c); this.vol = G(c, fader(p.master.vol * .8 / .9)); this.master = new Rack(c, p.master.fx); this.limit = c.createDynamicsCompressor(); Object.assign(this.limit.threshold, { value: -2.5 }); this.limit.knee.value = 1; this.limit.ratio.value = 20; this.limit.attack.value = .002; this.limit.release.value = .12
    const glue = c.createDynamicsCompressor(); glue.threshold.value = -14; glue.ratio.value = 1.8; glue.attack.value = .03; glue.release.value = .2; glue.knee.value = 12
    const clip = c.createWaveShaper(), cv = new Float32Array(new ArrayBuffer(8196)); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a < .85 ? a : .85 + .14 * Math.tanh((a - .85) / .14)) } clip.curve = cv
    chain(this.in, this.master.in); chain(this.master.out, glue, this.vol, this.limit, clip, this.out); this.k = c.createConvolver(); this.kOut = G(c, 1); this.kOut.connect(this.in); this.setRoom(p.room); this.delay = FX.delay.build(c, { time: 45000 / p.bpm, fb: .35, tone: 3600, mix: 1 }); this.dly.connect(this.delay.in); const wetOnly = G(c, .8); this.delay.out.connect(wetOnly).connect(this.in)
  }
  setRoom(r: string) { if (r === this.room) return; this.room = r; const n = conv(this.c, roomIR(this.c, r)); this.rev.connect(n); n.connect(this.kOut); const o = this.k; this.kOut.gain.value = 1; setTimeout(() => { try { this.rev.disconnect(o) } catch { /* first */ } o.disconnect() }, 60); this.k = n }
}
type Inst = Drums | Keys | Fretted
export class Rig {
  bus: GainNode; rack: Rack; vol: GainNode; pan: StereoPannerNode; rs: GainNode; ds: GainNode; live: Inst | null = null; seq: Inst | null = null; an?: AnalyserNode; key = ''; srcs = new Set<AudioBufferSourceNode>(); private ev: { t: number; k: number; x: any }[] = []; private evKey = ''; fxKey = ''; ok = false; auto: GainNode
  constructor(public c: BaseAudioContext, public desk: Desk, public tr: Track, offline = false) {
    this.bus = G(c); this.rack = new Rack(c, tr.fx); this.fxKey = fxSig(tr); this.auto = G(c); this.vol = G(c); this.pan = c.createStereoPanner(); this.rs = G(c, tr.rev); this.ds = G(c, tr.dly); this.bus.connect(this.rack.in); chain(this.rack.out, this.auto, this.vol, this.pan, desk.in); this.pan.connect(this.rs).connect(desk.rev); this.pan.connect(this.ds).connect(desk.dly)
    if (!offline) { this.an = c.createAnalyser(); this.an.fftSize = 512; this.pan.connect(this.an) }
    this.live = offline ? null : this.make(); this.seq = this.make(); this.key = JSON.stringify(tr.set)
  }
  private make(): Inst | null { const t = this.tr; return t.kind === 'drums' ? new Drums(this.c, this.bus, t.set) : t.kind === 'keys' ? new Keys(this.c, this.bus, t.set) : t.kind === 'audio' ? null : new Fretted(this.c, this.bus, t.set, t.kind) }
  async load() { const l = [this.live, this.seq].filter(Boolean) as Inst[]; await Promise.all(l.map(i => i.load())); this.ok = true }
  async ready() { await this.seq?.ready(); this.ok = true }
  sync(tr: Track, audible: boolean) {
    this.tr = tr; const t = this.c.currentTime, k = JSON.stringify(tr.set); this.vol.gain.setTargetAtTime(audible ? fader(tr.vol) : 0, t, .015); this.pan.pan.setTargetAtTime(tr.pan, t, .02); this.rs.gain.setTargetAtTime(tr.rev, t, .02); this.ds.gain.setTargetAtTime(tr.dly, t, .02)
    for (const i of [this.live, this.seq]) if (i) i.set = tr.set
    if (k !== this.key) { this.key = k; this.load().catch(() => {}) } const f = fxSig(tr); if (f !== this.fxKey) { this.fxKey = f; this.rack.load(tr.fx) } else for (const s of tr.fx) if (s.on) for (const [a, v] of Object.entries(s.v)) { const c = (s as any)._c ??= {}; if (c[a] !== v) { c[a] = v; this.rack.set(s.id, a, v) } }
  }
  /** All of the track's events in song order: 0 note, 1 note off, 2 control, 3 audio clip. */
  events(p: Project) {
    const key = p.bpm + '|' + this.tr.clips.map(c => `${c.id}${c.start},${c.len},${c.notes?.length},${c.ctl?.length},${c.mute},${c.off},${c.dur},${c.gain},${c.fin},${c.fout},${c.loop}`).join() + '|' + (this.tr as any)._v
    if (key === this.evKey) return this.ev; const out: typeof this.ev = []
    for (const c of this.tr.clips) {
      if (c.mute) continue; if (c.buf) { out.push({ t: c.start, k: 3, x: c }); continue }
      const L = c.loop || c.len; for (let r = 0; r * L < c.len - 1e-6; r++) { for (const n of c.notes ?? []) { const t = n.t + r * L; if (n.t >= L - 1e-6 || t >= c.len - 1e-6 || t < -1e-6) continue; const e = Math.min(t + Math.max(.02, n.d), c.len); out.push({ t: c.start + t, k: 0, x: n }); if (this.tr.kind !== 'drums') out.push({ t: c.start + e - .001, k: 1, x: n }) } for (const q of c.ctl ?? []) { const t = q.t + r * L; if (q.t < L && t < c.len) out.push({ t: c.start + t - .0005, k: 2, x: q }) } }
      if (c.ctl?.some(q => q.c === 'sus')) out.push({ t: c.start + c.len - .002, k: 2, x: { t: 0, c: 'sus', v: 0 } })
    }
    out.sort((a, b) => a.t - b.t || b.k - a.k); this.evKey = key; return (this.ev = out)
  }
  fire(e: { k: number; x: any }, at: number, i: Inst | null = this.seq) {
    const n = e.x as Note & Ctl; if (!i) return
    if (e.k === 2) return ctl(i, n, at)
    if (i instanceof Drums) { const id = GM[n.n]; if (id) i.hit(id, (n.a ?? '') as Zone, n.v, at, n.p) }
    else if (i instanceof Keys) e.k ? i.off(n.n, at) : i.on(n.n, n.v, at)
    else if (n.s !== undefined) { const st = i.strs[n.s]; if (e.k) { if (st && st.fret === (n.f ?? 0)) i.mute(n.s, at) } else i.pluck(n.s, n.f ?? 0, n.v, at, n.a as Tech | undefined ?? (i.kind === 'guitar' ? 'pick' : 'finger'), n.p) }
  }
  clip(c: Clip, at: number, skip: number, p: Project) {
    const b = buffers.get(c.buf!); if (!b) return; const s = this.c.createBufferSource(), g = G(this.c), d = c.dur ?? b.duration, left = d - skip; if (left <= .005) return; s.buffer = b; s.connect(g).connect(this.bus); const v = c.gain ?? 1, fi = Math.max(.004, c.fin ?? 0), fo = Math.max(.004, c.fout ?? 0)
    g.gain.setValueAtTime(skip < fi ? v * skip / fi : v, at); if (skip < fi) g.gain.linearRampToValueAtTime(v, at + fi - skip); if (left > fo) g.gain.setValueAtTime(v, at + left - fo); g.gain.linearRampToValueAtTime(0, at + left); s.start(at, (c.off ?? 0) + skip, left); this.srcs.add(s); s.onended = () => { this.srcs.delete(s); g.disconnect() }; void p
  }
  automate(p: Project, from: number, at: number) { const a = this.tr.auto; const g = this.auto.gain; g.cancelScheduledValues(0); if (!a?.length) { g.setValueAtTime(1, at); return } const pts = [...a].sort((x, y) => x.t - y.t), val = (b: number) => { if (b <= pts[0].t) return pts[0].v; for (let i = 1; i < pts.length; i++) if (b <= pts[i].t) return pts[i - 1].v + (pts[i].v - pts[i - 1].v) * (b - pts[i - 1].t) / Math.max(1e-6, pts[i].t - pts[i - 1].t); return pts[pts.length - 1].v }; g.setValueAtTime(val(from), at); for (const q of pts) if (q.t > from) g.linearRampToValueAtTime(q.v, at + (q.t - from) * 60 / p.bpm) }
  stop(at: number) { this.seq?.stop(at); this.srcs.forEach(s => { try { s.stop(at + .01) } catch { /* ended */ } }); this.srcs.clear() }
  dispose() { this.stop(this.c.currentTime); const d = () => { this.pan.disconnect(); this.bus.disconnect(); this.rack.load([]); for (const i of [this.live, this.seq]) if (i && !(i instanceof Drums)) i.dispose() }; this.vol.gain.setTargetAtTime(0, this.c.currentTime, .02); setTimeout(d, 200) }
}
const fxSig = (t: Track) => t.fx.map(f => f.id + f.on + f.type).join()
export function ctl(i: Inst, q: Ctl, at: number) {
  if (i instanceof Drums) { if (q.c === 'hat') i.pedal(q.v, at, true); else if (q.c === 'choke') { const id = GM[q.v]; id ? i.choke(id, at) : i.chokeAll(at) } }
  else if (i instanceof Keys) { if (q.c === 'sus') i.sustain(q.v > .5, at); else if (q.c === 'bend') i.bend(q.v, at); else if (q.c === 'mod') i.mod(q.v, at); else if (q.c === 'soft') i.soft = q.v > .5; else if (q.c === 'sos') i.sostenuto(q.v > .5, at) }
  else { if (q.c === 'sbend') i.bend(q.s ?? 0, q.v, at); else if (q.c === 'bar') i.whammy(q.v, at); else if (q.c === 'vib') i.vibrato(q.v, at); else if (q.c === 'cut') i.stop(at) }
}

// ---------------------------------------------------------------- the live system
export let ctx: AudioContext, desk: Desk, an: AnalyserNode, monitor: GainNode, tap: GainNode
export const rigs = new Map<string, Rig>(); let started = false
export const isOn = () => started
export async function startAudio() {
  if (started) { if (ctx.state !== 'running') await ctx.resume(); return }
  started = true; ctx = new AudioContext({ latencyHint: 'interactive' }); desk = new Desk(ctx, project); an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = .72; tap = G(ctx); monitor = G(ctx, 1); const vol = G(ctx, settings.volume); desk.out.connect(tap); tap.connect(vol).connect(ctx.destination); monitor.connect(vol); tap.connect(an); on('volume', () => vol.gain.setTargetAtTime(settings.volume, ctx.currentTime, .02))
  if (navigator.audioSession) (navigator as any).audioSession.type = 'playback'
  syncRigs(); await ctx.resume(); emit('audio')
}
declare global { interface Navigator { audioSession?: any } }
export function syncRigs() {
  if (!started) return; const solo = project.tracks.some(t => t.solo)
  for (const [id, r] of rigs) if (!project.tracks.some(t => t.id === id)) { r.dispose(); rigs.delete(id) }
  for (const t of project.tracks) { let r = rigs.get(t.id); if (r && r.tr.kind !== t.kind) { r.dispose(); r = undefined } if (!r) { r = new Rig(ctx, desk, t); rigs.set(t.id, r); if (wanted.has(t.kind) || t.clips.length) r.load().then(() => emit('rig', t.id)).catch(() => {}) } r.sync(t, solo ? t.solo : !t.mute) }
  desk.setRoom(project.room); desk.vol.gain.setTargetAtTime(fader(project.master.vol * .8 / .9), ctx.currentTime, .02); const mk = project.master.fx.map(f => f.id + f.on).join(); if (mk !== (desk as any)._k) { (desk as any)._k = mk; desk.master.load(project.master.fx) } else project.master.fx.forEach(s => { if (s.on) for (const [k, v] of Object.entries(s.v)) desk.master.set(s.id, k, v) }); desk.delay.set('time', Math.min(1500, 45000 / project.bpm))
}
const wanted = new Set<Kind>()
/** Make sure an instrument's sounds are on their way. */
export async function want(k: Kind) { wanted.add(k); if (!started) return; const r = rigs.get(trackOf(k).id) ?? (syncRigs(), rigs.get(trackOf(k).id)); if (r && !r.ok) { await r.load().catch(() => {}); emit('rig', r.tr.id) } }
on('project', syncRigs); on('edit', syncRigs); on('mix', syncRigs); on('rig', () => { keep.clear(); rigs.forEach(r => { for (const i of [r.live, r.seq] as any[]) { for (const b of [...(i?.banks?.values?.() ?? []), i?.bank, i?.perc, i?.snares]) if (b?.name) keep.add(b.name) } }) })
/** After notes inside a clip change without its size changing. */
export const touch = (t: Track) => { Object.defineProperty(t, '_v', { value: ((t as any)._v ?? 0) + 1, enumerable: false, configurable: true, writable: true }) }

// ---------------------------------------------------------------- clock and metronome
export interface Metro { on: boolean; sound: string; sub: number; accent: number[]; vol: number; countIn: number; ramp: number; rampBars: number; rampTo: number; gap: number; gapPlay: number }
export const metro: Metro = Object.assign({ on: false, sound: 'click', sub: 1, accent: [2, 1, 1, 1], vol: .7, countIn: 1, ramp: 0, rampBars: 4, rampTo: 140, gap: 0, gapPlay: 4 }, settings.met)
export const METSOUNDS = ['click', 'wood', 'beep', 'cowbell', 'stick']
export const saveMetro = () => { settings.met = { ...metro, on: false }; save() }
export function tick(c: BaseAudioContext, out: AudioNode, at: number, level: number, sound = metro.sound) {
  const v = [0, .5, 1, .22][level] * metro.vol; if (!v) return; const hi = level === 2, g = c.createGain(), o = c.createOscillator(), f = c.createBiquadFilter()
  const [ty, fr, len, q] = ({ click: ['square', hi ? 2100 : 1500, .025, 3], wood: ['triangle', hi ? 1250 : 880, .06, 6], beep: ['sine', hi ? 1320 : 880, .09, .5], cowbell: ['square', hi ? 845 : 640, .13, 4], stick: ['triangle', hi ? 2900 : 2300, .03, 9] } as Record<string, any>)[sound] ?? ['square', 1500, .025, 3]
  o.type = ty; o.frequency.setValueAtTime(fr, at); if (sound === 'wood') o.frequency.exponentialRampToValueAtTime(fr * .8, at + len); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = q; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v * (sound === 'beep' ? .5 : .9), at + .001); g.gain.exponentialRampToValueAtTime(.0005, at + len); o.connect(f).connect(g).connect(out); o.start(at); o.stop(at + len + .02)
}
const timer = (() => { try { return new Worker(URL.createObjectURL(new Blob(['let t;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),25)}'], { type: 'text/javascript' }))) } catch { return null } })()
let poll: any; const run = (y: boolean) => { if (timer) timer.postMessage(y); else { clearInterval(poll); if (y) poll = setInterval(pump, 25) } }
if (timer) timer.onmessage = () => pump()
export const swingBeat = (b: number, sw = project.swing) => { if (!sw) return b; const i = Math.floor(b + 1e-6), f = Math.max(0, b - i), s = .5 + sw / 6; return i + (f < .5 ? f * 2 * s : s + (f - .5) * 2 * (1 - s)) }
interface Vis { at: number; f: () => void }
let vis: Vis[] = []; export const later = (at: number, f: () => void) => { vis.push({ at, f }) }
/** Call each frame: shows things at the moment they are heard. */
export function flushVis() { if (!started || !vis.length) return; const t = ctx.currentTime - lat(); const due = vis.filter(v => v.at <= t); if (due.length) { vis = vis.filter(v => v.at > t); due.forEach(v => v.f()) } }
export const lat = () => started ? Math.min(.25, (ctx.outputLatency || ctx.baseLatency || 0)) : 0

export const clock = { playing: false, rec: false, pos: 0, from: 0, t0: 0, next: 0, met: 0, count: 0, metOnly: false, speed: 1, muteKind: null as string | null, mine: null as Set<Note> | null, end: null as number | null, bars: 0 }
const spb = () => 60 / (project.bpm * clock.speed)
/** Song position in beats at a moment of audio time. */
export const beatAt = (t = started ? ctx.currentTime : 0) => clock.playing ? clock.from + (t - clock.t0) / spb() : clock.pos
/** Where the listener hears the song right now. */
export const heard = () => clock.playing ? Math.max(clock.from - clock.count, beatAt(ctx.currentTime - lat())) : clock.pos
/** Where in the song a live hit belongs, allowing for the delay of the speakers and the player's own setting. */
export const playedAt = () => beatAt(ctx.currentTime - lat() - settings.latency / 1000)
export async function start(o: { from?: number; count?: number; metOnly?: boolean; speed?: number; end?: number | null } = {}) {
  await startAudio(); if (clock.playing) stop(false); if (!o.metOnly) await Promise.race([Promise.all(project.tracks.filter(t => t.clips.length).map(t => { const r = rigs.get(t.id)!; return r.ok ? null : r.load().catch(() => {}) })), new Promise(r => setTimeout(r, 15000))])
  let from = o.from ?? clock.pos; if (project.loop.on && !o.metOnly && (from < project.loop.a - .01 || from >= project.loop.b - .01)) from = project.loop.a
  Object.assign(clock, { playing: true, metOnly: !!o.metOnly, speed: o.speed ?? 1, from: o.metOnly ? 0 : from, count: o.count ?? 0, end: o.end ?? null, bars: 0 }); clock.t0 = ctx.currentTime + .09 + clock.count * spb(); clock.next = clock.from - 1e-4; clock.met = Math.ceil((clock.from - clock.count) * metro.sub - 1e-6)
  if (!clock.metOnly) for (const r of rigs.values()) { r.automate(project, clock.from, clock.t0); chase(r, clock.from, clock.t0) }
  run(true); pump(); emit('transport')
}
/** Starting in the middle: bring in audio clips that are already running, and pedals that are down. */
function chase(r: Rig, b: number, at: number) { let sus = 0; for (const e of r.events(project)) { if (e.t >= b - 1e-4) break; if (e.k === 3) { const c = e.x as Clip, skip = (b - c.start) * 60 / project.bpm; if (b < c.start + clipLen(c)) r.clip(c, at, skip, project) } else if (e.k === 2 && e.x.c === 'sus') sus = e.x.v } if (r.seq instanceof Keys) r.seq.sustain(sus > .5, at) }
export function stop(rewind = false) { if (!started) return; const p = beatAt(ctx.currentTime - lat()); const was = clock.playing; clock.playing = false; run(false); for (const r of rigs.values()) r.stop(ctx.currentTime); vis = []; if (was && !clock.metOnly) clock.pos = Math.max(0, p); if (rewind) clock.pos = project.loop.on ? project.loop.a : 0; clock.metOnly = false; clock.speed = 1; clock.muteKind = null; clock.mine = null; emit('transport') }
export function seek(b: number) { b = Math.max(0, b); if (clock.playing && !clock.metOnly) { const s = { speed: clock.speed, end: clock.end }, m = clock.muteKind, rec = clock.rec; if (rec) return; stop(); clock.pos = b; start({ from: b, ...s }).then(() => { clock.muteKind = m }) } else { clock.pos = b; emit('transport') } }
function pump() {
  if (!clock.playing) return; const now = ctx.currentTime, horizon = beatAt(now + .13), s = spb(), P = project
  // metronome and count-in
  const sub = metro.sub, bpb = P.sig[0] * 4 / P.sig[1]
  while (clock.met / sub < horizon) {
    const b = clock.met / sub, at = clock.t0 + (b - clock.from) * s, inCount = b < clock.from - 1e-6, i = clock.met; clock.met++
    if (!inCount && !metro.on && !clock.metOnly) continue; if (at < now - .02) continue; const bar = Math.floor(b / bpb + 1e-6), beat = ((b % bpb) + bpb) % bpb, whole = Math.abs(beat * P.sig[1] / 4 - Math.round(beat * P.sig[1] / 4)) < 1e-3, bi = Math.round(beat * P.sig[1] / 4)
    if (inCount && !whole) continue; const quiet = metro.gap > 0 && !inCount && bar % (metro.gapPlay + metro.gap) >= metro.gapPlay; const lv = whole ? (inCount ? (bi === 0 ? 2 : 1) : metro.accent[bi] ?? 1) : 3
    if (!quiet) tick(ctx, monitor, at, lv); if (whole) later(at, () => emit('beat', { beat: bi, bar, count: inCount ? Math.round(clock.from - b) : 0, quiet }))
    if (clock.metOnly && metro.ramp && whole && bi === 0 && bar > 0 && bar % metro.rampBars === 0 && P.bpm < metro.rampTo && i === clock.met - 1) { const at2 = at; P.bpm = Math.min(metro.rampTo, P.bpm + metro.ramp); clock.from = b; clock.t0 = at2; emit('bpm'); return }
  }
  if (clock.metOnly) return
  let lo = clock.next, hi = horizon; if (hi <= lo) return; const L = P.loop, loop = L.on && !clock.rec && L.b > L.a + .1 && lo < L.b
  const sched = (a: number, b: number) => { for (const t of P.tracks) { const r = rigs.get(t.id); if (!r) continue; const ev = r.events(P); let i = lower(ev, a); for (; i < ev.length && ev[i].t < b; i++) { const e = ev[i], at = Math.max(now, clock.t0 + (swingBeat(e.t) - clock.from) * s); if (e.k === 3) { r.clip(e.x, at, 0, P); continue } if ((clock.muteKind === t.kind || clock.muteKind === t.id) && e.k !== 1 && (!clock.mine || clock.mine.has(e.x))) { continue } r.fire(e, at); if (e.k !== 1) showLater(t, e, at) } } }
  if (loop && hi >= L.b) { sched(lo, L.b); const t1 = clock.t0 + (L.b - clock.from) * s; for (const r of rigs.values()) { r.seq?.stop(t1); r.srcs.forEach(x => { try { x.stop(t1) } catch { /* ended */ } }) } clock.from = L.a; clock.t0 = t1; clock.met = Math.ceil(L.a * sub - 1e-6); clock.next = L.a - 1e-4; for (const r of rigs.values()) { chase(r, L.a, t1); r.automate(P, L.a, t1) } sched(clock.next, beatAt(now + .13)); clock.next = Math.max(clock.next, beatAt(now + .13)); later(t1, () => emit('looped')) }
  else { sched(lo, hi); clock.next = hi }
  const end = clock.end ?? songEnd(P) + 2; if (!clock.rec && !loop && beatAt(now) > end) { const e = clock.end; stop(true); emit('songend', e) }
}
const lower = (a: { t: number }[], x: number) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; a[m].t < x ? (l = m + 1) : (h = m) } return l }
function showLater(t: Track, e: { k: number; x: any }, at: number) { const n = e.x as Note & Ctl; if (e.k === 2) { if (n.c === 'hat' || n.c === 'sus' || n.c === 'choke') later(at, () => emit('vis', { inst: t.kind, ctl: n.c, v: n.v })); return } if (t.kind === 'drums' && GM[n.n]) later(at - .12, () => emit('vis', { inst: 'drums', prep: true, id: GM[n.n], z: n.a })); later(at, () => emit('vis', t.kind === 'drums' ? { inst: 'drums', id: GM[n.n], z: n.a, v: n.v, seq: true } : { inst: t.kind, n: n.n, v: n.v, s: n.s, f: n.f, a: n.a, d: n.d * 60 / project.bpm, seq: true })) }

// ---------------------------------------------------------------- live playing
export interface Played { kind: Kind; t: number; at: number; note?: Note; off?: number; ctl?: Ctl; s?: number }
/** Everything played recently, even when not recording, so a good idea is never lost. */
export const memory: Played[] = []
/** On while the app itself plays something: it is then not remembered, recorded or rewarded. */
export const hush = { on: false }
const log = (p: Omit<Played, 't' | 'at'>) => { const e: Played = { ...p, at: ctx.currentTime - lat() - settings.latency / 1000, t: clock.playing ? playedAt() : -1 }; if (hush.on) return e; memory.push(e); if (memory.length > 6000) memory.splice(0, 2000); emit('played', e); return e }
const rig = (k: Kind) => { const r = rigs.get(trackOf(k).id); return r?.live ? r : null }
export const held = new Map<string, any>()
const guard = (k: Kind) => { if (!started) { startAudio().then(() => want(k)); return null } if (ctx.state !== 'running') ctx.resume(); const r = rig(k); if (r && !r.ok) { want(k); return null } return r }
export const live = {
  drum(id: string, z: Zone = '', v = .7, pos = 0) { const r = guard('drums'); emit('vis', { inst: 'drums', id, z, v }); if (!r) return; const d = r.live as Drums; d.hit(id, z, v, ctx.currentTime, pos); log({ kind: 'drums', note: { t: 0, d: .1, n: PIECE[id].gm, v: +v.toFixed(3), a: z || undefined, ...(pos ? { p: +pos.toFixed(2) } : {}) } }) },
  hat(v: number) { const r = guard('drums'); emit('vis', { inst: 'drums', ctl: 'hat', v }); if (!r) return; const d = r.live as Drums, was = d.hat; if (Math.abs(was - v) < .005) return; d.pedal(v, ctx.currentTime); log({ kind: 'drums', ctl: { t: 0, c: 'hat', v: +v.toFixed(2) } }); if (was > .3 && v < .12) log({ kind: 'drums', note: { t: 0, d: .1, n: 42, v: .5, a: 'pedal' } }) },
  choke(id?: string) { const r = guard('drums'); if (!r) return false; const d = r.live as Drums; const ok = id ? d.choke(id, ctx.currentTime) : (d.chokeAll(ctx.currentTime), true); emit('vis', { inst: 'drums', ctl: 'choke', v: id ? PIECE[id].gm : 0 }); if (ok) log({ kind: 'drums', ctl: { t: 0, c: 'choke', v: id ? PIECE[id].gm : 0 } }); return ok },
  keyOn(n: number, v = .7) { const r = guard('keys'); emit('vis', { inst: 'keys', n, v, on: true }); if (!r) return; (r.live as Keys).on(n, v); held.set('k' + n, 1); log({ kind: 'keys', note: { t: 0, d: 0, n, v: +v.toFixed(3) } }) },
  keyOff(n: number) { emit('vis', { inst: 'keys', n, on: false }); if (!held.delete('k' + n)) return; const r = guard('keys'); if (!r) return; (r.live as Keys).off(n); log({ kind: 'keys', off: n }) },
  key(c: 'sus' | 'soft' | 'sos' | 'bend' | 'mod', v: number) { const r = guard('keys'); emit('vis', { inst: 'keys', ctl: c, v }); if (!r) return; ctl(r.live!, { t: 0, c, v }, ctx.currentTime); log({ kind: 'keys', ctl: { t: 0, c, v: +v.toFixed(3) } }) },
  pluck(k: 'guitar' | 'bass', s: number, f: number, v = .7, a?: Tech, p = .45) { const r = guard(k); emit('vis', { inst: k, s, f, v, a, on: true }); if (!r) return; const i = r.live as Fretted; a ??= i.set.tech; i.pluck(s, f, v, ctx.currentTime, a, p); log({ kind: k, note: { t: 0, d: 0, n: i.tuning[s] + f, v: +v.toFixed(3), a, s, f, p: +p.toFixed(2) } }) },
  release(k: 'guitar' | 'bass', s: number) { const r = guard(k); if (!r) return; (r.live as Fretted).mute(s); emit('vis', { inst: k, s, on: false }); log({ kind: k, off: -1, s }) },
  strum(k: 'guitar' | 'bass', frets: number[], v = .7, down = true, a?: Tech, spread = .017) { const L = frets.map((f, i) => [i, f]).filter(x => x[1] >= 0); if (!down) L.reverse(); frets.forEach((f, i) => { if (f < 0) { const r = rig(k); (r?.live as Fretted)?.mute(i, ctx.currentTime, true) } }); L.forEach(([s, f], i) => { const go = () => this.pluck(k, s, f, clamp(v * (1 - i * .025) * (.94 + Math.random() * .1)), a); i ? setTimeout(go, i * spread * 1000 * (1.2 - v * .5)) : go() }) },
  string(k: 'guitar' | 'bass', c: 'sbend' | 'bar' | 'vib' | 'cut', v: number, s?: number) { const r = guard(k); emit('vis', { inst: k, ctl: c, v, s }); if (!r) return; ctl(r.live!, { t: 0, c, v, s }, ctx.currentTime); log({ kind: k, ctl: { t: 0, c, v: +v.toFixed(3), s } }) },
  panic() { if (!started) return; held.clear(); for (const r of rigs.values()) { r.live?.stop(ctx.currentTime); r.seq?.stop(ctx.currentTime) } },
}
export { AXE }

/** Renders the song (or some of its tracks) to audio, faster than real time. */
export async function render(o: { tracks?: string[]; from?: number; to?: number; tail?: number; rate?: number; dry?: boolean } = {}): Promise<AudioBuffer> {
  const P = project, from = o.from ?? 0, to = o.to ?? songEnd(P), s = 60 / P.bpm, dur = (to - from) * s + (o.tail ?? 3), rate = o.rate ?? 44100, c = new OfflineAudioContext(2, Math.max(1, Math.ceil(dur * rate)), rate), d = new Desk(c, P); if (o.dry) d.in.connect(c.destination); else d.out.connect(c.destination); const solo = P.tracks.some(t => t.solo)
  for (const t of P.tracks) { if (o.tracks ? !o.tracks.includes(t.id) : solo ? !t.solo : t.mute) continue; if (!t.clips.length) continue; const r = new Rig(c, d, t, true); await r.ready(); r.sync(t, true); r.vol.gain.cancelScheduledValues(0); r.vol.gain.value = fader(t.vol); r.pan.pan.value = t.pan; r.automate(P, from, 0); chase2(r, from); for (const e of r.events(P)) { if (e.t < from - 1e-4 || e.t >= to) continue; const at = Math.max(0, (swingBeat(e.t) - from) * s); e.k === 3 ? r.clip(e.x, at, 0, P) : r.fire(e, at) } }
  return c.startRendering()
  function chase2(r: Rig, b: number) { for (const e of r.events(P)) { if (e.t >= b - 1e-4) break; if (e.k === 3 && b < e.x.start + clipLen(e.x)) r.clip(e.x, 0, (b - e.x.start) * s, P) } }
}
