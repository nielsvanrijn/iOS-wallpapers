// Port of ui-vue's electric-sparks `forked` engine, frame-driven: `step` simulates, `draw` only paints
import { age, createPlasma, each, random, tau, type Field, type Paint, type Ring, type Timed } from './plasma'
import type { Engine, Preset, Rim, Setup } from './stage'

interface Bolt extends Timed {
  points: Float32Array
  width: number
  peak: number
  seed: number
}

/** Forked lightning grows from the rim, then a return stroke follows the same branches and scatters hot sparks */
export function createForked(setup: Setup): Engine {
  const k = createPlasma(setup)
  const { ctx, at, paint } = k
  const arcs: Bolt[] = []

  // Subdivide a fixed channel so a return stroke can retrace the leader.
  function branch(paint: Paint, px: number, py: number, angle: number, length: number, delay: number, width: number) {
    const points = new Float32Array(18)
    points[0] = px
    points[1] = py
    points[16] = px + Math.cos(angle) * length
    points[17] = py + Math.sin(angle) * length
    for (let stride = 8; stride >= 2; stride /= 2) {
      for (let i = stride; i < 16; i += stride * 2) {
        const offset = length * stride * random(-0.027, 0.027)
        points[i] = (points[i - stride]! + points[i + stride]!) / 2 - Math.sin(angle) * offset
        points[i + 1] = (points[i - stride + 1]! + points[i + stride + 1]!) / 2 + Math.cos(angle) * offset
      }
    }
    addBolt(paint, points, width, delay, 0.05)
    if (width > 0.9) {
      const sign = Math.random() < 0.5 ? -1 : 1
      branch(paint, points[6]!, points[7]!, angle + sign * random(0.52, 1.16), length * 0.58, delay + 0.018, 0.66)
      branch(paint, points[10]!, points[11]!, angle - sign * random(0.4, 0.91), length * 0.41, delay + 0.031, 0.47)
      k.spark(paint, points[14]!, points[15]!, angle, 65, delay + 0.046, 105)
    }
  }

  function addBolt(paint: Paint, points: Float32Array, width: number, delay: number, peak: number) {
    if (arcs.length >= 64) arcs.shift()
    arcs.push({ paint, points, age: -delay, life: random(0.24, 0.37), width, peak, seed: random(0, tau) })
  }

  function strike(g: Ring, p: Paint, s: number, span: number, size: number, delay: number, count: number) {
    const steps = Math.min(42, Math.max(6, Math.ceil(Math.abs(span) / 3)))
    const points = new Float32Array((steps + 1) * 2)
    const fork = Math.floor(random(0.22, 0.76) * steps)
    for (let i = 0; i <= steps; i++) {
      k.edge(g, s + span * i / steps)
      const lift = Math.sin(Math.PI * i / steps) * random(-1, 6)
      const x = at.x + at.nx * lift
      const y = at.y + at.ny * lift
      points[2 * i] = x
      points[2 * i + 1] = y
      if (i === fork) {
        const angle = Math.atan2(at.ny, at.nx) + random(-0.95, 0.95)
        branch(p, x, y, angle, size, delay + 0.035 * i / steps, 1.02)
      }
    }
    addBolt(p, points, 1.23, delay, 0.037)
    k.shower(g, p, s + span * fork / steps, count, 230, delay + 0.015)
  }

  function discharge(g: Ring, p: Paint, start: number, intensity: number, preset: Preset) {
    const small = preset === 'zap'
    const trace = preset === 'trace'
    const count = small ? 1 : Math.min(13, Math.ceil(g.length / 87 + intensity * 1.36))
    const span = small ? 27 : g.length / count
    for (let i = 0; i < count; i++) {
      const dir = i % 2 ? -1 : 1
      const s = start + Math.floor(i / 2) * span * dir
      const delay = i ? random(0.01, 0.052) + i / count * (trace ? 0.03 : 0.12) : 0
      const size = small ? 11 : trace ? random(9, 22) : random(20, g.w < 65 ? 29 : 41)
      strike(g, p, s, span * dir * 1.07, size, delay, Math.round((small ? 3 : trace ? 2 : 5) * intensity))
    }
  }

  function sustain(f: Field, dt: number) {
    f.carry += dt * (3 + 22 * f.level ** 2)
    while (f.carry >= 1) {
      f.carry--
      strike(f.rim, paint, random(0, f.rim.length), 19 + 40 * f.level, random(9, 12 + f.level * 25), 0, Math.ceil(f.level * 4))
    }
  }

  function arc(a: Bolt) {
    const { age, paint, points, width, peak } = a
    const t = age / a.life
    const head = Math.min(1, age / peak)
    const end = points.length / 2 - 1
    const n = Math.min(end, Math.ceil(end * head))
    const returnTime = 0.116 + a.seed * 0.006
    const relight = Math.max(0, 1 - Math.abs(age - returnTime) / 0.043)
    const power = (0.66 + 0.23 * Math.cos(92 * age + a.seed)) * (1 - t) + 0.54 * (1 - t) ** 2 + relight * 0.58
    const hot = width >= 1
    const px = points[2 * n]!
    const py = points[2 * n + 1]!
    if (hot) {
      k.light(paint, points[0]!, points[1]!, 23, power * 0.65)
      k.light(paint, px, py, 12, power * 0.55)
    }
    ctx.beginPath()
    ctx.moveTo(points[0]!, points[1]!)
    for (let i = 1; i <= n; i++) {
      const shiver = i === end ? 0 : relight * Math.sin(i * 5 + a.seed) * 1.2
      ctx.lineTo(points[i * 2]! + shiver, points[i * 2 + 1]! - shiver)
    }
    k.plasma(paint, power * (hot ? 1 : 0.86), width * (1 - 0.38 * t))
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
