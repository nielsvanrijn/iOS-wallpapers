import { bloom } from './bloom/scene'
import { electric } from './electric/scene'
import { ink, smoke } from './ink-smoke/scene'
import { topography } from './topography/scene'

export const EFFECTS = [topography, bloom, ink, smoke, electric]
export type { Effect, Look } from './types'
