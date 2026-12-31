/** The hardware on the 3D guitar and bass: volume and tone knobs, pickup switch, whammy bar and tuning pegs. */
import { clamp, emit, h, on } from '../core/util'
import { live } from '../audio/engine'
import { slot } from '../audio/fx'
import { TUNINGS } from '../audio/fretted'
import { BASS, GUITAR } from '../core/theory'
import { commit, trackOf } from '../studio/project'
import type { Stage } from '../stage/scene'
type K = 'guitar' | 'bass'
interface Knob { name: string; about: string; def: number; get(k: K): number; set(k: K, v: number): void; text(v: number): string }
const ten = (v: number) => (v * 10).toFixed(1), blend = (v: number) => v < .04 ? 'neck' : v > .96 ? 'bridge' : Math.abs(v - .5) < .04 ? 'both' : v < .5 ? 'more neck' : 'more bridge'
const f = (key: string, name: string, about: string, def: number, text = ten): Knob => ({ name, about, def, text, get: k => trackOf(k).set[key] ?? def, set: (k, v) => { trackOf(k).set[key] = v } })
const VOL = f('volume', 'Volume', 'Turn it down and the amplifier cleans up', 1), TONE = f('tone', 'Tone', 'Bright or dark', 1)
const GAIN: Knob = { name: 'Gain', about: 'How hard the amplifier is pushed', def: .5, text: ten, get: k => (trackOf(k).fx.find(x => x.type === 'amp')?.v.gain ?? 0) / 10, set: (k, v) => { const t = trackOf(k); let a = t.fx.find(x => x.type === 'amp'); if (!a) { a = slot('amp', { model: 1 }); t.fx.unshift(a) } a.on = true; a.v.gain = v * 10 } }
const KNOBS: Record<K, Knob[]> = { guitar: [VOL, TONE, GAIN], bass: [VOL, f('pickup', 'Blend', 'Neck pickup, bridge pickup or both', .5, blend), TONE] }
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export function axeHardware(S: Stage) {
  const tip = h('div.decktip', { hidden: true }); document.body.append(tip); let raw = 0, bar = 0, busy = false, px = 0, py = 0
  const say = (a: string, b: string) => { tip.hidden = false; tip.replaceChildren(h('b', null, a), ' ' + b); tip.style.left = clamp(px, 130, innerWidth - 130) + 'px'; tip.style.top = Math.max(110, py - 24) + 'px' }
  for (const n of ['pointermove', 'pointerdown'] as const) addEventListener(n, e => { px = e.clientX; py = e.clientY; if (!tip.hidden) { tip.style.left = clamp(px, 130, innerWidth - 130) + 'px'; tip.style.top = Math.max(110, py - 24) + 'px' } }, { capture: true, passive: true })
  const pegs = (k: K): number[] => (trackOf(k).set.pegs ??= Array(k === 'guitar' ? 6 : 4).fill(0)), pegText = (k: K, i: number) => { const s = trackOf(k).set, open = (k === 'guitar' ? GUITAR : BASS)[i] + (k === 'guitar' || i === 0 || s.tuning === 'half' ? TUNINGS[s.tuning]?.off[i] ?? 0 : 0), v = pegs(k)[i], n = Math.round(v), c = Math.round((v - n) * 100); return `${NAMES[(((open + n) % 12) + 12) % 12]}${c ? ` ${c > 0 ? '+' : ''}${c} cents` : v ? ', on the note' : ', in tune'}` }
  const sync = () => { for (const k of ['guitar', 'bass'] as const) { const s = trackOf(k).set; S[k].hw = { knobs: KNOBS[k].map(q => clamp(q.get(k))), sw: s.pickup ?? .5, pegs: s.pegs ?? [] } } }
  on('axe', e => {
    const k = e.m as K, i = e.i as number; busy = !e.up
    if (e.k === 'knob') { const q = KNOBS[k][i]; if (e.down) raw = q.get(k); if (e.wheel) raw = q.get(k); if (e.turn) { raw = clamp(raw + e.turn); q.set(k, raw); emit('mix') } if (e.reset) { q.set(k, q.def); emit('mix') } say(q.name, q.text(q.get(k))) }
    else if (e.k === 'switch' && e.down) { const s = trackOf(k).set, now = s.pickup < .25 ? 0 : s.pickup > .75 ? 2 : 1; s.pickup = [.5, 1, 0][now]; emit('mix'); say('Pickup', ['Both', 'Bridge: bright', 'Neck: warm'][now]) }
    else if (e.k === 'bar') { if (e.down) bar = 0; if (e.turn) bar = clamp(bar + e.turn, -5, 2); if (e.up) bar = 0; live.string(k, 'bar', bar); if (!e.up) say('Whammy bar', bar ? `${bar > 0 ? '+' : ''}${bar.toFixed(1)} semitones` : 'Push down or pull up') }
    else if (e.k === 'peg') { const p = pegs(k); if (e.down) { raw = p[i]; live.pluck(k, i, 0, .55) } if (e.wheel) raw = p[i]; if (e.turn) { raw = clamp(raw + e.turn * 3, -3, 3); const n = Math.round(raw); p[i] = Math.abs(raw - n) < .05 ? n : raw; emit('mix') } if (e.reset) { p[i] = 0; emit('mix'); live.pluck(k, i, 0, .55) } say(`String ${p.length - i}`, pegText(k, i)) }
    sync(); if (e.up || e.reset) { if (e.k !== 'bar') commit('Sound'); if (e.k === 'bar' || matchMedia('(hover:none)').matches) setTimeout(() => { if (!busy) tip.hidden = true }, 700) }
  })
  on('axeover', q => { if (busy) return; if (!q) { tip.hidden = true; return } const k = q.m as K; if (q.k === 'knob') { const b = KNOBS[k][q.i]; say(b.name, `${b.text(b.get(k))}. ${b.about}`) } else if (q.k === 'switch') say('Pickup switch', 'Click to change'); else if (q.k === 'bar') say('Whammy bar', 'Drag down to dive, up to raise'); else say(`Tuning peg, string ${pegs(k).length - q.i}`, `${pegText(k, q.i)}. Drag to tune, double-click to reset`) })
  addEventListener('hashchange', () => { tip.hidden = true; busy = false }); for (const n of ['mix', 'edit', 'project', 'chosen']) on(n, sync); sync()
}
