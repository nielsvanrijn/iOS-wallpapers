<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import PhoneFrame from './components/PhoneFrame.vue'
import { CATALOG } from './effects/catalog'
import { ARRANGEMENTS, type Arrangement } from './lib/layout'
import { guessModel, MODELS, sizeKey } from './lib/models'
import { asset, loadManifest, type Manifest } from './manifest'

const manifest = ref<Manifest>({})
const detected = guessModel()

const effectId = ref(CATALOG[0]!.id)
const lookId = ref(CATALOG[0]!.looks[0]!.id)
const modelId = ref((detected ?? MODELS[1]!).id)
const arrangement = ref<Arrangement>('clean')

const effect = computed(() => CATALOG.find(e => e.id === effectId.value)!)
const look = computed(() => effect.value.looks.find(l => l.id === lookId.value) ?? effect.value.looks[0]!)
const model = computed(() => MODELS.find(m => m.id === modelId.value)!)
const points = computed(() => ({ width: model.value.screen.width / 3, height: model.value.screen.height / 3 }))
const wallpaper = computed(() => manifest.value[effect.value.id]?.[look.value.id]?.[arrangement.value])
const generations = [17, 16, 15] as const
const steps = [
  'Tap <b>Make Live Photo</b>. Your phone renders it, then Safari keeps it in Files, under Downloads.',
  'Open <b>Files → Downloads</b> and tap the zip. It unpacks into a Live Photo.',
  'Open the Live Photo, tap its <b>name at the top → Save to Photos</b>. It lands in Photos marked LIVE.',
]

watch(effectId, () => lookId.value = effect.value.looks[0]!.id)

const fileName = computed(() => `${effect.value.id}-${look.value.id}${arrangement.value === 'widgets' ? '-widgets' : ''}-${sizeKey(model.value.screen)}.pvt.zip`)
/** After a download the steps that follow it come into view */
const downloaded = ref(false)
const making = ref<number | null>(null)
const failure = ref('')
watch([effectId, lookId, arrangement, modelId], () => {
  downloaded.value = false
  failure.value = ''
})

