// The colour and outline helpers of ui-vue's electric-sparks overlay.ts, without its canvas sizing and loop
import { loopLength, onLoop, rimPath } from './stage'

export interface Rgb { r: number, g: number, b: number }

/** One colour spread over the temperatures of a discharge, from the core to the last afterglow */
export interface Ink {
  dark: boolean
  rgb: { core: Rgb, hot: Rgb, color: Rgb, deep: Rgb }
  core: string
  hot: string
  color: string
  deep: string
  /** Soft round light, white-hot in the middle */
  sprite: HTMLCanvasElement
}

export interface Geometry {
  w: number
  h: number
  radius: number
  /** Length the electricity can use */
  perimeter: number
  open?: boolean
  /** Top-left of the rim, in points */
  ox: number
  oy: number
  /** Size of the screen, in points */
  cw: number
  ch: number
}

export const JOLT = 0.45
export const rand = (a: number, b: number) => a + Math.random() * (b - a)
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** Damped wobble, first move to the left */
export const shakeAt = (t: number, amp: number) => t < 0 || t > JOLT ? 0 : -amp * Math.exp(-t * 8) * Math.sin(2 * Math.PI * 9 * t)

const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })
const css = (c: Rgb, a = 1) => `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${a})`
const WHITE = { r: 255, g: 255, b: 255 }
const BLACK = { r: 0, g: 0, b: 0 }

/** Turns the hue `k` of the way to `to` degrees, over the shortest side; greys stay grey */
function turn(c: Rgb, to: number, k: number): Rgb {
  const max = Math.max(c.r, c.g, c.b)
  const min = Math.min(c.r, c.g, c.b)
  const span = max - min
  if (span < 12) return c
  const hue = 60 * (max === c.r ? ((c.g - c.b) / span + 6) % 6 : max === c.g ? (c.b - c.r) / span + 2 : (c.r - c.g) / span + 4)
  const next = (hue + (((to - hue + 540) % 360) - 180) * k + 360) % 360
  const channel = (n: number) => {
    const q = (n + next / 60) % 6
    return max - span * Math.max(0, Math.min(q, 4 - q, 1))
  }
  return { r: channel(5), g: channel(3), b: channel(1) }
}

export function makeInk(base: Rgb, dark: boolean): Ink {
  // Pale dark-mode tints look like chalk once light adds up, so deepen them first
  const top = Math.max(base.r, base.g, base.b)
  const pure = (c: number) => Math.max(0, top - (top - c) * 1.3)
  const color = dark ? { r: pure(base.r), g: pure(base.g), b: pure(base.b) } : base
  // Warm colours heat up to yellow and cool to red, cold ones go from cyan to violet
  const warm = color.r >= color.b
  const hotHue = turn(color, warm ? 48 : 190, warm ? 0.3 : 0.45)
  const deepHue = turn(color, warm ? 350 : 268, 0.5)
  const rgb = dark
    ? { core: mix(hotHue, WHITE, 0.88), hot: mix(hotHue, WHITE, 0.3), color, deep: mix(deepHue, BLACK, 0.12) }
    : { core: mix(color, BLACK, 0.38), hot: mix(color, BLACK, 0.12), color, deep: deepHue }
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 64
  const c = sprite.getContext('2d')
  if (c) {
    const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, css(rgb.core, dark ? 1 : 0.8))
    grad.addColorStop(0.1, css(rgb.hot, 0.75))
    grad.addColorStop(0.28, css(color, 0.3))
    grad.addColorStop(0.6, css(rgb.deep, 0.08))
    grad.addColorStop(1, css(rgb.deep, 0))
    c.fillStyle = grad
    c.fillRect(0, 0, 64, 64)
  }
  return { dark, rgb, core: css(rgb.core), hot: css(rgb.hot), color: css(color), deep: css(rgb.deep), sprite }
}

export interface EdgePoint { x: number, y: number, nx: number, ny: number }

/** Point and outward normal at arc length `s`, clockwise from the top-left; reuses `out` */
export function edgeAt(g: Geometry, s: number, out: EdgePoint): EdgePoint {
  const { w, h, radius: r } = g
  const arc = (Math.PI / 2) * r
  const across = w - 2 * r
  const down = h - 2 * r
  const loop = loopLength(w, h, r)
  let d = ((onLoop(w, h, r, g.open, s) % loop) + loop) % loop
  let i = 0
  for (; i < 7; i++) {
    const seg = i % 2 ? arc : i % 4 ? down : across
    if (d <= seg) break
    d -= seg
  }
  let x = 0
  let y = 0
  let nx = 0
  let ny = 0
  if (i % 2) {
    const a = ((i - 1) / 2 - 1) * (Math.PI / 2) + (r ? d / r : 0)
    nx = Math.cos(a)
    ny = Math.sin(a)
    x = (i === 1 || i === 3 ? w - r : r) + nx * r
    y = (i === 1 || i === 7 ? r : h - r) + ny * r
  }
  else if (i === 0) { x = r + d; ny = -1 }
  else if (i === 2) { x = w; y = r + d; nx = 1 }
  else if (i === 4) { x = w - r - d; y = h; ny = 1 }
  else { y = h - r - d; nx = -1 }
  out.x = g.ox + x
  out.y = g.oy + y
  out.nx = nx
  out.ny = ny
  return out
}

/** Outline path of the rim, grown by `grow` points */
export function outline(ctx: CanvasRenderingContext2D, g: Geometry, dx = 0, grow = 0) {
  ctx.beginPath()
  rimPath(ctx, g.ox + dx - grow, g.oy - grow, g.w + grow * 2, g.h + grow * 2, g.radius + grow, g.open)
}

/** Draws the ink's light sprite around a point */
export function light(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, radius: number, alpha: number) {
  if (alpha <= 0.004) return
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.drawImage(ink.sprite, x - radius, y - radius, radius * 2, radius * 2)
}
