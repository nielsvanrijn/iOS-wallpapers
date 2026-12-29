import { createArcs } from './engine-arcs'
import { createFilaments } from './engine-filaments'
import { createForked } from './engine-forked'
import { createReturnStroke } from './engine-return-stroke'
import { createStorm, type Zone } from './engine-storm'
import { PRESETS, type Engine, type Rim, type Setup } from './stage'
import { ELECTRIC } from '../catalog'
import { clockLayout } from '../../lib/layout'
import { luma, paintSky, toRgb, type Effect, type Scene, type SceneInit } from '../types'

const ENGINES = [createArcs, createForked, createFilaments, createReturnStroke]
/** `engine` past the last one: every burst picks another engine at random, as the lab does */
const MIXED = ENGINES.length

const DEFAULTS = {
  engine: 0,
  /** Sparks and arcs per burst, 0–2 */
  intensity: 1,
  /** Idle charge before the wake, and the extra charge the wake adds, which ebbs away */
  charge: 0.3,
  surge: 0.4,
  /** Index into PRESETS, for every burst */
  preset: 0,
  /** Bursts from the wake on, `gap` seconds apart */
  bursts: 5,
  gap: 0.6,
  /** 0: the clock only; 1: the widget row and corner buttons as well */
  edges: 0,
  /** Speed of the electricity itself */
  pace: 1,
  /** 1: the charge round the clock; 0: none, for a storm alone */
  rim: 1,
  /** Lightning bolts across the screen from the wake on, 0 for none */
  bolts: 0,
  /** 0: bolts fall nearly straight; 1: they cut steeply across */
  angle: 0.3,
  /** How much the bolts fork, 0–2 */
  branches: 1,
  /** How much a strike lights up the sky */
  flash: 0.5,
  /** Faint far-off bolts per second, before the wake as well */
  distant: 0,
}

/** Seconds the wake's extra charge takes to ebb to a third */
const EBB = 1.6
/** The lock screen rests on its still this long after the wake; a strike just before keeps a bolt on it */
const STILL = 2.5
/** Seconds after the wake the storm's strikes are spread over */
const SPAN = 3.8

/** Moments of the near strikes after the wake: one at once, one just before the still, the rest spread between */
function strikeTimes(n: number) {
  const times = n > 0 ? [0.1] : []
  if (n > 1) times.push(STILL - 0.22)
  for (let i = 1; i < n - 1; i++) {
    let at = 0.1 + i * (SPAN - 0.1) / (n - 1) + (Math.random() - 0.5) * 0.3
    if (Math.abs(at - times[1]!) < 0.4) at += at < times[1]! ? -0.4 : 0.4
    times.push(at)
  }
  // Each leader sets off early enough for its return stroke to land on time
  return times.sort((a, b) => a - b).map(at => ({ at, lead: at < 0.2 ? at : 0.16 + Math.random() * 0.14 }))
}

