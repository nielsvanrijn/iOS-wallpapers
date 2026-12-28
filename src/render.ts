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
let total = 0
let tail = 0
let warp = 1

const api = {
  catalog: () => EFFECTS.map(e => ({ id: e.id, duration: e.duration, looks: e.looks.map(l => l.id) })),

  start(effectId: string, lookId: string, arrangement: Arrangement, width: number, height: number, scale: number, duration?: number, shot: { tail?: number, warp?: number } = {}) {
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
    count = 0
    total = Math.round((duration ?? effect.duration) * FPS)
    tail = Math.min(shot.tail ?? total, total)
    warp = shot.warp ?? 1
    if (tail === total) scene.wake()
    return total
  },

  /** The next frame as a PNG data URL */
  frame() {
    // The lock screen only plays the frames just before the still, so the wake and its sped-up motion go there
    const shown = count >= total - tail
    if (count === total - tail && tail < total) scene!.wake()
    if (count++) for (let i = 0; i < (shown ? warp : 1); i++) scene!.step(1 / FPS)
    scene!.draw()
    return canvas!.toDataURL('image/png')
  },
}

Object.assign(window, { lls: api })
