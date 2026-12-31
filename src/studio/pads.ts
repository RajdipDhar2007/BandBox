/** Instruments you can tap inside the studio. Every finger is tracked by itself. */
import { clamp, h, mod, on, settings } from '../core/util'
import { live } from '../audio/engine'
import { parseChord } from '../core/theory'
import { chordRow, hold, letGo, runNote, strum, tech } from '../ui/input'
import { GM, type Kind } from './project'
import type { Zone } from '../audio/drums'
interface Pad { on(v: number): void; off?(): void }
const DR: [string, string, Zone, string, string][] = [['Crash', 'crash1', 'edge', 'E', 'c'], ['Splash', 'splash', 'edge', 'R', 'c'], ['Open hi-hat', 'hat', 'open' as Zone, 'A + S', 'c'], ['Hi-hat', 'hat', 'tip', 'D', 'c'], ['Ride', 'ride', 'bow', 'U', 'c'], ['Ride bell', 'ride', 'bell', 'I', 'c'], ['China', 'china', 'edge', 'Y', 'c'], ['High tom', 'tom1', 'center', 'J', 't'], ['Mid tom', 'tom2', 'center', 'K', 't'], ['Floor tom', 'floor1', 'center', ';', 't'], ['Rim click', 'snare', 'sidestick', 'H', 's'], ['Snare', 'snare', 'center', 'F', 's'], ['Rimshot', 'snare', 'rimshot', 'G', 's'], ['Clap', 'clap', '', 'V', 's'], ['Kick', 'kick', 'center', 'Space', 'k']]
const LOW = 'ZSXDCVGBHNJM', UP = 'Q2W3ER5T6Y7U'
export function pads(kind: Kind): { el: HTMLElement; off(): void } {
  const P = new Map<string, Pad>(), box = h('div.pads2.' + kind, { role: 'group', 'aria-label': 'Play here' }), add = (id: string, cls: string, name: string, key: string, p: Pad, style: Record<string, string> = {}) => { P.set(id, p); return h('button.pad' + cls, { type: 'button', 'data-p': id, style, onkeydown: (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); p.on(settings.vel); setTimeout(() => p.off?.(), 250) } } }, h('b', null, name), key && h('kbd', null, key)) }
  let oct = 48
  const fill = () => {
    P.clear(); box.replaceChildren()
    if (kind === 'drums') box.append(...DR.map(([n, id, z, k, c], i) => add(String(i), '.' + c, n, k, (z as string) === 'open' ? { on: v => { live.hat(.85); live.drum('hat', 'edge', v, .8) }, off: () => live.hat(0) } : { on: v => live.drum(id, z, v, z === 'edge' ? .8 : .1) })))
    else if (kind === 'keys') {
      const N = innerWidth < 620 ? 15 : 25, whites = Array.from({ length: N }, (_, i) => oct + i).filter(n => ![1, 3, 6, 8, 10].includes(mod(n, 12))), w = 100 / whites.length; let x = 0
      const keys = h('div.piano'); for (let i = 0; i < N; i++) { const n = oct + i, b = [1, 3, 6, 8, 10].includes(mod(n, 12)), kb = n >= 48 && n < 60 ? LOW[n - 48] : n >= 60 && n < 72 ? UP[n - 60] : ''; keys.append(add('k' + n, b ? '.bk' : '.wk', b ? '' : mod(n, 12) === 0 ? 'C' + (Math.floor(n / 12) - 1) : '', kb, { on: v => live.keyOn(n, v), off: () => live.keyOff(n) }, { left: (b ? x - w * .31 : x) + '%', width: (b ? w * .62 : w) + '%' })); if (!b) x += w }
      const mv = (d: number, t: string) => h('button.oct', { type: 'button', onclick: () => { oct = clamp(oct + d, 24, 84); fill() } }, t); let s = false; const sus = h('button.oct', { type: 'button', 'aria-pressed': 'false', onclick: () => { s = !s; live.key('sus', s ? 1 : 0); sus.setAttribute('aria-pressed', String(s)) } }, 'Sustain'); box.append(h('div.octs', null, mv(-12, 'Lower'), mv(12, 'Higher'), sus), keys)
    } else {
      const g = kind as 'guitar'; box.append(h('div.prow', null, ...chordRow().map((c, i) => add('c' + i, '.ch', parseChord(c).name, String(i + 1), { on: v => hold(i, true, v) })), add('mute', '.ch.q', 'Stop', '0', { on: () => { letGo(); live.string(g, 'cut', 1) } })), h('div.prow', null, ...Array.from({ length: 10 }, (_, i) => add('n' + i, '.nt', ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][mod((kind === 'guitar' ? [40, 45, 50, 55, 59, 64] : [28, 33, 38, 43])[runNote(i, g)[0]] + runNote(i, g)[1], 12)], 'ASDFGHJKL;'[i], { on: v => { const [s, f] = runNote(i, g); live.pluck(g, s, f, v, tech(g)) }, off: () => { if (g !== 'guitar') live.release(g, runNote(i, g)[0]) } }))), kind === 'guitar' ? h('div.prow', null, add('dn', '.st', 'Strum down', '↓', { on: v => strum(true, v) }), add('up', '.st', 'Strum up', '↑', { on: v => strum(false, v) })) : '')
    }
  }
  fill(); const F = new Map<number, string>(), at = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-p]') ?? null, light = (id: string, y: boolean) => box.querySelector(`[data-p="${id}"]`)?.classList.toggle('on', y)
  const start = (e: PointerEvent, el: HTMLElement) => { const id = el.dataset.p!, r = el.getBoundingClientRect(), v = e.pointerType === 'pen' && e.pressure ? .2 + e.pressure * .8 : .55 + .42 * clamp((e.clientY - r.top) / r.height); F.set(e.pointerId, id); light(id, true); P.get(id)?.on(v) }, end = (p: number) => { const id = F.get(p); if (id === undefined) return; F.delete(p); if (![...F.values()].includes(id)) { light(id, false); P.get(id)?.off?.() } }
  box.addEventListener('pointerdown', e => { const el = at(e); if (!el || !box.contains(el)) return; e.preventDefault(); box.setPointerCapture(e.pointerId); start(e, el) }); box.addEventListener('pointermove', e => { const was = F.get(e.pointerId); if (was === undefined) return; const el = at(e); if (el && box.contains(el) && el.dataset.p !== was) { end(e.pointerId); start(e, el) } }); for (const n of ['pointerup', 'pointercancel'] as const) box.addEventListener(n, e => end(e.pointerId)); box.addEventListener('contextmenu', e => e.preventDefault())
  const flash = (id: string) => { light(id, true); setTimeout(() => { if (![...F.values()].includes(id)) light(id, false) }, 130) }, o = on('played', p => { if (p.kind !== kind || !p.note) return; if (kind === 'keys') flash('k' + p.note.n); else if (kind === 'drums') { const i = DR.findIndex(d => d[1] === GM[p.note.n] && d[2] === (p.note.a ?? '')); if (i >= 0) flash(String(i)) } }), o2 = on('chords', fill)
  return { el: box, off: () => { o(); o2(); for (const p of [...F.keys()]) end(p) } }
}
