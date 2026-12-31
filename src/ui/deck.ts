/** The front panel of the 3D keyboard: what its knobs, buttons, wheels and touch screen do. */
import { clamp, emit, h, on } from '../core/util'
import { live, metro, want } from '../audio/engine'
import { slot } from '../audio/fx'
import { TONE, TONES } from '../audio/keys'
import { rec } from '../studio/record'
import { commit, trackOf } from '../studio/project'
import type { Stage } from '../stage/scene'
import type { Deck } from '../stage/keys3d'

interface Knob { name: string; about: string; min: number; max: number; def: number; step?: number; get(): number; set(v: number): void; text(v: number): string }
const T = () => trackOf('keys'), pc = (v: number) => `${Math.round(v * 100)}%`, sg = (v: number, u = '') => `${v > 0 ? '+' : ''}${v}${u}`
const field = (f: string, name: string, about: string, min: number, max: number, def: number, text: (v: number) => string, step?: number): Knob => ({ name, about, min, max, def, step, text, get: () => T().set[f] ?? def, set: v => { T().set[f] = v } })
const effect = (type: string, key: string, name: string, about: string, max: number): Knob => ({ name, about, min: 0, max, def: 0, text: v => v < .01 ? 'Off' : pc(v / max), get: () => { const f = T().fx.find(f => f.type === type); return f?.on ? f.v[key] : 0 }, set: v => { const t = T(); let f = t.fx.find(f => f.type === type); if (!f) { if (v < .01) return; f = slot(type); t.fx.push(f) } f.on = v >= .01; f.v[key] = v } })
let mod = 0, sus = false
const KNOBS: Knob[] = [
  { name: 'Volume', about: 'How loud the keyboard is', min: 0, max: 1.1, def: .8, text: v => pc(v / 1.1), get: () => T().vol, set: v => { T().vol = v } },
  field('bright', 'Bright', 'Darker or brighter tone', -1, 1, 0, v => sg(Math.round(v * 100))),
  field('release', 'Release', 'How long notes ring after you let go', .2, 4, 1, v => `×${v.toFixed(1)}`),
  field('res', 'Strings', 'How much the other strings ring along', 0, 1, .5, pc),
  field('velo', 'Touch', 'How much louder a hard press is', 0, 1, 1, pc),
  { name: 'Vibrato', about: 'Wobble, like the mod wheel', min: 0, max: 1, def: 0, text: pc, get: () => mod, set: v => live.key('mod', v) },
  { name: 'Room', about: 'How much of the hall you hear', min: 0, max: 1, def: .15, text: pc, get: () => T().rev, set: v => { T().rev = v } },
  { name: 'Echo', about: 'Repeats in time with the song', min: 0, max: 1, def: 0, text: pc, get: () => T().dly, set: v => { T().dly = v } },
  effect('chorus', 'mix', 'Chorus', 'Wide and shimmering', 1),
  effect('drive', 'drive', 'Drive', 'Warm grit, like a hot amplifier', 10),
  field('transpose', 'Transp', 'Move every key up or down', -12, 12, 0, v => sg(v, ' st'), 1),
  field('octave', 'Octave', 'Move by whole octaves', -2, 2, 0, v => sg(v), 1),
]
const BUTTONS: { name: string; about: string; on(): boolean; press(): string }[] = [
  { name: 'Sustain', about: 'Hold every note, like keeping the pedal down', on: () => sus, press: () => { live.key('sus', sus ? 0 : 1); return sus ? 'On' : 'Off' } },
  { name: 'Layer', about: 'Play two sounds together', on: () => !!T().set.layer, press: () => { const s = T().set; s.layer = s.layer ? undefined : s.tone === 'strings' ? 'grand' : 'strings'; saved(); want('keys'); return s.layer ? TONE[s.layer].name : 'Off' } },
  { name: 'Split', about: 'A bass sound below middle C', on: () => !!T().set.splitTone, press: () => { const s = T().set; s.splitTone = s.splitTone ? undefined : s.tone === 'upright' ? 'rhodes' : 'upright'; s.split ??= 60; saved(); want('keys'); return s.splitTone ? TONE[s.splitTone].name : 'Off' } },
  { name: 'Record', about: 'Record what you play', on: () => rec.on, press: () => { const was = rec.on; emit('dorec'); return was ? 'Stopped' : 'Recording' } },
  { name: 'Click', about: 'Metronome', on: () => metro.on, press: () => { metro.on = !metro.on; emit('metro'); return metro.on ? 'On' : 'Off' } },
  { name: 'Band', about: 'Bring in a backing band', on: () => false, press: () => { emit('band'); return 'Pick a style' } },
]
const saved = () => { emit('mix'); commit('Sound'); emit('chosen') }
const GROUPS = [...new Set(TONES.map(t => t.group))], ITEMS = TONES.map(t => t.id)

