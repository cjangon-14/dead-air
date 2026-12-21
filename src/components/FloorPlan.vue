<script setup>
import { computed } from 'vue'
import { roomNeighbors } from '../game/building.js'
import { moveOptions } from '../game/act.js'

const props = defineProps({ s: Object, debug: Boolean })
const emit = defineEmits(['move'])

const CW = 170
const CH = 110
const PAD = 40

const b = computed(() => props.s.buildings[props.s.player.pos.node])
const here = computed(() => props.s.player.pos.room)
const W = computed(() => b.value.cols * CW + PAD * 2)
const H = computed(() => b.value.rows * CH + PAD * 2)
const rect = (r) => ({ x: PAD + r.x * CW, y: PAD + r.y * CH, w: r.w * CW, h: r.h * CH })

const known = computed(() => {
  const set = new Set()
  for (const r of b.value.rooms) {
    if (r.visited || b.value.shelter) {
      set.add(r.id)
      for (const n of roomNeighbors(b.value, r.id)) set.add(n.room)
    }
  }
  return set
})
const rooms = computed(() => b.value.rooms.filter((r) => known.value.has(r.id)))
const options = computed(() => moveOptions(props.s))
const reachable = computed(() => new Set(options.value.map((o) => o.room)))
const towardExit = computed(() => options.value.find((o) => o.towardExit)?.room)

function doorSeg(d) {
  const A = rect(b.value.rooms.find((r) => r.id === d.a))
  const B = rect(b.value.rooms.find((r) => r.id === d.b))
  const seg = (horizontalEdge, at, lo, hi) => {
    const mid = (lo + hi) / 2
    return horizontalEdge ? { x1: mid - 16, y1: at, x2: mid + 16, y2: at } : { x1: at, y1: mid - 14, x2: at, y2: mid + 14 }
  }
  if (A.x + A.w === B.x || B.x + B.w === A.x) {
    const at = A.x + A.w === B.x ? B.x : A.x
    return seg(false, at, Math.max(A.y, B.y), Math.min(A.y + A.h, B.y + B.h))
  }
  const at = A.y + A.h === B.y ? B.y : A.y
  return seg(true, at, Math.max(A.x, B.x), Math.min(A.x + A.w, B.x + B.w))
}
const doors = computed(() => b.value.doors.filter((d) => known.value.has(d.a) && known.value.has(d.b) && (rooms.value.find((r) => r.id === d.a).visited || rooms.value.find((r) => r.id === d.b).visited || b.value.shelter)))

const marks = computed(() => {
  const m = props.s.marks.rooms[b.value.node] || {}
  return Object.entries(m)
    .filter(([, t]) => props.s.minute - t < 120)
    .map(([room, t]) => ({ room, age: props.s.minute - t }))
})

const exitRoom = computed(() => rect(b.value.rooms.find((r) => r.id === b.value.entrance)))

function extDoor(d) {
  const r = rect(b.value.rooms.find((x) => x.id === d.room))
  if (d.side === 'left') return { x1: r.x, y1: r.y + r.h / 2 - 16, x2: r.x, y2: r.y + r.h / 2 + 16, tx: r.x - 6, ty: r.y + r.h / 2 + 34, anchor: 'start' }
  return { x1: r.x + r.w / 2 - 16, y1: r.y + r.h, x2: r.x + r.w / 2 + 16, y2: r.y + r.h, tx: r.x + r.w / 2, ty: r.y + r.h + 22, anchor: 'middle' }
}

function status(r) {
  if (b.value.shelter) return ''
  if (!r.visited) return ''
  return r.searched === 'careful' ? '[x] searched' : r.searched === 'quick' ? '[~] quick search' : '[ ] not searched'
}

function label(r) {
  const go = reachable.value.has(r.id) ? `Walk here, 5 minutes${r.id === towardExit.value ? ', toward the way out' : ''}: ` : ''
  if (!r.visited && !b.value.shelter) return `${go}unexplored room`
  return go + r.name + (r.id === here.value ? ' (you are here)' : '') + (status(r) ? `, ${status(r)}` : '')
}

