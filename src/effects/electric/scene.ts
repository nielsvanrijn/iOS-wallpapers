import { createArcs } from './engine-arcs'
import { createFilaments } from './engine-filaments'
import { createForked } from './engine-forked'
import { createReturnStroke } from './engine-return-stroke'
import { PRESETS, type Engine, type Rim, type Setup } from './stage'
import { ELECTRIC } from '../catalog'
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
}

/** Seconds the wake's extra charge takes to ebb to a third */
const EBB = 1.6
/** The dynamic island: what flies up there fades out, from its bottom edge in points */
const ISLAND = 48
const SOFT = 30

function createElectric(init: SceneInit): Scene {
  const { canvas, width, height, dpr, look, clock, calm, host } = init
  const t = { ...DEFAULTS, ...look.tune }
  const ctx = canvas.getContext('2d')!
  const k = width / 393
  const dark = luma(toRgb(look.sky[0])) < 0.5

  // The rim drops its top edge clear of the dynamic island, as Bloom drops its wreath, into the gap
  // between the date and the digits; it stands off the digits on the other sides
  const top = clock.y - clock.hh + 30 * k
  const pad = 14 * k
  const rims: Rim[] = [{ x: clock.x - clock.hw - pad, y: top, w: (clock.hw + pad) * 2, h: clock.y + clock.hh + 10 * k - top, r: 26 * k }]
  if (t.edges) {
    for (const b of calm.slice(1)) rims.push({ x: b.x - b.hw, y: b.y - b.hh, w: b.hw * 2, h: b.hh * 2, r: b.hw === b.hh ? b.hw : 22 * k })
  }
  /** The widget row and buttons are quieter than the clock */
  const weight = (i: number) => i ? 0.6 : 1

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
    const { engine } = layer(current)
    rims.forEach((rim, i) => engine.setCharge(rim, level * weight(i)))
  }

  function burst(n: number) {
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

  let woke = -1
  let fired = 0
  let pending = 0
  charge(t.charge)

  return {
    wake() {
      woke = 0
      fired = 0
    },
    step(dt) {
      if (woke >= 0) {
        while (fired < t.bursts && woke >= fired * t.gap) burst(fired++)
        charge(Math.min(1, t.charge + t.surge * Math.exp(-woke / EBB)))
        woke += dt
      }
      const by = dt * t.pace
      for (const l of layers) l?.engine.step(by)
      pending += by
    },
    draw() {
      paintSky(ctx, look)
      for (const l of layers) {
        if (!l) continue
        const c = l.ctx
        c.setTransform(1, 0, 0, 1, 0, 0)
        c.globalCompositeOperation = 'source-over'
        c.globalAlpha = 1
        c.clearRect(0, 0, c.canvas.width, c.canvas.height)
        l.engine.draw(pending)
        c.setTransform(dpr, 0, 0, dpr, 0, 0)
        c.globalCompositeOperation = 'destination-out'
        c.globalAlpha = 1
        const fade = c.createLinearGradient(0, ISLAND, 0, ISLAND + SOFT)
        fade.addColorStop(0, 'rgba(0,0,0,1)')
        fade.addColorStop(1, 'rgba(0,0,0,0)')
        c.fillStyle = fade
        c.fillRect(0, 0, width, ISLAND + SOFT)
        // Light adds to a dark sky; drawn over it, the afterglow's faint dark residue would show
        ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
        ctx.drawImage(c.canvas, 0, 0)
      }
      ctx.globalCompositeOperation = 'source-over'
      pending = 0
    },
    dispose() {
      for (const l of layers) l?.engine.clear()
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
