<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import GridBackground from './components/GridBackground.vue'
import LockOverlay from './components/LockOverlay.vue'
import { EFFECTS } from './effects'
import { luma, toRgb, type Look, type Scene } from './effects/types'
import { calmAreas, clockLayout, type Arrangement } from './lib/layout'
import { makeLivePhoto } from './lib/livephoto/make'
import { guessModel, MODELS, sizeKey } from './lib/models'
import { seeded } from './lib/random'
import { asset, loadManifest, type Manifest } from './manifest'
import { PARAMS } from './tune/params'

/** An iPhone 16 Pro screen in points; previewed at 2x to stay smooth */
const W = 402
const H = 874
const DPR = 2
const FPS = 60
/** The Live Photo runs 5x for 0.8 s and rests on its still at 0.5 s: 150 steps of simulated time */
const STILL_STEPS = 150

const manifest = ref<Manifest>({})
const detected = guessModel()

const effectId = ref(EFFECTS[0]!.id)
const effect = computed(() => EFFECTS.find(e => e.id === effectId.value)!)
const lookIndex = ref(0)
const base = computed(() => effect.value.looks[lookIndex.value] ?? effect.value.looks[0]!)
const seed = ref(base.value.seed)
const tune = reactive<Record<string, number>>({})
const skyTop = ref(base.value.sky[0])
const skyBottom = ref(base.value.sky[1])
const ink = ref(base.value.ink)
const arrangement = ref<Arrangement>('clean')
const speed = ref<1 | 5>(1)
/** After the still: stop there, keep the effect running, or lock and wake the phone again */
const after = ref<'stop' | 'run' | 'loop'>('stop')
const AFTER = [{ id: 'stop', name: 'Stop at the still' }, { id: 'run', name: 'Keep running' }, { id: 'loop', name: 'Loop wake' }] as const
/** A black veil over the screen, as when the phone is locked, and how fast it fades */
const veil = ref(0)
const veilMs = ref(0)
const status = ref('')
const COLOURS = [{ label: 'Sky top', model: skyTop }, { label: 'Sky bottom', model: skyBottom }, { label: 'Effect', model: ink }]

const poster = (lookId: string) => asset(manifest.value[effectId.value]?.[lookId]?.clean?.poster)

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

/** `fromBlack` wakes the phone from a dark screen, as the real lock screen does */
async function restart(fromBlack = false) {
  // The maker needs the memory and the seeded Math.random to itself
  if (making.value !== null) return
  veilMs.value = 0
  veil.value = fromBlack ? 1 : 0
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
  if (fromBlack) {
    veilMs.value = 350
    veil.value = 0
  }
  let steps = 0
  const start = performance.now()
  const frame = (now: number) => {
    if (scene !== s) return
    // Fixed steps against the wall clock, so 120 Hz screens play at the same speed
    const due = Math.floor((now - start) / 1000 * FPS) * speed.value
    const goal = after.value === 'run' ? due : Math.min(due, STILL_STEPS)
    if (goal > steps) {
      while (steps < goal) {
        s.step(1 / FPS)
        steps++
      }
      s.draw()
    }
    if (after.value === 'run' || steps < STILL_STEPS) raf = requestAnimationFrame(frame)
    else if (after.value === 'loop') setTimeout(() => lock(s), 1500)
    else status.value = 'Tap the phone to wake it again'
  }
  raf = requestAnimationFrame(frame)
}

/** Turns the screen off and wakes it again, unless something restarted the scene meanwhile */
function lock(s: Scene) {
  if (scene !== s || after.value !== 'loop') return
  veilMs.value = 220
  veil.value = 1
  setTimeout(() => scene === s && after.value === 'loop' && restart(true), 700)
}

let timer: ReturnType<typeof setTimeout> | undefined
function later() {
  if (ignoreWatch) return
  clearTimeout(timer)
  timer = setTimeout(restart, 250)
}

function pickEffect(id: string) {
  if (id === effectId.value) return
  ignoreWatch = true
  effectId.value = id
  lookIndex.value = 0
  loadLook(base.value)
}
function pickLook(i: number) {
  lookIndex.value = i
  loadLook(base.value)
}
watch([seed, arrangement, speed, skyTop, skyBottom, ink, () => ({ ...tune })], later)
watch(after, v => v !== 'stop' && restart(v === 'loop'))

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

const settings = computed(() => JSON.stringify({ effect: effectId.value, from: base.value.id, seed: seed.value, sky: [skyTop.value, skyBottom.value], ink: ink.value, tune: Object.fromEntries(PARAMS[effectId.value]!.map(p => [p.key, tune[p.key]])) }))
watch(settings, v => history.replaceState(null, '', `#${encodeURIComponent(v)}`))

