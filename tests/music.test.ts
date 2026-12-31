import { describe, expect, it } from 'vitest'
import { CHORDS, detectChord, GUITAR, guitarShape, parseChord, SCALES, freq } from '../src/core/theory'
import { TONE } from '../src/audio/keys'
import { arrange, checkSongs, jam, parseMel, SONGS, STYLES } from '../src/studio/band'
import { GM, newProject, setProject, songEnd, commit, undo, redo, project } from '../src/studio/project'
import { midiIn, midiOut, wav } from '../src/studio/io'
import { toNotes } from '../src/studio/record'
import { PIECES } from '../src/audio/drums'
import { chart } from '../src/show/show'
import { LESSONS, PATHS } from '../src/learn/lessons'
import { cell, ELEMENTS } from '../src/learn/table'
import { pitchOf } from '../src/learn/learn'

describe('theory', () => {
  it('tunes A4 to 440 Hz', () => expect(freq(69)).toBeCloseTo(440))
  it('names what it builds, for every root', () => { for (let r = 0; r < 12; r++) for (const t of ['', 'm', '7', 'maj7', 'm7', 'dim', 'sus4']) { const c = CHORDS.find(c => c.id === t)!; expect(detectChord(c.tones.map(x => 48 + r + x)), `${r}${t}`).toBeTruthy() } })
  it('gives playable guitar shapes that hold only chord notes', () => { for (const root of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const t of CHORDS) { const c = parseChord(root + t.id), s = guitarShape(c), on = s.filter(f => f >= 0), press = s.filter(f => f > 0); expect(on.length, root + t.id).toBeGreaterThanOrEqual(2); if (press.length) expect(Math.max(...press) - Math.min(...press), root + t.id).toBeLessThanOrEqual(5); s.forEach((f, i) => { if (f >= 0) expect(c.type.tones.map(x => (x + c.root) % 12).concat(c.bass ?? c.root), `${root}${t.id} string ${i}`).toContain((GUITAR[i] + f) % 12) }) } })
  it('keeps every scale inside one octave, going up', () => SCALES.forEach(s => s.steps.forEach((x, i) => { expect(x).toBeLessThan(12); if (i) expect(x).toBeGreaterThan(s.steps[i - 1]) })))
})
describe('band', () => {
  it('has songs whose melody fits its chords, with at most a bar of rest at the end', () => checkSongs().forEach((s: any) => { expect(s.mel, s.id).toBeLessThanOrEqual(s.bars); expect(s.bars - s.mel, s.id).toBeLessThanOrEqual(4) }))
  it('has a big songbook with no doubles, real sounds and full bars', () => { expect(SONGS.length).toBeGreaterThanOrEqual(60); expect(new Set(SONGS.map(s => s.id)).size).toBe(SONGS.length); expect(new Set(SONGS.map(s => s.name)).size).toBe(SONGS.length); for (const s of SONGS) { expect(TONE[s.lead], `${s.id} ${s.lead}`).toBeTruthy(); expect(STYLES.some(x => x.id === s.style), s.id).toBe(true); expect(s.cat, s.id).toBeTruthy() } expect(checkSongs().filter(c => c.wrong.length).map(c => [c.id, ...c.wrong])).toEqual([]) })
  it('has melodies that sit on their chords', () => { for (const s of SONGS) { const bars = s.bars.split('|'), bpb = s.style === 'waltz' ? 3 : 4; let on = 0, all = 0; for (const n of parseMel(s.mel)) { const bar = bars[Math.floor(n.t / bpb + 1e-6)]?.split(' '); if (!bar) continue; const c = parseChord(bar[Math.min(bar.length - 1, Math.floor((n.t % bpb) / bpb * bar.length + 1e-6))]); all += n.d; if (c.type.tones.some(x => (c.root + x) % 12 === n.n % 12)) on += n.d } expect(on / all, `${s.id} melody on its chords`).toBeGreaterThan(.5) } })
  it('writes parts only with notes the instruments own', () => { for (const s of SONGS) { const p = arrange(s); expect(songEnd(p), s.id).toBeGreaterThan(30); for (const t of p.tracks) for (const c of t.clips) for (const n of c.notes ?? []) { expect(n.v).toBeGreaterThan(0); expect(n.v).toBeLessThanOrEqual(1); expect(n.d, `${s.id} ${t.name}`).toBeGreaterThan(0); if (t.kind === 'drums') expect(GM[n.n], `${s.id} drum ${n.n}`).toBeTruthy(); if (t.kind === 'guitar' || t.kind === 'bass') { expect(n.f, `${s.id} ${t.name}`).toBeGreaterThanOrEqual(0); expect(n.f).toBeLessThanOrEqual(22) } } } })
  it('can jam in every style', () => { for (const s of STYLES) { const p = jam(s); expect(p.tracks.filter(t => t.clips.length).length, s.id).toBeGreaterThanOrEqual(3) } })
})
describe('show', () => {
  it('makes a fair chart for every song, instrument and level', () => { for (const s of SONGS) { const p = arrange(s); for (const k of ['drums', 'keys', 'guitar', 'bass'] as const) { const t = k === 'keys' ? p.tracks.find(t => t.name === 'Melody')! : p.tracks.find(t => t.kind === k && t.clips.length)!; let last = 0; for (let d = 0; d < 4; d++) { const c = chart(t, k, d, p.bpm); expect(c.length, `${s.id} ${k} ${d}`).toBeGreaterThan(12); expect(c.length).toBeGreaterThanOrEqual(last * .8); last = c.length; c.forEach((n, i) => { n.lanes.forEach(l => expect(l === 9 || (l >= 0 && l < 5)).toBe(true)); if (d === 0) expect(n.lanes.length).toBe(1); if (i) expect(n.b).toBeGreaterThan(c[i - 1].b) }) } } } })
})
describe('files', () => {
  it('writes MIDI it can read back', async () => { setProject(arrange(SONGS[0])); const m = midiIn(await midiOut().arrayBuffer()), n = project.tracks.reduce((a, t) => a + t.clips.reduce((b, c) => b + (c.notes?.length ?? 0), 0), 0); expect(m.bpm).toBeCloseTo(SONGS[0].bpm, 0); expect(m.tracks.reduce((a, t) => a + t.notes.length, 0)).toBe(n); expect(m.tracks.some(t => t.drums)).toBe(true) })
  it('writes a correct WAV header', async () => { const b = { length: 100, numberOfChannels: 2, sampleRate: 44100, getChannelData: () => new Float32Array(100) } as any, d = new DataView(await wav(b, 16).arrayBuffer()); expect(d.byteLength).toBe(44 + 400); expect(d.getUint32(24, true)).toBe(44100); expect(d.getUint16(34, true)).toBe(16) })
})
describe('recording and editing', () => {
  it('turns key presses into notes with a length', () => { const r = toNotes([{ kind: 'keys', t: 1, at: 1, note: { t: 0, d: 0, n: 60, v: .7 } }, { kind: 'keys', t: 2.5, at: 2, off: 60 }] as any, 0, 4, 4); const n = [...r][0][1].notes[0]; expect(n.t).toBeCloseTo(1); expect(n.d).toBeCloseTo(1.5) })
  it('undoes and redoes', () => { setProject(newProject()); project.bpm = 77; commit('t'); undo(); expect(project.bpm).toBe(100); redo(); expect(project.bpm).toBe(77) })
})
describe('learning', () => {
  it('has complete lessons', () => { expect(new Set(LESSONS.map(l => l.id)).size).toBe(LESSONS.length); for (const l of LESSONS) { expect(PATHS.some(p => p.id === l.path)).toBe(true); for (const s of l.steps) { if (s.quiz) expect(s.quiz[1][s.quiz[2]], l.id).toBeTruthy(); if (s.beat) { const n = new Set(Object.values(s.beat).map(b => b.length)); expect(n.size, l.id).toBe(1); Object.keys(s.beat).forEach(k => expect(PIECES.some(p => p.id === k)).toBe(true)) } } } })
  it('fills all 118 places of the periodic table once', () => { expect(ELEMENTS.length).toBe(118); expect(new Set(ELEMENTS.map(e => e.col + '/' + e.row)).size).toBe(118); expect(cell(1)).toEqual([0, 0]); expect(cell(118)).toEqual([17, 6]); expect(new Set(ELEMENTS.map(e => e.name)).size).toBe(118); ELEMENTS.forEach(e => { expect(e.sym, e.name).toBeTruthy(); expect(e.about).toBeTruthy(); expect(e.fact).toBeTruthy() }) })
  it('hears the right pitch', () => { for (const f of [41.2, 110, 440, 987]) { const b = new Float32Array(4096).map((_, i) => .4 * Math.sin(i / 44100 * f * 6.28319) + .2 * Math.sin(i / 44100 * f * 12.56637)); expect(Math.abs(1200 * Math.log2(pitchOf(b, 44100) / f)), String(f)).toBeLessThan(6) } })
})
