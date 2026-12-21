<script setup>
import { onMounted, ref, computed } from 'vue'
import { fmt } from '../game/clock.js'

const props = defineProps({ r: Object })
defineEmits(['continue'])
const first = ref(null)
onMounted(() => first.value?.focus())

const NAMES = { health: 'health', sanity: 'sanity', water: 'water', food: 'food', scrap: 'scrap' }
const changes = computed(() => props.r.changes.map((c) => `${NAMES[c.k]} ${c.d > 0 ? '+' : '−'}${Math.abs(c.d)} (now ${c.now})`))
const verdict = computed(() => {
  const r = props.r
  const broke = r.doors.some((d) => d.to <= 0 && d.from > 0)
  if (r.caught) return 'It found you in your sleep.'
  if (r.inside.length) return 'One of them got in. It is still in here.'
  if (broke) return 'A door gave way in the night.'
  if (!r.events.length) return 'A quiet night. Nothing came.'
  return r.plan === 'watch' ? 'A long night. You held the doors.' : 'Something came. The doors held.'
})
const pips = (d) => '■'.repeat(Math.max(0, d.to)) + '□'.repeat(Math.max(0, d.max - Math.max(0, d.to)))
</script>

<template>
  <div class="overlay" role="dialog" aria-modal="true" aria-label="The night">
    <div class="report night">
      <h2>The night of day {{ r.day }}</h2>
      <p class="sub">{{ r.plan === 'watch' ? 'You kept watch.' : 'You slept.' }} {{ verdict }}</p>

      <h3>The doors</h3>
      <ul class="doors">
        <li v-for="d in r.doors" :key="d.label">
          <span>{{ d.label }}</span>
          <span class="pips">{{ pips(d) }}</span>
          <span v-if="d.to < d.from" class="bad">−{{ d.from - d.to }}{{ d.to <= 0 ? ', broken' : '' }}</span>
          <span v-else-if="d.to > d.from" class="good">+{{ d.to - d.from }}</span>
          <span v-else class="dim">held</span>
        </li>
      </ul>

      <h3>What you heard</h3>
      <ol v-if="r.events.length" class="events">
        <li v-for="(e, i) in r.events" :key="i" :class="e.kind"><time>{{ fmt(e.t) }}</time> {{ e.text }}</li>
      </ol>
      <p v-else class="dim">Nothing. The quiet listened back.</p>

      <h3>By morning</h3>
      <p>{{ changes.length ? changes.join(' · ') : 'Nothing changed.' }}</p>
      <p v-if="r.inside.length" class="bad">Something is inside: the {{ r.inside.join(', the ') }}.</p>

      <div class="row">
        <button ref="first" class="primary" @click="$emit('continue')">Get up</button>
      </div>
    </div>
  </div>
</template>
