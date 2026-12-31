/** Small shared helpers: events, DOM, maths, saved settings. */
type Fn = (d: any) => void
const subs = new Map<string, Set<Fn>>()
export const on = (e: string, f: Fn) => { (subs.get(e) ?? subs.set(e, new Set()).get(e)!).add(f); return () => { subs.get(e)?.delete(f) } }
export const emit = (e: string, d?: any) => { subs.get(e)?.forEach(f => f(d)) }

type Kid = Node | string | number | null | undefined | false | Kid[]
/** h('button.primary#id', { onclick, aria-label }, ...children) */
export function h<T extends HTMLElement = HTMLElement>(sel: string, props?: Record<string, any> | null, ...kids: Kid[]): T {
  const [, tag, rest] = sel.match(/^([a-z0-9]*)(.*)$/i)!
  const el = document.createElement(tag || 'div') as T
  for (const m of rest.matchAll(/([.#])([\w-]+)/g)) m[1] === '.' ? el.classList.add(m[2]) : (el.id = m[2])
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) a.startsWith('--') ? el.style.setProperty(a, String(b)) : ((el.style as any)[a] = b)
    else if (k === 'html') el.innerHTML = v
    else if (k in el && !k.includes('-') && k !== 'list' && k !== 'role') (el as any)[k] = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  add(el, kids); return el
}
export function add(el: Node, kids: Kid[]) { for (const k of kids) { if (k === null || k === undefined || k === false) continue; if (Array.isArray(k)) add(el, k); else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k))) } }
export const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t) }
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt))
export const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
export const uid = () => Math.random().toString(36).slice(2, 10)
export const mod = (a: number, n: number) => ((a % n) + n) % n
/** Seeded random numbers, so generated parts are repeatable. */
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
export const interp = (x: number, xs: number[], ys: number[]) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return lerp(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1])); return ys[ys.length - 1] }

const KEY = 'backline.v1' // the app's first name: kept, so progress from before the rename stays
export const settings = Object.assign({
  bpm: 100, volume: .85, quality: 'auto' as 'auto' | 'high' | 'medium' | 'low', venue: 'arena', vel: .75, latency: 0, name: '', leftHanded: false, reducedFlash: matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  xp: 0, best: {} as Record<string, number>, stars: {} as Record<string, number>, done: {} as Record<string, number>, badges: {} as Record<string, number>, days: [] as string[], count: {} as Record<string, number>, seen: {} as Record<string, number>, met: {} as any, met2: null as any, chords: {} as Record<string, string[]>, daily: {} as Record<string, number>, showKeys: true,
}, (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} } })())
let t: any
export const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* storage is full or blocked */ } }, 300) }

let toastBox: HTMLElement | null = null
export function toast(msg: string, kind = '', ms = 3200) {
  toastBox ??= document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }))
  const t = h('div.toast' + (kind ? '.' + kind : ''), null, msg); toastBox.append(t)
  while (toastBox.children.length > 3) toastBox.firstChild!.remove()
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300) }, ms)
}
export function download(b: Blob, name: string) { const a = h<HTMLAnchorElement>('a', { href: URL.createObjectURL(b), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000) }
