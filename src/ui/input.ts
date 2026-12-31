/** Computer keyboard and MIDI. Every key is tracked by itself, so chords, drags and rolls all overlap freely. */
import { clamp, emit, mod, on, save, settings, toast } from '../core/util'
import { chordType, guitarShape, parseChord, SCALES, type Chord } from '../core/theory'
import { clock, live, start, stop } from '../audio/engine'
import type { Tech } from '../audio/fretted'
import type { Zone } from '../audio/drums'
import { GM, project, trackOf, undo, redo } from '../studio/project'
import { TUNINGS } from '../audio/fretted'
import { hands, type Mode } from '../stage/scene'
import { BASS, GUITAR } from '../core/theory'
import { closeSheet, sheetOpen } from './kit'
export type Place = Mode | 'studio' | 'learn'
export const at = { place: 'stage' as Place, oct: 0, tech: { guitar: null as Tech | null, bass: null as Tech | null }, palm: false, lane: null as null | ((i: number, down: boolean, v: number) => void), block: false, instrument: null as null | 'drums' | 'keys' | 'guitar' | 'bass' }
export const DRUMKEYS: Record<string, [string, Zone, string]> = { Space: ['kick', 'center', 'Space'], KeyB: ['kick', 'center', 'B'], KeyF: ['snare', 'center', 'F'], KeyG: ['snare', 'rimshot', 'G'], KeyH: ['snare', 'sidestick', 'H'], KeyZ: ['snare', 'buzz', 'Z'], KeyD: ['hat', 'tip', 'D'], KeyS: ['hat', 'edge', 'S'], KeyJ: ['tom1', 'center', 'J'], KeyK: ['tom2', 'center', 'K'], KeyL: ['tom3', 'center', 'L'], Semicolon: ['floor1', 'center', ';'], Quote: ['floor2', 'center', "'"], KeyE: ['crash1', 'edge', 'E'], KeyR: ['splash', 'edge', 'R'], KeyT: ['crash2', 'edge', 'T'], KeyY: ['china', 'edge', 'Y'], KeyU: ['ride', 'bow', 'U'], KeyI: ['ride', 'bell', 'I'], KeyO: ['ride2', 'bow', 'O'], KeyW: ['stack', 'edge', 'W'], KeyC: ['cowbell', '', 'C'], KeyV: ['clap', '', 'V'], KeyN: ['tambourine', '', 'N'], KeyM: ['shaker', '', 'M'], Digit1: ['bongohi', '', '1'], Digit2: ['bongolo', '', '2'], Digit3: ['conga', '', '3'], Digit4: ['tumba', '', '4'], Digit5: ['timbalehi', '', '5'], Digit6: ['timbalelo', '', '6'], Digit7: ['blockhi', '', '7'], Digit8: ['claves', '', '8'], Digit9: ['triangle', '', '9'], Digit0: ['cajon', '', '0'] }
const LOWER = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM', 'Comma', 'KeyL', 'Period', 'Semicolon', 'Slash'], UPPER = ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU', 'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP', 'BracketLeft', 'Equal', 'BracketRight']
export const keyNote = (c: string) => { let i = UPPER.indexOf(c); if (i >= 0) return 60 + i + at.oct * 12; i = LOWER.indexOf(c); return i >= 0 ? 48 + i + at.oct * 12 : null }
const RUN = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'], RUN2 = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'], PICK = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN']

