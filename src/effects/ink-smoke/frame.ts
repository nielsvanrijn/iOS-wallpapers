export interface Rgb { r: number, g: number, b: number }

export interface Frame {
  ctx: CanvasRenderingContext2D
  dt: number
  time: number
  w: number
  h: number
  dpr: number
  /** Part of the canvas that no clipping parent or window side cuts off: left, top, right, bottom */
  view: [number, number, number, number]
}
