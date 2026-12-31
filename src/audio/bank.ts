/** Instrument packs: one download per instrument, decoded in the background, nearest layer plays until the rest is ready. */
import { emit } from '../core/util'
export interface Zone { a: string; v: number; r: number; n?: number; k?: number; l?: [number, number]; d: number; g: number; o: number; b: number; buf?: AudioBuffer; off?: number }
export interface Bank { name: string; title: string; credit: string; zones: Zone[]; arts: Map<string, Zone[][]>; ready: Promise<void>; layers: Map<string, number> }
const banks = new Map<string, Promise<Bank>>(), order: string[] = []
const lite = ((navigator as any).deviceMemory ?? 8) <= 4 || /Android|iPhone|iPad/.test(navigator.userAgent)
const decs = new Map<number, BaseAudioContext>(), decoder = (rate: number) => decs.get(rate) ?? decs.set(rate, new OfflineAudioContext(2, 128, rate)).get(rate)!
/** Strings through an amplifier hold nothing above 15 kHz, so they are kept at a lower rate. Phones keep everything smaller. */
const rateOf = (n: string) => /^(bass|gtr)/.test(n) ? (lite ? 24000 : 32000) : lite ? 32000 : 44100
/** Drops the silent end of a recording, and the second channel when both are the same. */
function slim(b: AudioBuffer, limit: number): AudioBuffer {
  const L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : null; let end = Math.min(L.length, Math.ceil(limit * b.sampleRate)), pk = 0, diff = 0; for (let i = 0; i < end; i += 3) { const a = Math.abs(L[i]); if (a > pk) pk = a; if (R) { const d = Math.abs(L[i] - R[i]); if (d > diff) diff = d } }
  const mono = !R || diff < pk * .012, cut = end < L.length, floor = Math.max(.00025, pk * .0009); while (end > 2000 && Math.abs(L[end - 1]) < floor && (!R || Math.abs(R[end - 1]) < floor)) end--
  if (!cut && (mono === !R) && end > L.length * .94) return b; const n = mono ? 1 : 2, o = new AudioBuffer({ length: end, numberOfChannels: n, sampleRate: b.sampleRate }), f = Math.min(end, Math.round(b.sampleRate * (cut ? .6 : .03))); for (let c = 0; c < n; c++) { const d = (c ? R! : L).slice(0, end); for (let i = 0; i < f; i++) d[end - 1 - i] *= i / f; o.copyToChannel(d, c) } return o
}
const sizes = new Map<string, number>()
/** Memory used by decoded sounds, in megabytes. */
export const megabytes = () => [...sizes.values()].reduce((a, b) => a + b, 0) / 1e6
export const progress = new Map<string, number>()
export let failed: string[] = []

async function bytes(name: string): Promise<ArrayBuffer> {
  const r = await fetch(`${import.meta.env.BASE_URL}samples/${name}.pack`); if (!r.ok || !r.body) throw new Error(`${name}: ${r.status}`)
  const total = +(r.headers.get('content-length') || 0), rd = r.body.getReader(), parts: Uint8Array[] = []; let n = 0
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; progress.set(name, total ? Math.min(.9, n / total * .9) : .5); emit('load', name) }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length } return out.buffer
}
export function loadBank(name: string): Promise<Bank> {
  let p = banks.get(name); if (p) { touch(name); return p }
  progress.set(name, .01); p = (async () => {
    const raw = await bytes(name), len = new DataView(raw).getUint32(0, true), hd = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, len))), base = 4 + len
    let zones: Zone[] = hd.zones; if (lite && zones.length > 60) zones = zones.filter(z => z.r === 0)
    const arts = new Map<string, Zone[][]>(), layers = new Map<string, number>()
    for (const z of zones) { layers.set(z.a, Math.max(layers.get(z.a) ?? 1, z.v + 1)) }
    const add = (z: Zone) => { const l = arts.get(z.a) ?? arts.set(z.a, []).get(z.a)!; (l[z.v] ??= []).push(z) }
    const one = async (z: Zone) => {
      try {
        let b = await decoder(rateOf(name)).decodeAudioData(raw.slice(base + z.o, base + z.o + z.b)); if (!z.l) { b = slim(b, lite ? 5 : 11); z.d = Math.min(z.d, b.duration) } sizes.set(name, (sizes.get(name) ?? 0) + b.length * b.numberOfChannels * 4); let i = 0
        const c = b.getChannelData(0), m = Math.min(c.length, 3000); while (i < m && Math.abs(c[i]) < .008) i++
        z.off = i >= m ? 0 : Math.max(0, i - 40) / b.sampleRate; z.buf = b; add(z)
      } catch { /* one take failed; its neighbours cover it */ }
    }
    // The middle layers first: the instrument can be played after a short wait.
    const mid = (z: Zone) => Math.abs(z.v - (layers.get(z.a)! - 1) / 2 - .1) + z.r * 2; const q = [...zones].sort((a, b) => mid(a) - mid(b)), first = q.filter(z => mid(z) < 1), rest = q.filter(z => mid(z) >= 1); let n = 0
    const run = async (list: Zone[], k: number) => { const it = list[Symbol.iterator](); await Promise.all(Array.from({ length: k }, async () => { for (const z of it) { await one(z); progress.set(name, .9 + .1 * ++n / q.length); if (n % 12 === 0) emit('load', name) } })) }
    await run(first, 12); progress.set(name, .95); const bank: Bank = { name, title: hd.title, credit: hd.credit, zones, arts, layers, ready: run(rest, 6).then(() => { progress.set(name, 1); emit('load', name) }) }
    if (!arts.size) throw new Error(name + ': no audio could be decoded')
    return bank
  })()
  p.catch(e => { console.warn('Sound pack failed', e); banks.delete(name); progress.delete(name); failed.push(name); emit('load', name); emit('loadfail', name) })
  banks.set(name, p); touch(name); return p
}
function touch(n: string) { const i = order.indexOf(n); if (i >= 0) order.splice(i, 1); order.push(n); const max = lite ? 260 : 850; for (let k = 0; order.length > 2 && megabytes() > max && k < 40; k++) { const o = order.shift()!; if (keep.has(o) || o === n) { order.push(o); continue } banks.delete(o); progress.delete(o); sizes.delete(o) } }
export const keep = new Set<string>()
export const loading = () => [...progress].filter(([, v]) => v < .95)