function key(e, r) {
  if ((e.key === 'Enter' || e.key === ' ') && reachable.value.has(r.id)) {
    e.preventDefault()
    e.stopPropagation()
    emit('move', r.id)
  }
}
const debugHere = (r) => (props.debug ? props.s.listeners.filter((L) => L.pos.node === b.value.node && L.pos.room === r.id) : [])
</script>

<template>
  <svg class="plan" :viewBox="`0 0 ${W} ${H}`" role="group" :aria-label="`Floor plan of ${b.name}`">
    <defs>
      <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="7" height="7" fill="#17150f" />
        <line x1="0" y1="0" x2="0" y2="7" stroke="#3a3426" stroke-width="2" />
      </pattern>
    </defs>
    <rect :width="W" :height="H" fill="#17150f" />

    <g
      v-for="r in rooms"
      :key="r.id"
      :class="['room', { visited: r.visited || b.shelter, here: r.id === here, go: reachable.has(r.id) }]"
      :role="reachable.has(r.id) ? 'button' : 'img'"
      :tabindex="reachable.has(r.id) ? 0 : -1"
      :aria-label="label(r)"
      @click="reachable.has(r.id) && emit('move', r.id)"
      @keydown="key($event, r)"
    >
      <rect :x="rect(r).x" :y="rect(r).y" :width="rect(r).w" :height="rect(r).h" :fill="r.visited || b.shelter ? '#221f17' : 'url(#hatch)'" />
      <text v-if="r.visited || b.shelter" :x="rect(r).x + 10" :y="rect(r).y + 22" class="rname">{{ r.name }}</text>
      <text v-if="reachable.has(r.id)" :x="rect(r).x + 10" :y="rect(r).y + rect(r).h / 2 + 5" class="walk">{{ r.id === towardExit ? 'walk · way out' : 'walk' }}</text>
      <text v-if="status(r)" :x="rect(r).x + 10" :y="rect(r).y + rect(r).h - 12" class="rstatus">{{ status(r) }}</text>
      <g v-if="r.id === here">
        <circle :cx="rect(r).x + rect(r).w / 2" :cy="rect(r).y + rect(r).h / 2 + 4" r="7" class="me" />
        <text :x="rect(r).x + rect(r).w / 2 + 12" :y="rect(r).y + rect(r).h / 2 + 9" class="me-t">you</text>
      </g>
      <circle v-for="(L, i) in debugHere(r)" :key="L.id" :cx="rect(r).x + 20 + i * 14" :cy="rect(r).y + rect(r).h / 2" r="5" :class="['debug-l', L.state]" />
    </g>

    <g v-for="(d, i) in doors" :key="'d' + i">
      <line v-bind="doorSeg(d)" :class="d.locked ? 'door locked' : 'door'" />
      <text v-if="d.locked" :x="(doorSeg(d).x1 + doorSeg(d).x2) / 2 + 6" :y="(doorSeg(d).y1 + doorSeg(d).y2) / 2 - 6" class="lock">locked</text>
    </g>

    <g v-for="m in marks" :key="'q' + m.room">
      <text v-if="known.has(m.room)" :x="rect(b.rooms.find((r) => r.id === m.room)).x + rect(b.rooms.find((r) => r.id === m.room)).w - 26" :y="rect(b.rooms.find((r) => r.id === m.room)).y + 34" class="mark" :opacity="1 - m.age / 160">?</text>
    </g>

    <template v-if="b.shelter">
      <g v-for="d in b.exterior" :key="d.id">
        <line :x1="extDoor(d).x1" :y1="extDoor(d).y1" :x2="extDoor(d).x2" :y2="extDoor(d).y2" :class="['door', 'ext', { broken: d.hp <= 0 }]" />
        <text :x="extDoor(d).tx" :y="extDoor(d).ty" :text-anchor="extDoor(d).anchor" class="lock">{{ d.label }} {{ '■'.repeat(d.hp) }}{{ '□'.repeat(d.max - d.hp) }}</text>
      </g>
    </template>
    <text v-else :x="exitRoom.x + exitRoom.w / 2" :y="exitRoom.y + exitRoom.h + 24" text-anchor="middle" class="exit">▼ way out</text>
  </svg>
  <p class="plan-hint">Click a room next to you to walk there (5 min), or use the arrow keys.</p>
</template>
