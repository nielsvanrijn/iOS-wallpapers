import { bloom } from './bloom/scene'
import { ink, smoke } from './ink-smoke/scene'
import { topography } from './topography/scene'

export const EFFECTS = [topography, bloom, ink, smoke]
export type { Effect, Look } from './types'
