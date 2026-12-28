<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import LockOverlay from './LockOverlay.vue'

const props = defineProps<{
  /** Screen in points */
  width: number
  height: number
  poster?: string
  video?: string
  /** Show the widget row the wallpaper leaves room for */
  widgets?: boolean
  /** Background while nothing is rendered */
  sky: [string, string]
}>()

const player = ref<HTMLVideoElement | null>(null)
const playing = ref(false)

/** Plays the clip once, as waking the phone does, and rests on its last frame: the still */
async function wake() {
  const v = player.value
  if (!v) return
  v.currentTime = 0
  playing.value = true
  try {
    await v.play()
  }
  catch {
    playing.value = false
  }
}

watch(() => props.video, async () => {
  await nextTick()
  player.value?.load()
  wake()
})

defineExpose({ wake })
</script>

<template>
  <button
    type="button"
    class="group relative block w-full cursor-pointer rounded-[15.5%/7.2%] bg-[#1b1b1f] p-[3.2%] shadow-[0_0_0_1px_rgb(255_255_255/0.09),0_0_0_2px_#2a2a30,0_40px_120px_-20px_rgb(0_0_0/0.9),0_0_160px_-40px_var(--glow)] outline-none transition-transform duration-500 active:scale-[0.99]"
    :style="{ aspectRatio: `${width + width * 0.064} / ${height + width * 0.064}`, '--glow': sky[1] }"
    aria-label="Wake the phone to play the animation"
    @click="wake"
  >
    <span class="absolute -left-[1.1%] top-[17%] h-[5%] w-[1.1%] rounded-l-sm bg-[#2a2a30]" />
    <span class="absolute -left-[1.1%] top-[25%] h-[8%] w-[1.1%] rounded-l-sm bg-[#2a2a30]" />
    <span class="absolute -right-[1.1%] top-[26%] h-[12%] w-[1.1%] rounded-r-sm bg-[#2a2a30]" />
    <span
      class="relative block h-full w-full overflow-hidden rounded-[12.8%/5.9%] [container-type:inline-size]"
      :style="{ background: `linear-gradient(${sky[0]}, ${sky[1]})` }"
    >
      <video
        v-if="video"
        ref="player"
        :key="video"
        class="absolute inset-0 h-full w-full object-cover"
        :poster="poster"
        :src="video"
        muted
        playsinline
        preload="auto"
        @ended="playing = false"
      />
      <img v-else-if="poster" :src="poster" alt="" class="absolute inset-0 h-full w-full object-cover">
      <LockOverlay :width="width" :height="height" :widgets="widgets" />
    </span>
  </button>
</template>
