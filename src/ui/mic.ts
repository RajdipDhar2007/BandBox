/** The microphone on the stage: sing through the speakers, with an echo and a room, alone or while you play. */
import { clamp, emit, h, on, toast } from '../core/util'
import { rigs } from '../audio/engine'
import { closeMic, hear, openMic, rec, record } from '../studio/record'
import { commit, newTrack, project, type Track } from '../studio/project'
import { btn, icon, knob, press, select, toggle } from './kit'
import type { Stage } from '../stage/scene'
export const sing = { on: false }
let S: Stage, box: HTMLElement | null = null, raf = 0
const voice = (): Track => { let t = project.tracks.find(t => t.kind === 'audio' && t.name.startsWith('Voice')); if (!t) { t = newTrack('audio', { name: 'Voice', rev: .3 }); project.tracks.push(t); commit('Add track'); emit('project', project) } return t }
/** Sends the microphone into the voice track, which has its own effects and volume. */
async function live() { const t = voice(); rec.arm = t.id; rec.monitor = true; if (!(await openMic())) { rec.monitor = false; return false } hear(true); return true }
export async function micOn() { if (sing.on) return true; if (!(await live())) return false; sing.on = true; S.venue.micLive(true); emit('sing', true); return true }
export function micOff() { if (!sing.on) return; sing.on = false; if (rec.on) record(); hear(false); closeMic(); rec.arm = null; S.venue.micLive(false); emit('sing', false) }
export function micPanel() {
  if (box) { shut(); return }
  const t = voice(), set = (k: 'vol' | 'rev' | 'dly') => (v: number, d: boolean) => { t[k] = v; emit('mix'); if (d) commit('Voice') }, meter = h('i'), state = h('p.note'), power = btn('Turn on the microphone', async () => { if (sing.on) micOff(); else if (await micOn()) toast('You are live. Sing!', 'good'); draw() }, { icon: 'mic', cls: 'primary' }), recB = btn('Record my voice', async () => { if (!rec.on && !(await micOn())) return; rec.arm = voice().id; await record(); draw() }, { icon: 'rec', cls: 'rec' }), inp = h('div')
  const draw = () => { power.replaceChildren(icon('mic'), sing.on ? 'Turn off' : 'Turn on the microphone'); press(recB, rec.on); recB.lastChild!.textContent = rec.on ? 'Stop recording' : 'Record my voice'; state.textContent = rec.on ? 'Recording. Your take goes to the Voice track in the Studio.' : sing.on ? 'You are live. Keep singing while you open any instrument.' : 'Sing through the stage speakers, or record yourself over the band.'; inp.replaceChildren(...(rec.devices.length > 1 ? [select('Input', rec.dev || rec.devices[0].deviceId, rec.devices.map((d, i) => ({ id: d.deviceId, name: d.label || `Input ${i + 1}` })), async v => { rec.dev = v; if (sing.on) await live() })] : [])) }
  box = h('section.sing', { 'aria-label': 'Stage microphone' }, h('header', null, h('h2', null, 'Microphone'), btn('Close', () => shut(), { icon: 'close', only: true, cls: 'quiet' })), state, h('div.meter.live', null, meter), h('div.row', null, power, recB), h('div.knobs', null, knob('Volume', t.vol, set('vol'), { max: 1.1, def: .8 }), knob('Room', t.rev, set('rev'), { def: .3 }), knob('Echo', t.dly, set('dly'), { def: 0 })), toggle('I have headphones on', rec.phones, async v => { rec.phones = v; if (sing.on) await live() }, 'Cleaner voice. Leave off with speakers, to stop squealing.'), inp)
  document.body.append(box); const offs = [on('sing', draw), on('rec', draw), on('mic', draw)], tick = () => { meter.style.width = clamp(rec.level * 1.3) * 100 + '%'; raf = requestAnimationFrame(tick) }; tick(); (box as any).off = () => offs.forEach(f => f()); draw(); power.focus({ preventScroll: true })
}
function shut() { cancelAnimationFrame(raf); (box as any)?.off(); box?.remove(); box = null }
export function useMic(s: Stage) {
  S = s; on('open', p => { if (p === 'mic') micPanel() }); on('escape', shut); addEventListener('hashchange', shut)
  // Opening another song builds new tracks, so plug the microphone into the new voice track.
  on('project', () => { if (sing.on && !rec.on) queueMicrotask(() => { const t = voice(); rec.arm = t.id; if (rigs.has(t.id)) hear(true) }) })
  S.onFrame.push(() => S.venue.micLevel(sing.on ? rec.level : 0))
}
