// A thunderstorm over the whole screen, in the manner of the return-stroke engine but sky-sized
import { resolveColor } from './engine-arcs'
import { createBloom } from './glow'
import { clamp01, light, makeInk, rand, type Ink } from './ink'
import type { Setup } from './stage'

/** An area bolts steer round, in points */
export interface Zone { l: number, t: number, r: number, b: number }

export interface StormOptions {
  /** 0: bolts fall nearly straight down; 1: they cut steeply across the screen */
  angle: number
  /** How much the bolts fork, 0–2 */
  branches: number
  avoid: Zone[]
}

interface Channel {
  /** x, y pairs */
  pts: number[]
  depth: number
  /** Part of the leader's time in which this channel grows */
  from: number
  to: number
  beads: number[]
}

interface Bolt {
  channels: Channel[]
  age: number
  lead: number
  strokes: { at: number, power: number }[]
  /** 1 for a bolt close by, less for a distant one: thinner, dimmer, shorter */
  near: number
  /** Where it leaves the cloud, and the middle of its main channel */
  x0: number
  y0: number
  x: number
  y: number
  end: number
}

/** Seconds the main channel glows on after its last stroke */
const AFTERGLOW = 1.1
const MAX_BOLTS = 12
const SIZE = [1, 0.55, 0.38, 0.28]
/** Branches flash dimmer than the main channel */
const HEAT = [1, 0.55, 0.35, 0.25]

const beads = () => Array.from({ length: 10 }, (_, i) => i % 2 ? rand(0.4, 2.2) : rand(0.3, 1.8) ** 2)

