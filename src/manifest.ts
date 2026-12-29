/** What the site shows of a look; the Live Photo itself is made in the visitor's browser */
export interface Wallpaper {
  poster?: string
  preview?: string
}

/** Effect, look, arrangement */
export type Manifest = Record<string, Record<string, Record<string, Wallpaper>>>

export async function loadManifest(): Promise<Manifest> {
  const res = await fetch(`${import.meta.env.BASE_URL}wallpapers/manifest.json`, { cache: 'no-cache' })
  return res.ok ? res.json() : {}
}

export const asset = (path?: string) => !path ? undefined : /^https?:/.test(path) ? path : `${import.meta.env.BASE_URL}${path}`
