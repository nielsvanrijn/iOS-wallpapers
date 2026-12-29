import { fromBase64 } from './mov'
import { EXIF } from './template'

/** A JPEG with the EXIF that pairs it with its movie: orientation, pixel size and Apple maker note 17 */
export async function stillJpeg(canvas: HTMLCanvasElement, id: string): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error('JPEG encoding failed')), 'image/jpeg', 0.9))
  const jpeg = new Uint8Array(await blob.arrayBuffer())
  const exif = fromBase64(EXIF)
  const view = new DataView(exif.buffer)
  // Offsets inside the template segment: PixelXDimension, PixelYDimension and the identifier text
  view.setUint32(0x54, canvas.width)
  view.setUint32(0x60, canvas.height)
  exif.set(new TextEncoder().encode(id), 0x86)
  // Straight after the start-of-image marker, ahead of any JFIF segment
  const out = new Uint8Array(jpeg.length + exif.length)
  out.set(jpeg.subarray(0, 2))
  out.set(exif, 2)
  out.set(jpeg.subarray(2), 2 + exif.length)
  return out
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(d: Uint8Array) {
  let c = 0xFFFFFFFF
  for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]!) & 0xFF]! ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}

/** A stored (uncompressed) zip: Files on iPhone unpacks it into the .pvt bundle at once */
export function zip(files: { name: string, data: Uint8Array }[]): Blob {
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = new TextEncoder().encode(f.name)
    const crc = crc32(f.data)
    const local = new Uint8Array(30 + name.length)
    const l = new DataView(local.buffer)
    l.setUint32(0, 0x04034B50, true)
    l.setUint16(4, 10, true)
    l.setUint16(8, 0, true)
    l.setUint32(14, crc, true)
    l.setUint32(18, f.data.length, true)
    l.setUint32(22, f.data.length, true)
    l.setUint16(26, name.length, true)
    local.set(name, 30)
    const entry = new Uint8Array(46 + name.length)
    const c = new DataView(entry.buffer)
    c.setUint32(0, 0x02014B50, true)
    c.setUint16(4, 0x031E, true)
    c.setUint16(6, 10, true)
    c.setUint32(16, crc, true)
    c.setUint32(20, f.data.length, true)
    c.setUint32(24, f.data.length, true)
    c.setUint16(28, name.length, true)
    c.setUint32(38, (f.name.endsWith('/') ? 0o40755 : 0o100644) << 16, true)
    c.setUint32(42, offset, true)
    entry.set(name, 46)
    parts.push(local, f.data)
    central.push(entry)
    offset += local.length + f.data.length
  }
  const size = central.reduce((n, e) => n + e.length, 0)
  const end = new Uint8Array(22)
  const e = new DataView(end.buffer)
  e.setUint32(0, 0x06054B50, true)
  e.setUint16(8, files.length, true)
  e.setUint16(10, files.length, true)
  e.setUint32(12, size, true)
  e.setUint32(16, offset, true)
  return new Blob([...parts, ...central, end] as BlobPart[], { type: 'application/zip' })
}