/** A take for this articulation, velocity (0-1) and note. */
export function choose(b: Bank, art: string, v: number, n?: number): Zone | null {
  const L = b.arts.get(art); if (!L) return null
  const max = b.layers.get(art)!, want = Math.min(max - 1, Math.max(0, Math.floor(v * max * .999 + (Math.random() - .5) * .25)))
  let best: Zone[] = [], q = 1e9
  for (let i = 0; i < L.length; i++) for (const z of L[i] ?? []) {
    const s = Math.abs(i - want) * 4 + (n === undefined || z.n === undefined ? 0 : Math.abs(z.n - n) * (z.n > n ? 1.1 : 1)); if (s < q - 1e-6) { q = s; best = [z] } else if (Math.abs(s - q) < .4) best.push(z)
  }
  if (!best.length) return null
  if (best.length > 1) { const last = (b as any)['_' + art]; best = best.filter(z => z !== last); } const z = best[Math.floor(Math.random() * best.length)]; (b as any)['_' + art] = z; return z
}
export interface Voice { src: AudioBufferSourceNode; g: GainNode; lp?: BiquadFilterNode; end: number; stop(t: number, rel: number): void; done: boolean; rate: number; gain: number; at: number }
export function play(ctx: BaseAudioContext, z: Zone, dest: AudioNode, o: { at: number; gain: number; rate?: number; cut?: number; hp?: number; pan?: number; attack?: number; skip?: number }): Voice {
  const src = ctx.createBufferSource(), g = ctx.createGain(), rate = o.rate ?? 1, off = (z.off ?? 0) + (o.skip ?? 0); src.buffer = z.buf!; src.playbackRate.value = rate; let last: AudioNode = src, lp: BiquadFilterNode | undefined
  if (z.l) { src.loop = true; src.loopStart = z.l[0] + (z.off ?? 0); src.loopEnd = z.l[1] + (z.off ?? 0) }
  if (o.cut && o.cut < 19000) { lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .3; lp.frequency.value = o.cut; last.connect(lp); last = lp }
  if (o.hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; f.Q.value = .4; last.connect(f); last = f }
  last.connect(g); let out: AudioNode = g; if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p } out.connect(dest)
  const peak = o.gain * z.g; if (o.attack) { g.gain.setValueAtTime(0, o.at); g.gain.linearRampToValueAtTime(peak, o.at + o.attack) } else g.gain.setValueAtTime(peak, o.at)
  src.start(o.at, off); const v: Voice = {
    src, g, lp, rate, gain: peak, at: o.at, end: z.l ? 1e9 : o.at + (z.d - (o.skip ?? 0)) / rate, done: false,
    stop(t, rel) { if (v.done) return; v.done = true; t = Math.max(t, v.at + .002); const p = g.gain; if ('cancelAndHoldAtTime' in p) (p as any).cancelAndHoldAtTime(t); else { (p as AudioParam).cancelScheduledValues(t); (p as AudioParam).setValueAtTime(peak, t) } p.setTargetAtTime(0, t, rel / 4.5); try { src.stop(t + rel * 1.7 + .02) } catch { /* already ended */ } v.end = t + rel * 1.7 },
  }
  src.onended = () => { v.done = true; try { out.disconnect(); src.disconnect() } catch { /* gone */ } }
  return v
}
