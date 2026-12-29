export interface Param {
  key: string
  label: string
  min: number
  max: number
  step: number
  /** Names for a switch between whole values */
  options?: string[]
}

const p = (key: string, label: string, min: number, max: number, step: number, options?: string[]): Param => ({ key, label, min, max, step, options })

const FLUID = [
  p('turbulence', 'Turbulence', 0, 800, 10),
  p('curl', 'Curl', 0, 20, 0.5),
  p('fade', 'Fade', 0, 0.3, 0.005),
  p('thin', 'Thin out', 0, 0.05, 0.001),
]

/** The sliders per effect; their defaults come from the effect itself */
export const PARAMS: Record<string, Param[]> = {
  topography: [
    p('density', 'Lines', 4, 40, 1),
    p('width', 'Line width', 0.4, 3, 0.05),
    p('hills', 'Hill size', 0.3, 3, 0.05),
    p('speed', 'Drift', 0, 5, 0.1),
    p('hurry', 'Wake surge', 0, 2, 0.05),
    p('summit', 'New peak on wake', 0, 3, 0.05),
  ],
  bloom: [
    p('engine', 'Flower', 0, 1, 1, ['Blossom', 'Rose']),
    p('dense', 'Density', 0.5, 4, 0.05),
    p('k', 'Flower size', 0.5, 2, 0.05),
    p('power', 'Bloom strength', 0.3, 3, 0.05),
    p('gust', 'Petals on wake', 0, 60, 1),
    p('breeze', 'Seconds between petals', 0.05, 2, 0.05),
    p('clock', 'Round the clock', 0, 1, 1, ['Off', 'On']),
    p('widgets', 'Round the widgets', 0, 1, 1, ['Off', 'On']),
    p('buttons', 'Corner buttons', 0, 1, 1, ['Off', 'On']),
    p('gap', 'Wreath open at the top', 0, 1, 0.05),
    p('scatter', 'Single flowers', 0, 20, 1),
    p('size', 'Single flower size', 0.5, 2.5, 0.05),
    p('fall', 'Fall speed', 0.3, 3, 0.05),
  ],
  ink: [
    p('drops', 'Drops before', 0, 12, 1),
    p('burst', 'Drops on wake', 0, 6, 1),
    p('size', 'Drop size', 0.3, 3, 0.05),
    p('power', 'Drop strength', 0.2, 3, 0.05),
    p('rise', 'Rise (− sinks)', -300, 300, 10),
    ...FLUID,
  ],
  smoke: [
    p('threads', 'Threads', 0, 12, 1),
    p('spread', 'Spread', 0, 1, 0.02),
    p('thick', 'Thickness', 0.3, 3, 0.05),
    p('rise', 'Rise', 0, 800, 10),
    p('wind', 'Wind', -300, 300, 10),
    p('puff', 'Puff on wake', 0, 3, 0.05),
    ...FLUID,
  ],
  electric: [
    p('engine', 'Engine', 0, 4, 1, ['Arcs', 'Forked', 'Filaments', 'Return', 'Mixed']),
    p('preset', 'Wake burst', 0, 5, 1, ['Burst', 'Trace', 'Jolt', 'Zap', 'Fizzle', 'Tick']),
    p('intensity', 'Intensity', 0, 2, 0.05),
    p('bursts', 'Bursts from wake', 1, 12, 1),
    p('gap', 'Seconds between', 0.1, 2, 0.05),
    p('charge', 'Idle charge', 0, 1, 0.01),
    p('surge', 'Charge on wake', 0, 1, 0.01),
    p('pace', 'Speed', 0.25, 2, 0.05),
    p('edges', 'Round', 0, 1, 1, ['Clock', 'Clock + widgets']),
    p('rim', 'Clock rim', 0, 1, 1, ['Off', 'On']),
    p('bolts', 'Storm bolts', 0, 12, 1),
    p('angle', 'Bolt angle', 0, 1, 0.05),
    p('branches', 'Branches', 0, 2, 0.05),
    p('flash', 'Sky flash', 0, 1, 0.01),
    p('distant', 'Distant flickers', 0, 1, 0.05),
  ],
}
