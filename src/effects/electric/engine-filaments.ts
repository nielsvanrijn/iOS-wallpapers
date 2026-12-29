// Port of ui-vue's electric-sparks `filaments` engine, frame-driven: `step` simulates, `draw` only paints
import { age, clamp, createPlasma, each, random, tau, type Field, type Paint, type Ring, type Timed } from './plasma'
import type { Engine, Preset, Rim, Setup } from './stage'

interface Loop extends Timed {
  rim: Ring
  start: number
  span: number
  height: number
  skew: number
  phase: number
  sparks: number
}

/** Pairs of plasma filaments rise from the rim, twist around one another and snap back into showers of sparks */
export function createFilaments(setup: Setup): Engine {
  const k = createPlasma(setup)
  const { ctx, at, paint } = k
  const arcs: Loop[] = []

  function loop(rim: Ring, paint: Paint, start: number, span: number, height: number, delay: number, count: number) {
    if (arcs.length >= 22) arcs.shift()
    arcs.push({
      rim, paint, start, span, height, age: -delay, life: random(0.25, 0.42),
      skew: random(-0.42, 0.42), phase: random(0, tau), sparks: count,
    })
  }

  function discharge(g: Ring, p: Paint, start: number, intensity: number, preset: Preset) {
    if (preset === 'zap') {
      loop(g, p, start - 12, 24, 11, 0, Math.ceil(2 * intensity))
      return
    }
    const trace = preset === 'trace'
    const count = Math.min(16, Math.ceil(g.length / 76 + 1.4 * intensity))
    const step = g.length / count
    for (let i = 0; i < count; i++) {
      const s = start + (i + (i ? random(-0.15, 0.13) : 0)) * step
      const delay = i ? random(0.015, trace ? 0.07 : 0.14) : 0
      const limit = Math.min(35, g.h * 0.83)
      const height = trace ? random(6, 12) : i % 2 ? random(7, 16) : random(0.7, 1) * limit
      loop(g, p, s, step * (trace ? 1.04 : random(0.56, 1.06)), height, delay, Math.ceil(3 * intensity))
      k.shower(g, p, s, Math.ceil(2 * intensity), 173, delay)
    }
  }

  function sustain(f: Field, dt: number) {
    f.carry += dt * (4 + 18 * f.level ** 2)
    f.time += dt * (85 + 160 * f.level)
    while (f.carry >= 1) {
      f.carry--
      const s = f.time + random(-15, 15) + (Math.random() < 0.5 ? f.rim.length / 2 : 0)
      loop(f.rim, paint, s, random(23, 45 + f.level * 30), 6 + random(11, 29) * f.level, 0, Math.ceil(f.level * 3))
      k.shower(f.rim, paint, s, 2, 72 + 132 * f.level, 0)
    }
  }

  /** Where point `i` of 24 on a strand is now; leaves the normal there in `at` */
  function point(a: Loop, i: number, strand: number) {
    const t = a.age / a.life
    const lift = (1 - (1 - clamp(t * 3.2)) ** 3) * (1 - clamp((t - 0.42) / 0.58) ** 1.5)
    const twist = t * 8 + a.phase
    const u = i / 24
    const arch = Math.sin(Math.PI * u)
    const wave = Math.sin(u * tau * 1.5 - twist)
    const ripple = Math.sin(17 * u + twist) * 0.064 + Math.sin(i * 2.54 + Math.floor(t * 9)) * 0.037
    const bend = arch * (a.skew * lift + 0.07 * strand * wave) - Math.sin(tau * u) * 0.052 * lift
    const h = a.height * lift * arch * (0.91 + 0.15 * strand * wave + ripple)
    k.edge(a.rim, a.start + (u + bend) * a.span)
    return { x: at.x + at.nx * h, y: at.y + at.ny * h }
  }

  /** The loop snaps at the top and throws its sparks once, a little way into its life */
  function snap(a: Loop) {
    if (a.age < 0 || a.age / a.life < 0.28 || !a.sparks) return
    const p = point(a, 12, 1)
    const angle = Math.atan2(at.ny, at.nx)
    for (let j = 0; j < a.sparks; j++) k.spark(a.paint, p.x, p.y, angle + random(-1.75, 1.75), random(50, 125), 0, 94)
    a.sparks = 0
  }

  // A travelling knot crosses two filaments as the loop stretches and pinches shut.
  function arc(a: Loop) {
    const t = a.age / a.life
    const power = (1 - t ** 1.65) * (0.87 + 0.13 * Math.sin(a.age * 89 + a.phase))
    const knot = Math.min(24, Math.round(24 * t * 1.35))
    for (let strand = 1; strand >= -1; strand -= 2) {
      ctx.beginPath()
      for (let i = 0; i <= 24; i++) {
        const { x: px, y: py } = point(a, i, strand)
        ctx.lineTo(px, py)
        if (strand < 0) continue
        if (i === 0 || i === 24) k.light(a.paint, px, py, 18, power * 0.68)
        if (i % 5 === 2) k.light(a.paint, px, py, 13, power * 0.3)
        if (i === knot) {
          k.light(a.paint, px, py, 14, power)
          k.light(a.paint, px, py, 4, power)
        }
      }
      if (strand === 1) k.plasma(a.paint, power, 1.13)
      else k.plasma(a.paint, power * 0.68, 0.73)
    }
  }

  return {
    trigger(rim: Rim, preset: Preset, intensity: number) {
      intensity = Math.min(2, intensity)
      if (!(intensity > 0)) return
      const g = k.ring(rim)
      if (k.fire(g, preset, intensity)) discharge(g, paint, random(0, g.length), intensity, preset)
    },
    setCharge: k.setCharge,
    step(dt) {
      age(k.flashes, dt)
      for (const f of k.charges.values()) sustain(f, dt)
      age(arcs, dt)
      for (const a of arcs) snap(a)
      age(k.sparks, dt, k.spare)
    },
    draw() {
      k.begin()
      each(k.flashes, k.flash)
      for (const f of k.charges.values()) k.outline(f.rim, paint, 0.2 + f.level * 0.64)
      each(arcs, arc)
      each(k.sparks, k.mote)
    },
    clear() {
      arcs.length = 0
      k.clear()
    },
  }
}
