/** Materials and modelling helpers shared by all instruments. Sizes are in metres. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { rng } from '../core/util'
export { THREE }
const B = import.meta.env.BASE_URL, TL = new THREE.TextureLoader(), tc = new Map<string, THREE.Texture>()
export function tex(n: string, k: 'd' | 'n' | 'r', rep: [number, number] = [1, 1], rot = 0) { const id = n + k + rep + rot; let t = tc.get(id); if (!t) { t = TL.load(`${B}tex/${n}_${k}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.rotation = rot; t.anisotropy = 8; if (k === 'd') t.colorSpace = THREE.SRGBColorSpace; tc.set(id, t) } return t }
export const M = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o)
export const surf = (n: string, rep: [number, number], o: THREE.MeshPhysicalMaterialParameters = {}, rot = 0) => M({ map: tex(n, 'd', rep, rot), normalMap: tex(n, 'n', rep, rot), roughnessMap: tex(n, 'r', rep, rot), ...o })
export const chrome = M({ color: '#d9dde2', metalness: 1, roughness: .12 }), steel = M({ color: '#a9adb3', metalness: 1, roughness: .32 }), black = M({ color: '#0c0c0e', roughness: .42 }), rubber = M({ color: '#111113', roughness: .85 }), gold = M({ color: '#d8a748', metalness: 1, roughness: .2 }), blackChrome = M({ color: '#23252a', metalness: 1, roughness: .2 }), plasticWhite = M({ color: '#efece3', roughness: .3, clearcoat: .5 }), felt = M({ color: '#8a2020', roughness: 1 })
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], sh = true) => { const x = new THREE.Mesh(g, m); x.position.set(...p); x.rotation.set(...r); x.castShadow = x.receiveShadow = sh; return x }
export const rbox = (w: number, h: number, d: number, r = .004, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.02, h / 2.02, d / 2.02))
/** Turned shape from [radius, height] points. The surface always faces outwards, whichever way the points run. */
export const lathe = (p: [number, number][], n = 64, a = 0, b = Math.PI * 2) => { let s = 0; for (let i = 1; i < p.length; i++) s += (p[i][0] + p[i - 1][0]) * (p[i][1] - p[i - 1][1]); return new THREE.LatheGeometry((s < 0 ? [...p].reverse() : p).map(q => new THREE.Vector2(q[0], q[1])), n, a, b) }
export const cyl = (r: number, h: number, n = 20, r2 = r) => new THREE.CylinderGeometry(r, r2, h, n)
const Y = new THREE.Vector3(0, 1, 0)
/** A rod between two points. */
export function rod(a: number[], b: number[], r: number, m: THREE.Material, n = 12) { const A = new THREE.Vector3(...a as [number, number, number]), C = new THREE.Vector3(...b as [number, number, number]), d = C.clone().sub(A), x = mesh(cyl(r, d.length(), n), m); x.position.copy(A).add(C).multiplyScalar(.5); x.quaternion.setFromUnitVectors(Y, d.normalize()); return x }
export const grp = (...k: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...k); return g }
export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }
/** Fine lathe grooves plus hammer marks, for cymbals. */
export const grooves = () => { const t = tc.get('grooves') ?? canvasTex(1024, 512, (c, w, h) => { const r = rng(5), im = c.createImageData(w, h); const rows = Array.from({ length: h }, () => 110 + r() * 70); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = rows[y] + (r() - .5) * 8; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255 } c.putImageData(im, 0, 0); for (let i = 0; i < 520; i++) { const x = r() * w, y = r() * h, q = 7 + r() * 13, g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, `rgba(${r() > .5 ? '30,30,30' : '225,225,225'},.3)`); g.addColorStop(1, 'rgba(128,128,128,0)'); c.fillStyle = g; c.fillRect(x - q, y - q, q * 2, q * 2) } }, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; tc.set('grooves', t); return t }
/** A spring that is knocked and settles. */
export class Spring { x = 0; v = 0; constructor(public k = 220, public d = 5) {} step(dt: number) { const n = Math.max(1, Math.ceil(dt / .008)); for (let i = 0; i < n; i++) { const h = dt / n; this.v += (-this.k * this.x - this.d * this.v) * h; this.x += this.v * h } return this.x } }
export const FONT = "'Big Shoulders Display Variable','Arial Narrow',sans-serif"
