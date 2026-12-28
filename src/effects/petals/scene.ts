import { createBlossom } from './engine-blossom'
import { createRose } from './engine-rose'
import { limits } from './render'
import { mixInk, TAU, type Bed } from './stage'
import { PETALS, type PetalsLook } from '../catalog'
import { paintSky, type Effect, type Scene, type SceneInit } from '../types'

limits.dpr = 3
limits.pixels = 14_000_000

const BREEZE = 0.4

function createPetals(init: SceneInit): Scene {
  const { canvas, width, height, dpr, host } = init
  const look = init.look as PetalsLook
  const ctx = canvas.getContext('2d')!
  const fx = document.createElement('canvas')
  fx.width = canvas.width
  fx.height = canvas.height
  const fxCtx = fx.getContext('2d')!
  const engine = look.engine === 'rose' ? createRose() : createBlossom()
  // The ink reads light or dark from the wallpaper behind it
  host.style.setProperty('--ui-bg', look.sky[0])
  const ink = mixInk(host, look.ink, engine.color)
  const bedOf = (x: number, y: number, w: number, h: number, r: number, k: number, power: number): Bed => ({
    el: host, ink, x, y, w, h, r, round: 2 * (w + h - 4 * r) + TAU * r, k,
    from: { x: -w * 0.42, y: h * 0.5 }, power, held: true, reduced: false, still: 0, alpha: 1, left: 0,
  })
  // Large beds mostly off screen: only a rounded corner of each shows, as a curved spray of blossom
  // reaching in from the lower right and the upper left, clear of the clock
  const low = bedOf(width * 1.1, height * 1.02, width * 1.3, height * 0.72, width * 0.42, 1, 2)
  // With widgets the left spray moves below the widget row
  const high = init.arrangement === 'widgets'
    ? bedOf(-width * 0.3, height * 0.57, width * 1.04, height * 0.3, width * 0.24, 0.95, 2)
    : bedOf(-width * 0.3, height * 0.37, width * 1.04, height * 0.3, width * 0.24, 0.95, 2)
  const beds = [low, high]
  let time = 0
  let dt = 1 / 60
  for (const bed of beds) engine.bloom(bed)

  return {
    wake() {
      // A breath of wind: loose petals blow in past the flowers
      for (const bed of [low, high, low, high, low, low]) engine.drift(bed)
    },
    step(by) {
      dt = by
      time += by
      // A light breeze keeps a few petals in the air, so the clip never starts from a standstill
      if (Math.floor(time / BREEZE) !== Math.floor((time - by) / BREEZE)) engine.drift(Math.random() < 0.6 ? low : high)
    },
    draw() {
      fxCtx.setTransform(1, 0, 0, 1, 0, 0)
      fxCtx.clearRect(0, 0, fx.width, fx.height)
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      engine.draw({ ctx: fxCtx, dt, time, w: width, h: height, dpr, view: [0, 0, width, height] }, beds)
      paintSky(ctx, look)
      ctx.drawImage(fx, 0, 0)
    },
    dispose() {
      engine.clear()
    },
  }
}

export const petals: Effect = {
  ...PETALS,
  // The flowers open first; the clip starts with them in full bloom
  warmup: 4.5,
  duration: 1,
  create: createPetals,
}
