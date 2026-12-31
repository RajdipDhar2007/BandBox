/** Shows which computer key plays which drum: labels on the kit itself, and a full map of the keyboard. */
import { h, on, save, settings } from '../core/util'
import { PIECE, type Zone } from '../audio/drums'
import { DRUMKEYS } from './input'
import { sheet, toggle } from './kit'
import { live } from '../audio/engine'
import { PADS } from '../stage/drums3d'
import type { Stage } from '../stage/scene'
import { THREE } from '../stage/mat'
const ZONE: Partial<Record<Zone, string>> = { rimshot: 'rimshot', sidestick: 'rim click', bell: 'bell', buzz: 'buzz', edge: 'edge', tip: 'top', bow: 'bow' }
const NARROW: Record<string, string> = { tom1: 'Tom 1', tom2: 'Tom 2', tom3: 'Tom 3', crash2: 'Sizzle' }
const SHORT: Record<string, string> = { kick: 'Kick', snare: 'Snare', hat: 'Hi-hat', crash2: 'Sizzle crash', floor1: 'Floor tom', floor2: 'Low floor tom' }
/** Every key of a piece, the plain hit first. */
const keysOf = (id: string) => Object.values(DRUMKEYS).filter(d => d[0] === id).map(([, z, k]) => ({ z, k }))
/** Labels that follow the drums as the camera moves. */
export function drumCaps(S: Stage) {
  const typed = matchMedia('(any-pointer:fine)').matches, layer = h('div.caps', { 'aria-hidden': 'true' }), ids = [...S.drums.items.keys()], v = new THREE.Vector3(), els = new Map<string, HTMLElement>()
  for (const id of ids) {
    const ks = keysOf(id), main = ks[0], extra = ks.slice(1).filter(k => k.z !== main?.z), e = h('div.cap', { 'data-id': id }, h('div', null, typed && main && h('kbd', null, main.k), h('span', null, (innerWidth < 620 ? NARROW[id] : '') || (SHORT[id] ?? PIECE[id].name))), typed && extra.length > 0 && h('small', null, ...extra.map(x => h('i', null, h('kbd', null, x.k), ZONE[x.z] ?? x.z)), id === 'hat' && h('i', null, h('kbd', null, 'A'), 'open')))
    els.set(id, e); layer.append(e)
  }
  S.drums.showPadKeys(typed && settings.drumKeys ? Object.fromEntries(Object.values(DRUMKEYS).filter(d => PADS.includes(d[0])).map(d => [d[0], d[2]])) : {})
  const place = () => { layer.hidden = !settings.drumKeys || S.mode !== 'drums'; if (layer.hidden) return; for (const [id, e] of els) { const p = S.screen(S.drums.labelOf(id, v)); p.y = Math.min(p.y, innerHeight - S.pads.bottom - 18); e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-50%)`; e.style.visibility = v.project(S.cam).z < 1 ? '' : 'hidden' } }
  const flash = on('vis', (q: any) => { const e = q.inst === 'drums' && !q.prep && els.get(q.id); if (e) { e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit') } })
  S.onFrame.push(place); return { layer, off: () => { flash(); layer.remove(); S.onFrame.splice(S.onFrame.indexOf(place), 1) } }
}
const ROWS = [['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'], ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'], ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'], ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM'], ['Space']]
const OTHER: Record<string, string> = { KeyQ: 'Hi-hat pedal', KeyA: 'Hold: open hi-hat', KeyX: 'Choke cymbals' }
const face = (c: string) => c.replace(/^(Key|Digit)/, '').replace('Semicolon', ';').replace('Quote', "'")
/** The whole computer keyboard, each key named after what it plays. Click a key to hear it. */
export function keyMap() {
  const kind = (id: string) => id === 'kick' ? 'kick' : id === 'snare' ? 'snare' : PIECE[id].kind
  sheet('Which key plays what', [h('p', null, 'Click any key to hear it, or just type.'), h('div.board-keys', null, ...ROWS.map((r, i) => h('div', { style: { '--i': String(i) } }, ...r.map(c => { const d = DRUMKEYS[c], t = d ? (SHORT[d[0]] ?? PIECE[d[0]].name) + (d[1] && ZONE[d[1]] && !['crash1', 'crash2', 'splash', 'china', 'stack'].includes(d[0]) ? ' ' + ZONE[d[1]] : '') : OTHER[c]; return h('button', { type: 'button', disabled: !t, 'data-c': c, 'data-k': d ? kind(d[0]) : 'other', onclick: () => { if (d) live.drum(d[0], d[1], .8, .1); else if (c === 'KeyQ') live.drum('hat', 'pedal', .8); else if (c === 'KeyX') live.choke() } }, h('b', null, face(c)), h('span', null, t ?? '')) })))), h('p.note', null, 'Hold Shift to hit harder. Several keys can be down at once.'), toggle('Show the labels on the drums', settings.drumKeys, v => { settings.drumKeys = v; save(); on2?.() })], { wide: true })
}
let on2: (() => void) | null = null
export const whenLabels = (f: (() => void) | null) => { on2 = f }
