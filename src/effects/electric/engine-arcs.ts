// Port of ui-vue's electric-sparks `arcs` engine (useSparks.ts), frame-driven: `step` simulates, `draw` only paints
import { loopLength, onLoop, rimLength, rimPath, type Engine, type Preset, type Rim, type Setup } from './stage'

interface Rgb { r: number, g: number, b: number }
interface Paint { color: Rgb, core: Rgb }
interface Pt { x: number, y: number }
interface EdgePoint extends Pt { nx: number, ny: number }

interface Geometry {
  w: number
  h: number
  radius: number
  /** Length the electricity can use */
  perimeter: number
  open?: boolean
  /** Top-left of the rim, in points */
  ox: number
  oy: number
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  width: number
  ember: boolean
  gravity: number
  paint: Paint
  /** Ember flicker for the current step */
  dim: boolean
}

interface Arc {
  g: Geometry
  start: number
  length: number
  dir: 1 | -1
  /** How far the head travels, in arc lengths */
  crawl: number
  jitter: number
  delay: number
  age: number
  life: number
  fork: number
  points: Pt[]
  paint: Paint
  /** Dropped out for the current step, so the lightning flickers */
  hidden: boolean
}

interface Edge {
  g: Geometry
  kind: 'flicker' | 'glow'
  age: number
  life: number
  /** Shake amplitude in points, 0 for none */
  shake: number
  paint: Paint
}

interface Charge {
  level: number
  g: Geometry
  base: Paint
  shimmer: number
  /** Fractional spawns carried to the next step */
  carryArcs: number
  carrySparks: number
}

interface Glow extends Pt {
  radius: number
  age: number
  life: number
  paint: Paint
}

const GRAVITY = 320
const DRAG = 3.2
const FLICKER = 0.26
const JOLT = 0.45
// Stepped on/off levels for the edge flicker, one per 30 ms
const FLICKER_STEPS = [1, 0.25, 0.9, 0.5, 1, 0.15, 0.75, 0.35, 0.6]
const WHITE = { r: 255, g: 255, b: 255 }
const BLACK = { r: 0, g: 0, b: 0 }

const rand = (a: number, b: number) => a + Math.random() * (b - a)
const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })
const rgba = (c: Rgb, a: number) => `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${Math.max(0, Math.min(1, a))})`

/** Damped wobble, first move to the left */
const shakeAt = (t: number, amp: number) => -amp * Math.exp(-t * 8) * Math.sin(2 * Math.PI * 9 * t)

/** Resolves any CSS colour to RGB by painting it */
export function resolveColor(host: Element, css: string): Rgb | undefined {
  const probe = document.createElement('span')
  probe.style.color = css
  probe.style.display = 'none'
  host.appendChild(probe)
  const computed = getComputedStyle(probe).color
  probe.remove()
  if (!computed) return undefined
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!c) return undefined
  c.fillStyle = '#000'
  c.fillStyle = computed
  c.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data
  return a ? { r: r!, g: g!, b: b! } : undefined
}

/** Point and outward normal at arc length `s` along a rounded rect, clockwise from the top-left */
function edgeAt(g: Geometry, s: number): EdgePoint {
  const { w, h, radius: r } = g
  const arc = (Math.PI / 2) * r
  const segs = [w - 2 * r, arc, h - 2 * r, arc, w - 2 * r, arc, h - 2 * r, arc]
  const loop = loopLength(w, h, r)
  let d = ((onLoop(w, h, r, g.open, s) % loop) + loop) % loop
  let i = 0
  while (i < 7 && d > segs[i]!) d -= segs[i++]!
  const corner = (cx: number, cy: number, from: number) => {
    const a = from + (r ? d / r : 0)
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) }
  }
  switch (i) {
    case 0: return { x: r + d, y: 0, nx: 0, ny: -1 }
    case 1: return corner(w - r, r, -Math.PI / 2)
    case 2: return { x: w, y: r + d, nx: 1, ny: 0 }
    case 3: return corner(w - r, h - r, 0)
    case 4: return { x: w - r - d, y: h, nx: 0, ny: 1 }
    case 5: return corner(r, h - r, Math.PI / 2)
    case 6: return { x: 0, y: h - r - d, nx: -1, ny: 0 }
    default: return corner(r, r, Math.PI)
  }
}