/** The effects and the maker load on demand, so the gallery opens fast */
async function make() {
  making.value = 0
  failure.value = ''
  try {
    const [{ EFFECTS }, { makeLivePhoto }] = await Promise.all([import('./effects'), import('./lib/livephoto/make')])
    const blob = await makeLivePhoto({
      effect: EFFECTS.find(e => e.id === effect.value.id)!,
      look: look.value,
      arrangement: arrangement.value,
      screen: model.value.screen,
      name: fileName.value.replace('.pvt.zip', ''),
      onProgress: p => making.value = p,
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = fileName.value
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
    downloaded.value = true
  }
  catch (e) {
    failure.value = e instanceof Error ? e.message : String(e)
  }
  finally {
    making.value = null
  }
}

const tunerLink = computed(() => `${import.meta.env.BASE_URL}tune.html#${encodeURIComponent(JSON.stringify({ effect: effect.value.id, from: look.value.id, seed: look.value.seed, sky: look.value.sky, ink: look.value.ink, tune: look.value.tune ?? {} }))}`)

onMounted(async () => manifest.value = await loadManifest())
</script>

<template>
  <div class="mx-auto max-w-6xl px-5 pb-24 pt-8 sm:px-8 sm:pt-12">
    <header class="flex items-center justify-between">
      <div class="flex items-center gap-2.5">
        <span class="relative grid size-7 place-items-center rounded-full bg-gradient-to-br from-glow to-[#8f7cff] shadow-[0_0_24px_-4px_var(--color-glow)]">
          <span class="size-2.5 rounded-full bg-[#07070a]" />
        </span>
        <span class="text-[15px] font-semibold tracking-tight">Live Lock Screens</span>
      </div>
      <span class="hidden text-sm text-mute sm:block">iOS 17 and later</span>
    </header>

    <section class="mt-10 max-w-2xl sm:mt-12">
      <h1 class="font-display text-[40px] leading-[1.05] tracking-tight sm:text-[52px]">
        A lock screen that comes alive when you pick up your phone.
      </h1>
      <p class="mt-5 max-w-xl text-[17px] leading-relaxed text-mute">
        Original generative effects, rendered right on your phone at its exact resolution as a Live Photo. Make one, save it to Photos and set it as your wallpaper.
      </p>
    </section>

    <main class="mt-10 grid gap-12 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-16">
      <div class="lg:sticky lg:top-10 lg:self-start">
        <div class="mx-auto w-[min(78vw,340px)]">
          <PhoneFrame
            :width="points.width"
            :height="points.height"
            :sky="look.sky"
            :widgets="arrangement === 'widgets'"
            :poster="asset(wallpaper?.poster)"
            :video="asset(wallpaper?.preview)"
          />
          <p class="mt-5 text-center text-[13px] text-mute">
            Tap the phone to wake it again
          </p>
        </div>
      </div>

      <div class="flex flex-col gap-10">
        <section>
          <h2 class="step"><span>1</span> Effect</h2>
          <div class="mt-4 grid grid-cols-2 gap-3">
            <button
              v-for="e in CATALOG"
              :key="e.id"
              type="button"
              class="card group text-left"
              :data-on="e.id === effectId"
              @click="effectId = e.id"
            >
              <span class="relative block aspect-[4/5] overflow-hidden rounded-[14px]" :style="{ background: `linear-gradient(${e.looks[0]!.sky[0]}, ${e.looks[0]!.sky[1]})` }">
                <img
                  v-if="manifest[e.id]?.[e.looks[0]!.id]?.clean?.poster"
                  :src="asset(manifest[e.id]?.[e.looks[0]!.id]?.clean?.poster)"
                  alt=""
                  class="absolute inset-0 h-full w-full object-cover object-[50%_45%] transition-transform duration-700 group-hover:scale-[1.04]"
                >
              </span>
              <span class="mt-3 block px-1 text-[15px] font-semibold">{{ e.name }}</span>
              <span class="mt-1 block px-1 pb-1 text-[13px] leading-snug text-mute">{{ e.tagline }}</span>
            </button>
          </div>
        </section>

        <section>
          <h2 class="step"><span>2</span> Motion</h2>
          <div class="mt-4 flex flex-wrap gap-2">
            <button
              v-for="l in effect.looks"
              :key="l.id"
              type="button"
              class="pill"
              :data-on="l.id === look.id"
              @click="lookId = l.id"
            >
              <span class="size-4 rounded-full ring-1 ring-white/15" :style="{ background: `linear-gradient(135deg, ${l.sky[1]} 0 50%, ${l.swatch} 50%)` }" />
              {{ l.name }}
            </button>
          </div>
        </section>

        <section>
          <h2 class="step"><span>3</span> Lock screen</h2>
          <div class="mt-4 grid grid-cols-2 gap-2">
            <button
              v-for="a in ARRANGEMENTS"
              :key="a.id"
              type="button"
              class="model border border-line"
              :data-on="a.id === arrangement"
              @click="arrangement = a.id"
            >
              <span class="text-[13.5px] font-medium">{{ a.name }}</span>
              <span class="text-[11px] text-mute">{{ a.hint }}</span>
            </button>
          </div>
        </section>

        <section>
          <h2 class="step"><span>4</span> iPhone</h2>
          <div class="mt-4 rounded-2xl border border-line bg-white/[0.025] p-1.5">
            <div v-for="g in generations" :key="g" class="grid grid-cols-2 gap-1 sm:grid-cols-3">
              <button
                v-for="m in MODELS.filter(m => m.generation === g)"
                :key="m.id"
                type="button"
                class="model"
                :data-on="m.id === modelId"
                @click="modelId = m.id"
              >
                <span class="text-[13.5px] font-medium">{{ m.name.replace('iPhone ', '') }}</span>
                <span class="text-[11px] tabular-nums text-mute">{{ m.screen.width }} × {{ m.screen.height }}</span>
              </button>
            </div>
          </div>
          <p v-if="detected" class="mt-2.5 text-[13px] text-mute">
            Picked from your screen: {{ detected.name }} or a model with the same size.
          </p>
        </section>

        <section>
          <button type="button" class="download w-full disabled:opacity-60" :disabled="making !== null" @click="make">
            <span>{{ making === null ? `Make Live Photo for ${model.name}` : `Making… ${Math.round(making * 100)}%` }}</span>
            <span class="text-[13px] font-normal opacity-60">Rendered on your device</span>
          </button>
          <p v-if="failure" class="mt-2 text-[13px] text-red-300">{{ failure }}</p>
          <a :href="tunerLink" class="mt-3 inline-block text-[14px] text-mute underline hover:text-ink">Tune this one: seed, motion and colours →</a>

          <ol class="mt-4 grid gap-2 sm:grid-cols-3" :data-done="downloaded">
            <li v-for="(step, i) in steps" :key="i" class="step-card" :class="{ 'step-next': downloaded && i === 1 }">
              <span class="text-[11px] font-medium uppercase tracking-[0.14em] text-mute">Step {{ i + 1 }}</span>
              <span class="mt-1 block text-[14px] leading-snug" v-html="step" />
            </li>
          </ol>

          <details class="group mt-5 rounded-2xl border border-line bg-white/[0.025] px-5 py-4 open:pb-5">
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
  </div>
</template>

<style scoped>
@reference "./style.css";

.step {
  @apply flex items-center gap-2.5 text-[13px] font-medium uppercase tracking-[0.14em] text-mute;
}
.step span {
  @apply grid size-5 place-items-center rounded-full border border-line text-[11px] tracking-normal text-ink;
}
.card {
  @apply rounded-[20px] border border-line bg-white/[0.025] p-1.5 transition duration-300 hover:bg-white/[0.05];
}
.card[data-on="true"] {
  @apply border-white/25 bg-white/[0.06] shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_20px_60px_-30px_var(--color-glow)];
}
.pill {
  @apply flex items-center gap-2 rounded-full border border-line bg-white/[0.03] py-2 pl-2.5 pr-4 text-[14px] transition hover:bg-white/[0.07];
}
.pill[data-on="true"] {
  @apply border-white/30 bg-white/10;
}
.model {
  @apply flex flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/[0.05];
}
.model[data-on="true"] {
  @apply bg-white/[0.09] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)];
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
