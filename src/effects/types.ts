import type { Arrangement, Box } from '../lib/layout'
import type { EffectInfo } from './catalog'

export interface Look {
  id: string
  name: string
  /** Wallpaper background, top to bottom */
  sky: [string, string]
  /** Colour of the effect itself */
  ink: string
  seed: number
  /** Shown on swatches */
  swatch: string
  /** Per-effect settings that make this variant move and look different from the others */
  tune?: Record<string, number>
}

export interface SceneInit {
  /** Where the finished frame goes; sized in device pixels by the caller */
  canvas: HTMLCanvasElement
  /** Size in points and the pixel scale */
  width: number
  height: number
  dpr: number
  look: Look
  /** The lock screen clock, which the effect works round */
  clock: Box
  /** Everything iOS may draw over the wallpaper, the clock first */
  calm: Box[]
  arrangement: Arrangement
  /** An element in the document, for resolving colours */
  host: HTMLElement
}

export interface Scene {
  /** What happens when the phone wakes: the start of the clip */
  wake(): void
  step(dt: number): void
  draw(): void
  dispose(): void
}

export interface Effect extends EffectInfo {
  /** Seconds simulated before the clip starts, and the length of the clip */
  warmup: number
  duration: number
  /** Motion settings a look's `tune` overrides */
  defaults: Record<string, number>
  create(init: SceneInit): Scene
}

export function paintSky(ctx: CanvasRenderingContext2D, look: Look) {
  const { width: w, height: h } = ctx.canvas
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, look.sky[0])
  g.addColorStop(1, look.sky[1])
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

export function toRgb(css: string): number[] {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  c.fillStyle = css
  c.fillRect(0, 0, 1, 1)
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data
  return [r! / 255, g! / 255, b! / 255]
}

export const luma = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
