import { Land } from './land'
import { View } from './view'
import { TOPOGRAPHY } from '../catalog'
import { luma, paintSky, toRgb, type Effect, type Scene, type SceneInit } from '../types'

// Plain contour lines, as in the lab's `useTopography`
const LINES = `
void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  Ground a = land(p);
  float line = stroke(reach(a, round(a.h)), uWidth);
  float room = 1. / max(length(a.slope), 1e-6);
  line *= mix(.45, 1., smoothstep(uWidth, uWidth * 3.5, room)) * mix(.82, .86, uDark);
  o = vec4(uInk * line, line);
}`

export const DEFAULTS = { density: 14, speed: 1.4, hurry: 0.55, width: 1.1, hills: 1, summit: 0 }

// One WebGL context for every scene on the page, so the tuner can rebuild scenes freely
let shared: View | undefined

function createTopography({ canvas, width, height, dpr, look, calm }: SceneInit): Scene {
  const ctx = canvas.getContext('2d')!
  const fx = document.createElement('canvas')
  fx.width = canvas.width
  fx.height = canvas.height
  const fxCtx = fx.getContext('2d')!
  const view = shared?.ok ? shared : (shared = new View())
  view.users++
  const land = new Land(look.seed)
  const t = { ...DEFAULTS, ...look.tune }
  land.resize(width, height, t.hills)
  land.setCalm(calm)
  const ink = toRgb(look.ink)
  const dark = luma(toRgb(look.sky[0])) < 0.5

  return {
    wake() {
      // Time runs ahead for a moment: the land visibly reshapes, then settles to the slow drift
      land.hurry(t.hurry)
      // Some variants also push a new peak up in the open ground below the clock
      if (t.summit) land.raise('summit', { x: width * (0.3 + 0.4 * land.random()), y: height * (0.55 + 0.2 * land.random()), hw: 0, hh: 0 }, 0, t.summit, 99, true)
    },
    step(dt) {
      land.step(dt, t.speed, t.density)
    },
    draw() {
      paintSky(ctx, look)
      fxCtx.setTransform(1, 0, 0, 1, 0, 0)
      if (view.draw(fxCtx, land, LINES, dpr, { uLevels: t.density, uWidth: t.width, uDark: dark ? 1 : 0, uInk: ink })) ctx.drawImage(fx, 0, 0)
    },
    dispose() {
      view.leave()
    },
  }
}

export const topography: Effect = {
  ...TOPOGRAPHY,
  warmup: 0.5,
  duration: 1,
  defaults: DEFAULTS,
  create: createTopography,
}
