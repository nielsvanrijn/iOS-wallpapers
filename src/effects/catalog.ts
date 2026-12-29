import type { Look } from './types'

export interface EffectInfo {
  id: string
  name: string
  tagline: string
  looks: Look[]
}

export const TOPOGRAPHY: EffectInfo = {
  id: 'topography',
  name: 'Topography',
  tagline: 'A contour map that reshapes when you wake your phone, with the lines bending round the clock.',
  looks: [
    { id: 'classic', name: 'Classic', sky: ['#0b0c10', '#16181f'], ink: '#d9dde6', seed: 41, swatch: '#d9dde6', tune: { density: 14, speed: 1.4, hurry: 0.55 } },
    { id: 'fine', name: 'Fine', sky: ['#0b0c10', '#16181f'], ink: '#d9dde6', seed: 7, swatch: '#d9dde6', tune: { density: 24, width: 0.8, hills: 0.75, speed: 1, hurry: 0.4 } },
    { id: 'broad', name: 'Broad', sky: ['#0b0c10', '#16181f'], ink: '#d9dde6', seed: 23, swatch: '#d9dde6', tune: { density: 8, width: 1.5, hills: 1.6, speed: 1.8, hurry: 0.75 } },
    { id: 'summit', name: 'Summit', sky: ['#0b0c10', '#16181f'], ink: '#d9dde6', seed: 61, swatch: '#d9dde6', tune: { density: 16, speed: 0.5, hurry: 0.2, summit: 1.2 } },
    { id: 'surge', name: 'Surge', sky: ['#0b0c10', '#16181f'], ink: '#d9dde6', seed: 17, swatch: '#d9dde6', tune: { density: 12, hills: 1.2, speed: 2.6, hurry: 1.1 } },
    { id: 'ripple', name: 'Ripple', sky: ['#0b0c10', '#16181f'], ink: '#d9dde6', seed: 89, swatch: '#d9dde6', tune: { density: 18, hills: 0.6, width: 0.9, speed: 1.2, hurry: 0.6, summit: 0.9 } },
  ],
}

export const BLOOM: EffectInfo = {
  id: 'bloom',
  name: 'Bloom',
  tagline: 'An open wreath of cherry blossom or climbing rose grows up round the clock, with single flowers strewn below; each time you wake your phone, they let go and tumble down.',
  looks: [
    { id: 'blossom', name: 'Blossom', sky: ['#101014', '#1c1c22'], ink: '#f5a3c0', seed: 3, swatch: '#f5a3c0', tune: { engine: 0, scatter: 7 } },
    { id: 'rose', name: 'Rose', sky: ['#101014', '#1c1c22'], ink: '#f0859f', seed: 5, swatch: '#f0859f', tune: { engine: 1, scatter: 6 } },
    { id: 'blossom-corners', name: 'Blossom + corners', sky: ['#101014', '#1c1c22'], ink: '#f5a3c0', seed: 13, swatch: '#f5a3c0', tune: { engine: 0, buttons: 1, breeze: 0.3, scatter: 4, size: 1.1 } },
    { id: 'rose-corners', name: 'Rose + corners', sky: ['#101014', '#1c1c22'], ink: '#f0859f', seed: 29, swatch: '#f0859f', tune: { engine: 1, buttons: 1, k: 1.1, scatter: 0 } },
    { id: 'storm', name: 'Petal storm', sky: ['#101014', '#1c1c22'], ink: '#f5a3c0', seed: 37, swatch: '#f5a3c0', tune: { engine: 0, power: 2, k: 0.95, gust: 12, breeze: 0.25, scatter: 12, size: 1.15, fall: 1.3 } },
    { id: 'grand', name: 'Grand roses', sky: ['#101014', '#1c1c22'], ink: '#f0859f', seed: 41, swatch: '#f0859f', tune: { engine: 1, k: 1.35, power: 1.1, scatter: 4, size: 1.1, fall: 0.8 } },
  ],
}

