// Frame-exact renderer driven by tools/render.ts through Playwright: fixed time steps, seeded randomness
import { EFFECTS } from './effects'
import type { Scene } from './effects/types'
import { calmAreas, clockLayout, type Arrangement } from './lib/layout'
import { seeded } from './lib/random'

const FPS = 60
const host = document.getElementById('host')!
let scene: Scene | undefined
let canvas: HTMLCanvasElement | undefined
let count = 0

const api = {
  catalog: () => EFFECTS.map(e => ({ id: e.id, duration: e.duration, looks: e.looks.map(l => l.id) })),

  start(effectId: string, lookId: string, arrangement: Arrangement, width: number, height: number, scale: number, duration?: number) {
    scene?.dispose()
    canvas?.remove()
    const effect = EFFECTS.find(e => e.id === effectId)!
    const look = effect.looks.find(l => l.id === lookId)!
    Math.random = seeded(look.seed)
    canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    host.appendChild(canvas)
    const w = width / scale
    const h = height / scale
    scene = effect.create({ canvas, width: w, height: h, dpr: scale, look, clock: clockLayout(w, h).box, calm: calmAreas(w, h, arrangement), arrangement, host })
    for (let t = 0; t < effect.warmup * FPS; t++) {
      scene.step(1 / FPS)
      scene.draw()
    }
    scene.wake()
    count = 0
    return Math.round((duration ?? effect.duration) * FPS)
  },

  /** The next frame as a PNG data URL */
  frame() {
    if (count++) scene!.step(1 / FPS)
    scene!.draw()
    return canvas!.toDataURL('image/png')
  },
}

Object.assign(window, { lls: api })
