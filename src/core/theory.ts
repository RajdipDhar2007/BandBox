/** Notes, chords and scales. Middle C is MIDI 60 and is called C4. */
import { mod } from './util'
export const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
const FLAT_KEYS = new Set([5, 10, 3, 8, 1])
export const name = (n: number, flat = false) => (flat ? FLATS : NOTES)[mod(n, 12)]
export const full = (n: number, flat = false) => name(n, flat) + (Math.floor(n / 12) - 1)
export const freq = (n: number) => 440 * 2 ** ((n - 69) / 12)
export const useFlats = (root: number) => FLAT_KEYS.has(mod(root, 12))
export const pc = (s: string) => { const m = s.match(/^([A-Ga-g])([#♯b♭]?)/); if (!m) return 0; return mod([9, 11, 0, 2, 4, 5, 7][m[1].toUpperCase().charCodeAt(0) - 65] + (/[#♯]/.test(m[2]) ? 1 : m[2] ? -1 : 0), 12) }

export interface ChordType { id: string; name: string; tones: number[]; mood: string }
export const CHORDS: ChordType[] = [
  { id: '', name: 'major', tones: [0, 4, 7], mood: 'bright and settled' }, { id: 'm', name: 'minor', tones: [0, 3, 7], mood: 'darker and inward' },
  { id: '7', name: 'dominant 7th', tones: [0, 4, 7, 10], mood: 'bluesy, wants to move on' }, { id: 'maj7', name: 'major 7th', tones: [0, 4, 7, 11], mood: 'warm and dreamy' },
  { id: 'm7', name: 'minor 7th', tones: [0, 3, 7, 10], mood: 'smooth and soulful' }, { id: 'sus2', name: 'suspended 2nd', tones: [0, 2, 7], mood: 'open and airy' },
  { id: 'sus4', name: 'suspended 4th', tones: [0, 5, 7], mood: 'held breath, waits to resolve' }, { id: 'dim', name: 'diminished', tones: [0, 3, 6], mood: 'tense and unstable' },
  { id: 'aug', name: 'augmented', tones: [0, 4, 8], mood: 'strange and floating' }, { id: '5', name: 'power chord', tones: [0, 7], mood: 'heavy and neutral' },
  { id: '6', name: 'major 6th', tones: [0, 4, 7, 9], mood: 'sweet and vintage' }, { id: 'm6', name: 'minor 6th', tones: [0, 3, 7, 9], mood: 'noir' },
  { id: '9', name: 'dominant 9th', tones: [0, 4, 7, 10, 14], mood: 'funky' }, { id: 'add9', name: 'added 9th', tones: [0, 4, 7, 14], mood: 'sparkling' },
  { id: 'm9', name: 'minor 9th', tones: [0, 3, 7, 10, 14], mood: 'late night' }, { id: 'maj9', name: 'major 9th', tones: [0, 4, 7, 11, 14], mood: 'lush' },
  { id: 'm7b5', name: 'half-diminished', tones: [0, 3, 6, 10], mood: 'uneasy' }, { id: 'dim7', name: 'diminished 7th', tones: [0, 3, 6, 9], mood: 'silent-film danger' }, { id: '7#9', name: 'dominant 7♯9', tones: [0, 4, 7, 10, 15], mood: 'gritty psychedelic rock' },
]
export const chordType = (id: string) => CHORDS.find(c => c.id === id) ?? CHORDS[0]
export interface Chord { root: number; type: ChordType; name: string; bass?: number }
export function parseChord(s: string): Chord {
  const m = s.trim().match(/^([A-G][#♯b♭]?)([^/]*)(?:\/([A-G][#♯b♭]?))?$/); if (!m) return { root: 0, type: CHORDS[0], name: 'C' }
  return { root: pc(m[1]), type: chordType(m[2]), name: s.trim().replace('#', '♯').replace(/^([A-G])b/, '$1♭'), bass: m[3] ? pc(m[3]) : undefined }
}
export function detectChord(notes: number[]): string {
  const s = [...new Set(notes.map(n => mod(n, 12)))]; if (s.length < 2) return notes.length ? name(notes[0]) : ''
  const low = mod(Math.min(...notes), 12); let best = '', score = -99
  for (const r of s) for (const c of CHORDS) {
    const t = c.tones.map(x => mod(r + x, 12)); if (t.length !== s.length || !t.every(x => s.includes(x))) continue
    const q = (r === low ? 3 : 0) - c.tones.length * .1 - CHORDS.indexOf(c) * .01; if (q > score) { score = q; best = name(r) + c.id + (r === low ? '' : '/' + name(low)) }
  }
  return best
}
export interface Scale { id: string; name: string; steps: number[]; mood: string }
export const SCALES: Scale[] = [
  { id: 'major', name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11], mood: 'happy, the do-re-mi scale' }, { id: 'minor', name: 'Natural minor', steps: [0, 2, 3, 5, 7, 8, 10], mood: 'sad or serious' },
  { id: 'pentmaj', name: 'Major pentatonic', steps: [0, 2, 4, 7, 9], mood: 'country and folk, hard to play a wrong note' }, { id: 'pentmin', name: 'Minor pentatonic', steps: [0, 3, 5, 7, 10], mood: 'the rock and blues solo scale' },
  { id: 'blues', name: 'Blues', steps: [0, 3, 5, 6, 7, 10], mood: 'minor pentatonic plus the blue note' }, { id: 'harmmin', name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11], mood: 'dramatic, neoclassical metal' },
  { id: 'dorian', name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10], mood: 'minor with a cool lift' }, { id: 'phrygian', name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10], mood: 'Spanish, dark' },
  { id: 'lydian', name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11], mood: 'floating, film-score wonder' }, { id: 'mixolydian', name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10], mood: 'classic rock swagger' },
  { id: 'locrian', name: 'Locrian', steps: [0, 1, 3, 5, 6, 8, 10], mood: 'unstable' }, { id: 'melmin', name: 'Melodic minor', steps: [0, 2, 3, 5, 7, 9, 11], mood: 'jazzy minor' },
  { id: 'whole', name: 'Whole tone', steps: [0, 2, 4, 6, 8, 10], mood: 'dream sequence' }, { id: 'chroma', name: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], mood: 'every note there is' },
]
export const INTERVALS = ['Unison', 'Minor 2nd', 'Major 2nd', 'Minor 3rd', 'Major 3rd', 'Perfect 4th', 'Tritone', 'Perfect 5th', 'Minor 6th', 'Major 6th', 'Minor 7th', 'Major 7th', 'Octave']
export const GUITAR = [40, 45, 50, 55, 59, 64], BASS = [28, 33, 38, 43]
/** Fret per string, low to high; -1 means do not play the string. */
const OPEN: Record<string, number[]> = {
  C: [-1, 3, 2, 0, 1, 0], D: [-1, -1, 0, 2, 3, 2], E: [0, 2, 2, 1, 0, 0], F: [1, 3, 3, 2, 1, 1], G: [3, 2, 0, 0, 0, 3], A: [-1, 0, 2, 2, 2, 0], B: [-1, 2, 4, 4, 4, 2],
  Am: [-1, 0, 2, 2, 1, 0], Dm: [-1, -1, 0, 2, 3, 1], Em: [0, 2, 2, 0, 0, 0], Bm: [-1, 2, 4, 4, 3, 2], 'F♯m': [2, 4, 4, 2, 2, 2], 'C♯m': [-1, 4, 6, 6, 5, 4], 'G♯m': [4, 6, 6, 4, 4, 4],
  C7: [-1, 3, 2, 3, 1, 0], D7: [-1, -1, 0, 2, 1, 2], E7: [0, 2, 0, 1, 0, 0], G7: [3, 2, 0, 0, 0, 1], A7: [-1, 0, 2, 0, 2, 0], B7: [-1, 2, 1, 2, 0, 2],
  Cmaj7: [-1, 3, 2, 0, 0, 0], Dmaj7: [-1, -1, 0, 2, 2, 2], Emaj7: [0, 2, 1, 1, 0, 0], Fmaj7: [-1, -1, 3, 2, 1, 0], Gmaj7: [3, 2, 0, 0, 0, 2], Amaj7: [-1, 0, 2, 1, 2, 0],
  Am7: [-1, 0, 2, 0, 1, 0], Dm7: [-1, -1, 0, 2, 1, 1], Em7: [0, 2, 0, 0, 0, 0], Asus2: [-1, 0, 2, 2, 0, 0], Asus4: [-1, 0, 2, 2, 3, 0], Dsus2: [-1, -1, 0, 2, 3, 0], Dsus4: [-1, -1, 0, 2, 3, 3], Esus4: [0, 2, 2, 2, 0, 0], Cadd9: [-1, 3, 2, 0, 3, 0], Gsus4: [3, 3, 0, 0, 1, 3],
}
const SHAPE_E: Record<string, number[]> = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, -1, 1, 1, 0, -1], sus4: [0, 2, 2, 2, 0, 0], '5': [0, 2, 2, -1, -1, -1], '6': [0, -1, 2, 1, 2, -1], dim: [0, 1, 2, 0, -1, -1], aug: [0, 3, 2, 1, 1, 0], '9': [0, 2, 0, 1, 0, 2] }
const SHAPE_A: Record<string, number[]> = { '': [-1, 0, 2, 2, 2, 0], m: [-1, 0, 2, 2, 1, 0], '7': [-1, 0, 2, 0, 2, 0], m7: [-1, 0, 2, 0, 1, 0], maj7: [-1, 0, 2, 1, 2, 0], sus4: [-1, 0, 2, 2, 3, 0], sus2: [-1, 0, 2, 2, 0, 0], '5': [-1, 0, 2, 2, -1, -1], dim: [-1, 0, 1, 2, 1, -1], add9: [-1, 0, 2, 4, 2, 0], m7b5: [-1, 0, 1, 0, 1, -1], m6: [-1, 0, 2, -1, 1, 2] }
/** A playable guitar shape for any chord name. */
export function guitarShape(ch: Chord): number[] {
  const nm = name(ch.root) + ch.type.id, fl = name(ch.root, true) + ch.type.id
  if (OPEN[nm]) return OPEN[nm]; if (OPEN[fl]) return OPEN[fl]
  const e = mod(ch.root - 4, 12), a = mod(ch.root - 9, 12), t = ch.type.id, E = SHAPE_E[t], A = SHAPE_A[t]
  if (E && (!A || e <= a)) return E.map(f => (f < 0 ? -1 : f + e)); if (A) return A.map(f => (f < 0 ? -1 : f + a))
  // Anything else: find chord tones near the root, lowest string first.
  const set = ch.type.tones.map(x => mod(ch.root + x, 12)), root = e <= a ? 0 : 1, base = root ? a : e, out = [-1, -1, -1, -1, -1, -1]; out[root] = base
  for (let s = root + 1; s < 6; s++) for (let f = Math.max(0, base - 1); f <= base + 3; f++) if (set.includes(mod(GUITAR[s] + f, 12))) { out[s] = f; break }
  return out
}
/** Best place to play a note on a fretted neck, staying near `near`. */
export function place(n: number, tuning: number[], near = 3, frets = 22): [number, number] {
  let best: [number, number] = [0, 0], q = 1e9
  tuning.forEach((o, s) => { const f = n - o; if (f < 0 || f > frets) return; const c = Math.abs(f - near) + (f === 0 ? -1 : 0); if (c < q) { q = c; best = [s, f] } })
  if (q === 1e9) { const s = n < tuning[0] ? 0 : tuning.length - 1; return [s, n < tuning[0] ? mod(n - tuning[0], 12) : frets] }
  return best
}
