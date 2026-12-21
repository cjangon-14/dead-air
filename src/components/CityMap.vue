<script setup>
import { computed } from 'vue'
import { MARK_FRESH } from '../game/preview.js'

const props = defineProps({ s: Object, plan: Object, preview: Object, canPlan: Boolean, debug: Boolean })
const emit = defineEmits(['toggle', 'remove'])

const city = computed(() => props.s.city)
const N = (id) => city.value.nodes[id]
const riverPath = computed(() => city.value.river.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' '))
const line = (ids) => ids.map((id, i) => `${i ? 'L' : 'M'}${N(id).x},${N(id).y}`).join(' ')

const me = computed(() => N(props.s.player.pos.node))
const routeLine = computed(() => (props.s.route ? line([props.s.player.pos.node, ...props.s.route.path]) : ''))
const planLine = computed(() => (props.preview ? line(props.preview.path) : ''))

const marks = computed(() =>
  Object.entries(props.s.marks.map)
    .map(([n, t]) => ({ node: Number(n), age: props.s.minute - t }))
    .filter((m) => m.age < MARK_FRESH),
)

const stopNumbers = (node) =>
  props.plan.stops
    .map((n, i) => (n === node ? i + 1 : null))
    .filter((x) => x)
    .join(',')

const routeStops = computed(() => (props.s.route ? props.s.route.stops : []))

function locInfo(l) {
  const b = props.s.buildings[l.node]
  if (b.shelter) return 'home'
  const visited = b.rooms.filter((r) => r.visited).length
  if (!visited) return 'unvisited'
  const searched = b.rooms.filter((r) => r.searched).length
  return `${searched}/${b.rooms.length} rooms searched`
}

function key(e, node) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    e.stopPropagation()
    emit('toggle', node)
  } else if (e.key === 'Delete') {
    emit('remove', node)
  }
}
const short = (name) => name.replace(/^the /, '')
</script>

<template>
  <svg class="map" :viewBox="`0 0 ${city.w} ${city.h}`" role="group" aria-label="City map">
    <defs>
      <pattern id="paper" width="8" height="8" patternUnits="userSpaceOnUse">
        <rect width="8" height="8" fill="#17150f" />
        <circle cx="1" cy="1" r="0.6" fill="#1f1c15" />
      </pattern>
    </defs>
    <rect :width="city.w" :height="city.h" fill="url(#paper)" />
    <path :d="riverPath" class="river" />
    <text :x="city.river[1][0] + 14" :y="30" class="river-label">river</text>

    <g class="streets">
      <g v-for="(e, i) in city.edges" :key="i">
        <line :x1="N(e.a).x" :y1="N(e.a).y" :x2="N(e.b).x" :y2="N(e.b).y" :class="['street', { bridge: e.bridge, rubble: e.rubble }]" />
        <text :x="(N(e.a).x + N(e.b).x) / 2 + 4" :y="(N(e.a).y + N(e.b).y) / 2 - 4" class="mins">{{ e.minutes }}′{{ e.bridge ? ' bridge' : e.rubble ? ' rubble' : '' }}</text>
      </g>
    </g>

    <path v-if="routeLine" :d="routeLine" class="route-line" />
    <path v-if="planLine" :d="planLine" class="plan-line" />

    <g v-for="n in city.nodes" :key="n.id">
      <circle v-if="n.loc === null" :cx="n.x" :cy="n.y" r="4" class="crossing" />
    </g>

    <g
      v-for="l in city.locations"
      :key="l.node"
      class="place"
      :class="{ plannable: canPlan, stop: plan.stops.includes(l.node) || routeStops.includes(l.node) }"
      :data-node="l.node"
      role="button"
      :tabindex="canPlan ? 0 : -1"
      :aria-label="`${l.name}, ${locInfo(l)}${stopNumbers(l.node) ? `, stop ${stopNumbers(l.node)}` : ''}`"
      @click="emit('toggle', l.node); $event.currentTarget.blur()"
      @contextmenu.prevent="emit('remove', l.node)"
      @keydown="key($event, l.node)"
    >
      <polygon v-if="l.type === 'relay'" :points="`${N(l.node).x},${N(l.node).y - 13} ${N(l.node).x - 12},${N(l.node).y + 9} ${N(l.node).x + 12},${N(l.node).y + 9}`" class="relay" />
      <rect v-else :x="N(l.node).x - 9" :y="N(l.node).y - 9" width="18" height="18" class="loc" :class="{ visited: locInfo(l) !== 'unvisited' }" />
      <text :x="N(l.node).x + (N(l.node).x > 820 ? -14 : 14)" :y="N(l.node).y + 30" :text-anchor="N(l.node).x > 820 ? 'end' : 'start'" class="label">{{ short(l.name) }}</text>
      <text :x="N(l.node).x + (N(l.node).x > 820 ? -14 : 14)" :y="N(l.node).y + 49" :text-anchor="N(l.node).x > 820 ? 'end' : 'start'" class="sublabel">{{ locInfo(l) }}</text>
      <g v-if="stopNumbers(l.node)">
        <circle :cx="N(l.node).x - 16" :cy="N(l.node).y - 16" r="11" class="stopnum" />
        <text :x="N(l.node).x - 16" :y="N(l.node).y - 12" class="stopnum-t" text-anchor="middle">{{ stopNumbers(l.node) }}</text>
      </g>
    </g>

    <g v-for="m in marks" :key="'m' + m.node" :opacity="1 - m.age / MARK_FRESH * 0.7">
      <text :x="N(m.node).x - 26" :y="N(m.node).y + 6" class="mark">?</text>
    </g>

    <g v-if="debug">
      <g v-for="L in s.listeners" :key="'L' + L.id">
        <circle :cx="N(L.pos.node).x + (L.pos.room ? 10 : -10)" :cy="N(L.pos.node).y + 12" r="5" :class="['debug-l', L.state]" />
      </g>
    </g>

    <g class="you">
      <circle :cx="me.x" :cy="me.y" r="7" />
      <text :x="me.x - 14" :y="me.y - 14" text-anchor="end">you</text>
    </g>
  </svg>
</template>
