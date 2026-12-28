export interface Wallpaper {
  poster?: string
  preview?: string
  sizes: Record<string, Download>
}

export interface Download {
  /** A .pvt folder (HEIC, MOV, metadata.plist), zipped; Files on iPhone opens it as one Live Photo. Served from a GitHub release */
  file: string
  bytes: number
}

/** Effect, look, arrangement */
export type Manifest = Record<string, Record<string, Record<string, Wallpaper>>>

export async function loadManifest(): Promise<Manifest> {
  const res = await fetch(`${import.meta.env.BASE_URL}wallpapers/manifest.json`, { cache: 'no-cache' })
  return res.ok ? res.json() : {}
}

export const asset = (path?: string) => !path ? undefined : /^https?:/.test(path) ? path : `${import.meta.env.BASE_URL}${path}`