export const INK: EffectInfo = {
  id: 'ink',
  name: 'Ink',
  tagline: 'Drops of ink unfold in still water and part round the clock; each time you wake your phone, a new drop falls.',
  looks: [
    { id: 'drops', name: 'Drops', sky: ['#f3f1ec', '#e4e1da'], ink: '#141418', seed: 5, swatch: '#141418', tune: { drops: 4 } },
    { id: 'bloom', name: 'Single bloom', sky: ['#f3f1ec', '#e4e1da'], ink: '#141418', seed: 13, swatch: '#141418', tune: { drops: 1, size: 1.6, power: 1.3 } },
    { id: 'scatter', name: 'Scatter', sky: ['#f3f1ec', '#e4e1da'], ink: '#141418', seed: 19, swatch: '#141418', tune: { drops: 9, size: 0.6 } },
    { id: 'swirl', name: 'Swirl', sky: ['#f3f1ec', '#e4e1da'], ink: '#141418', seed: 31, swatch: '#141418', tune: { drops: 3, curl: 10, turbulence: 420 } },
    { id: 'sink', name: 'Sink', sky: ['#f3f1ec', '#e4e1da'], ink: '#141418', seed: 43, swatch: '#141418', tune: { drops: 4, turbulence: 110, curl: 2, rise: -90 } },
    { id: 'rise', name: 'Rise', sky: ['#f3f1ec', '#e4e1da'], ink: '#141418', seed: 59, swatch: '#141418', tune: { drops: 4, rise: 140, turbulence: 200 } },
  ],
}

export const SMOKE: EffectInfo = {
  id: 'smoke',
  name: 'Smoke',
  tagline: 'Threads of smoke climb the screen and part round the clock; each time you wake your phone, a breath of air sends a plume up.',
  looks: [
    { id: 'threads', name: 'Threads', sky: ['#060606', '#141416'], ink: '#e4e4e8', seed: 2, swatch: '#e4e4e8', tune: { threads: 5 } },
    { id: 'incense', name: 'Incense', sky: ['#060606', '#141416'], ink: '#e4e4e8', seed: 8, swatch: '#e4e4e8', tune: { threads: 1, thick: 1.2, rise: 460, turbulence: 90, puff: 0.35 } },
    { id: 'blaze', name: 'Blaze', sky: ['#060606', '#141416'], ink: '#e4e4e8', seed: 14, swatch: '#e4e4e8', tune: { threads: 9, spread: 0.9, turbulence: 280 } },
    { id: 'drift', name: 'Drift', sky: ['#060606', '#141416'], ink: '#e4e4e8', seed: 22, swatch: '#e4e4e8', tune: { threads: 3, spread: 0.5, wind: 140, rise: 240 } },
    { id: 'twin', name: 'Twin', sky: ['#060606', '#141416'], ink: '#e4e4e8', seed: 34, swatch: '#e4e4e8', tune: { threads: 2, spread: 0.84, thick: 1.4 } },
    { id: 'fog', name: 'Fog', sky: ['#060606', '#141416'], ink: '#e4e4e8', seed: 46, swatch: '#e4e4e8', tune: { threads: 7, spread: 1, thick: 1.8, rise: 180, turbulence: 240 } },
  ],
}

const SPARK = { sky: ['#060608', '#121218'] as [string, string], ink: '#e6ecff', swatch: '#e6ecff' }

export const ELECTRIC: EffectInfo = {
  id: 'electric',
  name: 'Electric',
  tagline: 'A charge crackles round the clock, or a storm gathers over it; each time you wake your phone, lightning strikes.',
  looks: [
    { id: 'arcs', name: 'Arcs', ...SPARK, seed: 4, tune: { engine: 0 } },
    { id: 'forked', name: 'Forked', ...SPARK, seed: 12, tune: { engine: 1 } },
    { id: 'filaments', name: 'Filaments', ...SPARK, seed: 21, tune: { engine: 2 } },
    { id: 'return-stroke', name: 'Return stroke', ...SPARK, seed: 33, tune: { engine: 3 } },
    { id: 'storm', name: 'Thunderstorm', sky: ['#06070d', '#141925'], ink: '#dde5ff', seed: 51, swatch: '#dde5ff', tune: { rim: 0, bolts: 6, angle: 0.3, branches: 1.1, flash: 0.6, distant: 0.5 } },
    { id: 'squall', name: 'Squall', sky: ['#09070f', '#191424'], ink: '#e6dcff', seed: 67, swatch: '#e6dcff', tune: { engine: 3, charge: 0.25, surge: 0.3, bursts: 2, gap: 1.2, bolts: 5, angle: 0.9, branches: 0.8, flash: 0.45, distant: 0.3 } },
  ],
}

export const CATALOG = [TOPOGRAPHY, BLOOM, INK, SMOKE, ELECTRIC]
