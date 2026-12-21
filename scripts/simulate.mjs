// Bot playthroughs for balancing (not a test): node scripts/simulate.mjs [runs] [careful|loud] [-v]
// careful: walks, searches carefully, pries. loud: runs, searches quickly, forces doors.
import { newGame } from '../src/game/world.js'
import { step, availableActions as baseActions, moveOptions } from '../src/game/act.js'

// node scripts/simulate.mjs <runs> <careful|loud> <sleep|watch>
const NIGHT_PLAN = process.argv[4] || 'sleep'
// the bot still sees walking between rooms as actions
const availableActions = (s) => [...baseActions(s), ...moveOptions(s).map((o) => ({ label: o.name, action: { type: 'move', room: o.room } }))]
import { previewRoute } from '../src/game/preview.js'
import { makeRng } from '../src/game/rng.js'
import { tod } from '../src/game/clock.js'

const runs = Number(process.argv[2] || 200)
const style = process.argv[3] || 'careful'
const verbose = process.argv.includes('-v')
const pace = style === 'loud' ? 'run' : 'walk'

function play(seed) {
  let s = newGame(seed)
  const r = makeRng(seed ^ 0xabcdef)
  let guard = 0
  let planned = false
  while (!s.dead && guard++ < 3000) {
    if (s.survived === 'pending') break
    const acts = availableActions(s)
    const find = (t) => acts.find((a) => a.action.type === t)
    const pos = s.player.pos
    const b = pos.room !== null ? s.buildings[pos.node] : null
    const t = tod(s.minute)
    let a
    if (s.encounter) a = find(style === 'loud' && r.chance(0.5) ? 'run' : 'hide') || acts[0]
    else if (s.interrupt) a = find(style === 'loud' || r.chance(0.5) ? 'pushOn' : 'reroute')
    else if (s.rerouteStops) a = { action: { type: 'startRoute', stops: s.rerouteStops, pace } }
    else if (b && b.shelter) {
      if (!planned && t < 12 * 60) {
        const locs = s.city.locations.filter((l) => l.type !== 'relay')
        let picks = r.shuffle(locs).slice(0, 2).map((l) => l.node)
        let pv = previewRoute(s, [...picks, s.city.relay], pace)
        if (pv.afterDusk) picks = picks.slice(0, 1)
        a = { action: { type: 'startRoute', stops: [...picks, s.city.relay], pace } }
        planned = true
      } else if (pos.room !== 'control') {
        a = acts.find((x) => x.action.type === 'reinforce') || acts.find((x) => x.action.type === 'move' && x.action.room === 'stairwell') || acts.find((x) => x.action.type === 'move' && x.action.room === 'control')
      } else a = acts.find((x) => x.action.type === 'night' && x.action.plan === NIGHT_PLAN) || acts.find((x) => x.action.type === 'wait' && !x.action.lit)
    } else if (b) {
      const room = b.rooms.find((x) => x.id === pos.room)
      const search = style === 'loud' ? find('searchQuick') : find('searchCareful')
      const late = t >= 15 * 60 || t < 6 * 60
      const unvisited = acts.find((x) => x.action.type === 'move' && !b.rooms.find((y) => y.id === x.action.room).visited)
      const locked = find(style === 'loud' ? 'force' : 'pry')
      if (!late && search && room.searched !== 'careful') a = search
      else if (!late && unvisited) a = unvisited
      else if (!late && locked) a = locked
      else if (pos.room === b.entrance && s.route) a = find('exit')
      else if (s.route) a = { action: { type: 'move', room: b.entrance } }
      else a = { action: { type: 'startRoute', stops: [s.city.relay], pace } }
      if (a.action.type === 'move' && !acts.some((x) => x.action.type === 'move' && x.action.room === a.action.room)) {
        a = { action: { type: 'startRoute', stops: s.route ? s.route.stops : [s.city.relay], pace } }
        if (s.route) s = { ...s, route: null }
      }
    } else if (s.route) a = find('travelStep')
    else if (pos.node === s.city.relay) a = find('enter')
    else a = { action: { type: 'startRoute', stops: [s.city.relay], pace } }
    if (!a) {
      console.log('stuck', JSON.stringify(pos), acts.map((x) => x.label))
      break
    }
    const next = step(s, a.action)
    if (next === s) {
      if (verbose) console.log('no-op', JSON.stringify(a.action))
      guard += 100
    }
    s = next
  }
  return s
}

const out = { dead: 0, survived: 0, other: 0, causes: {}, health: 0, sanity: 0, rooms: 0, encounters: 0, items: 0 }
for (let i = 1; i <= runs; i++) {
  const s = play(i * 7919)
  if (s.dead) {
    out.dead++
    const c = s.dead.cause.split(',').slice(0, 2).join(',')
    out.causes[c] = (out.causes[c] || 0) + 1
  } else if (s.survived) out.survived++
  else out.other++
  out.health += s.player.health
  out.sanity += s.player.sanity
  out.encounters += s.stats.encounters
  out.rooms += s.stats.rooms
  out.items += s.log.filter((l) => l.text.startsWith('You find')).reduce((n, l) => n + l.text.split(',').length, 0)
  if (verbose && i <= 2) console.log(s.log.map((l) => `${l.t} ${l.text}`).join('\n'), '\n-----')
}
const avg = (k) => (out[k] / runs).toFixed(2)
console.log(style, JSON.stringify({ dead: out.dead, survived: out.survived, other: out.other, health: avg('health'), sanity: avg('sanity'), encounters: avg('encounters'), rooms: avg('rooms'), items: avg('items'), causes: out.causes }))