/** The eight chord buttons for the song's key. The player can change each one. */
export const ckey = () => project.key + project.scale
export function chordRow(): string[] { const own = settings.chords[ckey()]; if (own) return own; const minor = /min|dorian|phryg|blues/.test(project.scale), r = project.key, nm = (d: number, t: string) => ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][mod(r + d, 12)] + t; return minor ? [nm(0, 'm'), nm(3, ''), nm(5, 'm'), nm(7, 'm'), nm(8, ''), nm(10, ''), nm(7, '7'), nm(0, '5')] : [nm(0, ''), nm(2, 'm'), nm(4, 'm'), nm(5, ''), nm(7, ''), nm(9, 'm'), nm(7, '7'), nm(0, '5')] }
export const setChord = (i: number, c: string) => { const r = [...chordRow()]; r[i] = c; settings.chords[ckey()] = r; save(); emit('chords') }
export const bassShape = (c: Chord) => { const e = mod((c.bass ?? c.root) - 4, 12), a = mod((c.bass ?? c.root) - 9, 12); return a < e ? [a > 2 ? a - 2 : -1, a, a + 2, a + 2] : [e, e + 2, e + 2, e + (c.type.tones.includes(3) ? 0 : 1)] }
let current = -1
export function hold(i: number, strum = false, v = settings.vel) { const p = (at.instrument ?? at.place) === 'bass' ? 'bass' : 'guitar'; current = i; const c = parseChord(chordRow()[i]), s = p === 'bass' ? bassShape(c) : guitarShape(c); hands[p].shape = s; emit('shape', { kind: p, shape: s, i, name: c.name }); if (strum) p === 'bass' ? live.pluck('bass', s[0] >= 0 && (s[1] < 0 || s[0] <= s[1]) ? 0 : 1, s[0] >= 0 && (s[1] < 0 || s[0] <= s[1]) ? s[0] : s[1], v, tech('bass')) : live.strum('guitar', s, v, true, tech('guitar')) }
export function letGo() { current = -1; for (const p of ['guitar', 'bass'] as const) { hands[p].shape = null; emit('shape', { kind: p, shape: null, i: -1 }) } }
export const chordNow = () => current
export const tech = (p: 'guitar' | 'bass'): Tech | undefined => at.palm ? 'mute' : at.tech[p] ?? undefined
export const strum = (down: boolean, v = settings.vel) => { const p = (at.instrument ?? at.place) === 'bass' ? 'bass' : 'guitar'; live.strum(p, hands[p].shape ?? (p === 'bass' ? [0, -1, -1, -1] : [0, 0, 0, 0, 0, 0]), v, down, tech(p)) }
/** Notes of the song's scale along the neck, so every letter key fits the music. */
export function runNote(i: number, p: 'guitar' | 'bass'): [number, number] { const st = (SCALES.find(s => s.id === (project.scale === 'major' ? 'pentmaj' : project.scale === 'minor' ? 'pentmin' : project.scale)) ?? SCALES[3]).steps, set = trackOf(p).set, tun = (p === 'guitar' ? GUITAR : BASS).map((n, k) => n + (TUNINGS[set.tuning]?.off[k] ?? 0)), base = p === 'guitar' ? 52 : 28, root = base + mod(project.key - base, 12) + at.oct * 12, n = root + st[mod(i, st.length)] + 12 * Math.floor(i / st.length), box = root - tun[0]; let best: [number, number] = [0, 0], q = 99; tun.forEach((o, s) => { const f = n - o; if (f >= 0 && f <= 22) { const c = Math.abs(f - box - 1.5); if (c < q) { q = c; best = [s, f] } } }); return best }
const down = new Map<string, () => void>()
const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return !!t?.closest?.('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]') }
const vel = (e: KeyboardEvent) => clamp((e.shiftKey ? 1 : settings.vel) * (.94 + Math.random() * .12), .05, 1)

