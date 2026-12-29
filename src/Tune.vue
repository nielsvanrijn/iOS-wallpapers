<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import LockOverlay from './components/LockOverlay.vue'
import { EFFECTS } from './effects'
import type { Look, Scene } from './effects/types'
import { calmAreas, clockLayout, type Arrangement } from './lib/layout'
import { seeded } from './lib/random'
import { PARAMS } from './tune/params'

/** An iPhone 16 Pro screen in points; previewed at 2x to stay smooth */
const W = 402
const H = 874
const DPR = 2
const FPS = 60
/** The Live Photo runs 5x for 0.8 s and rests on its still at 0.5 s: 150 steps of simulated time */
const STILL_STEPS = 150

const effectId = ref(EFFECTS[0]!.id)
const effect = computed(() => EFFECTS.find(e => e.id === effectId.value)!)
const baseId = ref(effect.value.looks[0]!.id)
const base = computed(() => effect.value.looks.find(l => l.id === baseId.value) ?? effect.value.looks[0]!)
const seed = ref(base.value.seed)
const tune = reactive<Record<string, number>>({})
const arrangement = ref<Arrangement>('clean')
const speed = ref<1 | 5>(1)
const keepRunning = ref(false)
const status = ref('')
const copied = ref(false)

const canvas = ref<HTMLCanvasElement | null>(null)
const host = ref<HTMLElement | null>(null)
let scene: Scene | undefined
let raf = 0
let ignoreWatch = false

function loadLook(look: Look) {
  ignoreWatch = true
  seed.value = look.seed
  for (const k of Object.keys(tune)) delete tune[k]
  Object.assign(tune, effect.value.defaults, look.tune)
  nextTick(() => {
    ignoreWatch = false
    restart()
  })
}

async function restart() {
  cancelAnimationFrame(raf)
  scene?.dispose()
  scene = undefined
  const cv = canvas.value
  if (!cv || !host.value) return
  status.value = 'Warming up…'
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  const look: Look = { ...base.value, seed: seed.value, tune: { ...tune } }
  Math.random = seeded(look.seed)
  cv.width = W * DPR
  cv.height = H * DPR
  const s = effect.value.create({ canvas: cv, width: W, height: H, dpr: DPR, look, clock: clockLayout(W, H).box, calm: calmAreas(W, H, arrangement.value), arrangement: arrangement.value, host: host.value })
  scene = s
  for (let i = 0; i < effect.value.warmup * FPS; i++) {
    s.step(1 / FPS)
    s.draw()
  }
  s.wake()
  status.value = ''
  let steps = 0
  const start = performance.now()
  const frame = (now: number) => {
    if (scene !== s) return
    // Fixed steps against the wall clock, so 120 Hz screens play at the same speed
    const due = Math.floor((now - start) / 1000 * FPS) * speed.value
    const goal = keepRunning.value ? due : Math.min(due, STILL_STEPS)
    if (goal > steps) {
      while (steps < goal) {
        s.step(1 / FPS)
        steps++
      }
      s.draw()
    }
    if (keepRunning.value || steps < STILL_STEPS) raf = requestAnimationFrame(frame)
    else status.value = 'Still — tap the phone to wake again'
  }
  raf = requestAnimationFrame(frame)
}

let timer: ReturnType<typeof setTimeout> | undefined
function later() {
  if (ignoreWatch) return
  clearTimeout(timer)
  timer = setTimeout(restart, 250)
}

watch(effectId, () => {
  baseId.value = effect.value.looks[0]!.id
  loadLook(base.value)
})
watch(baseId, () => loadLook(base.value))
watch([seed, arrangement, speed, () => ({ ...tune })], later)
watch(keepRunning, v => v && restart())

function randomSeed() {
  seed.value = crypto.getRandomValues(new Uint16Array(1))[0]! % 1000
}

const settings = computed(() => JSON.stringify({ effect: effectId.value, from: baseId.value, seed: seed.value, tune: Object.fromEntries(PARAMS[effectId.value]!.map(p => [p.key, tune[p.key]])) }))
watch(settings, v => history.replaceState(null, '', `#${encodeURIComponent(v)}`))

async function copy() {
  await navigator.clipboard.writeText(settings.value)
  copied.value = true
  setTimeout(() => copied.value = false, 1500)
}

onMounted(() => {
  try {
    const saved = JSON.parse(decodeURIComponent(location.hash.slice(1)))
    if (EFFECTS.some(e => e.id === saved.effect)) {
      ignoreWatch = true
      effectId.value = saved.effect
      baseId.value = saved.from
      nextTick(() => {
        loadLook({ ...base.value, seed: saved.seed, tune: saved.tune })
      })
      return
    }
  }
  catch {}
  loadLook(base.value)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  scene?.dispose()
})

const fmt = (v: number | undefined, step: number) => v === undefined ? '' : step >= 1 ? String(Math.round(v)) : v.toFixed(Math.min(3, Math.ceil(-Math.log10(step))))
</script>

