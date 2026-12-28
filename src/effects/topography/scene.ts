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

const DENSITY = 14
const SPEED = 1.4

function createTopography({ canvas, width, height, dpr, look, calm }: SceneInit): Scene {
  const ctx = canvas.getContext('2d')!
  const fx = document.createElement('canvas')
  fx.width = canvas.width
  fx.height = canvas.height
  const fxCtx = fx.getContext('2d')!
  const view = new View()
  view.users++
  const land = new Land(look.seed)
  land.resize(width, height)
  land.setCalm(calm)
  const ink = toRgb(look.ink)
  const dark = luma(toRgb(look.sky[0])) < 0.5

  return {
    wake() {
      // Time runs ahead for a moment: the land visibly reshapes, then settles to the slow drift
      land.hurry(0.55)
    },
    step(dt) {
      land.step(dt, SPEED, DENSITY)
    },
    draw() {
      paintSky(ctx, look)
      fxCtx.setTransform(1, 0, 0, 1, 0, 0)
      if (view.draw(fxCtx, land, LINES, dpr, { uLevels: DENSITY, uWidth: 1.1, uDark: dark ? 1 : 0, uInk: ink })) ctx.drawImage(fx, 0, 0)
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
  create: createTopography,
}
