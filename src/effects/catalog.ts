import type { Look } from './types'

export interface PetalsLook extends Look { engine: 'blossom' | 'rose' }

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
    { id: 'midnight', name: 'Midnight', sky: ['#070b1a', '#121a3a'], ink: '#9db2ff', seed: 41, swatch: '#9db2ff' },
    { id: 'moss', name: 'Moss', sky: ['#07130f', '#15302a'], ink: '#a9dcc0', seed: 7, swatch: '#a9dcc0' },
    { id: 'sandstone', name: 'Sandstone', sky: ['#f1e8d8', '#ddccb0'], ink: '#7a5a34', seed: 23, swatch: '#d9b98a' },
  ],
}

const petalLooks: PetalsLook[] = [
  { id: 'sakura-dusk', name: 'Sakura dusk', engine: 'blossom', sky: ['#120d24', '#3a2142'], ink: '#f5a3c0', seed: 3, swatch: '#f5a3c0' },
  { id: 'morning', name: 'Morning', engine: 'blossom', sky: ['#cfe0f2', '#f6e4ea'], ink: '#ee8fb0', seed: 11, swatch: '#cfe0f2' },
  { id: 'rose', name: 'Rose', engine: 'rose', sky: ['#0f080c', '#2a0f19'], ink: '#f0859f', seed: 5, swatch: '#c2405f' },
]

export const PETALS: EffectInfo = {
  id: 'petals',
  name: 'Petals',
  tagline: 'Sprays of blossom reach in from the corners; each time you wake your phone, a breeze blows petals past.',
  looks: petalLooks,
}

export const CATALOG = [TOPOGRAPHY, PETALS]