const modelId = ref((detected ?? MODELS.find(m => m.id === 'iphone-16-pro')!).id)
const model = computed(() => MODELS.find(m => m.id === modelId.value)!)
const making = ref<number | null>(null)
const made = ref<{ url: string, name: string } | null>(null)
const failure = ref('')
const steps = [
  'Tap <b>Make Live Photo</b>. Your phone renders it, then Safari keeps it in Files, under Downloads.',
  'Open <b>Files → Downloads</b> and tap the zip. It unpacks into a Live Photo.',
  'Open the Live Photo, tap its <b>name at the top → Save to Photos</b>. It lands in Photos marked LIVE.',
]

async function make() {
  const name = `${effectId.value}-${base.value.id}-${seed.value}${arrangement.value === 'widgets' ? '-widgets' : ''}-${sizeKey(model.value.screen)}`
  cancelAnimationFrame(raf)
  clearTimeout(timer)
  scene?.dispose()
  scene = undefined
  failure.value = ''
  if (made.value) URL.revokeObjectURL(made.value.url)
  made.value = null
  making.value = 0
  try {
    const blob = await makeLivePhoto({ effect: effect.value, look: current(), arrangement: arrangement.value, screen: model.value.screen, name, onProgress: p => making.value = p })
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

const copied = ref(false)
async function share() {
  await navigator.clipboard.writeText(location.href)
  copied.value = true
  setTimeout(() => copied.value = false, 1500)
}

/** Shared links, and links from the old tuner page, carry the settings in the hash */
async function fromHash() {
  try {
    const saved = JSON.parse(decodeURIComponent(location.hash.slice(1)))
    const e = EFFECTS.find(x => x.id === saved.effect)
    if (e) {
      ignoreWatch = true
      effectId.value = e.id
      lookIndex.value = Math.max(0, e.looks.findIndex(l => l.id === saved.from))
      await nextTick()
      loadLook({ ...base.value, seed: saved.seed ?? base.value.seed, tune: saved.tune, sky: saved.sky ?? base.value.sky, ink: saved.ink ?? base.value.ink })
      return
    }
  }
  catch {}
  loadLook(base.value)
}

onMounted(() => {
  loadManifest().then(m => manifest.value = m)
  fromHash()
  // A link pasted into the open tab only changes the hash
  window.addEventListener('hashchange', fromHash)
})
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', fromHash)
  cancelAnimationFrame(raf)
  scene?.dispose()
})

const fmt = (v: number | undefined, step: number) => v === undefined ? '' : step >= 1 ? String(Math.round(v)) : v.toFixed(Math.min(3, Math.ceil(-Math.log10(step))))
</script>