function press(e: KeyboardEvent): (() => void) | boolean {
  const c = e.code, m = at.instrument ?? at.place, v = vel(e)
  if (at.lane) { const i = ['KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'].indexOf(c); const k = i >= 0 ? i : ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(c); if (c === 'Space') { at.lane(9, true, v); return () => at.lane?.(9, false, 0) } if (k >= 0) { at.lane(k, true, v); return () => at.lane?.(k, false, 0) } return false }
  if (m === 'drums') { if (c === 'KeyA') { live.hat(.85); emit('hatui', .85); return () => { live.hat(0); emit('hatui', 0) } } if (c === 'KeyX') { live.choke(); return true } if (c === 'KeyQ') { live.drum('hat', 'pedal', v); return true } const d = DRUMKEYS[c]; if (d) { live.drum(d[0], d[1], v, d[1] === 'edge' ? .8 : .1); return true } }
  else if (m === 'keys') { const n = keyNote(c); if (n !== null && n >= 21 && n <= 108) { live.keyOn(n, v); return () => live.keyOff(n) } if (c === 'Space') { live.key('sus', 1); return () => live.key('sus', 0) } if (c === 'ArrowUp' || c === 'ArrowDown') { live.key('bend', c === 'ArrowUp' ? 2 : -2); return () => live.key('bend', 0) } if (c === 'KeyA' || c === 'Quote') { live.key('mod', .8); return () => live.key('mod', 0) } if (c === 'ArrowLeft' || c === 'ArrowRight') { at.oct = clamp(at.oct + (c === 'ArrowRight' ? 1 : -1), -2, 3); emit('octave', at.oct); return true } }
  else if (m === 'guitar' || m === 'bass') {
    const g = m, dg = c.match(/^Digit([1-8])$/); if (dg) { const i = +dg[1] - 1; hold(i, true, v); return true } if (c === 'Digit0' || c === 'Backquote') { letGo(); live.string(g, 'cut', 1); return true } if (c === 'ArrowDown' || c === 'Space') { strum(true, v); return true } if (c === 'ArrowUp') { strum(false, v * .85); return true }
    if (c === 'KeyM') { at.palm = true; return () => { at.palm = false } } if (c === 'Comma') { live.string(g, 'bar', -2); return () => live.string(g, 'bar', 0) } if (c === 'Period' || c === 'Slash') { live.string(g, 'vib', .8); return () => live.string(g, 'vib', 0) } if (c === 'ArrowLeft' || c === 'ArrowRight') { at.oct = clamp(at.oct + (c === 'ArrowRight' ? 1 : -1), 0, 1); return true }
    let i = PICK.indexOf(c); if (i >= 0 && i < (g === 'bass' ? 4 : 6)) { const s = hands[g].shape, f = s ? s[i] : 0; if (f >= 0) { live.pluck(g, i, f, v, tech(g)); return () => { if (!hands[g].ring) live.release(g, i) } } return true }
    i = RUN.indexOf(c); let up = 0; if (i < 0) { i = RUN2.indexOf(c); up = 5 } if (i >= 0) { const [s, f] = runNote(i + up, g); live.pluck(g, s, f, v, tech(g)); if (e.altKey) { live.string(g, 'sbend', 2, s) } return () => { if (g === 'bass') live.release(g, s) } }
  }
  return false
}
let tabbed = false
export function bindKeys() {
  addEventListener('keydown', e => { if (e.key === 'Tab') tabbed = true }, true); addEventListener('pointerdown', () => { tabbed = false }, true)
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (closeSheet()) return; emit('escape'); return } if (typing(e)) return
    if (e.ctrlKey || e.metaKey) { const k = e.key.toLowerCase(); if (k === 'z' && at.place !== 'show') { e.preventDefault(); (e.shiftKey ? redo : undo)() || toast(e.shiftKey ? 'Nothing to redo' : 'Nothing to undo') } else if (k === 'y') { e.preventDefault(); redo() } else emit('shortcut', e); return }
    if (sheetOpen() && !at.instrument) return; if (e.repeat) { if (down.has(e.code) || at.place !== 'studio') { if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault() } else emit('studiokey', e); return }
    const onButton = (e.target as HTMLElement)?.closest?.<HTMLElement>('button,[role=slider],input,a'), press2 = e.code === 'Space' || e.code === 'Enter'
    // A button clicked with the mouse keeps the focus; Space must still be the kick drum. Only people who move with Tab press buttons with Space.
    if (onButton && press2 && !tabbed && !sheetOpen()) onButton.blur()
    else if (onButton && (press2 || (e.code.startsWith('Arrow') && (e.target as HTMLElement).matches('[role=slider],input')))) return
    if (e.code === 'Enter') { e.preventDefault(); if (at.place === 'show' && at.lane) return; clock.playing ? stop() : start(); return }
    if (at.block) return; const r = press(e); if (r) { e.preventDefault(); if (typeof r === 'function') { down.get(e.code)?.(); down.set(e.code, r) } return }
    if (at.place === 'studio') emit('studiokey', e)
  })
  addEventListener('keyup', e => { const f = down.get(e.code); if (f) { down.delete(e.code); f() } }); const all = () => { down.forEach(f => f()); down.clear() }; addEventListener('blur', all); document.addEventListener('visibilitychange', () => { if (document.hidden) all() })
}
// ------------------------------------------------ MIDI
export const midi = { on: false, names: [] as string[], last: '' }
export async function startMidi(quiet = false) {
  if (!navigator.requestMIDIAccess) { if (!quiet) toast('This browser has no MIDI support. Try Chrome or Edge.', 'bad'); return }
  try { const a = await navigator.requestMIDIAccess(); const wire = () => { midi.names = [...a.inputs.values()].filter(i => i.state === 'connected').map(i => i.name ?? 'MIDI device'); a.inputs.forEach(i => { i.onmidimessage = msg }); emit('midi') }; a.onstatechange = wire; midi.on = true; wire(); if (!quiet) toast(midi.names.length ? `Connected: ${midi.names.join(', ')}` : 'MIDI is on. Plug in a keyboard or drum pads.') } catch { if (!quiet) toast('MIDI permission was not given.', 'bad') }
}
const sHeld = new Map<number, number>()
export function msg(e: { data: Uint8Array | null }) {
  const d = e.data; if (!d || d.length < 2) return; const t = d[0] & 0xf0, ch = d[0] & 15, n = d[1], v = (d[2] ?? 0) / 127, p = at.instrument ?? at.place, m = ch === 9 || p === 'drums' ? 'drums' : p === 'guitar' || p === 'bass' ? p : 'keys'; midi.last = `${t.toString(16)} ${n} ${d[2]}`; emit('midiin')
  if (t === 0x90 && v > 0) { if (at.lane) { at.lane(n % 5, true, v); return } if (m === 'drums') { const alt: Record<number, [string, Zone]> = { 35: ['kick', 'center'], 37: ['snare', 'sidestick'], 40: ['snare', 'rimshot'], 44: ['hat', 'pedal'], 53: ['ride', 'bell'], 45: ['tom3', 'center'], 26: ['hat', 'edge'], 22: ['hat', 'edge'] }; if (n === 46) { live.hat(.85); live.drum('hat', 'edge', v) } else if (n === 42) { live.hat(0); live.drum('hat', 'tip', v) } else if (alt[n]) live.drum(alt[n][0], alt[n][1], v); else if (GM[n]) live.drum(GM[n], n >= 49 && n <= 57 ? 'edge' : 'center', v) } else if (m === 'keys') live.keyOn(n, v); else { const tun = m === 'guitar' ? GUITAR : BASS, busy = new Set(sHeld.values()); let b = -1, q = 99; tun.forEach((o, s) => { const f = n - o; if (f >= 0 && f < 20 && !busy.has(s) && f < q) { q = f; b = s } }); if (b >= 0) { sHeld.set(n, b); live.pluck(m, b, n - tun[b], v, tech(m)) } } }
  else if (t === 0x80 || t === 0x90) { if (at.lane) { at.lane(n % 5, false, 0); return } if (m === 'keys') live.keyOff(n); else if (m !== 'drums') { const s = sHeld.get(n); if (s !== undefined) { sHeld.delete(n); live.release(m, s) } } }
  else if (t === 0xb0) { if (m === 'drums') { if (n === 4) { live.hat(1 - v); emit('hatui', 1 - v) } } else if (m === 'keys') { const k = ({ 64: 'sus', 66: 'sos', 67: 'soft', 1: 'mod' } as const)[n as 64]; if (k) live.key(k, v) } else if (n === 1) live.string(m, 'vib', v) }
  else if (t === 0xe0) { const b = (((d[2] << 7) | n) / 8192 - 1) * 2; m === 'keys' ? live.key('bend', b) : m !== 'drums' && live.string(m, 'bar', b) }
  else if ((t === 0xa0 || t === 0xd0) && m === 'drums') { if (t === 0xa0 && v > .5 && GM[n]) live.choke(GM[n]) }
}
on('project', () => letGo()); void chordType