/** A soft-edged rectangle, `alpha` opaque, fading over `soft` points outside it */
function softRect(ctx: CanvasRenderingContext2D, z: Zone, soft: number, alpha: number) {
  const fade = (from: number, to: number, x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    const span = to - from + 2 * soft
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(soft / span, 'rgba(0,0,0,1)')
    g.addColorStop(1 - soft / span, 'rgba(0,0,0,1)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    return g
  }
  const box = document.createElement('canvas')
  box.width = ctx.canvas.width
  box.height = ctx.canvas.height
  const b = box.getContext('2d')!
  b.setTransform(ctx.getTransform())
  b.fillStyle = fade(z.l, z.r, z.l - soft, 0, z.r + soft, 0)
  b.fillRect(z.l - soft, z.t - soft, z.r - z.l + 2 * soft, z.b - z.t + 2 * soft)
  b.globalCompositeOperation = 'destination-in'
  b.fillStyle = fade(z.t, z.b, 0, z.t - soft, 0, z.b + soft)
  b.fillRect(z.l - soft, z.t - soft, z.r - z.l + 2 * soft, z.b - z.t + 2 * soft)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = alpha
  ctx.globalCompositeOperation = 'lighter'
  ctx.drawImage(box, 0, 0)
  ctx.restore()
}

function createElectric(init: SceneInit): Scene {
  const { canvas, width, height, dpr, look, clock, calm, host } = init
  const t = { ...DEFAULTS, ...look.tune }
  const ctx = canvas.getContext('2d')!
  const k = width / 393
  const dark = luma(toRgb(look.sky[0])) < 0.5

  const { dateY, dateSize, timeY, timeSize } = clockLayout(width, height)
  /** Below the date line nothing is drawn, so it stays clear */
  const dateBottom = dateY + dateSize * 0.5
  const dateHalf = 118 * k

  // The clock's rim is a U, open at the top: its sides rise past the digits and fade out under the date
  const pad = 14 * k
  const r = 26 * k
  const top = dateBottom + 4 * k - r
  const rims: Rim[] = t.rim ? [{ x: clock.x - clock.hw - pad, y: top, w: (clock.hw + pad) * 2, h: clock.y + clock.hh + 10 * k - top, r, open: true }] : []
  if (t.edges) {
    for (const b of calm.slice(1)) rims.push({ x: b.x - b.hw, y: b.y - b.hh, w: b.hw * 2, h: b.hh * 2, r: b.hw === b.hh ? b.hw : 22 * k })
  }
  /** The widget row and buttons are quieter than the clock */
  const weight = (i: number) => rims[i]?.open ? 1 : 0.6

  /** Device-pixel masks cut out of each layer: the rim's over the date and the island, the storm's over the date and, half, over the clock and widgets */
  function mask(paint: (m: CanvasRenderingContext2D) => void) {
    const m = document.createElement('canvas').getContext('2d')!
    m.canvas.width = canvas.width
    m.canvas.height = canvas.height
    m.setTransform(dpr, 0, 0, dpr, 0, 0)
    paint(m)
    return m.canvas
  }
  const rimMask = mask(m => {
    const fade = m.createLinearGradient(0, dateBottom, 0, dateBottom + 18 * k)
    fade.addColorStop(0, 'rgba(0,0,0,1)')
    fade.addColorStop(1, 'rgba(0,0,0,0)')
    m.fillStyle = fade
    m.fillRect(0, 0, width, dateBottom + 18 * k)
  })
  const keepOut: Zone = { l: width / 2 - dateHalf, t: -100, r: width / 2 + dateHalf, b: dateBottom }
  const stormMask = mask(m => {
    softRect(m, keepOut, 16 * k, 1)
    softRect(m, { l: clock.x - clock.hw, t: timeY - timeSize * 0.38, r: clock.x + clock.hw, b: timeY + timeSize * 0.38 }, 18 * k, 0.5)
    for (const b of calm.slice(1)) softRect(m, { l: b.x - b.hw, t: b.y - b.hh, r: b.x + b.hw, b: b.y + b.hh }, 12 * k, 0.4)
  })
  const sky = t.bolts > 0 || t.distant > 0 ? (() => {
    const cv = document.createElement('canvas')
    cv.width = canvas.width
    cv.height = canvas.height
    const sctx = cv.getContext('2d')!
    const storm = createStorm({ ctx: sctx, dpr, width, height, color: look.ink, dark, host }, {
      angle: t.angle, branches: t.branches, avoid: [{ ...keepOut, l: keepOut.l - 6 * k, r: keepOut.r + 6 * k, b: keepOut.b + 8 * k }],
    })
    return { storm, ctx: sctx }
  })() : undefined
  let strikes: ReturnType<typeof strikeTimes> = []
  let distant = 0

  const layers: ({ engine: Engine, ctx: CanvasRenderingContext2D } | undefined)[] = []
  function layer(i: number) {
    if (!layers[i]) {
      const cv = document.createElement('canvas')
      cv.width = canvas.width
      cv.height = canvas.height
      const lctx = cv.getContext('2d')!
      const setup: Setup = { ctx: lctx, dpr, width, height, color: look.ink, dark, host }
      layers[i] = { engine: ENGINES[i]!(setup), ctx: lctx }
    }
    return layers[i]!
  }

  const mixed = t.engine >= MIXED
  let current = mixed ? Math.floor(Math.random() * MIXED) : Math.min(t.engine, MIXED - 1)
  const preset = PRESETS[Math.min(PRESETS.length - 1, Math.max(0, Math.round(t.preset)))]!

  function charge(level: number) {
    if (!rims.length) return
    const { engine } = layer(current)
    rims.forEach((rim, i) => engine.setCharge(rim, level * weight(i)))
  }

  function burst(n: number) {
    if (!rims.length) return
    if (mixed) {
      // Another engine takes over, and the last one lets go of its charge
      charge(0)
      const pool = [...ENGINES.keys()].filter(i => i !== current)
      current = pool[Math.floor(Math.random() * pool.length)]!
    }
    const { engine } = layer(current)
    // The wake runs round every rim; later bursts hit the clock and one other rim
    const hit = n === 0 ? rims.map((_, i) => i) : [0, ...rims.length > 1 ? [1 + Math.floor(Math.random() * (rims.length - 1))] : []]
    for (const i of hit) engine.trigger(rims[i]!, preset, t.intensity * weight(i))
  }

  /** Cuts the mask out of a layer and adds what is left to the frame */
  function cut(c: CanvasRenderingContext2D, m: HTMLCanvasElement) {
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.globalCompositeOperation = 'destination-out'
    c.globalAlpha = 1
    c.drawImage(m, 0, 0)
    // Light adds to a dark sky; drawn over it, the afterglow's faint dark residue would show
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
    ctx.globalAlpha = 1
    ctx.drawImage(c.canvas, 0, 0)
  }

  let woke = -1
  let fired = 0
  let pending = 0
  charge(t.charge)

  return {
    wake() {
      woke = 0
      fired = 0
      strikes = strikeTimes(Math.round(t.bolts))
    },
    step(dt) {
      const by = dt * t.pace
      if (woke >= 0) {
        while (fired < t.bursts && woke >= fired * t.gap) burst(fired++)
        charge(Math.min(1, t.charge + t.surge * Math.exp(-woke / EBB)))
        while (sky && strikes.length && woke * t.pace >= strikes[0]!.at - strikes[0]!.lead) sky.storm.strike(1, strikes.shift()!.lead)
        woke += dt
      }
      if (sky) {
        distant += by * t.distant * 1.5
        while (distant >= 1) {
          distant--
          sky.storm.strike(0.3 + Math.random() * 0.3, 0.12 + Math.random() * 0.12)
        }
        sky.storm.step(by)
      }
      for (const l of layers) l?.engine.step(by)
      pending += by
    },
    draw() {
      paintSky(ctx, look)
      if (sky) {
        sky.storm.flash(ctx, t.flash)
        const c = sky.ctx
        c.setTransform(1, 0, 0, 1, 0, 0)
        c.globalCompositeOperation = 'source-over'
        c.globalAlpha = 1
        c.clearRect(0, 0, c.canvas.width, c.canvas.height)
        sky.storm.draw(pending)
        cut(c, stormMask)
      }
      for (const l of layers) {
        if (!l) continue
        const c = l.ctx
        c.setTransform(1, 0, 0, 1, 0, 0)
        c.globalCompositeOperation = 'source-over'
        c.globalAlpha = 1
        c.clearRect(0, 0, c.canvas.width, c.canvas.height)
        l.engine.draw(pending)
        cut(c, rimMask)
      }
      ctx.globalCompositeOperation = 'source-over'
      pending = 0
    },
    dispose() {
      for (const l of layers) l?.engine.clear()
      sky?.storm.clear()
    },
  }
}

export const electric: Effect = {
  ...ELECTRIC,
  // Long enough for the idle charge to fill the rim before the clip starts
  warmup: 1.5,
  duration: 1,
  defaults: DEFAULTS,
  create: createElectric,
}