<template>
  <div ref="host" class="hidden" />
  <GridBackground class="pb-2" :size="56" :speed="4">
    <div class="mx-auto max-w-6xl px-5 pt-8 sm:px-8 sm:pt-10">
      <header class="flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <span class="relative grid size-7 place-items-center rounded-full bg-gradient-to-br from-glow to-[#8f7cff] shadow-[0_0_24px_-4px_var(--color-glow)]">
            <span class="size-2.5 rounded-full bg-[#07070a]" />
          </span>
          <span class="text-[15px] font-semibold tracking-tight">Live Lock Screens</span>
        </div>
        <span class="hidden text-sm text-mute sm:block">iOS 17 and later</span>
      </header>

      <section class="mx-auto mt-8 max-w-2xl text-center">
        <h1 class="font-display text-[30px] leading-[1.05] tracking-tight sm:text-[40px]">
          A lock screen that comes alive when you pick up your phone.
        </h1>
        <p class="mx-auto mt-4 max-w-xl text-[16px] leading-relaxed text-mute">
          Pick an effect, make it yours, and your phone renders it as a Live Photo at its exact resolution.
        </p>
      </section>

      <nav class="mt-6 flex flex-wrap justify-center gap-2" aria-label="Effects">
        <button v-for="e in EFFECTS" :key="e.id" type="button" class="pill" :data-on="e.id === effectId" @click="pickEffect(e.id)">
          {{ e.name }}
        </button>
      </nav>
      <p class="mx-auto mt-3 max-w-xl text-center text-[13px] leading-snug text-mute">{{ effect.tagline }}</p>
    </div>

  </GridBackground>

  <main class="mx-auto grid max-w-6xl gap-10 px-5 pb-24 pt-6 sm:px-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-14">
    <div class="lg:sticky lg:top-8 lg:self-start">
      <button
        type="button"
        class="relative mx-auto block w-[min(72vw,320px)] cursor-pointer overflow-hidden rounded-[12.8%/5.9%] shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_30px_90px_-20px_rgb(0_0_0/0.9)] [container-type:inline-size]"
        :style="{ aspectRatio: `${W} / ${H}`, background: `linear-gradient(${skyTop}, ${skyBottom})` }"
        aria-label="Wake the phone"
        @click="restart(true)"
      >
        <canvas ref="canvas" class="absolute inset-0 h-full w-full" />
        <LockOverlay :width="W" :height="H" :widgets="arrangement === 'widgets'" />
        <div data-veil class="pointer-events-none absolute inset-0 bg-black" :style="{ opacity: veil, transition: `opacity ${veilMs}ms ease-out` }" />
      </button>
      <p class="mt-3 h-5 text-center text-[13px] text-mute">{{ status }}</p>
      <div class="mt-3 flex justify-center gap-2 text-[13px]">
        <button v-for="v in ([1, 5] as const)" :key="v" type="button" class="pill !px-3 !py-1.5" :data-on="speed === v" @click="speed = v">
          {{ v === 1 ? 'Real speed' : '5×, as on the phone' }}
        </button>
      </div>
      <div class="mt-2 flex justify-center gap-2 text-[13px]">
        <button v-for="a in AFTER" :key="a.id" type="button" class="pill !px-3 !py-1.5" :data-on="after === a.id" @click="after = a.id">
          {{ a.name }}
        </button>
      </div>
    </div>

    <div class="flex min-w-0 flex-col gap-8">
      <section class="panel">
        <div class="flex items-center justify-between">
          <h2 class="step">Motion</h2>
          <button type="button" class="pill !px-3.5 !py-1.5 text-[13px]" @click="randomize">Randomize</button>
        </div>
        <div class="flex gap-2 overflow-x-auto pb-1" role="radiogroup" :aria-label="`${effect.name} variants`">
          <button
            v-for="(l, i) in effect.looks" :key="l.id" type="button" role="radio" :aria-checked="i === lookIndex"
            class="look" :data-on="i === lookIndex" @click="pickLook(i)"
          >
            <img v-if="poster(l.id)" :src="poster(l.id)" alt="" class="h-16 w-[30px] rounded-[5px] object-cover">
            <span v-else class="h-16 w-[30px] rounded-[5px]" :style="{ background: `linear-gradient(${l.sky[0]}, ${l.sky[1]})` }" />
            <span>{{ l.name }}</span>
          </button>
        </div>
        <div class="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_2.75rem] sm:grid-cols-[8.5rem_minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-3.5 text-[14px]">
          <span class="text-mute">Seed</span>
          <input v-model.number="seed" type="number" min="0" class="w-full min-w-0 rounded-lg bg-white/[0.06] px-3 py-1.5">
          <button type="button" class="text-right text-[13px] text-mute underline hover:text-ink" @click="randomSeed">New</button>
          <template v-for="p in PARAMS[effectId]" :key="p.key">
            <span class="text-mute">{{ p.label }}</span>
            <div v-if="p.options" class="col-span-2 flex flex-wrap gap-1.5">
              <button
                v-for="(o, i) in p.options" :key="o" type="button"
                class="rounded-lg px-2.5 py-1 text-[13px]" :class="tune[p.key] === i ? 'bg-white text-black' : 'bg-white/[0.06] hover:bg-white/[0.12]'"
                @click="tune[p.key] = i"
              >
                {{ o }}
              </button>
            </div>
            <template v-else>
              <input v-model.number="tune[p.key]" type="range" :min="p.min" :max="p.max" :step="p.step" class="w-full min-w-0 accent-white">
              <span class="text-right tabular-nums text-mute">{{ fmt(tune[p.key], p.step) }}</span>
            </template>
          </template>
        </div>
        <button type="button" class="self-start text-[13px] text-mute underline hover:text-ink" @click="loadLook(base)">
          Reset to “{{ base.name }}”
        </button>
      </section>

      <section class="panel">
        <div class="flex items-center justify-between">
          <h2 class="step">Colours</h2>
          <button type="button" class="pill !px-3.5 !py-1.5 text-[13px]" @click="randomColours">Random colours</button>
        </div>
        <div class="grid grid-cols-3 gap-3 text-[13px]">
          <label v-for="c in COLOURS" :key="c.label" class="block">
            <span class="text-mute">{{ c.label }}</span>
            <input v-model="c.model.value" type="color" class="mt-1 block h-10 w-full cursor-pointer rounded-lg bg-white/[0.06] p-1">
          </label>
        </div>
      </section>

      <section class="panel">
        <h2 class="step">Lock screen</h2>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="a in (['clean', 'widgets'] as const)" :key="a" type="button" class="option" :data-on="arrangement === a"
            @click="arrangement = a"
          >
            <span class="text-[14px] font-medium">{{ a === 'clean' ? 'Clean' : 'With widgets' }}</span>
            <span class="text-[12px] text-mute">{{ a === 'clean' ? 'Just the clock' : 'Room for widgets and the corner buttons' }}</span>
          </button>
        </div>
      </section>

      <section class="panel">
        <h2 class="step">Your iPhone</h2>
        <select v-model="modelId" class="rounded-xl bg-white/[0.06] px-3 py-2.5 text-[14px]">
          <option v-for="m in MODELS" :key="m.id" :value="m.id">{{ m.name }} · {{ m.screen.width }} × {{ m.screen.height }}</option>
        </select>
        <p v-if="detected" class="text-[13px] text-mute">Picked from your screen: {{ detected.name }} or a model with the same size.</p>

        <button type="button" class="download disabled:opacity-60" :disabled="making !== null" @click="make">
          <span>{{ making === null ? `Make Live Photo for ${model.name}` : `Making… ${Math.round(making * 100)}%` }}</span>
          <span class="text-[13px] font-normal opacity-60">On your device</span>
        </button>
        <p v-if="failure" class="text-[13px] text-red-300">{{ failure }}</p>
        <div class="flex gap-4 text-[13px] text-mute">
          <a v-if="made" :href="made.url" :download="made.name" class="underline hover:text-ink">Download again</a>
          <button type="button" class="underline hover:text-ink" @click="share">{{ copied ? 'Link copied' : 'Copy a link to these settings' }}</button>
        </div>

        <ol class="grid gap-2 sm:grid-cols-3" :data-done="!!made">
          <li v-for="(step, i) in steps" :key="i" class="step-card" :class="{ 'step-next': made && i === 1 }">
            <span class="text-[11px] font-medium uppercase tracking-[0.14em] text-mute">Step {{ i + 1 }}</span>
            <span class="mt-1 block text-[14px] leading-snug" v-html="step" />
          </li>
        </ol>

        <details class="group rounded-2xl border border-line bg-white/[0.025] px-5 py-4 open:pb-5">
          <summary class="flex cursor-pointer list-none items-center justify-between text-[15px] font-medium">
            Then set it as your lock screen
            <span class="text-mute transition-transform group-open:rotate-45">+</span>
          </summary>
          <ol class="mt-4 space-y-3 text-[14px] leading-relaxed text-mute">
            <li><b class="text-ink">In Photos: Share → Use as Wallpaper</b>, or press and hold the lock screen → + → Photos.</li>
            <li>Keep the <b class="text-ink">Live Photo</b> button in the editor on. The animation plays each time you wake your phone. It doesn't play in Low Power Mode.</li>
          </ol>
        </details>
      </section>
    </div>
  </main>
</template>

<style scoped>
@reference "./style.css";

.panel {
  @apply flex flex-col gap-4 rounded-[22px] border border-line bg-white/[0.025] p-5;
}
.step {
  @apply text-[13px] font-medium uppercase tracking-[0.14em] text-mute;
}
.pill {
  @apply flex items-center gap-2 rounded-full border border-line bg-white/[0.03] px-4 py-2 text-[14px] transition hover:bg-white/[0.07];
}
.pill[data-on="true"] {
  @apply border-white/30 bg-white/10;
}
.look {
  @apply flex shrink-0 flex-col items-center gap-1.5 rounded-xl border border-transparent p-1.5 text-[12px] text-mute transition hover:bg-white/[0.05];
}
.look[data-on="true"] {
  @apply border-white/25 bg-white/[0.08] text-ink;
}
.option {
  @apply flex flex-col items-start gap-0.5 rounded-xl border border-line px-3.5 py-3 text-left transition hover:bg-white/[0.05];
}
.option[data-on="true"] {
  @apply border-white/25 bg-white/[0.08];
}
.step-card {
  @apply rounded-2xl border border-line bg-white/[0.025] px-4 py-3.5 transition duration-500;
}
.step-card :deep(b) {
  @apply font-semibold text-ink;
}
[data-done="true"] .step-card {
  @apply border-white/15 bg-white/[0.05];
}
.step-next {
  @apply shadow-[0_0_0_1px_var(--color-glow),0_10px_40px_-20px_var(--color-glow)];
}
.download {
  @apply flex h-14 w-full cursor-pointer items-center justify-between rounded-2xl bg-ink px-6 text-[16px] font-semibold text-[#0b0b0e] shadow-[0_20px_60px_-25px_var(--color-glow)] transition hover:bg-white active:scale-[0.99];
}
</style>
