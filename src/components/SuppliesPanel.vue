<script setup>
import { computed } from 'vue'
import { fmt, dayOf, periodOf, duration } from '../game/clock.js'
import { seedLabel } from '../game/rng.js'
import { DAY_START, DUSK, NIGHT, TICK, RUN_WATER_THRESHOLD } from '../game/content.js'

const props = defineProps({ s: Object, behind: Number, best: Number })
defineEmits(['new-run'])

const p = computed(() => props.s.player)
const period = computed(() => periodOf(props.s.minute))
const toDusk = computed(() => {
  const base = Math.floor(props.s.minute / 1440) * 1440
  const t = props.s.minute - base
  if (t < DAY_START) return `dawn in ${duration(DAY_START - t)}`
  if (t >= NIGHT) return `dawn in ${duration(1440 - t + DAY_START)}`
  const m = base + DUSK - props.s.minute
  if (m > 0) return `dusk in ${duration(m)}`
  const n = base + NIGHT - props.s.minute
  if (n > 0) return `dark in ${duration(n)}`
  return 'night'
})
const noiseNow = computed(() => (props.s.minute - props.s.lastNoiseAt < TICK ? props.s.lastNoise : 0))
const noiseWord = ['silent', 'faint', 'audible', 'loud', 'very loud', 'deafening']
const flicker = computed(() => p.value.sanity <= 3)
const shelter = computed(() => props.s.buildings[props.s.city.relay])
</script>

<template>
  <aside class="supplies" aria-label="Supplies">
    <h2>Supplies</h2>
    <div class="clock">
      <div class="big">Day {{ dayOf(s.minute) }} · {{ fmt(s.minute) }}</div>
      <div :class="['period', period]">{{ period }} · {{ toDusk }}</div>
      <div v-if="behind !== null && behind !== undefined" :class="behind > 0 ? 'warn' : 'ok'">
        {{ behind > 0 ? `${duration(behind)} behind plan` : behind < 0 ? `${duration(-behind)} ahead of plan` : 'on plan' }}
      </div>
    </div>

    <dl class="stats">
      <dt>health</dt>
      <dd>
        <span class="pips" aria-hidden="true"><span v-for="i in p.maxHealth" :key="i" :class="{ on: i <= p.health }">{{ i <= p.health ? '■' : '□' }}</span></span>
        {{ p.health }}/{{ p.maxHealth }}
      </dd>
      <dt>sanity</dt>
      <dd :class="{ flicker }">
        <span class="pips notch" aria-hidden="true"><span v-for="i in 10" :key="i" :class="{ on: i <= p.sanity }">{{ i <= p.sanity ? '▮' : '▯' }}</span></span>
        {{ p.sanity }}/10
      </dd>
      <dt>water</dt>
      <dd>{{ p.water }} day{{ p.water === 1 ? '' : 's' }} <span v-if="s.ranToday >= RUN_WATER_THRESHOLD" class="warn">(ran a lot: −2 at dawn)</span></dd>
      <dt>food</dt>
      <dd>{{ p.food }} day{{ p.food === 1 ? '' : 's' }}</dd>
      <dt>torch</dt>
      <dd>{{ p.torch }} use{{ p.torch === 1 ? '' : 's' }}</dd>
      <dt>scrap</dt>
      <dd>{{ p.scrap }}</dd>
      <template v-if="p.bandage"><dt>bandages</dt><dd>{{ p.bandage }}</dd></template>
      <template v-if="p.painkillers"><dt>painkillers</dt><dd>{{ p.painkillers }}</dd></template>
    </dl>

    <div class="noise">
      <div>noise this turn</div>
      <span class="pips" aria-hidden="true"><span v-for="i in 5" :key="i" :class="{ on: i <= noiseNow }">{{ i <= noiseNow ? '▮' : '▯' }}</span></span>
      {{ noiseNow }} · {{ noiseWord[noiseNow] }}
      <div class="dim">streets run today: {{ s.ranToday }}</div>
    </div>

    <div class="doors">
      <div>relay doors</div>
      <div v-for="d in shelter.exterior" :key="d.id">
        {{ d.label }}: <span class="pips" aria-hidden="true">{{ '■'.repeat(d.hp) }}{{ '□'.repeat(d.max - d.hp) }}</span> {{ d.hp }}/{{ d.max }}
      </div>
    </div>

    <div class="foot dim">
      <div>seed {{ seedLabel(s.seed) }}</div>
      <div v-if="best">best: {{ best }} days</div>
      <button class="small" @click="$emit('new-run')">New run</button>
    </div>
  </aside>
</template>
