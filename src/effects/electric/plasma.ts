// What ui-vue's `forked` and `filaments` engines share (duplicated there in both files), frame-driven
import { loopLength, onLoop, rimLength, rimPath, type Preset, type Rim, type Setup } from './stage'

export interface Paint { body: string, core: string, glow: CanvasGradient }
/** A rim as these engines walk it: top-left, size, radius and the length the electricity can use */
export interface Ring { x: number, y: number, w: number, h: number, r: number, length: number, open?: boolean }
export interface Field { rim: Ring, level: number, carry: number, time: number }
export interface Timed { age: number, life: number, paint: Paint }
interface Flash extends Timed { rim: Ring, x: number, y: number, point: boolean, quiet: boolean, shake: boolean }
interface Spark extends Timed { x: number, y: number, vx: number, vy: number, size: number, gravity: number }

export const random = (a: number, b: number) => a + Math.random() * (b - a)
export const clamp = (x: number) => Math.min(1, Math.max(0, x))
export const tau = Math.PI * 2

// Keep the relative hue shift in the falloff, away from the white core.
function palette(ctx: CanvasRenderingContext2D, host: HTMLElement, css: string, dark: boolean): Paint {
  const probe = document.createElement('span')
  probe.hidden = true
  host.appendChild(probe)
  const resolve = (value: string) => {
    probe.style.color = value
    return getComputedStyle(probe).color
  }
  const base = resolve(css)
  const body = dark ? base : resolve(`color-mix(in oklab, ${base} 90%, black)`)
  const core = resolve(`color-mix(in oklab, ${base} ${dark ? '19%, white' : '74%, black'})`)
  const halo = resolve(`oklch(from ${base} l c calc(h + ${dark ? 26 : 12}))`)
  probe.remove()
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  glow.addColorStop(0, body)
  glow.addColorStop(0.18, `color-mix(in srgb, ${base} 62%, transparent)`)
  glow.addColorStop(0.48, `color-mix(in srgb, ${halo} 24%, transparent)`)
  glow.addColorStop(1, `color-mix(in srgb, ${halo} 0.1%, transparent)`)
  return { body, core, glow }
}

/** Ages timed items and drops those that have run out */
export function age<T extends Timed>(items: T[], dt: number, pool?: T[]) {
  let n = 0
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!
    item.age += dt
    if (item.age >= item.life) {
      pool?.push(item)
      continue
    }
    items[n++] = item
  }
  items.length = n
}

export function each<T extends Timed>(items: T[], render: (item: T) => void) {
  for (const item of items) if (item.age >= 0) render(item)
}

