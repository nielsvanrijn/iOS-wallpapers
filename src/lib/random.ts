/** A seeded stand-in for Math.random, so a render gives the same frames every time */
export function seeded(seed: number) {
  let s = (Math.floor(seed * 2654435761) >>> 0) || 1
  return () => {
    s = (s + 0x6D2B79F5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function withRandom<T>(random: () => number, run: () => T): T {
  const was = Math.random
  Math.random = random
  try {
    return run()
  }
  finally {
    Math.random = was
  }
}
