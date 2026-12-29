import { Fluid, limits, MAX_SOLIDS, type Look as Light, type Stir } from './fluid'
import type { Rgb } from './frame'
import type { Box } from '../../lib/layout'
import { INK, SMOKE } from '../catalog'
import { luma, paintSky, toRgb, type Effect, type Scene, type SceneInit } from '../types'

limits.dpr = 3
limits.pixels = 14_000_000
limits.cells = 1_400_000

const TAU = Math.PI * 2
const WHITE: Rgb = { r: 255, g: 255, b: 255 }
const BLACK: Rgb = { r: 0, g: 0, b: 0 }
const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const wobble = (t: number, seed: number) => Math.sin(t * 1.7 + seed) * 0.6 + Math.sin(t * 2.9 + seed * 2.3) * 0.4

/** Seconds a drop keeps welling up */
const FEED = 0.5

interface Drop { x: number, y: number, age: number, seed: number, power: number }

const SHARED = {
  // Ink: drops before the clip, drops on waking, their size and strength
  drops: 4, burst: 1, size: 1, power: 1, curl: 4,
  // Smoke: threads, the share of the width they rise from, their thickness, a side wind and the waking puff
  threads: 5, spread: 0.8, thick: 1, wind: 0, puff: 1,
}
const INK_DEFAULTS = { ...SHARED, turbulence: 260, rise: -30, fade: 0.06, thin: 0.006 }
const SMOKE_DEFAULTS = { ...SHARED, turbulence: 170, rise: 320, fade: 0.1, thin: 0.015 }

