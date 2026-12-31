/** Starts the app: the stage, the bars around it, and moving between the pages. */
import { keyDeck } from './ui/deck'
import { axeHardware } from './ui/axe'
import { micPanel, useMic } from './ui/mic'
import '@fontsource-variable/big-shoulders-display'
import '@fontsource-variable/instrument-sans'
import '@fontsource/covered-by-your-grace'
import './style.css'
import { $, clamp, emit, h, on, save, settings, toast } from './core/util'
import * as engine from './audio/engine'
import { hush, clock, heard, live, metro, seek, start, startAudio, stop, want } from './audio/engine'
import { progress, failed, loading } from './audio/bank'
import { project, commit, songEnd, setProject, type Kind } from './studio/project'
import * as pj from './studio/project'
import { Stage } from './stage/scene'
import { at, bindKeys, startMidi, midi, type Place } from './ui/input'
import { btn, icon, press, sheetOpen } from './ui/kit'
import { PIECES } from './audio/drums'
import { TONES } from './audio/keys'
import * as panels from './ui/panels'
import { bandSheet, drumPanel, fretPanel, keysPanel, metronome, playerSheet, setBpm, settingsSheet, tapTempo, useStage, board } from './ui/panels'
import { openStudio, bring } from './studio/studio'
import { listSongs, openSong, borrowed, giveBack, keepIt, isAudio } from './studio/io'
import * as io from './studio/io'
import { keepThat, rec, record } from './studio/record'
import { openLearn } from './learn/learn'
import * as learn from './learn/learn'
import { openShow } from './show/show'
import * as show from './show/show'
import * as band from './studio/band'
import { levelOf, need, title, check } from './core/game'