export function createStorm({ ctx, dpr, width: w, height: h, color, dark, host }: Setup, o: StormOptions) {
  let bolts: Bolt[] = []
  const bloom = createBloom()
  const ink: Ink = makeInk(resolveColor(host, color) ?? { r: 96, g: 165, b: 250 }, dark)

  const hits = (x: number, y: number, m: number) => o.avoid.find(z => x > z.l - m && x < z.r + m && y > z.t - m && y < z.b + m)

  /** A jagged channel that keeps to its heading, forks, and steers down and outward round the areas it avoids */
  function grow(out: Channel[], x: number, y: number, heading: number, length: number, bottom: number, depth: number, from: number, to: number, near: number) {
    const pts = [x, y]
    const step = (depth ? 5 : 7) * (0.6 + 0.4 * near)
    const n = Math.max(3, Math.round(length / step))
    let a = heading
    let aim = heading
    for (let i = 1; i <= n; i++) {
      const zone = hits(x + Math.cos(heading) * step * 5, y + Math.sin(heading) * step * 5, 12)
      aim = zone ? Math.PI / 2 + (x < (zone.l + zone.r) / 2 ? 0.45 : -0.45) : aim + (heading - aim) * 0.12
      a += (aim - a) * 0.3 + rand(-0.42, 0.42) + (Math.random() < 0.14 ? rand(-0.8, 0.8) : 0)
      let nx = x + Math.cos(a) * step
      let ny = y + Math.sin(a) * step
      if (hits(nx, ny, 4)) {
        if (depth) break
        a = aim
        nx = x + Math.cos(a) * step
        ny = y + Math.sin(a) * step
        if (hits(nx, ny, 0)) break
      }
      x = nx
      y = ny
      pts.push(x, y)
      if (x < -30 || x > w + 30 || y > bottom) break
      const u = i / n
      const chance = [0.05, 0.03, 0.015][depth] ?? 0
      if (u < 0.85 && Math.random() < chance * o.branches * near) {
        // Branches lean away from the channel but keep falling
        const fork = Math.max(0.35, Math.min(Math.PI - 0.35, a + (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.9)))
        const at = from + (to - from) * u
        grow(out, x, y, fork, length * (1 - u) * rand(0.15, 0.45), bottom, depth + 1, at, at + (1 - at) * rand(0.5, 0.9), near)
      }
    }
    out.push({ pts, depth, from, to, beads: beads() })
  }

  /**
   * A bolt from the top corners or the sides, never straight under the status bar or the date.
   * `near` sets its size and brightness, `lead` the time its leader takes to come down.
   */
  function strike(near: number, lead: number, delay = 0) {
    if (bolts.length >= MAX_BOLTS) bolts.shift()
    const dir = Math.random() < 0.5 ? 1 : -1
    const tilt = rand(0.12, 0.36) + o.angle * rand(0.35, 0.7)
    const side = Math.random() < 0.15 + 0.45 * o.angle
    const x0 = side ? (dir > 0 ? -4 : w + 4) : dir > 0 ? rand(0.02, 0.16) * w : rand(0.84, 0.98) * w
    const y0 = side ? rand(0.03, near < 0.7 ? 0.18 : 0.32) * h : -4
    const bottom = near < 0.7 ? rand(0.25, 0.55) * h : rand(0.8, 1.08) * h
    const heading = Math.PI / 2 - dir * Math.min(1.25, tilt + (side ? 0.2 : 0))
    const channels: Channel[] = []
    grow(channels, x0, y0, heading, (bottom - y0) * 1.9, bottom, 0, 0, 1, near)
    const strokes = [{ at: lead, power: 1 }]
    let at = lead
    const again = near < 0.7 ? Math.floor(rand(0, 2)) : Math.floor(rand(1, 4))
    for (let i = 0; i < again; i++) {
      at += rand(0.07, 0.16)
      strokes.push({ at, power: rand(0.45, 0.9) })
    }
    const main = channels[channels.length - 1]!.pts
    const mid = Math.floor(main.length / 4) * 2
    bolts.push({ channels, age: -delay, lead, strokes, near, x0, y0, x: main[mid]!, y: main[mid + 1]!, end: at + AFTERGLOW * (near < 0.7 ? 0.5 : 1) })
  }

  /** Brightness of the strokes at age `t`, as the first stroke and all of them together */
  function flashOf(k: Bolt, t: number, fall: number) {
    let all = 0
    let first = 0
    for (const s of k.strokes) {
      if (t < s.at) continue
      const level = s.power * Math.exp(-(t - s.at) / fall)
      all += level
      if (!first) first = level
    }
    return { all, first }
  }

  function path(pts: number[], part: number) {
    const last = pts.length / 2 - 1
    const end = last * part
    ctx.moveTo(pts[0]!, pts[1]!)
    for (let i = 1; i <= end; i++) ctx.lineTo(pts[i * 2]!, pts[i * 2 + 1]!)
    const i = Math.floor(end)
    if (i < last) {
      const f = end - i
      ctx.lineTo(pts[i * 2]! + (pts[i * 2 + 2]! - pts[i * 2]!) * f, pts[i * 2 + 1]! + (pts[i * 2 + 3]! - pts[i * 2 + 1]!) * f)
    }
  }

  function stroke(style: string, width: number, alpha: number) {
    if (alpha <= 0.01) return
    ctx.strokeStyle = style
    ctx.lineWidth = width
    ctx.globalAlpha = Math.min(1, alpha)
    ctx.stroke()
  }

  function drawBolt(k: Bolt) {
    const { age: t, lead, near } = k
    const dim = near * near
    if (t < lead) {
      // The stepped leader feels its way down in jumps
      const f = Math.min(1, Math.ceil(t / 0.022) * 0.022 / lead)
      for (const c of k.channels) {
        const part = clamp01((f - c.from) / (c.to - c.from))
        if (part <= 0) continue
        const size = SIZE[c.depth]! * near
        ctx.beginPath()
        path(c.pts, part)
        stroke(ink.color, 3 * size, 0.22 * dim)
        stroke(ink.hot, 1 * size, 0.55 * dim)
        if (part < 1) {
          const i = Math.floor((c.pts.length / 2 - 1) * part) * 2
          light(ctx, ink, c.pts[i]!, c.pts[i + 1]!, 7 * size + 3, 0.8 * dim)
        }
      }
      return
    }
    const { all, first } = flashOf(k, t, 0.05)
    const since = t - lead
    const last = k.strokes[k.strokes.length - 1]!.at
    const cool = Math.exp(-Math.max(0, t - last) / 0.4) * clamp01((k.end - t) / 0.3)
    for (const c of k.channels) {
      const main = c.depth === 0
      const hot = dim * HEAT[c.depth]! * (main ? all : first + (all - first) * 0.25 * (c.depth === 1 ? 1 : 0))
      const size = SIZE[c.depth]! * near
      ctx.beginPath()
      path(c.pts, 1)
      stroke(ink.color, 16 * size, hot * 0.09)
      stroke(ink.color, 6 * size, hot * 0.26)
      stroke(ink.hot, 2.8 * size, hot * 0.6)
      // What stays on the eye after the flash breaks up into beads as the channel cools
      const after = cool * dim * (main ? 1 : c.depth === 1 ? 0.45 : 0.2)
      if (after > 0.01) {
        if (since > 0.12) {
          const bead = Math.max(0.6, 14 - since * 9)
          const gap = (since - 0.12) * 10
          ctx.setLineDash(c.beads.map((b, i) => b * (i % 2 ? gap : bead)))
        }
        stroke(since > 0.5 ? ink.deep : ink.color, 3 * size, after * 0.55)
        stroke(ink.hot, 1.1 * size, after * 0.75)
        ctx.setLineDash([])
      }
      stroke(ink.core, 1.7 * size, hot * 1.5)
    }
    const main = k.channels[k.channels.length - 1]!.pts
    const n = main.length
    light(ctx, ink, main[n - 2]!, main[n - 1]!, 26 * near, all * dim * 0.7)
    light(ctx, ink, k.x0, k.y0, 40 * near, all * dim * 0.5)
  }

  return {
    strike,
    step(dt: number) {
      for (const k of bolts) k.age += dt
      bolts = bolts.filter(k => k.age < k.end)
    },
    draw(dt: number) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (const k of bolts) if (k.age >= 0) drawBolt(k)
      bloom.apply(ctx, Math.max(dt, 0.001), dark, dark ? 0.7 : 0.5, 0.12)
    },
    /** Lights the sky behind everything when a bolt strikes: the cloud it left, the air round it and the whole screen a little */
    flash(target: CanvasRenderingContext2D, strength: number) {
      if (!(strength > 0)) return
      const { r, g, b } = ink.rgb.hot
      const rgb = `${r | 0},${g | 0},${b | 0}`
      target.setTransform(dpr, 0, 0, dpr, 0, 0)
      target.globalCompositeOperation = dark ? 'lighter' : 'source-over'
      for (const k of bolts) {
        if (k.age < k.lead) continue
        const level = flashOf(k, k.age, 0.09).all * k.near ** 3 * strength
        if (level < 0.01) continue
        target.globalAlpha = Math.min(1, level * 0.08)
        target.fillStyle = `rgb(${rgb})`
        target.fillRect(0, 0, w, h)
        for (const [x, y, radius, alpha] of [[k.x, k.y, Math.max(w, h) * 0.6, 0.3], [k.x0, k.y0, w * 0.7, 0.45]] as const) {
          const grad = target.createRadialGradient(x, y, 0, x, y, radius)
          grad.addColorStop(0, `rgba(${rgb},1)`)
          grad.addColorStop(1, `rgba(${rgb},0)`)
          target.globalAlpha = Math.min(1, level * alpha)
          target.fillStyle = grad
          target.fillRect(0, 0, w, h)
        }
      }
      target.globalCompositeOperation = 'source-over'
      target.globalAlpha = 1
    },
    clear() {
      bolts = []
      bloom.clear()
    },
  }
}

export type Storm = ReturnType<typeof createStorm>