function createFlow(kind: 'ink' | 'smoke', init: SceneInit): Scene {
  const { canvas, width: w, height: h, dpr, look, calm, arrangement } = init
  const ctx = canvas.getContext('2d')!
  const fx = document.createElement('canvas')
  fx.width = canvas.width
  fx.height = canvas.height
  const fxCtx = fx.getContext('2d')!
  const fluid = Fluid.open(w, h)
  if (!fluid) throw new Error('Ink and smoke need WebGL2 with float textures')
  const t = { ...(kind === 'ink' ? INK_DEFAULTS : SMOKE_DEFAULTS), ...look.tune }
  /** The lab effect is sized for a button; a lock screen is a few times larger */
  const S = 2.2 * w / 393 * t.size
  const stir: Stir = {
    dt: 0, time: 0, rise: t.rise, turbulence: t.turbulence, scale: 0.022 / S, curl: t.curl, fade: 0, thin: 0,
    source: new Float32Array(4), boxes: new Float32Array(MAX_SOLIDS * 4), boxInfo: new Float32Array(MAX_SOLIDS * 2), releases: [],
  }
  // The clock and the corner buttons stand in the flow, so the ink parts round them. The wide widget
  // row would cut it off in a straight line, so the ink fades out softly there instead
  const wide = (b: Box) => b.hw > w * 0.4 && b.hh < b.hw / 3
  const veils = calm.filter(wide)
  calm.filter(b => !wide(b)).slice(0, MAX_SOLIDS).forEach((b, i) => {
    stir.boxes.set([b.x, b.y, b.hw, b.hh], i * 4)
    stir.boxInfo.set([Math.min(b.hw, b.hh, 26 * S), 1], i * 2)
  })

  const ink = (([r, g, b]) => ({ r: r! * 255, g: g! * 255, b: b! * 255 }))(toRgb(look.ink))
  const dark = luma(toRgb(look.sky[0])) < 0.5
  const light: Light = {
    fades: [6, 6, 6, 6],
    ...dark
      ? { deep: mix(ink, BLACK, 0.72), base: mix(ink, BLACK, 0.2), lit: mix(ink, WHITE, 0.7), body: 1.5, gloss: 1 }
      : { deep: mix(ink, BLACK, 0.25), base: mix(ink, WHITE, 0.16), lit: mix(ink, WHITE, 0.62), body: 1.9, gloss: 0.85 },
  }

  let time = 0
  const drops: Drop[] = []
  /** Ink: where drops may fall, clear of the clock and widgets */
  const [top, bottom] = arrangement === 'widgets' ? [h * 0.44, h * 0.78] : [h * 0.34, h * 0.8]
  const plan = Array.from({ length: t.drops }, (_, i) => i * 2.8 / t.drops)
  function drop(power: number) {
    drops.push({ x: w * (0.25 + 0.5 * Math.random()), y: top + (bottom - top) * Math.random(), age: 0, seed: Math.random() * TAU, power: power * t.power })
  }

  /** Smoke: threads rising from below the bottom edge, and a breath of air when the phone wakes */
  const threads = Array.from({ length: t.threads }, (_, i) => ({ x: w * (0.5 + t.spread * (t.threads > 1 ? i / (t.threads - 1) - 0.5 : 0) + (Math.random() - 0.5) * 0.06), seed: Math.random() * 9 }))
  let breath = -1

  function pour(d: Drop, dt: number) {
    const amount = 0.55 + 0.45 * d.power
    const push = 1 - smooth(0.12, FEED, d.age)
    stir.source.set([d.x, d.y, 9 * S, 265 * push * amount])
    fluid!.splat(d.x, d.y, 7 * S, 0, 0, 240 * (1 - smooth(0, 0.2, d.age)) * dt)
    for (let i = 0; i < 7; i++) {
      const a = d.seed + i * TAU / 7 + 0.35 * Math.sin(d.seed * 9 + i * 5)
      const v = (0.35 + 0.65 * Math.abs(Math.sin(d.seed * 5 + i * 2.3))) * 3800 * S * push * amount * dt
      const out = (9 + d.age * 60) * S
      fluid!.splat(d.x + Math.cos(a) * out, d.y + Math.sin(a) * out, 6 * S, Math.cos(a) * v, Math.sin(a) * v, 0)
    }
  }

  function smoke(dt: number) {
    // The breath is a puff of smoke from below that rolls up into its own plume
    const puff = breath >= 0 ? 1 - smooth(0.1, 0.45, breath) : 0
    if (puff > 0) fluid!.splat(w * 0.5 + wobble(time, 1) * 10 * S, h - 30 * S, 11 * S, 0, -1500 * S * puff * dt, 40 * puff * t.puff * dt)
    for (const o of threads) {
      const k = 0.75 + 0.45 * wobble(time * 0.5, o.seed)
      fluid!.splat(o.x + wobble(time * 0.3, o.seed) * 12 * S, h - 34 * S / 2.2, 4.5 * S * t.thick,
        (wobble(time * 0.6, o.seed) * 180 + t.wind) * S * dt, -520 * S * dt, k * 7 * t.thick * dt)
    }
  }

  return {
    wake() {
      if (kind === 'ink') for (let i = 0; i < t.burst; i++) drop(1)
      else breath = 0
    },
    step(dt) {
      stir.source.fill(0)
      if (kind === 'ink') {
        while (plan.length && plan[0]! <= time) {
          plan.shift()
          drop(0.6 + 0.4 * Math.random())
        }
        const live = drops.filter(d => d.age < FEED)
        for (const d of live) pour(d, dt)
        for (const d of drops) d.age += dt
        stir.fade = t.fade
        stir.thin = t.thin
      }
      else {
        smoke(dt)
        if (breath >= 0) breath += dt
        stir.fade = t.fade
        stir.thin = t.thin
      }
      stir.dt = dt
      stir.time = time
      fluid!.step(stir)
      time += dt
    },
    draw() {
      fxCtx.setTransform(1, 0, 0, 1, 0, 0)
      fxCtx.clearRect(0, 0, fx.width, fx.height)
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      fluid!.show({ ctx: fxCtx, dt: stir.dt, time, w, h, dpr, view: [0, 0, w, h] }, light)
      if (veils.length) {
        fxCtx.globalCompositeOperation = 'destination-out'
        fxCtx.filter = `blur(${18 * dpr}px)`
        fxCtx.fillStyle = 'rgba(0,0,0,.92)'
        for (const b of veils) {
          fxCtx.beginPath()
          fxCtx.roundRect(b.x - b.hw, b.y - b.hh, b.hw * 2, b.hh * 2, b.hh)
          fxCtx.fill()
        }
        fxCtx.filter = 'none'
        fxCtx.globalCompositeOperation = 'source-over'
      }
      paintSky(ctx, look)
      ctx.drawImage(fx, 0, 0)
    },
    dispose() {
      fluid!.free()
    },
  }
}

export const ink: Effect = {
  ...INK,
  warmup: 3.2,
  duration: 1,
  defaults: INK_DEFAULTS,
  create: init => createFlow('ink', init),
}

export const smoke: Effect = {
  ...SMOKE,
  warmup: 6,
  duration: 1,
  defaults: SMOKE_DEFAULTS,
  create: init => createFlow('smoke', init),
}
