/** An 88-key stage keyboard. Built facing +z towards the player. */
import { clamp, damp } from '../core/util'
import { black, blackChrome, canvasTex, chrome, cyl, FONT, grp, lathe, M, mesh, plasticWhite, rbox, rod, rubber, surf, THREE } from './mat'
export const LOW = 21, HIGH = 108; const W = .0235, isB = (n: number) => [1, 3, 6, 8, 10].includes(n % 12)
interface K { n: number; m: THREE.Mesh; b: boolean; x: number; p: number; to: number; glow: number; hint: number; mat: THREE.MeshPhysicalMaterial }
/** What the knobs and buttons do is decided in ui/deck.ts; this file only draws and moves them. */
export interface DeckKnob { name: string; t: number; text: string }
export interface DeckButton { name: string; on: boolean }
export interface Deck { knobs: DeckKnob[]; buttons: DeckButton[]; tabs: string[]; tab: number; page: 'home' | 'list'; list: string[]; at: number; top: number }
const COLS = ['#4b86d8', '#d98d1e', '#e0432f', '#e0432f', '#d98d1e', '#4b86d8'], SW = 1280, SH = 400
export class Keys3D {
  deck: Deck | null = null; private dials: THREE.Group[] = []; private btns: { m: THREE.Mesh; mat: THREE.MeshPhysicalMaterial; d: number }[] = []; private note: { a: string; b: string; t: number; until: number } | null = null; private printed = ''; private print!: THREE.CanvasTexture
  root = new THREE.Group(); keys = new Map<number, K>(); targets: THREE.Object3D[] = []; private scr: THREE.CanvasTexture; private lamp = 0; private wheels: THREE.Mesh[] = []; private bend = 0; private mod = 0; private pedals: THREE.Mesh[] = []; private ped = [0, 0, 0]; title = 'Concert Grand'; sub = 'Pianos'; chord = ''; wave: Float32Array | null = null; labels = false; private labelTex = new Map<number, THREE.Mesh>()
  constructor() {
    const y = .8, wood = surf('natural_walnut_veneer', [.6, .6], { color: '#c08a5c', clearcoat: .7, clearcoatRoughness: .15 }), total = 52 * W, x0 = -total / 2; let wi = 0
    const wg = rbox(W - .0011, .02, .146, .0022, 3), bg = new THREE.ExtrudeGeometry((() => { const s = new THREE.Shape(); s.moveTo(-.0055, 0); s.lineTo(.0055, 0); s.lineTo(.0043, .011); s.lineTo(-.0043, .011); s.closePath(); return s })(), { depth: .092, bevelEnabled: true, bevelSize: .001, bevelThickness: .0014, bevelSegments: 2 }); wg.translate(0, 0, .073); bg.translate(0, 0, 0)
    for (let n = LOW; n <= HIGH; n++) { const b = isB(n), mat = b ? M({ color: '#0b0b0d', roughness: .4, clearcoat: .2, clearcoatRoughness: .3, emissive: '#ff8a2a', emissiveIntensity: 0 }) : M({ color: '#f4f1e8', roughness: .42, clearcoat: .25, clearcoatRoughness: .3, emissive: '#ff8a2a', emissiveIntensity: 0 }), x = b ? x0 + wi * W + ({ 1: -.0022, 3: .0022, 6: -.003, 8: 0, 10: .003 }[n % 12] ?? 0) : x0 + (wi + .5) * W, m = mesh(b ? bg : wg, mat); m.position.set(x, y + (b ? .01 : 0), -.07); m.userData.key = n; this.root.add(m); this.targets.push(m); this.keys.set(n, { n, m, b, x, p: 0, to: 0, glow: 0, hint: 0, mat }); if (!b) wi++ }
    const bw = total + .22; this.root.add(mesh(rbox(bw, .03, .37, .008), black, [0, y - .03, -.06]), mesh(rbox(bw, .075, .15, .012), M({ color: '#1b1d21', roughness: .38, metalness: .5 }), [0, y + .014, -.146]), mesh(rbox(total + .004, .007, .006, .002), M({ color: '#7d1418', roughness: .9 }), [0, y + .012, -.072])); for (const s of [-1, 1]) this.root.add(mesh(rbox(.024, .1, .39, .01), wood, [s * (bw / 2 + .01), y + .002, -.055])); this.root.add(mesh(rbox(.088, .03, .16, .006), black, [-total / 2 - .052, y, .006]), mesh(rbox(.084, .03, .16, .006), black, [total / 2 + .052, y, .006]), mesh(rbox(bw, .02, .02, .006), black, [0, y - .02, .09]))
    this.scr = canvasTex(SW, SH, () => {}); const sc = mesh(new THREE.PlaneGeometry(.352, .11), new THREE.MeshBasicMaterial({ map: this.scr, toneMapped: false }), [0, y + .0535, -.146], [-Math.PI / 2, 0, 0], false); sc.userData.deck = 'screen'; this.targets.push(sc); this.root.add(sc, mesh(rbox(.37, .008, .126, .004), black, [0, y + .049, -.146]))
    // twelve knobs and six buttons, three groups on each side of the screen
    const px = (i: number) => { const right = i > 8, k = i % 9; return (right ? .232 : -.648) + k * .052 }; let ki = 0, bi = 0
    for (let i = 0; i < 18; i++) {
      const x = px(i); if (i % 3 === (i < 9 ? 0 : 2)) { const col = COLS[bi], mat = M({ color: col, roughness: .35, emissive: col, emissiveIntensity: .12 }), m = mesh(rbox(.036, .012, .022, .004), mat, [x, y + .055, -.158]); m.userData.deck = 'button'; m.userData.i = bi++; this.targets.push(m); this.btns.push({ m, mat, d: 0 }); this.root.add(m, mesh(rbox(.042, .003, .028, .002), black, [x, y + .052, -.158])) }
      else { const g = new THREE.Group(), cap = mesh(lathe([[0, .021], [.0125, .021], [.0138, .0195], [.0148, .003], [.0175, .0005], [.0175, 0]], 40), blackChrome), line = mesh(rbox(.0022, .0012, .0125, .0005), new THREE.MeshBasicMaterial({ color: '#fff3dc' }), [0, .0214, -.0068], [0, 0, 0], false); g.add(cap, line); g.position.set(x, y + .0515, -.158); g.traverse(o => { o.userData.deck = 'knob'; o.userData.i = ki; if ((o as THREE.Mesh).isMesh) this.targets.push(o) }); ki++; this.dials.push(g); this.root.add(g) }
    }
    this.print = canvasTex(2048, 64, () => {}); this.root.add(mesh(new THREE.PlaneGeometry(1.36, .0425), new THREE.MeshBasicMaterial({ map: this.print, transparent: true, depthWrite: false }), [0, y + .0523, -.119], [-Math.PI / 2, 0, 0], false)); this.px = px
    const lb = canvasTex(1024, 64, c => { c.fillStyle = '#e9dfc7'; c.font = `900 56px ${FONT}`; c.fillText('BACKLINE', 8, 52); c.font = `600 34px ${FONT}`; c.fillText('STAGE 88', 250, 50) }); this.root.add(mesh(new THREE.PlaneGeometry(.34, .021), M({ map: lb, transparent: true, roughness: .5 }), [-.3, y + .02, -.2225], [0, Math.PI, 0], false))
    for (let i = 0; i < 2; i++) { const w = mesh(cyl(.026, .012, 32), rubber, [-total / 2 - .067 + i * .028, y + .004, .012], [0, 0, Math.PI / 2]); w.add(mesh(rbox(.008, .013, .006, .002), plasticWhite, [.025, 0, 0])); this.wheels.push(w); w.traverse(o => { o.userData.deck = 'wheel'; o.userData.i = i; if ((o as THREE.Mesh).isMesh) this.targets.push(o) }); this.root.add(w); const hit = mesh(rbox(.028, .05, .11, .004), new THREE.MeshBasicMaterial({ visible: false }), [-total / 2 - .067 + i * .028, y + .02, .012], [0, 0, 0], false); hit.userData.deck = 'wheel'; hit.userData.i = i; this.targets.push(hit); this.root.add(hit) }
    for (const s of [-1, 1]) this.root.add(rod([s * .5, .03, .13], [-s * .5, y - .05, -.02 + s * .012], .014, blackChrome), rod([s * .5, .03, -.32], [s * .5, .03, .2], .014, blackChrome), rod([s * .5, y - .055, -.2], [s * .5, y - .055, .1], .013, blackChrome))
    this.root.add(mesh(rbox(.3, .025, .12, .006), black, [0, .015, .22])); for (let i = 0; i < 3; i++) { const p = mesh(rbox(.05, .01, .11, .005), chrome, [-.08 + i * .08, .05, .28]); this.pedals.push(p); p.userData.pedal = i; this.targets.push(p); this.root.add(p) }
    this.draw()
  }
  /** Loudness from where on the key it is pressed: further forward presses deeper. */
  depth(p: THREE.Vector3, n: number) { const l = this.root.worldToLocal(p.clone()), b = isB(n); return clamp(b ? (l.z + .07) / .095 : (l.z + .07) / .146) }
  press(n: number, v: number, on: boolean, color = '#ff8a2a') { const k = this.keys.get(n); if (!k) return; k.to = on ? 1 : 0; if (on) { k.glow = .4 + v * .8; k.mat.emissive.set(color); this.lamp = 1 } }
  hint(n: number, on: number, color = '#3fae6d') { const k = this.keys.get(n); if (k) { k.hint = on; if (on) { k.mat.emissive.set(color); (k.mat.userData.c ??= k.mat.color.clone()); k.mat.color.copy(k.mat.userData.c).lerp(new THREE.Color(color), .8) } } }
  clearHints() { this.keys.forEach(k => { k.hint = 0; if (k.mat.userData.c) k.mat.color.copy(k.mat.userData.c) }) }
  pedal(i: number, v: number) { this.ped[i] = v } wheel(b: number, m: number) { this.bend = b; this.mod = m }
  worldOf(n: number, o: THREE.Vector3, z = -.05) { const k = this.keys.get(clamp(n, LOW, HIGH)); return this.root.localToWorld(o.set(k?.x ?? 0, .82, z)) }
  showLabels(on: boolean) { this.labels = on; if (on && !this.labelTex.size) for (const k of this.keys.values()) if (!k.b) { const nm = 'C D EF G A B'[k.n % 12], oct = Math.floor(k.n / 12) - 1, t = canvasTex(64, 64, c => { c.fillStyle = nm === 'C' ? '#b3401c' : '#6a665c'; c.font = `800 46px ${FONT}`; c.textAlign = 'center'; c.fillText(nm + (nm === 'C' ? oct : ''), 32, 48) }), m = mesh(new THREE.PlaneGeometry(.015, .015), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }), [0, .0106, .126], [-Math.PI / 2, 0, 0], false); k.m.add(m); this.labelTex.set(k.n, m) } this.labelTex.forEach(m => { m.visible = on }) }
  private px!: (i: number) => number
  /** The names printed on the panel. */
  private label() { const d = this.deck; if (!d) return; const k = [...d.buttons, ...d.knobs].map(q => q.name).join(); if (k === this.printed) return; this.printed = k; const c = this.print.image as HTMLCanvasElement, g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height); g.fillStyle = '#efe6d2'; g.textAlign = 'center'; g.font = `800 25px ${FONT}`; let ki = 0, bi = 0; for (let i = 0; i < 18; i++) { const n = i % 3 === (i < 9 ? 0 : 2) ? d.buttons[bi++].name : d.knobs[ki++].name; g.fillText(n.toUpperCase(), (this.px(i) / 1.36 + .5) * c.width, 38, 74) } this.print.needsUpdate = true }
  /** Shows a value on the screen for a moment while a knob turns. */
  tell(a: string, b: string, t: number) { this.note = { a, b, t, until: performance.now() + 1500 }; this.draw() }
  tap(i: number) { this.btns[i].d = 1 }
  /** Which part of the screen was touched. */
  screenAt(u: number, v: number): { k: 'prev' | 'next' | 'title' | 'tab' | 'row' | 'up' | 'down' | 'back'; i: number } | null {
    const x = u * SW, y = (1 - v) * SH, d = this.deck; if (!d) return null
    if (d.page === 'list') { if (x < 130) return { k: 'back', i: 0 }; if (x > SW - 130) return { k: y < SH / 2 ? 'up' : 'down', i: 0 }; const i = Math.floor(y / 100) * 2 + (x > SW / 2 ? 1 : 0) + d.top; return i < d.list.length ? { k: 'row', i } : null }
    if (y > 304) return { k: 'tab', i: Math.min(d.tabs.length - 1, Math.floor(x / SW * d.tabs.length)) }; return { k: x < 130 ? 'prev' : x > SW - 130 ? 'next' : 'title', i: 0 }
  }
  draw() {
    const g = (this.scr.image as HTMLCanvasElement).getContext('2d')!, d = this.deck, T = (t: string, x: number, y: number, f: string, c: string, al: CanvasTextAlign = 'left', w = 900) => { g.font = `${f} ${FONT}`; g.fillStyle = c; g.textAlign = al; g.fillText(t, x, y, w) }
    g.fillStyle = '#08110f'; g.fillRect(0, 0, SW, SH); if (!d) { this.scr.needsUpdate = true; return }
    const arrow = (x: number, y: number, r: number, l: number) => { g.fillStyle = '#1b302a'; g.beginPath(); g.roundRect(x - 46, y - r, 92, r * 2, 14); g.fill(); g.fillStyle = '#ffb765'; g.save(); g.translate(x, y); g.rotate(l); g.beginPath(); g.moveTo(-14, -24); g.lineTo(20, 0); g.lineTo(-14, 24); g.fill(); g.restore() }
    if (this.note && performance.now() < this.note.until) { const n = this.note; T(n.a, 56, 104, '700 74px', '#8fb3a2'); T(n.b, SW - 56, 112, '900 104px', '#ffb765', 'right', 700); g.fillStyle = '#1b302a'; g.beginPath(); g.roundRect(56, 200, SW - 112, 84, 20); g.fill(); g.fillStyle = '#ff8a2a'; g.beginPath(); g.roundRect(56, 200, Math.max(24, (SW - 112) * clamp(n.t)), 84, 20); g.fill() }
    else if (d.page === 'list') { arrow(64, SH / 2, 180, Math.PI); arrow(SW - 64, 100, 86, -Math.PI / 2); arrow(SW - 64, 300, 86, Math.PI / 2); for (let i = 0; i < 8; i++) { const n = d.list[i + d.top]; if (!n) break; const x = 132 + (i % 2) * 510, y = Math.floor(i / 2) * 100 + 5, on = i + d.top === d.at; g.fillStyle = on ? '#ff8a2a' : '#13231e'; g.beginPath(); g.roundRect(x, y, 498, 90, 14); g.fill(); T(n, x + 24, y + 63, '800 52px', on ? '#17100a' : '#e9f6ec', 'left', 450) } }
    else {
      if (this.wave) { g.strokeStyle = '#ff8a2a55'; g.lineWidth = 6; g.beginPath(); for (let i = 0; i < 256; i++) { const y = 200 - this.wave[i * 2] * 120, x = 130 + i * 4; i ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke() }
      arrow(64, 150, 120, Math.PI); arrow(SW - 64, 150, 120, 0); T(this.title, 144, 138, '900 112px', '#ffb765', 'left', this.chord ? 640 : 980); T(this.sub.toUpperCase(), 146, 222, '700 52px', '#8fb3a2', 'left', 640); if (this.chord) T(this.chord, SW - 146, 176, '900 150px', '#e9f6ec', 'right', 330)
      const w = SW / d.tabs.length; d.tabs.forEach((n, i) => { g.fillStyle = i === d.tab ? '#ffb765' : '#1b302a'; g.beginPath(); g.roundRect(i * w + 5, 308, w - 10, 84, 14); g.fill(); T(n, i * w + w / 2, 366, '800 44px', i === d.tab ? '#17100a' : '#cfe2d8', 'center', w - 26) })
    } this.scr.needsUpdate = true
  }
  private f = 0
  update(dt: number) {
    for (const k of this.keys.values()) { if (k.p !== k.to || k.glow > .001 || k.hint || k.mat.emissiveIntensity > .001) { k.p = Math.abs(k.p - k.to) < .002 ? k.to : damp(k.p, k.to, k.to ? 55 : 26, dt); k.m.rotation.x = k.p * (k.b ? .052 : .058); k.m.position.y = .8 + (k.b ? .01 : 0) - k.p * .0014; k.glow = k.to ? Math.max(.28, damp(k.glow, .28, 5, dt)) : damp(k.glow, 0, 9, dt); k.mat.emissiveIntensity = Math.max(k.glow * (k.b ? 1.1 : .62), k.hint * (k.b ? 1.1 : .5) * (.75 + .25 * Math.sin(performance.now() / 180))) } }
    if (this.deck) { this.label(); this.dials.forEach((g, i) => { g.rotation.y = damp(g.rotation.y, (.5 - this.deck!.knobs[i].t) * 4.7, 26, dt) }); this.btns.forEach((b, i) => { b.d = damp(b.d, 0, 9, dt); b.m.position.y = .855 - b.d * .005; b.mat.emissiveIntensity = damp(b.mat.emissiveIntensity, this.deck!.buttons[i].on ? 1.5 : .12 + b.d * .6, 18, dt) }) }
    this.pedals.forEach((p, i) => { p.rotation.x = damp(p.rotation.x, this.ped[i] * .16, 25, dt) }); this.wheels[0].rotation.x = damp(this.wheels[0].rotation.x, -this.bend * .35, 20, dt); this.wheels[1].rotation.x = damp(this.wheels[1].rotation.x, .5 - this.mod, 20, dt); this.lamp = damp(this.lamp, 0, 1, dt); if (++this.f % 3 === 0 && (this.lamp > .02 || this.note || this.f % 30 === 0)) this.draw()
  }
}
void grp
