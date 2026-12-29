import type { Effect, Look } from '../../effects/types'
import { calmAreas, clockLayout, type Arrangement } from '../layout'
import type { Screen } from '../models'
import { seeded } from '../random'
import { stillJpeg, zip } from './files'
import { buildMovie, type Sample } from './mov'
import { PLIST } from './template'

const FPS = 60
/** 48 frames, each 5 steps of motion; the still is the last frame, 150 steps after the wake */
const FRAMES = 48
const WARP = 5
const STILL = FRAMES - 1
const WAKE = STILL - 30
const MAX_SIDE = 1920

export interface MakeOptions {
  effect: Effect
  look: Look
  arrangement: Arrangement
  screen: Screen
  name: string
  onProgress?: (done: number) => void
}

/** Renders the effect and builds the Live Photo bundle as a zip, all in the browser */
export async function makeLivePhoto({ effect, look, arrangement, screen, name, onProgress }: MakeOptions): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot encode video (WebCodecs)')
  const { width, height, scale } = screen
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const host = document.createElement('div')
  host.style.display = 'none'
  document.body.append(host)
  // The movie is capped at 1920 px on its long side, as the lock screen requires; the still keeps full size
  const fit = Math.min(1, MAX_SIDE / Math.max(width, height))
  const vw = 2 * Math.round(width * fit / 2)
  const vh = 2 * Math.round(height * fit / 2)
  const small = document.createElement('canvas')
  small.width = vw
  small.height = vh
  const sctx = small.getContext('2d')!
  sctx.imageSmoothingQuality = 'high'

  const codec = await pickCodec(vw, vh)
  const samples: Sample[] = []
  let avcC: Uint8Array | undefined
  let failed: unknown
  let encoder: VideoEncoder | undefined
  const random = Math.random
  Math.random = seeded(look.seed)
  const w = width / scale
  const h = height / scale
  const id = crypto.randomUUID().toUpperCase()
  let still: Uint8Array | undefined
  const scene = effect.create({ canvas, width: w, height: h, dpr: scale, look, clock: clockLayout(w, h).box, calm: calmAreas(w, h, arrangement), arrangement, host })
  try {
    // The frames before the wake run on from the warmup, so the still matches the preview's
    const warm = Math.max(0, Math.round(effect.warmup * FPS) - WAKE * WARP)
    for (let i = 0; i < warm; i++) {
      scene.step(1 / FPS)
      scene.draw()
      if (i % 20 === 0) {
        onProgress?.(0.4 * i / warm)
        await pause()
      }
    }
    // Safari takes back an encoder that sits idle, so it starts only once the frames are ready to come
    encoder = new VideoEncoder({
      output(chunk, meta) {
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        samples.push({ data, key: chunk.type === 'key', time: chunk.timestamp / 1e6 })
        const d = meta?.decoderConfig?.description
        if (d && !avcC) avcC = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d).slice()
      },
      error(e) {
        failed = e
      },
    })
    encoder.configure({ codec, width: vw, height: vh, bitrate: 6_000_000, framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' })
    for (let f = 0; f < FRAMES; f++) {
      if (f) for (let i = 0; i < WARP; i++) scene.step(1 / FPS)
      if (f === WAKE) scene.wake()
      scene.draw()
      if (f === STILL) still = await stillJpeg(canvas, id)
      sctx.drawImage(canvas, 0, 0, vw, vh)
      const frame = new VideoFrame(small, { timestamp: Math.round(f * 1e6 / FPS), duration: Math.round(1e6 / FPS) })
      try {
        encoder.encode(frame, { keyFrame: f === 0 })
      }
      catch (e) {
        throw failed ?? e
      }
      finally {
        frame.close()
      }
      while (encoder.encodeQueueSize > 4) await pause()
      if (failed) throw failed
      onProgress?.(0.4 + 0.55 * (f + 1) / FRAMES)
      await pause()
    }
    await encoder.flush()
    if (failed) throw failed
  }
  finally {
    Math.random = random
    scene.dispose()
    host.remove()
    if (encoder && encoder.state !== 'closed') encoder.close()
  }
  if (!avcC || !still) throw new Error('The encoder gave no H.264 configuration')
  // Chunks arrive in decode order, which is how the movie stores them
  const movie = buildMovie(samples, avcC, vw, vh, id, STILL)
  onProgress?.(1)
  const dir = `${name}.pvt/`
  return zip([
    { name: dir, data: new Uint8Array(0) },
    { name: `${dir}${name}.JPG`, data: still },
    { name: `${dir}metadata.plist`, data: new TextEncoder().encode(PLIST) },
    { name: `${dir}${name}.MOV`, data: movie },
  ])
}

const pause = () => new Promise(r => setTimeout(r, 0))

/** High profile as tools/livephoto writes it, falling back to Main and Baseline */
async function pickCodec(width: number, height: number) {
  for (const codec of ['avc1.64002A', 'avc1.4D002A', 'avc1.42002A']) {
    const { supported } = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 6_000_000, framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' })
    if (supported) return codec
  }
  throw new Error('This browser cannot encode H.264 at this size')
}