/** Sparks, crawling arcs and edge flickers round a rim */
export function createArcs({ ctx, dpr, color: css, dark, host }: Setup): Engine {
  let sparks: Spark[] = []
  let arcs: Arc[] = []
  let edges: Edge[] = []
  let glows: Glow[] = []
  const charges = new Map<Rim, Charge>()
  const shapes = new WeakMap<Rim, Geometry>()
  let frame = 0
  const color = resolveColor(host, css) ?? { r: 96, g: 165, b: 250 }
  const base = paintOf(color)

  function measure(rim: Rim): Geometry {
    let g = shapes.get(rim)
    if (!g) {
      const radius = Math.min(rim.r, rim.w / 2, rim.h / 2)
      g = { w: rim.w, h: rim.h, radius, perimeter: rimLength(rim.w, rim.h, radius, rim.open), open: rim.open, ox: rim.x, oy: rim.y }
      shapes.set(rim, g)
    }
    return g
  }

  function paintOf(color: Rgb): Paint {
    return { color, core: dark ? mix(color, WHITE, 0.85) : mix(color, BLACK, 0.3) }
  }

  /** A spark leaving the outline at arc length `s`, mostly along the normal */
  function shard(g: Geometry, s: number, paint: Paint, speed: [number, number], life: [number, number], width: [number, number], gravity: number, scatter = 0.7) {
    const p = edgeAt(g, s)
    const v = rand(...speed)
    const side = rand(-scatter, scatter)
    sparks.push({
      x: g.ox + p.x, y: g.oy + p.y,
      vx: (p.nx - p.ny * side) * v,
      vy: (p.ny + p.nx * side) * v,
      age: -rand(0, 0.05),
      life: rand(...life),
      width: rand(...width),
      ember: false,
      gravity,
      paint,
      dim: false,
    })
  }

  function spawnBurst(g: Geometry, paint: Paint, intensity: number) {
    const count = Math.round(30 * intensity)
    const pick = () => rand(0, g.perimeter)
    for (let i = 0; i < count; i++) {
      if (Math.random() < 0.18) {
        const p = edgeAt(g, pick())
        const v = rand(40, 120)
        sparks.push({
          x: g.ox + p.x, y: g.oy + p.y,
          vx: p.nx * v, vy: p.ny * v - rand(0, 80),
          age: -rand(0, 0.06), life: rand(0.7, 1.1), width: rand(1.4, 2.2),
          ember: true, gravity: 0.35, paint, dim: false,
        })
      }
      else {
        shard(g, pick(), paint, [140, 460], [0.25, 0.6], [1, 1.8], 1)
        sparks[sparks.length - 1]!.vy -= rand(0, 80)
      }
    }
    for (let i = 0; i < Math.max(1, Math.round(5 * intensity)); i++) {
      arcs.push(arc(g, paint, pick(), rand(18, 56), { crawl: 1.6, delay: rand(0, 0.09), life: rand(0.07, 0.17) }))
    }
  }

  function arc(g: Geometry, paint: Paint, start: number, length: number, o: { crawl: number, delay: number, life: number, jitter?: number, fork?: number }): Arc {
    return {
      g, start, length, paint,
      dir: Math.random() < 0.5 ? 1 : -1,
      crawl: o.crawl,
      jitter: o.jitter ?? 3.2,
      delay: o.delay,
      age: 0,
      life: o.life,
      fork: o.fork ?? (Math.random() < 0.45 ? rand(8, 22) : 0),
      points: [],
      hidden: false,
    }
  }

  /** Lightning around the whole outline in overlapping pieces, plus shards */
  function spawnTrace(g: Geometry, paint: Paint, intensity: number) {
    const pieces = Math.max(4, Math.round(g.perimeter / 46))
    const step = g.perimeter / pieces
    for (let i = 0; i < pieces; i++) {
      arcs.push(arc(g, paint, i * step + rand(-6, 6), step * rand(1.1, 1.5), {
        crawl: 0.35, delay: rand(0, 0.05), life: rand(0.14, 0.24), jitter: 2.6, fork: Math.random() < 0.3 ? rand(6, 16) : 0,
      }))
    }
    const count = Math.round(rand(10, 15) * intensity)
    for (let i = 0; i < count; i++) shard(g, rand(0, g.perimeter), paint, [90, 280], [0.22, 0.48], [1, 1.6], 0.3, 0.5)
    for (let i = 0; i < 3; i++) {
      const p = edgeAt(g, rand(0, g.perimeter))
      glows.push({ x: g.ox + p.x, y: g.oy + p.y, radius: rand(5, 8), age: -rand(0, 0.08), life: rand(0.18, 0.3), paint })
    }
  }

  function spawnZap(g: Geometry, paint: Paint) {
    const s = rand(0, g.perimeter)
    for (let i = 0; i < 2; i++) {
      arcs.push(arc(g, paint, s + rand(-16, 16), rand(22, 40), { crawl: 0.8, delay: rand(0, 0.04), life: rand(0.1, 0.16), jitter: 3, fork: Math.random() < 0.4 ? rand(6, 12) : 0 }))
    }
    for (let i = 0; i < 4; i++) shard(g, s + rand(-12, 12), paint, [80, 200], [0.18, 0.32], [1, 1.4], 0.3, 0.6)
    const p = edgeAt(g, s)
    glows.push({ x: g.ox + p.x, y: g.oy + p.y, radius: 9, age: 0, life: 0.16, paint })
  }

  /** A fan of sparks thrown up from a point, with a flash */
  function spawnTick(x: number, y: number, paint: Paint, intensity: number) {
    const count = Math.max(3, Math.round(8 * intensity))
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + rand(-1.3, 1.3)
      const v = rand(110, 280)
      sparks.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        age: -rand(0, 0.025),
        life: rand(0.22, 0.42),
        width: rand(1.1, 1.7),
        ember: false,
        gravity: 1,
        paint,
        dim: false,
      })
    }
    glows.push({ x, y, radius: 14, age: 0, life: 0.16, paint })
  }

  /** New jittered polyline along the edge; its head moves with age, so the arc crawls */
  function rollArc(a: Arc, local: number) {
    const { g } = a
    const progress = Math.min(1, local / a.life)
    const head = a.start + a.dir * a.length * progress * a.crawl
    const pts: Pt[] = []
    const steps = Math.max(4, Math.round(a.length / 5))
    for (let i = 0; i <= steps; i++) {
      const p = edgeAt(g, head - a.dir * (a.length * i) / steps)
      const j = i === 0 || i === steps ? 0 : rand(-a.jitter, a.jitter)
      pts.push({ x: p.x + p.nx * j, y: p.y + p.ny * j })
    }
    a.points = pts
    if (a.fork) {
      const p = edgeAt(g, head)
      const forkPts = [{ x: p.x, y: p.y }]
      for (let i = 1; i <= 3; i++) {
        const t = (a.fork * i) / 3
        forkPts.push({ x: p.x + p.nx * t + rand(-4, 4), y: p.y + p.ny * t + rand(-4, 4) })
      }
      a.points.push({ x: NaN, y: NaN }, ...forkPts)
    }
  }

  function strokePoly(ox: number, oy: number, pts: Pt[]) {
    ctx.beginPath()
    let pen = false
    for (const p of pts) {
      if (Number.isNaN(p.x)) {
        pen = false
        continue
      }
      if (pen) ctx.lineTo(ox + p.x, oy + p.y)
      else ctx.moveTo(ox + p.x, oy + p.y)
      pen = true
    }
    ctx.stroke()
  }

  /** Wide colour glow, a colour body and a bright core */
  function strokeBolt(paint: Paint, level: number, path: () => void) {
    const passes: [Rgb, number, number][] = dark
      ? [[paint.color, 0.22, 9], [paint.color, 0.55, 3.2], [paint.core, 1, 1.3]]
      : [[paint.color, 0.14, 6], [paint.core, 1, 1.6]]
    for (const [c, a, w] of passes) {
      ctx.strokeStyle = rgba(c, level * a)
      ctx.lineWidth = w
      path()
    }
  }

  function drawEdge(e: Edge) {
    const { g } = e
    const t = e.age
    const level = e.kind === 'glow'
      ? Math.max(0, 1 - t / e.life) ** 2
      : FLICKER_STEPS[Math.floor(t / 0.03) % FLICKER_STEPS.length]! * (1 - t / e.life)
    if (level <= 0) return
    const dx = e.shake ? shakeAt(t, e.shake) : 0
    ctx.beginPath()
    rimPath(ctx, g.ox + dx, g.oy, g.w, g.h, g.radius, g.open)
    ctx.strokeStyle = rgba(e.paint.color, level * (dark ? 0.3 : 0.2))
    ctx.lineWidth = 7
    ctx.stroke()
    ctx.strokeStyle = rgba(e.paint.core, level * 0.9)
    ctx.lineWidth = 1.25
    ctx.stroke()
  }

  const chargePaint = (c: Charge): Paint => ({ color: c.base.color, core: dark ? mix(c.base.core, WHITE, c.level) : c.base.core })

  /** Arcs and sparks whose rate, length and brightness follow the level */
  function stepCharge(c: Charge, dt: number) {
    const { g, level: l } = c
    const paint = chargePaint(c)
    c.shimmer = rand(0.8, 1)
    c.carryArcs += dt * (6 + 90 * l * l)
    while (c.carryArcs >= 1) {
      c.carryArcs--
      arcs.push(arc(g, paint, rand(0, g.perimeter), rand(14, 24 + 50 * l), { crawl: 0.6, delay: 0, life: rand(0.07, 0.14), jitter: 2 + 3 * l, fork: Math.random() < 0.4 * l ? rand(6, 16) : 0 }))
    }
    c.carrySparks += dt * (12 + 220 * l * l)
    while (c.carrySparks >= 1) {
      c.carrySparks--
      shard(g, rand(0, g.perimeter), paint, [80 + 160 * l, 180 + 320 * l], [0.18, 0.35 + 0.25 * l], [1, 1.3 + 0.9 * l], 0.6)
    }
  }

  /** Steady outline glow under the charge */
  function drawCharge(c: Charge) {
    const { g, level: l } = c
    const paint = chargePaint(c)
    ctx.beginPath()
    rimPath(ctx, g.ox, g.oy, g.w, g.h, g.radius, g.open)
    ctx.strokeStyle = rgba(paint.color, (0.08 + 0.4 * l) * c.shimmer * (dark ? 1 : 0.7))
    ctx.lineWidth = 3 + 7 * l
    ctx.stroke()
    ctx.strokeStyle = rgba(paint.core, (0.25 + 0.65 * l) * c.shimmer)
    ctx.lineWidth = 1.2
    ctx.stroke()
  }

  function step(dt: number) {
    frame++
    for (const e of edges) e.age += dt
    for (const p of glows) p.age += dt
    for (const c of charges.values()) stepCharge(c, dt)
    for (const a of arcs) {
      a.age += dt
      const local = a.age - a.delay
      if (local < 0 || local > a.life) continue
      // Hold the shape for two steps at a time: reads as crackle, not wobble
      if (!a.points.length || frame % 2 === 0) rollArc(a, local)
      a.hidden = Math.random() < 0.18
    }
    for (const s of sparks) {
      s.age += dt
      if (s.age < 0 || s.age > s.life) continue
      const k = Math.exp(-DRAG * dt)
      s.vx *= k
      s.vy = s.vy * k + GRAVITY * dt * s.gravity
      s.x += s.vx * dt
      s.y += s.vy * dt
      if (s.ember) s.dim = Math.random() < 0.3
    }
    sparks = sparks.filter(s => s.age <= s.life)
    arcs = arcs.filter(a => a.age <= a.delay + a.life)
    edges = edges.filter(e => e.age <= e.life)
    glows = glows.filter(p => p.age <= p.life)
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (const e of edges) drawEdge(e)

    for (const p of glows) {
      if (p.age < 0) continue
      const a = (1 - p.age / p.life) ** 2
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius)
      grad.addColorStop(0, rgba(p.paint.core, a))
      grad.addColorStop(0.35, rgba(p.paint.color, a * 0.6))
      grad.addColorStop(1, rgba(p.paint.color, 0))
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
      ctx.fill()
    }

    for (const c of charges.values()) drawCharge(c)

    for (const a of arcs) {
      const local = a.age - a.delay
      if (local < 0 || local > a.life || a.hidden || !a.points.length) continue
      const fade = 1 - (local / a.life) ** 2
      strokeBolt(a.paint, fade, () => strokePoly(a.g.ox, a.g.oy, a.points))
    }

    for (const s of sparks) {
      if (s.age < 0) continue
      const life = s.age / s.life
      const alpha = (1 - life) ** 1.4 * (s.dim ? 0.25 : 1)
      const { color, core } = s.paint
      if (s.ember) {
        ctx.fillStyle = rgba(color, alpha * 0.4)
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.width * 2, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = rgba(core, alpha)
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.width * 0.7, 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      // Streak length follows speed, so sparks shorten as they slow and fall
      const tail = 0.03
      ctx.beginPath()
      ctx.moveTo(s.x, s.y)
      ctx.lineTo(s.x - s.vx * tail, s.y - s.vy * tail)
      ctx.strokeStyle = rgba(color, alpha * 0.45)
      ctx.lineWidth = s.width * 2.6
      ctx.stroke()
      ctx.strokeStyle = rgba(life < 0.3 ? core : mix(core, color, 0.5), alpha)
      ctx.lineWidth = s.width * (1 - life * 0.5)
      ctx.stroke()
    }
  }

  function trigger(rim: Rim, preset: Preset, intensity: number) {
    const g = measure(rim)
    const paint = base
    intensity = Math.max(0, Math.min(2, intensity))
    if (preset === 'tick') spawnTick(g.ox + g.w / 2, g.oy + g.h / 2, paint, intensity)
    else if (preset === 'zap') spawnZap(g, paint)
    else if (preset === 'fizzle') {
      edges.push({ g, kind: 'glow', age: 0, life: 0.3, shake: 0, paint })
      arcs.push(arc(g, paint, rand(0, g.perimeter), rand(12, 24), { crawl: 0.5, delay: 0, life: 0.08, jitter: 2, fork: 0 }))
      for (let i = 0; i < Math.round(10 * intensity); i++) shard(g, rand(0, g.perimeter), paint, [20, 90], [0.3, 0.6], [0.8, 1.3], 1.2, 1)
    }
    else if (preset === 'jolt') {
      edges.push({ g, kind: 'flicker', age: 0, life: JOLT * 0.7, shake: 6, paint })
      for (let i = 0; i < 4; i++) arcs.push(arc(g, paint, rand(0, g.perimeter), rand(16, 40), { crawl: 1, delay: rand(0, 0.08), life: rand(0.08, 0.14) }))
      for (let i = 0; i < Math.round(8 * intensity); i++) shard(g, rand(0, g.perimeter), paint, [60, 200], [0.25, 0.45], [1, 1.5], 1)
    }
    else if (preset === 'trace') {
      edges.push({ g, kind: 'flicker', age: 0, life: 0.2, shake: 0, paint })
      spawnTrace(g, paint, intensity)
    }
    else {
      edges.push({ g, kind: 'flicker', age: 0, life: FLICKER, shake: 0, paint })
      spawnBurst(g, paint, intensity)
    }
  }

  function setCharge(rim: Rim, level: number) {
    if (level <= 0) {
      charges.delete(rim)
      return
    }
    const c = charges.get(rim)
    if (c) c.level = Math.min(1, level)
    else charges.set(rim, { level: Math.min(1, level), g: measure(rim), base, shimmer: 1, carryArcs: 0, carrySparks: 0 })
  }

  function clear() {
    sparks = []
    arcs = []
    edges = []
    glows = []
    charges.clear()
  }

  return { trigger, setCharge, step, draw: () => draw(), clear }
}
