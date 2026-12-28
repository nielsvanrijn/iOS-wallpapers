<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { clockLayout, lockLayout } from '../lib/layout'

const props = defineProps<{ width: number, height: number, widgets?: boolean }>()

const now = ref(new Date())
const timer = setInterval(() => now.value = new Date(), 1000)
onBeforeUnmount(() => clearInterval(timer))

const time = computed(() => now.value.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }))
const date = computed(() => now.value.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))

// Points to container units: the phone's width is 100cqw
const cq = (pt: number) => `${(pt / props.width) * 100}cqw`
const at = computed(() => clockLayout(props.width, props.height))
const row = computed(() => lockLayout(props.width, props.height).widgets)
</script>

<template>
  <div class="pointer-events-none absolute inset-0 select-none text-white" aria-hidden="true">
    <div class="absolute left-1/2 -translate-x-1/2 rounded-full bg-black" :style="{ top: cq(11), width: cq(124), height: cq(36) }" />
    <div
      class="absolute inset-x-0 text-center font-clock font-semibold capitalize opacity-90 [text-shadow:0_1px_8px_rgb(0_0_0/0.25)]"
      :style="{ top: cq(at.dateY), fontSize: cq(at.dateSize), transform: 'translateY(-50%)' }"
    >
      {{ date }}
    </div>
    <div
      class="absolute inset-x-0 text-center font-clock font-semibold leading-none tracking-[-0.02em] opacity-95 [text-shadow:0_2px_18px_rgb(0_0_0/0.25)]"
      :style="{ top: cq(at.timeY), fontSize: cq(at.timeSize), transform: 'translateY(-50%)' }"
    >
      {{ time }}
    </div>
    <div
      v-if="widgets"
      class="absolute flex items-center justify-between"
      :style="{ left: cq(row.x - row.hw + 8), width: cq(row.hw * 2 - 16), top: cq(row.y), transform: 'translateY(-50%)' }"
    >
      <span class="flex flex-col opacity-90" :style="{ gap: cq(3) }">
        <span class="rounded-full bg-white/70" :style="{ width: cq(110), height: cq(9) }" />
        <span class="rounded-full bg-white/45" :style="{ width: cq(80), height: cq(9) }" />
      </span>
      <span class="flex" :style="{ gap: cq(14) }">
        <span v-for="i in 2" :key="i" class="rounded-full border-white/80" :style="{ width: cq(52), height: cq(52), borderWidth: cq(5) }" />
      </span>
    </div>
    <div class="absolute inset-x-0 flex justify-between" :style="{ bottom: cq(48), paddingInline: cq(46) }">
      <span v-for="i in 2" :key="i" class="grid place-items-center rounded-full bg-black/25 backdrop-blur-md" :style="{ width: cq(50), height: cq(50) }">
        <svg v-if="i === 1" viewBox="0 0 24 24" :style="{ width: cq(20) }" fill="currentColor"><path d="M8 2h8v4l-2 4v11a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V10L8 6V2Zm4 10a1 1 0 0 0-1 1v2a1 1 0 1 0 2 0v-2a1 1 0 0 0-1-1Z" /></svg>
        <svg v-else viewBox="0 0 24 24" :style="{ width: cq(22) }" fill="currentColor"><path d="M9.4 4h5.2l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2.9l1.5-2ZM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z" /></svg>
      </span>
    </div>
    <div class="absolute left-1/2 -translate-x-1/2 rounded-full bg-white/85" :style="{ bottom: cq(8), width: cq(140), height: cq(5) }" />
  </div>
</template>
