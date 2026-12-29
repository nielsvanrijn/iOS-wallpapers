<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import LockOverlay from './components/LockOverlay.vue'
import { EFFECTS } from './effects'
import { luma, toRgb, type Look, type Scene } from './effects/types'
import { calmAreas, clockLayout, type Arrangement } from './lib/layout'
import { makeLivePhoto } from './lib/livephoto/make'
import { guessModel, MODELS, sizeKey } from './lib/models'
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
const skyTop = ref(base.value.sky[0])
const skyBottom = ref(base.value.sky[1])
const ink = ref(base.value.ink)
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
  skyTop.value = look.sky[0]
  skyBottom.value = look.sky[1]
  ink.value = look.ink
  for (const k of Object.keys(tune)) delete tune[k]
  Object.assign(tune, effect.value.defaults, look.tune)
  nextTick(() => {
    ignoreWatch = false
    restart()
  })
}

const current = (): Look => ({ ...base.value, seed: seed.value, tune: { ...tune }, sky: [skyTop.value, skyBottom.value], ink: ink.value, swatch: ink.value })

async function restart() {
  cancelAnimationFrame(raf)
  scene?.dispose()
  scene = undefined
  const cv = canvas.value
  if (!cv || !host.value) return
  status.value = 'Warming up…'
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  const look = current()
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
watch([seed, arrangement, speed, skyTop, skyBottom, ink, () => ({ ...tune })], later)
watch(keepRunning, v => v && restart())

const COLOURS = [{ label: 'Sky top', model: skyTop }, { label: 'Sky bottom', model: skyBottom }, { label: 'Effect', model: ink }]

/** Math.random is the scene's seeded one, so the dice for the controls come from crypto */
const dice = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32

function randomSeed() {
  seed.value = Math.floor(dice() * 1000)
}

/** A new seed and every slider somewhere round its default, so most rolls still look like the effect */
function randomize() {
  randomSeed()
  for (const p of PARAMS[effectId.value]!) {
    if (p.options) {
      tune[p.key] = Math.floor(dice() * p.options.length)
      continue
    }
    const from = effect.value.defaults[p.key] ?? (p.min + p.max) / 2
    const v = from + (dice() - 0.5) * (p.max - p.min) * 0.6
    tune[p.key] = Number(Math.min(p.max, Math.max(p.min, Math.round(v / p.step) * p.step)).toFixed(4))
  }
}

const hsl = (h: number, s: number, l: number) => {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const c = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0')
  return `#${c(0)}${c(8)}${c(4)}`
}

/** A sky in one hue and an ink in another, keeping the sky as light or dark as it is now */
function randomColours() {
  const dark = luma(toRgb(skyTop.value)) < 0.5
  const hue = dice() * 360
  const inkHue = (hue + 60 + dice() * 240) % 360
  const tint = 0.15 + dice() * 0.35
  skyTop.value = hsl(hue, tint, dark ? 0.05 : 0.95)
  skyBottom.value = hsl(hue, tint, dark ? 0.11 : 0.87)
  ink.value = hsl(inkHue, 0.55 + dice() * 0.4, dark ? 0.65 + dice() * 0.2 : 0.18 + dice() * 0.15)
}

const settings = computed(() => JSON.stringify({ effect: effectId.value, from: baseId.value, seed: seed.value, sky: [skyTop.value, skyBottom.value], ink: ink.value, tune: Object.fromEntries(PARAMS[effectId.value]!.map(p => [p.key, tune[p.key]])) }))
watch(settings, v => history.replaceState(null, '', `#${encodeURIComponent(v)}`))

const modelId = ref((guessModel() ?? MODELS.find(m => m.id === 'iphone-16-pro')!).id)
const making = ref<number | null>(null)
const made = ref<{ url: string, name: string } | null>(null)
const failure = ref('')

async function make() {
  const model = MODELS.find(m => m.id === modelId.value)!
  const name = `${effectId.value}-${seed.value}-${sizeKey(model.screen)}`
  cancelAnimationFrame(raf)
  failure.value = ''
  if (made.value) URL.revokeObjectURL(made.value.url)
  made.value = null
  making.value = 0
  try {
    const look = current()
    const blob = await makeLivePhoto({ effect: effect.value, look, arrangement: arrangement.value, screen: model.screen, name, onProgress: p => making.value = p })
    made.value = { url: URL.createObjectURL(blob), name: `${name}.pvt.zip` }
    const a = document.createElement('a')
    a.href = made.value.url
    a.download = made.value.name
    a.click()
  }
  catch (e) {
    failure.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    making.value = null
    restart()
  }
}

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
        loadLook({ ...base.value, seed: saved.seed, tune: saved.tune, sky: saved.sky ?? base.value.sky, ink: saved.ink ?? base.value.ink })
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
          :style="{ aspectRatio: `${W} / ${H}`, background: `linear-gradient(${skyTop}, ${skyBottom})` }"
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
            Tune an effect and its colours, then make the Live Photo for your iPhone right here.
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
          <div class="flex items-center justify-between">
            <h2 class="font-medium">Motion</h2>
            <button type="button" class="rounded-full bg-white/10 px-4 py-1.5 text-sm hover:bg-white/20" @click="randomize">
              Randomize
            </button>
          </div>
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

        <section class="space-y-4 rounded-2xl bg-white/[0.04] p-5">
          <div class="flex items-center justify-between">
            <h2 class="font-medium">Colours</h2>
            <button type="button" class="rounded-full bg-white/10 px-4 py-1.5 text-sm hover:bg-white/20" @click="randomColours">
              Random colours
            </button>
          </div>
          <div class="grid grid-cols-3 gap-3 text-sm">
            <label v-for="c in COLOURS" :key="c.label" class="block">
              <span class="text-white/60">{{ c.label }}</span>
              <input v-model="c.model.value" type="color" class="mt-1 block h-10 w-full cursor-pointer rounded-lg bg-white/10 p-1">
            </label>
          </div>
        </section>

        <section class="space-y-3 rounded-2xl bg-white/[0.04] p-5">
          <h2 class="font-medium">Make the Live Photo</h2>
          <div class="flex flex-wrap items-center gap-3 text-sm">
            <select v-model="modelId" class="rounded-lg bg-white/10 px-3 py-2">
              <option v-for="m in MODELS" :key="m.id" :value="m.id">{{ m.name }}</option>
            </select>
            <button type="button" class="rounded-full bg-white px-5 py-2.5 font-medium text-black hover:bg-white/90 disabled:opacity-50" :disabled="making !== null" @click="make">
              {{ making === null ? 'Make Live Photo' : `Making… ${Math.round(making * 100)}%` }}
            </button>
            <a v-if="made" :href="made.url" :download="made.name" class="text-white/70 underline">Download again</a>
          </div>
          <p v-if="failure" class="text-sm text-red-300">{{ failure }}</p>
          <p class="text-sm text-white/45">
            Made in your browser. On iPhone: open it in Files, tap the zip, open the Live Photo, tap its name at the top → Save to Photos.
          </p>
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