/** Canvas helpers, sparks, outline flashes and charges round rims; an engine adds its own arcs */
export function createPlasma({ ctx, dpr, color, dark, host }: Setup) {
  const paint = palette(ctx, host, color, dark)
  const sparks: Spark[] = []
  const spare: Spark[] = []
  const flashes: Flash[] = []
  const charges = new Map<Rim, Field>()
  const rings = new WeakMap<Rim, Ring>()
  /** The last point `edge` found, with its outward normal */
  const at = { x: 0, y: 0, nx: 0, ny: 0 }

  function ring(rim: Rim): Ring {
    let g = rings.get(rim)
    if (!g) {
      const r = Math.min(rim.w / 2, rim.h / 2, rim.r)
      g = { x: rim.x, y: rim.y, w: rim.w, h: rim.h, r, length: rimLength(rim.w, rim.h, r, rim.open), open: rim.open }
      rings.set(rim, g)
    }
    return g
  }

  // Walk the rounded perimeter by distance, keeping the outward normal.
  function edge(g: Ring, s: number) {
    const { w, h, r } = g
    const a = w - 2 * r
    const b = h - 2 * r
    const turn = r * Math.PI / 2
    const length = loopLength(w, h, r)
    let d = (onLoop(w, h, r, g.open, s) % length + length) % length
    const sign = d >= length / 2 ? -1 : 1
    if (sign < 0) d -= length / 2
    let x: number, y: number, nx: number, ny: number
    if (d <= a) {
      x = r + d
      y = 0
      nx = 0
      ny = -1
    }
    else if (d >= a + turn && d <= a + turn + b) {
      x = w
      y = r + d - a - turn
      nx = 1
      ny = 0
    }
    else {
      const top = d < a + turn
      const angle = (d - a - turn - (top ? 0 : b)) / (r || 1)
      nx = Math.cos(angle)
      ny = Math.sin(angle)
      x = w - r + nx * r
      y = (top ? r : h - r) + ny * r
    }
    at.x = g.x + (sign > 0 ? x : w - x)
    at.y = g.y + (sign > 0 ? y : h - y)
    at.nx = nx * sign
    at.ny = ny * sign
    return at
  }

  function light(p: Paint, px: number, py: number, radius: number, alpha: number, height = radius) {
    ctx.setTransform(dpr * radius, 0, 0, dpr * height, dpr * px, dpr * py)
    ctx.globalAlpha = clamp(alpha * (dark ? 1 : 0.58))
    ctx.fillStyle = p.glow
    ctx.fillRect(-1, -1, 2, 2)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function stroke(color: string, width: number, alpha: number) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.globalAlpha = clamp(alpha)
    ctx.stroke()
  }

  function plasma(p: Paint, alpha: number, width = 1) {
    stroke(p.body, width * 10, alpha * (dark ? 0.075 : 0.055))
    stroke(p.body, width * 4.5, alpha * (dark ? 0.21 : 0.13))
    stroke(p.body, width * 2.2, alpha * (dark ? 0.58 : 0.45))
    stroke(p.core, width * (dark ? 1 : 1.22), alpha)
  }

  function outline(g: Ring, p: Paint, alpha: number, shift = 0) {
    ctx.beginPath()
    rimPath(ctx, g.x + shift, g.y, g.w, g.h, g.r, g.open)
    plasma(p, alpha)
  }

  function spark(paint: Paint, px: number, py: number, angle: number, speed: number, delay: number, gravity = 145) {
    const item = sparks.length >= 144 ? sparks.shift()! : spare.pop() ?? {} as Spark
    item.paint = paint
    item.x = px
    item.y = py
    item.vx = Math.cos(angle) * speed
    item.vy = Math.sin(angle) * speed
    item.size = random(0.8, 1.7)
    item.gravity = gravity
    item.age = -delay
    item.life = random(0.32, 0.68)
    sparks.push(item)
  }

  function shower(g: Ring, p: Paint, s: number, count: number, speed: number, delay: number) {
    edge(g, s)
    const angle = Math.atan2(at.ny, at.nx)
    const { x, y } = at
    for (let i = 0; i < count; i++) {
      spark(p, x, y, angle + random(-1.26, 1.26), speed * random(0.28, 1), delay + random(0, 0.04))
    }
  }

  function mote(a: Spark) {
    const t = a.age
    const k = Math.exp(-5 * t)
    const px = a.x + a.vx * (1 - k) / 5
    const py = a.y + a.vy * (1 - k) / 5 + a.gravity * t * t / 2
    const fade = 1 - t / a.life
    const heat = fade * (0.83 + 0.17 * Math.sin(t * 64 + a.vx))
    const size = a.size * (0.5 + fade * 0.5)
    light(a.paint, px, py, size * 4.6, heat * 0.78)
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px - a.vx * k * 0.052, py - (a.vy * k + t * a.gravity) * 0.052)
    stroke(a.paint.body, size * 1.8, heat * 0.47)
    stroke(t < 0.17 ? a.paint.core : a.paint.body, size, heat * 1.4)
  }

  const shakeAt = (t: number) => -6 * Math.exp(-t * 9) * Math.sin(t * 55)

  function flash(f: Flash) {
    const fade = (1 - f.age / f.life) ** 1.6
    if (f.point) return light(f.paint, f.x, f.y, 18, fade)
    const strength = f.quiet ? 0.65 : 0.64 + 0.23 * Math.cos(76 * f.age)
    outline(f.rim, f.paint, fade * strength, f.shake ? shakeAt(f.age) : 0)
  }

  /**
   * The part of a trigger both engines share: the flash, and sparks for a tick or a fizzle.
   * Returns whether the engine still has to discharge along the rim.
   */
  function fire(g: Ring, preset: Preset, intensity: number) {
    const px = g.x + g.w / 2
    const py = g.y + g.h / 2
    const point = preset === 'tick'
    const quiet = preset === 'fizzle'
    if (preset !== 'zap') {
      const life = point ? 0.26 : quiet ? 0.34 : 0.46
      if (flashes.length >= 12) flashes.shift()
      flashes.push({ rim: g, paint, x: px, y: py, point, quiet, shake: !quiet && preset === 'jolt', age: 0, life })
    }
    if (point) {
      for (let i = 0; i < Math.round(8 * intensity); i++)
        spark(paint, px, py, random(-2.8, -0.34), random(85, 215), random(0, 0.02), 280)
      return false
    }
    if (quiet) {
      for (let i = 0; i < Math.round(10 * intensity); i++)
        shower(g, paint, random(0, g.length), 1, 72, random(0, 0.09))
      return false
    }
    return true
  }

  function setCharge(rim: Rim, level: number) {
    if (level <= 0) charges.delete(rim)
    else if (charges.has(rim)) charges.get(rim)!.level = clamp(level)
    else charges.set(rim, { rim: ring(rim), level: clamp(level), carry: 0, time: 0 })
  }

  /** Clears and sets up the canvas for a frame */
  function begin() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
    ctx.lineCap = ctx.lineJoin = 'round'
  }

  function clear() {
    flashes.length = sparks.length = spare.length = 0
    charges.clear()
  }

  return {
    ctx, paint, at, sparks, spare, flashes, charges,
    ring, edge, light, plasma, outline, spark, shower, mote, flash, fire, setCharge, begin, clear,
  }
}
