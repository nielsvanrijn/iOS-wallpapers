export interface Screen {
  /** Pixels, portrait */
  width: number
  height: number
  /** Points and the pixel scale of the screen */
  scale: number
}

export interface Model {
  id: string
  name: string
  generation: 15 | 16 | 17
  screen: Screen
}

const s = (width: number, height: number): Screen => ({ width, height, scale: 3 })

export const MODELS: Model[] = [
  { id: 'iphone-17-pro-max', name: 'iPhone 17 Pro Max', generation: 17, screen: s(1320, 2868) },
  { id: 'iphone-17-pro', name: 'iPhone 17 Pro', generation: 17, screen: s(1206, 2622) },
  { id: 'iphone-air', name: 'iPhone Air', generation: 17, screen: s(1260, 2736) },
  { id: 'iphone-17', name: 'iPhone 17', generation: 17, screen: s(1206, 2622) },
  { id: 'iphone-16-pro-max', name: 'iPhone 16 Pro Max', generation: 16, screen: s(1320, 2868) },
  { id: 'iphone-16-pro', name: 'iPhone 16 Pro', generation: 16, screen: s(1206, 2622) },
  { id: 'iphone-16-plus', name: 'iPhone 16 Plus', generation: 16, screen: s(1290, 2796) },
  { id: 'iphone-16', name: 'iPhone 16', generation: 16, screen: s(1179, 2556) },
  { id: 'iphone-16e', name: 'iPhone 16e', generation: 16, screen: s(1170, 2532) },
  { id: 'iphone-15-pro-max', name: 'iPhone 15 Pro Max', generation: 15, screen: s(1290, 2796) },
  { id: 'iphone-15-pro', name: 'iPhone 15 Pro', generation: 15, screen: s(1179, 2556) },
  { id: 'iphone-15-plus', name: 'iPhone 15 Plus', generation: 15, screen: s(1290, 2796) },
  { id: 'iphone-15', name: 'iPhone 15', generation: 15, screen: s(1179, 2556) },
]

export const sizeKey = (sc: Screen) => `${sc.width}x${sc.height}`

/** Every distinct screen size: one render each */
export const SIZES: Screen[] = [...new Map(MODELS.map(m => [sizeKey(m.screen), m.screen])).values()]

/** On an iPhone the screen size narrows the model down to the ones that share it */
export function guessModel(): Model | undefined {
  if (typeof window === 'undefined' || !/iPhone/.test(navigator.userAgent)) return undefined
  const w = Math.round(Math.min(screen.width, screen.height) * devicePixelRatio)
  const h = Math.round(Math.max(screen.width, screen.height) * devicePixelRatio)
  return MODELS.find(m => m.screen.width === w && m.screen.height === h)
}