<template>
  <div class="min-h-dvh bg-[#07070a] text-white">
    <div ref="host" class="hidden" />
    <div class="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-8 md:flex-row md:items-start">
      <div class="mx-auto w-full max-w-[360px] shrink-0 md:sticky md:top-8 md:w-[360px]">
        <button
          type="button"
          class="relative block w-full cursor-pointer overflow-hidden rounded-[12.8%/5.9%] shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_30px_90px_-20px_rgb(0_0_0/0.9)] [container-type:inline-size]"
          :style="{ aspectRatio: `${W} / ${H}`, background: `linear-gradient(${base.sky[0]}, ${base.sky[1]})` }"
          aria-label="Wake the phone"
          @click="restart"
        >
          <canvas ref="canvas" class="absolute inset-0 h-full w-full" />
          <LockOverlay :width="W" :height="H" :widgets="arrangement === 'widgets'" />
        </button>
        <p class="mt-3 h-5 text-center text-sm text-white/50">{{ status }}</p>
      </div>

      <div class="min-w-0 flex-1 space-y-6">
        <header>
          <h1 class="text-2xl font-semibold">Motion tuner</h1>
          <p class="mt-1 text-sm text-white/55">
            Tune an effect, then copy the settings and send them over to render as a variant.
            Tap the phone to wake it again.
          </p>
        </header>

        <section class="grid gap-3 sm:grid-cols-2">
          <label class="block text-sm">
            <span class="text-white/60">Effect</span>
            <select v-model="effectId" class="mt-1 w-full rounded-lg bg-white/10 px-3 py-2">
              <option v-for="e in EFFECTS" :key="e.id" :value="e.id">{{ e.name }}</option>
            </select>
          </label>
          <label class="block text-sm">
            <span class="text-white/60">Start from</span>
            <select v-model="baseId" class="mt-1 w-full rounded-lg bg-white/10 px-3 py-2">
              <option v-for="l in effect.looks" :key="l.id" :value="l.id">{{ l.name }}</option>
            </select>
          </label>
          <label class="block text-sm">
            <span class="text-white/60">Seed</span>
            <span class="mt-1 flex gap-2">
              <input v-model.number="seed" type="number" min="0" class="w-full rounded-lg bg-white/10 px-3 py-2">
              <button type="button" class="rounded-lg bg-white/10 px-3 py-2 hover:bg-white/20" @click="randomSeed">Random</button>
            </span>
          </label>
          <div class="text-sm">
            <span class="text-white/60">Lock screen</span>
            <div class="mt-1 flex gap-2">
              <button
                v-for="a in (['clean', 'widgets'] as const)" :key="a" type="button"
                class="flex-1 rounded-lg px-3 py-2" :class="arrangement === a ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20'"
                @click="arrangement = a"
              >
                {{ a === 'clean' ? 'Clean' : 'With widgets' }}
              </button>
            </div>
          </div>
          <div class="text-sm">
            <span class="text-white/60">Playback</span>
            <div class="mt-1 flex gap-2">
              <button
                v-for="v in ([1, 5] as const)" :key="v" type="button"
                class="flex-1 rounded-lg px-3 py-2" :class="speed === v ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20'"
                @click="speed = v"
              >
                {{ v === 1 ? 'Real speed' : '5× (as in the Live Photo)' }}
              </button>
            </div>
          </div>
          <label class="flex items-center gap-2 self-end pb-2 text-sm">
            <input v-model="keepRunning" type="checkbox" class="size-4">
            <span class="text-white/70">Keep running after the still</span>
          </label>
        </section>

        <section class="space-y-4 rounded-2xl bg-white/[0.04] p-5">
          <div v-for="p in PARAMS[effectId]" :key="p.key" class="grid grid-cols-[9rem_1fr_3.5rem] items-center gap-3 text-sm">
            <span class="text-white/70">{{ p.label }}</span>
            <div v-if="p.options" class="flex gap-2">
              <button
                v-for="(o, i) in p.options" :key="o" type="button"
                class="flex-1 rounded-lg px-3 py-1.5" :class="tune[p.key] === i ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20'"
                @click="tune[p.key] = i"
              >
                {{ o }}
              </button>
            </div>
            <input v-else v-model.number="tune[p.key]" type="range" :min="p.min" :max="p.max" :step="p.step" class="w-full accent-white">
            <span class="text-right tabular-nums text-white/55">{{ p.options ? '' : fmt(tune[p.key], p.step) }}</span>
          </div>
          <button type="button" class="text-sm text-white/50 underline hover:text-white" @click="loadLook(base)">
            Reset to “{{ base.name }}”
          </button>
        </section>

        <section>
          <div class="flex items-center gap-3">
            <button type="button" class="rounded-full bg-white px-5 py-2.5 font-medium text-black hover:bg-white/90" @click="copy">
              {{ copied ? 'Copied' : 'Copy settings' }}
            </button>
            <span class="text-sm text-white/45">The page link keeps these settings too.</span>
          </div>
          <pre class="mt-3 whitespace-pre-wrap break-all rounded-xl bg-white/[0.04] p-4 text-xs text-white/60">{{ settings }}</pre>
        </section>
      </div>
    </div>
  </div>
</template>
