<script setup>
import { shallowRef, ref, reactive, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { newGame } from './game/world.js'
import { step, availableActions, moveByArrow } from './game/act.js'
import { previewRoute, exitMinutes } from './game/preview.js'
import { randomSeed, seedLabel, parseSeed } from './game/rng.js'
import { soundOn, setScene, cue, actionCue, wake } from './audio.js'
import { fmt, dayOf, periodOf, duration } from './game/clock.js'
import { nodeName } from './game/map.js'
import LogPanel from './components/LogPanel.vue'
import SuppliesPanel from './components/SuppliesPanel.vue'
import CityMap from './components/CityMap.vue'
import FloorPlan from './components/FloorPlan.vue'
import FieldReport from './components/FieldReport.vue'
import NightReport from './components/NightReport.vue'

const SAVE = 'deadair.save'
const BEST = 'deadair.best'
const debug = new URLSearchParams(location.search).has('debug')

function load() {
  try {
    const raw = localStorage.getItem(SAVE)
    if (!raw) return null
    const s = JSON.parse(raw)
    return s && s.v === 1 ? s : null
  } catch {
    return null
  }
}

const game = shallowRef(load())
const best = ref(Number(localStorage.getItem(BEST) || 0))
const seedInput = ref('')
const showMap = ref(false)
const plan = reactive({ stops: [], pace: 'walk' })
const centre = ref(null)
// a reload mid-reroute keeps the stops you were heading for
if (game.value?.rerouteStops) {
  plan.stops = game.value.rerouteStops.slice()
  showMap.value = true
}

function save() {
  localStorage.setItem(SAVE, JSON.stringify(game.value))
}

function start(seed) {
  game.value = newGame(seed ?? randomSeed())
  plan.stops = []
  plan.pace = 'walk'
  showMap.value = false
  save()
}

function startFromInput() {
  const seed = seedInput.value ? parseSeed(seedInput.value) : null
  start(seed ?? undefined)
}

// ---------- sound (off by default; remembered) ----------
const SOUND = 'deadair.sound'
const sound = ref(localStorage.getItem(SOUND) === 'on')
function toggleSound() {
  sound.value = !sound.value
  localStorage.setItem(SOUND, sound.value ? 'on' : 'off')
  soundOn(sound.value)
  syncScene()
}
function syncScene() {
  const g = game.value
  if (!g) return setScene({ period: 'day', inside: true, shelter: true })
  const b = g.player.pos.room !== null ? g.buildings[g.player.pos.node] : null
  setScene({ period: periodOf(g.minute), inside: !!b, shelter: !!b?.shelter, sanity: g.player.sanity, encounter: !!g.encounter, dead: !!g.dead })
}
watch(game, syncScene)
// world sounds ride on the new log lines; space them out so they read as separate events
function soundsFor(before, next, action) {
  if (!sound.value) return
  if (action.type === 'night' || action.type === 'sleep') {
    const r = next.nightReport
    if (r?.caught || r?.inside.length) cue('break', 400)
    else if (r?.events.length) cue('creak', 400)
    else cue('exhale', 400)
    return
  }
  actionCue(action, before)
  const fresh = next.log.slice(before.log.length > next.log.length ? 0 : before.log.length)
  let delay = 700
  for (const line of fresh) {
    if (line.sfx) {
      cue(line.sfx, delay)
      delay += 1400
    }
  }
}

function dispatch(action) {
  // the action list re-renders after every move: don't leave focus on a stale button
  if (document.activeElement?.closest?.('.actions')) document.activeElement.blur()
  const before = game.value
  const next = step(before, action)
  if (next === before) return
  game.value = next
  save()
  soundsFor(before, next, action)
  syncScene()
  if (next.rerouteStops && !before.rerouteStops) {
    plan.stops = next.rerouteStops.slice()
    showMap.value = true
  }
  if (action.type === 'startRoute') {
    plan.stops = []
    showMap.value = false
  }
  if (next.dead && !before.dead) {
    const days = next.dead.minute / 1440 - 0.25
    if (days > best.value) {
      best.value = Math.round(days * 100) / 100
      localStorage.setItem(BEST, String(best.value))
    }
  }
}

const s = computed(() => game.value)
const actions = computed(() => (s.value ? availableActions(s.value) : []))
const inside = computed(() => s.value && s.value.player.pos.room !== null)
const canPlan = computed(() => s.value && !s.value.route && !s.value.encounter && !s.value.interrupt && !s.value.dead)
const mapView = computed(() => !inside.value || showMap.value)

const preview = computed(() => {
  if (!s.value || !canPlan.value || !plan.stops.length) return null
  try {
    return previewRoute(s.value, plan.stops, plan.pace)
  } catch {
    return null
  }
})

// how far behind the plan the current route is running
const behind = computed(() => {
  const r = s.value?.route
  if (!r || !r.stops.length) return null
  try {
    const now = previewRoute({ ...s.value, ranToday: 0 }, r.stops, r.pace)
    if (!now) return null
    let from = s.value.minute
    const last = r.reached ? r.planStops?.[r.reached - 1] : null
    if (last && inside.value && s.value.player.pos.node === last.node) from = Math.max(from, last.leave - exitMinutes(s.value))
    return from + (now.end - s.value.minute) - r.planEnd
  } catch {
    return null
  }
})

function toggleStop(node) {
  if (!canPlan.value) return
  const last = plan.stops[plan.stops.length - 1]
  if (last === node) plan.stops.pop()
  else if (plan.stops.length || node !== s.value.player.pos.node || inside.value) plan.stops.push(node)
}
function removeStop(node) {
  const i = plan.stops.lastIndexOf(node)
  if (i >= 0) plan.stops.splice(i, 1)
}
function addHome() {
  if (canPlan.value && plan.stops[plan.stops.length - 1] !== s.value.city.relay) plan.stops.push(s.value.city.relay)
}
function confirmRoute() {
  if (preview.value) dispatch({ type: 'startRoute', stops: plan.stops.slice(), pace: plan.pace })
}

function onKey(e) {
  if (!s.value) return
  if (e.target.tagName === 'INPUT') return
  if (s.value.dead || s.value.survived === 'pending' || s.value.nightReport) return
  const k = e.key
  if (/^[1-9]$/.test(k)) {
    const a = actions.value[Number(k) - 1]
    if (a) {
      e.preventDefault()
      dispatch(a.action)
    }
    return
  }
  if (k.startsWith('Arrow') && inside.value && !mapView.value) {
    const room = moveByArrow(s.value, k)
    e.preventDefault()
    if (room) dispatch({ type: 'move', room })
    return
  }
  const lower = k.toLowerCase()
  if (lower === 'm' && inside.value) {
    showMap.value = !showMap.value
  } else if (lower === 'r' && canPlan.value) {
    plan.pace = plan.pace === 'walk' ? 'run' : 'walk'
  } else if (lower === 'h') {
    addHome()
  } else if (k === 'Backspace' && plan.stops.length) {
    e.preventDefault()
    plan.stops.pop()
  } else if (k === 'Escape') {
    plan.stops = []
  } else if (lower === 'g' && preview.value) {
    confirmRoute()
  } else if (k === 'Enter' && e.target.closest?.('[data-node]') == null && e.target.tagName !== 'BUTTON') {
    if (preview.value) confirmRoute()
    else {
      const next = actions.value.find((a) => a.action.type === 'travelStep')
      if (next) dispatch(next.action)
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  // browsers only allow audio after the first click or key press
  const first = () => {
    if (sound.value) {
      soundOn(true)
      syncScene()
    }
    wake()
  }
  window.addEventListener('pointerdown', first, { once: true })
  window.addEventListener('keydown', first, { once: true })
})
onUnmounted(() => window.removeEventListener('keydown', onKey))

const period = computed(() => (s.value ? periodOf(s.value.minute) : 'day'))
const banner = computed(() => {
  if (!s.value) return null
  if (s.value.encounter) return { kind: 'danger', text: "It's here. Hide, or run." }
  if (s.value.interrupt) return { kind: 'warn', text: `Something ahead, ${s.value.interrupt.streets === 1 ? 'one street' : 'two streets'} away. Push on, hide, or reroute.` }
  return null
})

function newRun() {
  if (confirm('Abandon this run and start a new city?')) start()
}
</script>

<template>
  <div v-if="!s" class="title">
    <h1>Dead Air</h1>
    <p class="note">Content note: survival horror. Dread, isolation, injury described in words. No gore, no flashing. Sound is off unless you turn it on (headphones help).</p>
    <p>A silent city. The Listeners hunt by sound. Every action costs time, and most cost noise. Get home before dark.</p>
    <p class="keys">Keyboard: <kbd>1</kbd>–<kbd>9</kbd> actions · arrow keys walk between rooms · <kbd>Tab</kbd> to places on the map, <kbd>Enter</kbd> adds a stop · <kbd>H</kbd> add home · <kbd>R</kbd> walk/run · <kbd>Enter</kbd> confirm / next street · <kbd>Backspace</kbd> remove stop · <kbd>M</kbd> map/floor plan</p>
    <div class="row">
      <button class="primary" @click="startFromInput">Wake up</button>
      <button class="small" :aria-pressed="sound" @click="toggleSound">Sound: {{ sound ? 'on' : 'off' }}</button>
      <label>seed (optional) <input v-model="seedInput" placeholder="random" size="10" /></label>
    </div>
  </div>

  <div v-else class="game" :class="period">
    <LogPanel :log="s.log" :minute="s.minute" :sanity="s.player.sanity" />

    <main class="centre" ref="centre">
      <header class="centre-head">
        <h2 v-if="mapView">The district <span class="sub">{{ inside ? '(from the map table)' : nodeName(s.city, s.player.pos.node) }}</span></h2>
        <h2 v-else>{{ s.buildings[s.player.pos.node].name }} <span class="sub">floor plan</span></h2>
        <button class="small sound" :aria-pressed="sound" @click="toggleSound" :title="sound ? 'Turn sound off' : 'Turn sound on'">Sound {{ sound ? 'on' : 'off' }}</button>
        <button v-if="inside" class="small" @click="showMap = !showMap">{{ mapView ? 'Floor plan' : 'City map' }} <kbd>M</kbd></button>
      </header>

      <div v-if="banner" class="banner" :class="banner.kind" role="alert">{{ banner.text }}</div>

      <CityMap
        v-if="mapView"
        :s="s"
        :plan="plan"
        :preview="preview"
        :can-plan="canPlan"
        :debug="debug"
        @toggle="toggleStop"
        @remove="removeStop"
      />
      <FloorPlan v-else :s="s" :debug="debug" @move="(room) => dispatch({ type: 'move', room })" />

      <section v-if="mapView && canPlan" class="planner" aria-label="Route planner">
        <div v-if="!plan.stops.length" class="hint">
          Plan a route: click places on the map in order (or <kbd>Tab</kbd> to them and press <kbd>Enter</kbd>). Click a stop again to remove it.
          <button class="small" @click="addHome">Add home <kbd>H</kbd></button>
        </div>
        <template v-else>
          <div class="stops">
            route: <span v-for="(n, i) in plan.stops" :key="i">{{ i + 1 }}. {{ nodeName(s.city, n) }}<span v-if="i < plan.stops.length - 1"> → </span></span>
          </div>
          <div class="pace" role="radiogroup" aria-label="Pace">
            <label><input type="radio" value="walk" v-model="plan.pace" /> walk (silent)</label>
            <label><input type="radio" value="run" v-model="plan.pace" /> run (half time, noise 2 every street)</label>
            <kbd>R</kbd>
          </div>
          <pre v-if="preview" class="estimate">route: {{ plan.stops.length }} stop{{ plan.stops.length > 1 ? 's' : '' }} · {{ preview.km }} km · {{ preview.streets }} streets
time:  {{ fmt(preview.start) }} → {{ fmt(preview.end) }}  ({{ duration(preview.minutes) }}) <span :class="preview.afterDark ? 'bad' : preview.afterDusk ? 'warn' : 'ok'">{{ preview.afterDark ? '✗ back after dark' : preview.afterDusk ? '! back after dusk' : '✓ before dusk (18:00)' }}</span>
water: −{{ preview.water }} at dawn{{ preview.water > 1 ? ' (you ran a lot)' : '' }}
noise: {{ preview.noise ? `loud · noise 2 on each of ${preview.streets} streets` : 'quiet on the streets' }}{{ preview.nearMarks ? ` · passes near ${preview.nearMarks} heard sound${preview.nearMarks > 1 ? 's' : ''} (?)` : '' }}<template v-if="!preview.returnsHome">
<span class="warn">! doesn't end at the relay</span></template>
<span class="dim">assumes a careful search of up to 3 rooms per stop</span></pre>
          <div class="row">
            <button class="primary" :disabled="!preview" @click="confirmRoute">Set out <kbd>Enter</kbd>/<kbd>G</kbd></button>
            <button class="small" @click="addHome">Add home <kbd>H</kbd></button>
            <button class="small" @click="plan.stops = []">Clear <kbd>Esc</kbd></button>
          </div>
        </template>
      </section>

      <section class="actions" aria-label="Actions">
        <p v-if="s.route && !inside" class="dim">
          On the route: {{ s.route.stops.map((n) => nodeName(s.city, n)).join(' → ') }} · {{ s.route.pace === 'run' ? 'running' : 'walking' }}
        </p>
        <ol>
          <li v-for="(a, i) in actions" :key="`${s.minute}-${s.log.length}-${a.label}`">
            <button @click="dispatch(a.action)" :class="{ primary: a.action.type === 'travelStep' || a.action.type === 'hide' }">
              <kbd>{{ i + 1 }}</kbd> {{ a.label }} <span v-if="a.hint" class="dim">— {{ a.hint }}</span>
            </button>
          </li>
        </ol>
      </section>
    </main>

    <SuppliesPanel :s="s" :behind="behind" :best="best" @new-run="newRun" />

    <FieldReport v-if="s.dead" :s="s" :best="best" kind="dead" @new-run="start()" @replay="start(s.seed)" />
    <NightReport v-else-if="s.nightReport" :r="s.nightReport" @continue="dispatch({ type: 'dismissNight' })" />
    <FieldReport v-else-if="s.survived === 'pending'" :s="s" :best="best" kind="survived" @continue="dispatch({ type: 'dismissSurvived' })" @new-run="start()" />
  </div>
</template>