await Promise.race([Promise.all(["800 40px 'Big Shoulders Display Variable'", "600 16px 'Instrument Sans Variable'"].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))])
const S = new Stage($<HTMLCanvasElement>('#stage')); useStage(S)
const tall = innerHeight > innerWidth; if (Math.min(innerWidth, innerHeight) < 560) { S.zoom.keys = tall ? 2 : 1; if (tall) S.zoom.guitar = S.zoom.bass = 1 }
const NAV: [Place, string][] = [['stage', 'Stage'], ['drums', 'Drums'], ['keys', 'Keys'], ['guitar', 'Guitar'], ['bass', 'Bass'], ['studio', 'Studio'], ['learn', 'Learn'], ['show', 'Show']]
const app = $('#app'), nav = h('nav', { 'aria-label': 'Pages' }, ...NAV.map(([id, n]) => h('a', { href: '#' + id, 'data-p': id }, n))), lvl = h('button.lvl', { onclick: playerSheet, 'aria-label': 'Your level and badges' }), page = h('main.page'), dock = h('div.dock'), loadBar = h('div.loadbar', { role: 'status' })
const top = h('header.top', null, h('a.logo', { href: '#stage' }, h('b', null, 'BANDBOX'), h('small', null, 'A Rajdip Dhar Project')), nav, h('div.tr', null, lvl, btn('Settings', settingsSheet, { icon: 'gear', only: true, cls: 'quiet' }), btn('Full screen', () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}) }, { icon: 'full', only: true, cls: 'quiet fs' })))
const playB = btn('Play', () => clock.playing ? stop() : songEnd() ? start() : metro.on ? start({ metOnly: true }) : (toast('Your song is empty. Press record, or start the band.'), undefined), { icon: 'play', only: true, cls: 'go' }), recB = btn('Record', () => record(), { icon: 'rec', only: true, cls: 'rec' }), loopB = btn('Loop', () => { project.loop.on = !project.loop.on; if (project.loop.on && project.loop.b <= project.loop.a) project.loop.b = project.loop.a + 16; commit('Loop'); emit('loop') }, { icon: 'loop', only: true, cls: 'quiet', pressed: false }), metB = btn('Click', () => { metro.on = !metro.on; draw() }, { icon: 'metro', only: true, cls: 'quiet', pressed: false, title: 'Click while playing' }), posO = h('output.pos', null, '1.1'), bpmB = h('button.bpmb', { title: 'Open the metronome', onclick: metronome }), vol = h<HTMLInputElement>('input', { type: 'range', min: 0, max: 1, step: .01, 'aria-label': 'Volume', oninput: () => { settings.volume = +vol.value; emit('volume'); save() } }); vol.value = String(settings.volume)
const jamB = h('div.jam'), fxB = btn('Effects', () => { const k = (at.place in panelsBy ? at.place : 'guitar') as Kind; board(pj.trackOf(k)) }, { icon: 'pedal', cls: 'quiet' })
const micB = btn('Microphone', () => micPanel(), { icon: 'mic', only: true, cls: 'quiet', title: 'Sing or record your voice' }); on('sing', v => press(micB, v))
const bar = h('div.transport', null, btn('Back to start', () => seek(0), { icon: 'back', only: true, cls: 'quiet' }), playB, recB, loopB, metB, posO, bpmB, micB, btn('Tap', tapTempo, { cls: 'quiet slim', title: 'Tap the tempo' }), jamB, btn('Keep that', () => keepThat(), { icon: 'save', cls: 'tape', title: 'Save what you just played, even if you were not recording' }), btn('Band', bandSheet, { icon: 'band', cls: 'tape', title: 'Play along with session players' }), fxB, h('span.grow'), h('label.vol', null, h('span', null, 'Volume'), vol)), panelBox = h('div.panelbox'); dock.append(panelBox, bar); app.append(top, page, loadBar, dock)
const draw = () => { playB.replaceChildren(icon(clock.playing ? 'stop' : 'play', 24)); playB.setAttribute('aria-label', clock.playing ? 'Stop' : 'Play'); press(recB, rec.on); press(loopB, project.loop.on); press(metB, metro.on); bpmB.replaceChildren(h('b', null, String(project.bpm)), h('small', null, `bpm ${project.sig.join('/')}`)); const l = levelOf(), a = l ? need(l) : 0; lvl.replaceChildren(h('b', null, String(l)), h('span', null, title(l), h('i', { style: { '--p': String((settings.xp - a) / (need(l + 1) - a)) } }))); jamB.replaceChildren(...(borrowed() && at.place !== 'learn' && at.place !== 'show' ? [h('span', null, project.name), btn('Keep', () => { keepIt(); draw(); toast('Saved as a new song. Find it in Studio.', 'good') }, { cls: 'quiet slim' }), btn('End', () => { stop(); giveBack(); draw() }, { cls: 'quiet slim' })] : [])); document.body.classList.toggle('recording', rec.on) }
for (const e of ['transport', 'edit', 'project', 'bpm', 'rec', 'loop', 'xp', 'metro']) on(e, draw)
keyDeck(S); axeHardware(S); useMic(S)
on('dorec', () => record())
// ------------------------------------------------ pages
const panelsBy: Record<string, () => { el: HTMLElement; off: () => void }> = { drums: drumPanel, keys: keysPanel, guitar: () => fretPanel('guitar'), bass: () => fretPanel('bass') }
let leave: (() => void) | null = null, pOff: (() => void) | null = null
const TIPS: Record<string, string[]> = { drums: ['Tap several drums at once. Every finger counts.', 'Where you hit matters: centre, edge, rim, bell.', 'Press and hold a cymbal to choke it.'], keys: ['Play chords with many fingers, or slide across the keys.', 'The knobs, buttons and screen on the keyboard all work.', 'Press nearer the front edge to play louder.'], guitar: ['Press a chord button, then drag across the strings to strum.', 'Tap a fret to play it. Slide along the neck, or push a string up to bend it.', 'The knobs, switch, whammy bar and tuning pegs all work.'], bass: ['Tap the neck to play. Each string rings by itself.', 'Pick Slap or Pop under Technique.', 'The knobs and tuning pegs work too.'], studio: ['Pick a track, press record and tap the pads below. Each part becomes a clip.', 'To sing, press Record my voice.', 'Drop an MP3 anywhere here to play over it.'] }
on('rec', () => document.querySelector('.tips[data-p=studio] button')?.dispatchEvent(new MouseEvent('click'))); on('played', p => { if (p.note) document.querySelector(`.tips[data-p=${p.kind}] button`)?.dispatchEvent(new MouseEvent('click')) })
function tips(p: string) { if (settings.seen['tip' + p] || !TIPS[p] || !entered) return; const b = h('aside.tips', { 'data-p': p }, ...TIPS[p].map(t => h('p', null, t)), btn('Got it', () => { settings.seen['tip' + p] = 1; save(); b.classList.add('out'); setTimeout(() => b.remove(), 250) }, { cls: 'tape' })); app.append(b) }
const drawPanel = () => { pOff?.(); pOff = null; const f = panelsBy[at.place]; if (f) { const p = f(); panelBox.replaceChildren(p.el); pOff = p.off } else panelBox.replaceChildren() }
function go(p: Place) {
  leave?.(); leave = null; document.querySelectorAll('.tips').forEach(t => t.remove()); page.replaceChildren(); at.place = p; at.instrument = null; at.block = false; document.body.dataset.place = p; nav.querySelectorAll('a').forEach(a => { const y = a.dataset.p === p; a.toggleAttribute('aria-current', y); if (y) a.scrollIntoView({ block: 'nearest', inline: 'center' }) }); drawPanel(); S.paused = false
  if (p === 'studio') { S.go('stage'); S.paused = innerHeight < 1; leave = openStudio(page) } else if (p === 'learn') leave = openLearn(page, S); else if (p === 'show') leave = openShow(page, S); else { S.go(p); if (p !== 'stage' && entered) want(p); if (p === 'stage') page.append(home()) } tips(p); draw(); fit(); if (entered && (p === 'drums' || p === 'keys' || p === 'guitar' || p === 'bass')) pj.trackOf(p)
}
const home = () => h('div.home', null, ...([['drums', 'Drums', `${PIECES.length} pieces, six kits`], ['keys', 'Keys', `${TONES.length} sounds, 88 keys`], ['guitar', 'Guitar', 'Electric and acoustic'], ['bass', 'Bass', 'Four basses']] as const).map(([k, n, d]) => h('a', { href: '#' + k, 'data-k': k, onpointerenter: () => { if (k === 'drums') S.drums.light('snare'); else if (k === 'keys') S.keys.press(60, .6, true), setTimeout(() => S.keys.press(60, 0, false), 250); else S[k].pluck(1, 0, .8, false) } }, h('b', null, n), h('small', null, d))), h('a', { href: '#stage', 'data-k': 'mic', role: 'button', onclick: (e: Event) => { e.preventDefault(); emit('open', 'mic') } }, h('b', null, 'Sing'), h('small', null, 'Tap the microphone')))
const fit = () => { const t = document.querySelector<HTMLElement>('.page.see .tool'); S.pad(Math.max(top.offsetHeight, t ? t.getBoundingClientRect().bottom : 0), dock.offsetHeight) }; on('fit', fit); new ResizeObserver(fit).observe(dock)
addEventListener('hashchange', () => { const p = location.hash.slice(1) as Place; go(NAV.some(n => n[0] === p) ? p : 'stage') }); on('open', p => { if (p !== 'mic') location.hash = p }); on('hover', p => { document.body.dataset.hover = p ?? '' }); on('chosen', () => { if (at.place in panelsBy) drawPanel() }); on('project', () => { if (at.place in panelsBy) drawPanel() }); on('band', bandSheet)
on('escape', () => { if (at.place !== 'stage' && !document.querySelector('.coach,.hud')) location.hash = 'stage' })
// ------------------------------------------------ messages
on('badge', b => { const t = h('div.badgepop', { role: 'status' }, h('i', null, b.mark), h('div', null, h('small', null, 'New badge'), h('b', null, b.name), h('span', null, b.how))); document.body.append(t); setTimeout(() => t.classList.add('out'), 4200); setTimeout(() => t.remove(), 4600) }); on('level', l => { toast(`Level ${l}: ${title(l)}`, 'gold', 5000); S.venue.confetti(); S.venue.pyro(1) }); on('dailydone', () => toast('Daily challenge done. +80 XP', 'gold')); on('loadfail', n => toast(`Could not load ${n}. Check your connection, then pick the sound again.`, 'bad', 6000))
setInterval(() => { const l = loading(), n = l.length; loadBar.classList.toggle('on', n > 0); if (n) { const p = l.reduce((a, [, v]) => a + v, 0) / n; loadBar.textContent = `Loading sounds ${Math.round(p * 100)}%`; loadBar.style.setProperty('--p', String(p)) } }, 150)
let cd: HTMLElement | null = null
S.onFrame.push(() => { if (cd && clock.playing && heard() >= clock.from) { cd.remove(); cd = null } const b = Math.max(0, clock.metOnly ? 0 : heard()), B = project.sig[0] * 4 / project.sig[1], t = `${Math.floor(b / B + 1e-6) + 1}.${Math.floor((b % B) + 1e-6) + 1}`; if (posO.textContent !== t) posO.textContent = t }); on('beat', b => { if (b.count > 0) { cd ??= document.body.appendChild(h('div.count')); cd.textContent = String(b.count); cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop') } else if (cd) { cd.remove(); cd = null } metB.classList.remove('tick'); void metB.offsetWidth; if (metro.on || clock.metOnly) metB.classList.add('tick') }); on('transport', () => { if (!clock.playing && cd) { cd.remove(); cd = null } S.venue.hype = clock.playing ? .7 : .35 }); setInterval(() => { if (at.place === 'studio') posO.textContent = (() => { const b = heard(), B = project.sig[0] * 4 / project.sig[1]; return `${Math.floor(b / B + 1e-6) + 1}.${Math.floor((b % B) + 1e-6) + 1}` })() }, 60)
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', async e => { e.preventDefault(); if (at.place === 'studio') return; const f = [...e.dataTransfer?.files ?? []].filter(f => isAudio(f) || /\.(midi?|bandbox|backline)$/i.test(f.name)); if (f.length) { await startAudio(); for (const x of f) await bring(x) } })
addEventListener('beforeunload', e => { if (rec.on) e.preventDefault() })
// ------------------------------------------------ the front door
let entered = false
const enter = async (p?: Place) => { if (entered) return; entered = true; door.classList.add('out'); document.body.classList.remove('door'); setTimeout(() => door.remove(), 700); await startAudio(); const w = p ?? at.place; if (w !== at.place) location.hash = w; else { if (w in panelsBy) want(w as Kind); tips(w) } want('drums').then(() => { if (w === 'stage') { hush.on = true; live.drum('kick', 'center', .8); live.drum('crash1', 'edge', .6, .9); hush.on = false } }); 'requestMIDIAccess' in navigator && (navigator.permissions?.query({ name: 'midi' as PermissionName }).then(s => { if (s.state === 'granted') startMidi(true) }).catch(() => {})); check() }
const door = h('section.doorway', { 'aria-label': 'Welcome' }, h('div', null, h('h1', null, 'A full band', h('br'), 'in your hands'), h('p', null, 'Real recorded drums, keys, guitar and bass. Play them, record them, learn them, then take them to an arena.'), h('div.row', null, btn('Step on stage', () => enter(), { icon: 'play', cls: 'primary big' }), btn('Teach me first', () => enter('learn'), { cls: 'tape big' })), h('p.note', null, 'Free, no account. Best with headphones. Works with touch, computer keys and MIDI.')))
document.body.classList.add('door'); app.append(door); bindKeys(); addEventListener('keydown', e => { if (!entered && (e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest('button')) enter() })
const first = location.hash.slice(1) as Place; go(NAV.some(n => n[0] === first) ? first : 'stage')
listSongs().then(async l => { if (l[0] && !songEnd() && !entered) { const p = l[0]; on('audio', async () => { if (!borrowed() && !songEnd()) { await openSong(p) } }) } }).catch(() => {})
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
  // On the first visit some files arrive before the offline helper is awake: ask for them once more, so that it can keep them.
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(async () => { for (const e of performance.getEntriesByType('resource')) if (e.name.startsWith(location.origin) && /\/(samples|tex|hdr|assets)\//.test(e.name)) await fetch(e.name).then(r => r.arrayBuffer()).catch(() => {}) }, 12000), { once: true })
}
;(window as any).__beat = () => clock.metOnly ? engine.beatAt(engine.ctx.currentTime - engine.lat()) : undefined
if (import.meta.env.DEV || new URLSearchParams(location.search).has('test')) (window as any).B = { S, engine, settings, pj, panels, io, show, learn, band, at, enter, go, midi, progress, failed, rec, record, keepThat, setProject, setBpm, clamp, sheetOpen }