export function keyDeck(S: Stage) {
  const K = S.keys, D: Deck = { knobs: KNOBS.map(k => ({ name: k.name, t: 0, text: '' })), buttons: BUTTONS.map(b => ({ name: b.name, on: false })), tabs: GROUPS.map(g => g.replace('Electric pianos', 'Electric')), tab: 0, page: 'home', list: TONES.map(t => t.name), at: 0, top: 0 }
  const raw = KNOBS.map(k => k.get()), tip = h('div.decktip', { hidden: true }), sync = () => { KNOBS.forEach((k, i) => { const v = k.get(); D.knobs[i].t = clamp((v - k.min) / (k.max - k.min)); D.knobs[i].text = k.text(v) }); BUTTONS.forEach((b, i) => { D.buttons[i].on = b.on() }); const t = T().set.tone; D.at = ITEMS.indexOf(t); D.tab = GROUPS.indexOf(TONE[t].group); K.draw() }
  const tone = (id: string) => { const t = T(); t.set.tone = id; t.fx = TONE[id].fx?.() ?? []; saved(); want('keys'); sync() }
  const turn = (i: number, dt: number, reset = false) => { const k = KNOBS[i]; if (!dt && !reset) raw[i] = k.get(); raw[i] = reset ? k.def : clamp(raw[i] + dt * (k.max - k.min), k.min, k.max); const v = k.step ? Math.round(raw[i] / k.step) * k.step : raw[i]; if (v !== k.get()) { k.set(v); emit('mix') } sync(); K.tell(k.name === 'Transp' ? 'Transpose' : k.name, k.text(k.get()), D.knobs[i].t) }
  let bend = 0
  on('deck', e => {
    if (e.k === 'knob') { if (e.down) { raw[e.i] = KNOBS[e.i].get(); turn(e.i, 0) } if (e.turn !== undefined) { if (e.up) raw[e.i] = KNOBS[e.i].get(); turn(e.i, KNOBS[e.i].step && e.up ? Math.sign(e.turn) * KNOBS[e.i].step! / (KNOBS[e.i].max - KNOBS[e.i].min) : e.turn) } if (e.reset) turn(e.i, 0, true); if (e.up || e.reset) commit('Sound') }
    else if (e.k === 'wheel') { if (e.i === 0) { bend = e.up ? 0 : clamp(bend + (e.turn ?? 0), -1, 1); live.key('bend', bend * 2) } else if (e.turn) live.key('mod', clamp(mod + e.turn, 0, 1)) }
    else if (e.k === 'button') { K.tap(e.i); const b = BUTTONS[e.i], r = b.press(); sync(); K.tell(b.name, r, b.on() ? 1 : 0) }
    else if (e.k === 'screen' && e.uv) {
      const q = K.screenAt(e.uv.x, e.uv.y); if (!q) return; const n = ITEMS.length
      if (q.k === 'prev' || q.k === 'next') tone(ITEMS[(D.at + (q.k === 'next' ? 1 : n - 1)) % n]); else if (q.k === 'tab') tone(ITEMS[TONES.findIndex(t => t.group === GROUPS[q.i])]); else if (q.k === 'title') { D.page = 'list'; D.top = clamp(Math.floor((D.at - 2) / 2) * 2, 0, Math.max(0, n - 8)) } else if (q.k === 'back') D.page = 'home'; else if (q.k === 'up' || q.k === 'down') D.top = clamp(D.top + (q.k === 'up' ? -6 : 6), 0, Math.ceil((n - 8) / 2) * 2); else { D.page = 'home'; tone(ITEMS[q.i]) } K.draw()
    }
  })
  on('vis', e => { if (e.inst !== 'keys' || !e.ctl) return; if (e.ctl === 'mod') { mod = e.v; sync() } if (e.ctl === 'sus' && !e.seq) { sus = e.v > .5; sync() } })
  document.body.append(tip); addEventListener('pointermove', e => { if (!tip.hidden) { tip.style.left = clamp(e.clientX, 170, innerWidth - 170) + 'px'; tip.style.visibility = e.buttons ? 'hidden' : ''; tip.style.top = e.clientY - 14 + 'px' } }, { passive: true })
  on('deckover', q => { const s = !q || q.k === 'screen' ? null : q.k === 'knob' ? [KNOBS[q.i].name, KNOBS[q.i].about + '. Drag up or down.'] : q.k === 'button' ? [BUTTONS[q.i].name, BUTTONS[q.i].about] : [q.i ? 'Vibrato wheel' : 'Pitch wheel', 'Drag up or down']; tip.hidden = !s; if (s) tip.replaceChildren(h('b', null, s[0]), ' ' + s[1]) }); on('open', () => { tip.hidden = true }); addEventListener('hashchange', () => { tip.hidden = true })
  for (const n of ['mix', 'edit', 'project', 'chosen', 'metro', 'rec']) on(n, sync); K.deck = D; sync()
}
