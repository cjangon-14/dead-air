<script setup>
import { ref, watch, nextTick, computed } from 'vue'
import { fmt, dayOf } from '../game/clock.js'

const props = defineProps({ log: Array, minute: Number, sanity: Number })
const box = ref(null)
const shown = computed(() => props.log.slice(-120))

watch(
  () => props.log.length,
  async () => {
    await nextTick()
    if (box.value) box.value.scrollTop = box.value.scrollHeight
  },
  { immediate: true },
)
</script>

<template>
  <aside class="log" aria-label="Log">
    <h2>Log</h2>
    <div ref="box" class="log-lines" role="log" aria-live="polite" aria-relevant="additions" tabindex="0">
      <p v-for="(l, i) in shown" :key="log.length - shown.length + i" :class="['line', l.kind]">
        <span class="t" :aria-label="`day ${dayOf(l.t)} ${fmt(l.t)}`">{{ fmt(l.t) }}</span>
        <span class="text">{{ l.text }}</span>
      </p>
    </div>
  </aside>
</template>
