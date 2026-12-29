import { HEAD, LIVE_PHOTO_INFO, MOOV, STILL_IMAGE_TIME } from './template'

interface Box {
  type: string
  /** Bytes after the header and before any children: a sample description's fields, for instance */
  head: Uint8Array
  kids?: Box[]
}

const CONTAINERS = new Set(['moov', 'trak', 'edts', 'mdia', 'minf', 'dinf', 'stbl', 'tapt', 'gmhd', 'meta', 'udta'])
/** Bytes of fields before the children, for boxes that have both */
const FIELDS: Record<string, number> = { stsd: 8, avc1: 78 }

export const fromBase64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

function parse(d: Uint8Array, from = 0, to = d.length): Box[] {
  const view = new DataView(d.buffer, d.byteOffset, d.byteLength)
  const out: Box[] = []
  for (let o = from; o + 8 <= to;) {
    const size = view.getUint32(o)
    const type = String.fromCharCode(...d.subarray(o + 4, o + 8))
    const fields = FIELDS[type]
    if (CONTAINERS.has(type) || fields !== undefined) {
      const start = o + 8 + (fields ?? 0)
      out.push({ type, head: d.slice(o + 8, start), kids: parse(d, start, o + size) })
    }
    else out.push({ type, head: d.slice(o + 8, o + size) })
    o += size
  }
  return out
}

function size(b: Box): number {
  return 8 + b.head.length + (b.kids?.reduce((n, k) => n + size(k), 0) ?? 0)
}

function write(boxes: Box[], out: Uint8Array, at = 0): number {
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength)
  for (const b of boxes) {
    view.setUint32(at, size(b))
    for (let i = 0; i < 4; i++) out[at + 4 + i] = b.type.charCodeAt(i)
    out.set(b.head, at + 8)
    at = write(b.kids ?? [], out, at + 8 + b.head.length)
  }
  return at
}

const kid = (b: Box, type: string) => b.kids!.find(k => k.type === type)!
const path = (b: Box, ...types: string[]) => types.reduce(kid, b)

function full(...words: number[]): Uint8Array {
  const out = new Uint8Array(words.length * 4)
  const view = new DataView(out.buffer)
  words.forEach((w, i) => view.setUint32(i * 4, w >>> 0))
  return out
}

const box = (type: string, head: Uint8Array): Box => ({ type, head })

export interface Sample {
  data: Uint8Array
  key: boolean
  /** Presentation time in seconds */
  time: number
}

/**
 * The Live Photo movie: H.264 samples in decode order, 60 fps, in the template's tracks.
 * The template movie is 48 frames, 0.8 s long; `stillFrame` moves its still-image-time marker onto that frame.
 */
export function buildMovie(samples: Sample[], avcC: Uint8Array, width: number, height: number, id: string, stillFrame: number): Uint8Array {
  const head = fromBase64(HEAD)
  const info = fromBase64(LIVE_PHOTO_INFO)
  const still = fromBase64(STILL_IMAGE_TIME)
  const moov = parse(fromBase64(MOOV))[0]!
  const [video, infoTrack, stillTrack] = moov.kids!.filter(k => k.type === 'trak') as [Box, Box, Box]

  // Sizes in the track header and its apertures, 16.16 fixed point
  const tkhd = new DataView(kid(video, 'tkhd').head.buffer)
  tkhd.setUint32(76, width * 65536)
  tkhd.setUint32(80, height * 65536)
  for (const a of kid(video, 'tapt').kids!) {
    const v = new DataView(a.head.buffer)
    v.setUint32(4, width * 65536)
    v.setUint32(8, height * 65536)
  }

  const stbl = path(video, 'mdia', 'minf', 'stbl')
  const avc1 = path(stbl, 'stsd', 'avc1')
  const fields = new DataView(avc1.head.buffer)
  fields.setUint16(24, width)
  fields.setUint16(26, height)
  kid(avc1, 'avcC').head = avcC

  // Decode times step 10 ticks of 1/600 s; presentation offsets cover any reordered frames
  const pts = samples.map(s => Math.round(s.time * 600))
  const lead = Math.max(0, ...pts.map((p, i) => i * 10 - p))
  const offsets = pts.map((p, i) => p + lead - i * 10)
  const keys = samples.flatMap((s, i) => s.key ? [i + 1] : [])
  const rest = stbl.kids!.filter(k => !['stts', 'ctts', 'cslg', 'sdtp', 'stss', 'stsc', 'stsz', 'stco'].includes(k.type))
  stbl.kids = [
    ...rest,
    box('stts', full(0, 1, samples.length, 10)),
    ...offsets.some(o => o) ? [box('ctts', full(0, samples.length, ...offsets.flatMap(o => [1, o])))] : [],
    ...keys.length < samples.length ? [box('stss', full(0, keys.length, ...keys))] : [],
    box('stsc', full(0, 1, 1, samples.length, 1)),
    box('stsz', full(0, 0, samples.length, ...samples.map(s => s.data.length))),
    box('stco', full(0, 1, 0)),
  ]
  // The edit list shows the movie from its first presented frame
  const elst = path(video, 'edts', 'elst')
  new DataView(elst.head.buffer).setUint32(12, lead)

  // The marker track waits with an empty edit, then shows its one sample of 1/600 s
  const at = stillFrame * 10
  new DataView(kid(stillTrack, 'tkhd').head.buffer).setUint32(20, at + 1)
  new DataView(path(stillTrack, 'edts', 'elst').head.buffer).setUint32(8, at)

  const ilst = kid(kid(moov, 'meta'), 'ilst')
  const uuid = new TextEncoder().encode(id)
  ilst.head.set(uuid, ilst.head.length - uuid.length)

  // Layout: header, mdat (video, then the two metadata tracks' samples), moov
  const videoBytes = samples.reduce((n, s) => n + s.data.length, 0)
  const mdatStart = head.length
  const dataStart = mdatStart + 8
  const setOffset = (trak: Box, at: number) => {
    const stco = path(trak, 'mdia', 'minf', 'stbl', 'stco')
    new DataView(stco.head.buffer).setUint32(8, at)
  }
  setOffset(video, dataStart)
  setOffset(infoTrack, dataStart + videoBytes)
  setOffset(stillTrack, dataStart + videoBytes + info.length)

  const mdatSize = 8 + videoBytes + info.length + still.length
  const out = new Uint8Array(head.length + mdatSize + size(moov))
  out.set(head)
  const view = new DataView(out.buffer)
  view.setUint32(mdatStart, mdatSize)
  out.set([0x6D, 0x64, 0x61, 0x74], mdatStart + 4)
  let pos = dataStart
  for (const s of samples) {
    out.set(s.data, pos)
    pos += s.data.length
  }
  out.set(info, pos)
  out.set(still, pos + info.length)
  write([moov], out, mdatStart + mdatSize)
  return out
}
