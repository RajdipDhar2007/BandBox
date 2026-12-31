/** What a song is made of: tracks, clips, notes. Plain data, so it can be saved, undone and exported. */
import { emit, uid } from '../core/util'
import { drumDefaults, PIECES } from '../audio/drums'
import { keyDefaults, TONE } from '../audio/keys'
import { AXE, fretDefaults } from '../audio/fretted'
import { slot, type FxSlot } from '../audio/fx'
/** t and d in beats from the clip start. Drums use n = GM number and a = zone; strings add s (string) and f (fret), a = technique. */
export interface Note { t: number; d: number; n: number; v: number; a?: string; s?: number; f?: number; p?: number }
export interface Ctl { t: number; c: string; v: number; s?: number }
export interface Clip { id: string; name: string; start: number; len: number; notes?: Note[]; ctl?: Ctl[]; buf?: string; off?: number; gain?: number; fin?: number; fout?: number; dur?: number; loop?: number; mute?: boolean }
export type Kind = 'drums' | 'keys' | 'guitar' | 'bass' | 'audio'
export interface Track { id: string; kind: Kind; name: string; color: string; set: any; fx: FxSlot[]; vol: number; pan: number; mute: boolean; solo: boolean; rev: number; dly: number; clips: Clip[]; auto?: { t: number; v: number }[] }
export interface Project { v: 1; id: string; name: string; bpm: number; sig: [number, number]; swing: number; key: number; scale: string; loop: { on: boolean; a: number; b: number }; tracks: Track[]; room: string; master: { vol: number; fx: FxSlot[] }; updated: number }
export const COLORS: Record<Kind, string> = { drums: '#e8573f', bass: '#d9a21b', guitar: '#3f9e6d', keys: '#4b86d8', audio: '#b47bd1' }
export const KINDNAME: Record<Kind, string> = { drums: 'Drums', bass: 'Bass', guitar: 'Guitar', keys: 'Keys', audio: 'Voice / audio' }
export function newTrack(kind: Kind, over: Partial<Track> = {}): Track {
  const set = kind === 'drums' ? drumDefaults() : kind === 'keys' ? keyDefaults() : kind === 'audio' ? {} : fretDefaults(kind)
  const fx = kind === 'drums' ? [slot('comp', { amount: .25, attack: 25, gain: 1.5 }), slot('eq', { low: 1.5, lm: -2, high: 1.5 })] : kind === 'keys' ? TONE.grand.fx?.() ?? [] : kind === 'audio' ? [slot('eq', { hp: 75, high: 1.5 }), slot('comp', { amount: .4 })] : AXE[(set as any).axe].fx()
  return { id: uid(), kind, name: KINDNAME[kind], color: COLORS[kind], set, fx, vol: { drums: .82, bass: .8, guitar: .66, keys: .74, audio: .8 }[kind], pan: { guitar: .18, keys: -.16 }[kind as string] ?? 0, mute: false, solo: false, rev: { drums: .14, keys: .16, guitar: .1, bass: .02, audio: .16 }[kind], dly: 0, clips: [], ...over }
}
export const newProject = (name = 'New song'): Project => ({ v: 1, id: uid(), name, bpm: 100, sig: [4, 4], swing: 0, key: 0, scale: 'major', loop: { on: false, a: 0, b: 16 }, tracks: (['drums', 'bass', 'guitar', 'keys'] as Kind[]).map(k => newTrack(k)), room: 'club', master: { vol: .9, fx: [] }, updated: Date.now() })

export let project: Project = newProject()
let undoS: string[] = [], redoS: string[] = [], last = JSON.stringify(project)
export function setProject(p: Project, fresh = true) { project = p; if (fresh) { undoS = []; redoS = [] } last = JSON.stringify(p); emit('project', p) }
/** Call after every finished edit. */
export function commit(what = '') { project.updated = Date.now(); const s = JSON.stringify(project); if (s === last) return; undoS.push(last); if (undoS.length > 120) undoS.shift(); redoS = []; last = s; emit('edit', what) }
export function undo() { const s = undoS.pop(); if (!s) return false; redoS.push(last); last = s; project = JSON.parse(s); emit('project', project); return true }
export function redo() { const s = redoS.pop(); if (!s) return false; undoS.push(last); last = s; project = JSON.parse(s); emit('project', project); return true }
export const canUndo = () => undoS.length > 0, canRedo = () => redoS.length > 0
/** The track each instrument view plays. */
const chosen: Partial<Record<Kind, string>> = {}
export function trackOf(kind: Kind): Track { let t = project.tracks.find(t => t.id === chosen[kind] && t.kind === kind) ?? project.tracks.find(t => t.kind === kind); if (!t) { t = newTrack(kind); project.tracks.push(t); emit('project', project) } return t }
export const chooseTrack = (t: Track) => { chosen[t.kind] = t.id; emit('chosen', t) }
export const songEnd = (p = project) => Math.max(0, ...p.tracks.flatMap(t => t.clips.map(c => c.start + clipLen(c, p))))
export const clipLen = (c: Clip, p = project) => c.buf ? (c.dur ?? 0) * p.bpm / 60 : c.len
export const GM = Object.fromEntries(PIECES.map(p => [p.gm, p.id])) as Record<number, string>
