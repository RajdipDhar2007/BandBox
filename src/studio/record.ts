/** Recording: what you play becomes notes, and the microphone becomes audio. Takes line up with what you heard. */
import { emit, on, settings, toast, uid } from '../core/util'
import { ctx, clock, heard, lat, memory, metro, rigs, start, startAudio, stop, touch, type Played, desk } from '../audio/engine'
import { commit, project, trackOf, chooseTrack, type Clip, type Kind, type Note, type Track } from './project'
import { addBuffer, borrowed, keepIt } from './io'
import { count } from '../core/game'
export const rec = { on: false, from: 0, tracks: new Set<string>(), arm: null as string | null, quant: 0, level: 0, mic: null as MediaStream | null, monitor: false, devices: [] as MediaDeviceInfo[], dev: '', replace: false }
let got: Played[] = [], micNode: AudioWorkletNode | null = null, chunks: Float32Array[] = [], micStart = 0, srcN: MediaStreamAudioSourceNode | null = null, micGain: GainNode | null = null
on('played', (p: Played) => { if (rec.on) got.push(p) })
const WORK = `registerProcessor('cap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0;this.t=0}process(i){const c=i[0][0];if(c){if(this.n===0)this.t=currentTime;this.b.set(c,this.n);this.n+=c.length;if(this.n>=2048){this.port.postMessage({d:this.b,t:this.t});this.b=new Float32Array(2048);this.n=0}}return true}})`
export async function openMic(dev = rec.dev) {
  await startAudio(); closeMic(); if (!navigator.mediaDevices?.getUserMedia) { toast('This browser cannot record from a microphone here.', 'bad'); return false }
  try { rec.mic = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: dev ? { exact: dev } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }) } catch (e: any) { toast(e?.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone is blocked. Allow it in the address bar, then try again.', 'bad', 5200); return false }
  rec.dev = dev; if (!(ctx as any)._cap) { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORK], { type: 'text/javascript' }))); (ctx as any)._cap = true } srcN = ctx.createMediaStreamSource(rec.mic); micNode = new AudioWorkletNode(ctx, 'cap', { numberOfInputs: 1, numberOfOutputs: 1 }); micGain = ctx.createGain(); micGain.gain.value = 0; srcN.connect(micNode); srcN.connect(micGain); const mute = ctx.createGain(); mute.gain.value = 0; micNode.connect(mute).connect(ctx.destination); hear(rec.monitor)
  micNode.port.onmessage = e => { const d = e.data.d as Float32Array; let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); rec.level = m; if (rec.on && micArmed()) { if (!chunks.length) micStart = e.data.t; chunks.push(d) } }; rec.devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput'); emit('mic'); return true
}
export function hear(on: boolean) { rec.monitor = on; if (micGain) { micGain.disconnect(); const t = armed(); const r = t && rigs.get(t.id); micGain.connect(r && t!.kind === 'audio' ? r.bus : desk.in); micGain.gain.value = on ? 1 : 0 } }
export function closeMic() { rec.mic?.getTracks().forEach(t => t.stop()); srcN?.disconnect(); micNode?.disconnect(); micGain?.disconnect(); rec.mic = null; micNode = srcN = null; micGain = null; rec.level = 0; emit('mic') }
export const armed = () => project.tracks.find(t => t.id === rec.arm)
const micArmed = () => armed()?.kind === 'audio'
/** Snap a time to the grid, part of the way or all of it. */
export const snap = (t: number, g: number, k = 1) => g ? t + (Math.round(t / g) * g - t) * k : t
/** Turn raw playing into notes, relative to a starting beat. */
export function toNotes(ev: Played[], from: number, bpb: number, end: number, when: (p: Played) => number = p => p.t) {
  const by = new Map<Kind, { notes: Note[]; ctl: any[] }>(), openN = new Map<string, Note>()
  for (const p of ev) { const t = when(p) - from; if (t < -.35) continue; const o = by.get(p.kind) ?? by.set(p.kind, { notes: [], ctl: [] }).get(p.kind)!, T = Math.max(0, t); if (p.note) { const n: Note = { ...p.note, t: T }; const k = p.kind + (p.kind === 'keys' ? n.n : n.s); if (p.kind !== 'drums') { const q = openN.get(k); if (q) q.d = Math.max(.03, T - q.t); openN.set(k, n); n.d = -1 } o.notes.push(n) } else if (p.off !== undefined) { const k = p.kind + (p.kind === 'keys' ? p.off : p.s), q = openN.get(k); if (q) { q.d = Math.max(.03, T - q.t); openN.delete(k) } } else if (p.ctl) o.ctl.push({ ...p.ctl, t: T }) }
  for (const [k, o] of by) for (const n of o.notes) if (n.d < 0) n.d = k === 'keys' ? Math.max(.1, end - from - n.t) : Math.min(4 * (bpb / 4), Math.max(.25, end - from - n.t)); return by
}
export async function record() {
  if (rec.on) { finish(); return } await startAudio(); if (borrowed()) { keepIt(); toast('Saved this jam as a new song, so the take has a home.') } const a = armed(); if (a?.kind === 'audio' && !rec.mic && !(await openMic())) return
  got = []; chunks = []; const bpb = project.sig[0] * 4 / project.sig[1]; let from = clock.playing ? Math.max(0, heard()) : clock.pos; if (!clock.playing) from = Math.floor(from / bpb + 1e-6) * bpb; rec.from = from; rec.on = true; clock.rec = true; if (a && a.kind !== 'audio') chooseTrack(a); if (!clock.playing) await start({ from, count: metro.countIn * bpb }); emit('rec', true)
}
on('transport', () => { if (rec.on && !clock.playing) finish() })
export function finish() {
  if (!rec.on) return; const end = clock.playing ? heard() : clock.pos; rec.on = false; clock.rec = false; if (clock.playing) stop(); const bpb = project.sig[0] * 4 / project.sig[1]; let made = 0; const len = Math.max(bpb, Math.ceil((end - rec.from) / bpb - .02) * bpb)
  for (const [kind, o] of toNotes(got, rec.from, bpb, end)) { if (!o.notes.length) continue; const t = trackOf(kind); if (rec.quant) o.notes.forEach(n => { n.t = Math.max(0, snap(n.t, rec.quant)) }); place(t, { id: uid(), name: `Take ${t.clips.length + 1}`, start: rec.from, len, notes: o.notes, ctl: o.ctl.length ? o.ctl : undefined }); touch(t); made++ }
  if (chunks.length && micArmed()) { const t = armed()!, n = chunks.reduce((a, c) => a + c.length, 0), b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: ctx.sampleRate }), d = b.getChannelData(0); let o = 0; for (const c of chunks) { d.set(c, o); o += c.length } const spb = 60 / project.bpm, at = clock.t0 + (rec.from - clock.from) * spb + lat() + (ctx.baseLatency || 0) + .008 + settings.latency / 1000, skip = Math.max(0, at - micStart); if (b.duration - skip > .15) { addBuffer(b, t.name).then(id => { place(t, { id: uid(), name: `Take ${t.clips.length + 1}`, start: rec.from + Math.max(0, micStart - at) / spb, len: 0, buf: id, off: skip, dur: b.duration - skip, gain: 1, fin: .005, fout: .01 }); commit('Record'); count('take') }); emit('rec', false); if (made) commit('Record'); return } }
  if (made) { commit('Record'); count('take', made) } else toast('Nothing was played, so there is no take to keep.'); clock.pos = rec.from; emit('rec', false); emit('transport')
}
function place(t: Track, c: Clip) { t.clips.push(c); t.clips.sort((a, b) => a.start - b.start) }
/** Keep the last thing you played, even though you were not recording. */
export function keepThat(seconds = 45) { if (!memory.length) { toast('Play something first, then press this to keep it.'); return } const now = memory[memory.length - 1].at, ev: Played[] = []; for (let i = memory.length - 1; i >= 0; i--) { if (now - memory[i].at > seconds || (ev.length && ev[0].at - memory[i].at > 5)) break; ev.unshift(memory[i]) } const first = ev.find(e => e.note); if (!first) return; const s = 60 / project.bpm, bpb = project.sig[0] * 4 / project.sig[1], live = first.t >= 0, from = live ? Math.floor(first.t / bpb) * bpb : 0, when = (p: Played) => live && p.t >= 0 ? p.t : (p.at - first.at) / s, end = when(ev[ev.length - 1]) + 1, at = live ? from : Math.ceil(Math.max(0, ...project.tracks.flatMap(t => t.clips.map(c => c.start + c.len))) / bpb) * bpb; if (borrowed()) keepIt(); for (const [kind, o] of toNotes(ev, from, bpb, end, when)) if (o.notes.length) { const t = trackOf(kind); place(t, { id: uid(), name: 'Kept idea', start: at, len: Math.max(bpb, Math.ceil((end - from) / bpb) * bpb), notes: o.notes, ctl: o.ctl.length ? o.ctl : undefined }); touch(t) } commit('Keep that'); count('take'); toast('Kept. It is in the studio now.', 'good') }
