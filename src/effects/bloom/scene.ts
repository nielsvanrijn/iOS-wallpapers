import { createBlossom } from './engine-blossom'
import { createRose } from './engine-rose'
import { limits } from './render'
import { distance, mixInk, TAU, type Bed, type Point } from './stage'
import { BLOOM } from '../catalog'
import { lockLayout, type Box } from '../../lib/layout'
import { paintSky, type Effect, type Scene, type SceneInit } from '../types'

// A 3x WebGL layer with 4x MSAA and depth at full screen size crashes Safari on the iPhone; the flowers draw at 2x
limits.dpr = 2
limits.pixels = 2_000_000

const DEFAULTS = { engine: 0, k: 1.2, dense: 1, power: 1.4, clock: 1, widgets: 0, buttons: 0, gust: 6, breeze: 0.5, gap: 1, scatter: 8, size: 1.25, fall: 1 }

function createBloom(init: SceneInit): Scene {
  const { canvas, width, height, dpr, host, look, clock } = init
  const t = { ...DEFAULTS, ...look.tune }
  const ctx = canvas.getContext('2d')!
  const fx = document.createElement('canvas')
  fx.width = canvas.width
  fx.height = canvas.height
  const fxCtx = fx.getContext('2d')!
  const engine = t.engine ? createRose() : createBlossom()
  // The ink reads light or dark from the wallpaper behind it
  host.style.setProperty('--ui-bg', look.sky[0])
  const ink = mixInk(host, look.ink, engine.color)
  const bedOf = (b: Box, r: number, k: number): Bed => {
    const w = b.hw * 2
    const h = b.hh * 2
    return {
      el: host, ink, x: b.x, y: b.y, w, h, r, round: 2 * (w + h - 4 * r) + TAU * r, k,
      from: { x: 0, y: h * 0.5 }, power: t.power, dense: t.dense, held: true, reduced: false, still: 0, alpha: 1, left: 0,
    }
  }
  // A wreath round the clock, the widget row or both, as the lab grows one round an element
  const { widgets, buttons } = lockLayout(width, height)
  // Flowers grow past the bed edge, so drop the wreath clear of the dynamic island.
  const drop = 36 * width / 393
  const top = t.clock ? clock.y - clock.hh + drop : widgets.y - widgets.hh
  const bottom = t.widgets ? widgets.y + widgets.hh + (t.clock ? drop : 0) : clock.y + clock.hh + drop
  const crown = { x: width / 2, y: (top + bottom) / 2, hw: Math.min(clock.hw, widgets.hw) + 6, hh: (bottom - top) / 2 }
  const grows = !!(t.clock || t.widgets)
  // Without a wreath the single flowers still need a bed for their colours, one off screen
  const wreath = grows ? bedOf(crown, 26 * width / 393, t.k) : bedOf({ x: -100, y: -100, hw: 1, hh: 1 }, 0, t.k)
  // An open U from the bottom middle: `gap` 1 leaves the whole top edge and its corners bare, over the date
  const brow = wreath.w / 2 - wreath.r + Math.PI / 2 * wreath.r
  if (grows) wreath.reach = 1 - t.gap * brow / (wreath.round / 2)
  const beds = [wreath]
  if (t.buttons) for (const b of buttons) beds.push(bedOf(b, b.hw, t.k * 0.8))
  let time = 0
  /** Steps taken since the last draw; the engines move on in their draw */
  let dt = 0
  for (const bed of beds) if (bed !== wreath || grows) engine.bloom(bed)
  engine.strew(wreath, strewn(Math.round(t.scatter)), (t.engine ? 19.5 : 18.5) * t.k * t.size)

  /** Open spots for single flowers: clear of the wreath, the status bar, the calm areas and the corner buttons */
  function strewn(n: number): Point[] {
    const k = width / 393
    const room = 20 * k * t.size * t.k
    const keep = [...init.calm, ...buttons]
    const free = (p: Point) => p.x > room * 1.5 && p.x < width - room * 1.5 && p.y > 70 * k && p.y < height - 110 * k
      && distance(wreath, p.x, p.y) > room + 34 * k
      && keep.every(b => Math.max(Math.abs(p.x - b.x) - b.hw, Math.abs(p.y - b.y) - b.hh) > room)
    const spots: Point[] = []
    let apart = Math.sqrt(width * (height - (grows ? crown.y + crown.hh : 0)) / Math.max(n, 1)) * 0.85
    for (let tries = 0; spots.length < n && tries < 4000; tries++) {
      // Shrink the spacing when the screen is too full for it
      if (tries % 400 === 399) apart *= 0.85
      const p = { x: Math.random() * width, y: Math.random() * height }
      if (free(p) && spots.every(q => Math.hypot(p.x - q.x, p.y - q.y) > apart)) spots.push(p)
    }
    return spots
  }

  return {
    wake() {
      // A gust: loose petals blow past the flowers
      for (let i = 0; i < t.gust; i++) engine.drift(beds[0]!)
      engine.drop(t.fall)
    },
    step(by) {
      dt += by
      time += by
      // Now and then a petal drifts past, so the clip never starts from a standstill
      if (Math.floor(time / t.breeze) !== Math.floor((time - by) / t.breeze)) engine.drift(beds[0]!)
    },
    draw() {
      // Five steps at most per engine draw, as in the Live Photo; a longer catch-up goes in parts so the springs hold
      do {
        const by = Math.min(dt, 5 / 60 + 1e-6)
        dt -= by
        fxCtx.setTransform(1, 0, 0, 1, 0, 0)
        fxCtx.clearRect(0, 0, fx.width, fx.height)
        fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
        engine.draw({ ctx: fxCtx, dt: by, time: time - dt, w: width, h: height, dpr, view: [0, 0, width, height] }, beds)
      } while (dt > 1e-9)
      dt = 0
      paintSky(ctx, look)
      ctx.drawImage(fx, 0, 0)
    },
    dispose() {
      engine.clear()
    },
  }
}

export const bloom: Effect = {
  ...BLOOM,
  // The flowers open first; the clip starts with them in full bloom
  warmup: 4.5,
  duration: 1,
  defaults: DEFAULTS,
  create: createBloom,
}
