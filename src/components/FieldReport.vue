<script setup>
import { onMounted, ref, computed } from 'vue'
import { fmt, dayOf } from '../game/clock.js'
import { seedLabel } from '../game/rng.js'

const props = defineProps({ s: Object, best: Number, kind: String })
defineEmits(['new-run', 'replay', 'continue'])
const first = ref(null)
onMounted(() => first.value?.focus())
const days = computed(() => Math.max(0, Math.round((props.s.minute / 1440 - 0.25) * 100) / 100))
</script>

<template>
  <div class="overlay" role="dialog" aria-modal="true" :aria-label="kind === 'dead' ? 'Field report' : 'Morning'">
    <div class="report">
      <h2>{{ kind === 'dead' ? 'Field report' : 'Dawn, day 2' }}</h2>
      <p v-if="kind === 'dead'" class="cause">Cause: {{ s.dead.cause }}.</p>
      <p v-else>You made it through the first night. The radio is still silent.</p>
      <dl>
        <dt>survived</dt><dd>{{ days }} day{{ days === 1 ? '' : 's' }} (until day {{ dayOf(s.minute) }}, {{ fmt(s.minute) }})</dd>
        <dt>streets walked</dt><dd>{{ s.stats.streets }} ({{ s.stats.ran }} run)</dd>
        <dt>rooms searched</dt><dd>{{ s.stats.rooms }}</dd>
        <dt>encounters</dt><dd>{{ s.stats.encounters }}</dd>
        <dt>loudest noise</dt><dd>{{ s.stats.loudest }}</dd>
        <dt>best run</dt><dd>{{ best || '—' }} days</dd>
        <dt>seed</dt><dd>{{ seedLabel(s.seed) }}</dd>
      </dl>
      <div class="row">
        <template v-if="kind === 'dead'">
          <button ref="first" class="primary" @click="$emit('new-run')">New city</button>
          <button @click="$emit('replay')">Same seed again</button>
        </template>
        <template v-else>
          <button ref="first" class="primary" @click="$emit('continue')">Keep going</button>
          <button @click="$emit('new-run')">New city</button>
        </template>
      </div>
    </div>
  </div>
</template>
