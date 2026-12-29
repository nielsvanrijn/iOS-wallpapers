// Renders every effect look at every iPhone screen size into Live Photo bundles under public/wallpapers.
//   node tools/render.ts [--effect topography] [--look midnight] [--arrangement widgets] [--size 1206x2622]
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { SIZES, sizeKey } from '../src/lib/models.ts'

const ARRANGEMENTS = ['clean', 'widgets']

const root = resolve(import.meta.dirname, '..')
const { values: only } = parseArgs({ options: { effect: { type: 'string' }, look: { type: 'string' }, arrangement: { type: 'string' }, size: { type: 'string' }, duration: { type: 'string' }, scale: { type: 'string' }, out: { type: 'string' }, make: { type: 'string' }, tail: { type: 'string' }, warp: { type: 'string' }, 'still-at': { type: 'string' } } })
/** With --out: a one-off render for testing, outside the site and its manifest */
const out = only.out ? resolve(only.out) : join(root, 'public/wallpapers')
const tool = join(root, '.build/live-photo')
const verify = join(root, '.build/verify-live-photo')
const template = join(root, 'tools/template/live-photo-meta.mov')
// Shaped like the Live Photos wallpaper apps ship: 0.8 s at 60 fps, the whole clip sped up from the wake,
// the still at 0.5 s. The lock screen plays only the ~13 frames before the still, slowed down.
const DURATION = Number(only.duration ?? 0.8)
const STILL_AT = Number(only['still-at'] ?? 0.625)
const TAIL = only.tail ? Number(only.tail) : undefined
const WARP = Number(only.warp ?? 5)
/** Downloads are too large for the repo: they go to a GitHub release, uploaded by `npm run publish` */
const RELEASE = 'https://github.com/nielsvanrijn/iOS-wallpapers/releases/download/wallpapers/'
const releaseDir = join(root, '.build/release')
/** The size the web page previews with */
const PREVIEW = '1206x2622'


const server = await createServer({ root, logLevel: 'error', server: { port: 0 } })
await server.listen()
const url = server.resolvedUrls!.local[0]!
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] })
const page = await browser.newPage()
page.on('console', m => m.type() === 'error' && console.error('page:', m.text()))
await page.goto(`${url}render.html`)
await page.waitForFunction(() => 'lls' in window)

type Catalog = { id: string, duration: number, looks: string[] }[]
const catalog: Catalog = await page.evaluate(() => (window as any).lls.catalog())

const manifestPath = join(out, 'manifest.json')
const manifest: Record<string, Record<string, Record<string, { poster?: string, preview?: string, sizes: Record<string, { file: string, bytes: number }> }>>> =
  existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}

const sh = (cmd: string, args: string[], cwd?: string) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim()

for (const effect of catalog) {
  if (only.effect && only.effect !== effect.id) continue
  for (const look of effect.looks) {
    if (only.look && only.look !== look) continue
    for (const arrangement of ARRANGEMENTS) {
      if (only.arrangement && only.arrangement !== arrangement) continue
      const path = `${effect.id}/${look}/${arrangement}`
      const dir = join(out, path)
      mkdirSync(dir, { recursive: true })
      const entry = ((manifest[effect.id] ??= {})[look] ??= {})[arrangement] ??= { sizes: {} }
      const custom = only.size && !SIZES.some(o => sizeKey(o) === only.size)
        ? [{ width: Number(only.size.split('x')[0]), height: Number(only.size.split('x')[1]), scale: Number(only.scale ?? 3) }]
        : undefined
      for (const size of custom ?? SIZES) {
        const key = sizeKey(size)
        if (only.size && only.size !== key) continue
        const started = Date.now()
        const frames = mkdtempSync(join(tmpdir(), 'lls-'))
        const n: number = await page.evaluate(a => (window as any).lls.start(...a), [effect.id, look, arrangement, size.width, size.height, size.scale, DURATION, { tail: TAIL, warp: WARP }] as const)
        for (let i = 0; i < n; i++) {
          const data: string = await page.evaluate(() => (window as any).lls.frame())
          writeFileSync(join(frames, `${String(i).padStart(5, '0')}.png`), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
        }
        const name = `${effect.id}-${look}${arrangement === 'widgets' ? '-widgets' : ''}-${key}${only.duration ? `-${only.duration}s` : ''}`
        const bundle = join(frames, `${name}.pvt`)
        sh(tool, ['make', '--frames', frames, '--template', template, '--out', bundle, '--fps', '60', '--still-at', String(STILL_AT), ...(only.make?.split(' ') ?? [])])
        sh(verify, [join(bundle, existsSync(join(bundle, `${name}.JPG`)) ? `${name}.JPG` : `${name}.HEIC`), join(bundle, `${name}.MOV`)])
        const zip = join(only.out ? dir : releaseDir, `${name}.pvt.zip`)
        mkdirSync(dirname(zip), { recursive: true })
        rmSync(zip, { force: true })
        // Stored, not deflated: the movie is compressed already, and Files unpacks it instantly
        sh('zip', ['-0', '-qrX', zip, `${name}.pvt`], frames)
        entry.sizes[key] = { file: `${RELEASE}${name}.pvt.zip`, bytes: statSync(zip).size }
        if (key === PREVIEW && !only.out) {
          const still = Math.min(Math.round(STILL_AT * n), n - 1)
          sh('ffmpeg', ['-y', '-v', 'error', '-i', join(frames, `${String(still).padStart(5, '0')}.png`), '-vf', 'scale=604:-2', '-q:v', '3', join(dir, 'poster.jpg')])
          // The site preview plays the same motion at its real speed, rendered small
          const clip = mkdtempSync(join(tmpdir(), 'lls-'))
          const pw = 604, ph = Math.round(pw * size.height / size.width / 2) * 2
          const m: number = await page.evaluate(a => (window as any).lls.start(...a), [effect.id, look, arrangement, pw, ph, size.scale * pw / size.width, DURATION * WARP, { tail: TAIL && TAIL * WARP, warp: 1 }] as const)
          for (let i = 0; i < m; i++) {
            const data: string = await page.evaluate(() => (window as any).lls.frame())
            writeFileSync(join(clip, `${String(i).padStart(5, '0')}.png`), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
          }
          sh('ffmpeg', ['-y', '-v', 'error', '-framerate', '60', '-i', join(clip, '%05d.png'), '-vf', 'format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', '-an', join(dir, 'preview.mp4')])
          rmSync(clip, { recursive: true, force: true })
          entry.poster = `wallpapers/${path}/poster.jpg`
          entry.preview = `wallpapers/${path}/preview.mp4`
        }
        rmSync(frames, { recursive: true, force: true })
        console.log(`${path} ${key}  ${(statSync(zip).size / 1e6).toFixed(1)} MB  ${((Date.now() - started) / 1000).toFixed(1)} s`)
      }
    }
  }
}

if (!only.out) writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
await browser.close()
await server.close()
