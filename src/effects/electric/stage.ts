/**
 * - `burst`: sparks, crawling arcs and an edge flicker
 * - `trace`: jagged lightning along the whole outline, with shards flying off
 * - `zap`: one or two short arcs on the outline, for small repeats
 * - `tick`: a fan of small sparks and a flash from the middle of the outline
 * - `jolt`: a shake of the outline with a stepped flicker, arcs and falling sparks
 * - `fizzle`: a fading outline glow and a few dying sparks
 */
export type Preset = 'burst' | 'trace' | 'zap' | 'tick' | 'jolt' | 'fizzle'
export const PRESETS: Preset[] = ['burst', 'trace', 'jolt', 'zap', 'fizzle', 'tick']

/** A rounded rectangle the electricity runs round: top-left corner, size and corner radius, in points */
export interface Rim { x: number, y: number, w: number, h: number, r: number }

export interface Setup {
  /** Where the engine draws; its transform is set to `dpr` before each draw */
  ctx: CanvasRenderingContext2D
  dpr: number
  /** Screen size in points */
  width: number
  height: number
  /** Any CSS colour */
  color: string
  /** Whether the wallpaper behind is dark: light then adds up */
  dark: boolean
  /** An element in the document, for resolving colours */
  host: HTMLElement
}

/** One of the lab's engines, driven by fixed time steps instead of its own animation loop */
export interface Engine {
  trigger(rim: Rim, preset: Preset, intensity: number): void
  /** A continuous charge on a rim: 0 ends it, 1 is the most intense */
  setCharge(rim: Rim, level: number): void
  step(dt: number): void
  /** Draws the current state; `dt` is the time since the last draw, for afterglow */
  draw(dt: number): void
  clear(): void
}
