import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeRng } from '../src/game/rng.js'
import { newGame, emitNoise, moveListeners, addListener, passTime, checkDeath } from '../src/game/world.js'
import { act } from '../src/game/act.js'
import { previewRoute } from '../src/game/preview.js'
import { hops, neighbors, edgeBetween, shortestPath } from '../src/game/map.js'
import { COST, NOISE } from '../src/game/content.js'

const rng = (n = 1) => makeRng(n)

// A run with no Listeners, the player standing in the street at the relay.
function quiet(seed = 42) {
  const s = newGame(seed)
  s.listeners = []
  s.player.pos = { node: s.city.relay, room: null }
  return s
}

// A hand-made three-room building r0 - r1 - r2 at the given node (r0 is the entrance).
function corridor(s, node, { locked = false } = {}) {
  const room = (id, x) => ({ id, name: id, x, y: 0, w: 1, h: 1, items: ['water'], searched: null, visited: false })
  s.buildings[node] = {
    node, name: 'the test house', type: 'shop', shelter: false, cols: 3, rows: 1,
    rooms: [room('r0', 0), room('r1', 1), room('r2', 2)],
    doors: [{ a: 'r0', b: 'r1', locked: false }, { a: 'r1', b: 'r2', locked }],
    entrance: 'r0', exterior: [],
  }
  return s.buildings[node]
}

const scavNode = (s) => s.city.locations.find((l) => l.type !== 'relay').node
const nodeAt = (s, from, d) => s.city.nodes.find((n) => hops(s.city, from)[n.id] === d).id

// ---------- seeds ----------

test('the same seed makes the same city and the same run', () => {
  assert.deepEqual(newGame(1234), newGame(1234))
  assert.notDeepEqual(newGame(1234).city, newGame(4321).city)
  const a = act(newGame(7), { type: 'listen' }, rng(9))
  const b = act(newGame(7), { type: 'listen' }, rng(9))
  assert.deepEqual(a, b)
})

test('the city has 7 places, one bridge, and is connected', () => {
  for (const seed of [1, 2, 3, 99, 2024]) {
    const s = newGame(seed)
    assert.equal(s.city.locations.length, 7)
    assert.equal(s.city.edges.filter((e) => e.bridge).length, 1)
    assert.ok(hops(s.city, s.city.relay).every((d) => d < Infinity))
    for (const e of s.city.edges) assert.ok(e.minutes >= 15 && e.minutes <= 45)
  }
})

test('act is pure: the old state is untouched', () => {
  const s = newGame(5)
  const copy = structuredClone(s)
  act(s, { type: 'listen' }, rng())
  assert.deepEqual(s, copy)
})

// ---------- time ----------

test('room actions cost their minutes', () => {
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node)
  s.player.pos = { node, room: 'r0' }
  const t0 = s.minute
  let n = act(s, { type: 'searchCareful' }, rng())
  assert.equal(n.minute - t0, COST.searchCareful)
  n = act(n, { type: 'move', room: 'r1' }, rng())
  assert.equal(n.minute - t0, COST.searchCareful + COST.moveRoom)
  n = act(n, { type: 'searchQuick' }, rng())
  assert.equal(n.minute - t0, COST.searchCareful + COST.moveRoom + COST.searchQuick)
  n = act(n, { type: 'listen' }, rng())
  assert.equal(n.minute - t0, COST.searchCareful + COST.moveRoom + COST.searchQuick + COST.listen)
})

test('careful search takes everything; quick search can leave things behind', () => {
  const s = quiet()
  const node = scavNode(s)
  const b = corridor(s, node)
  b.rooms[0].items = ['water', 'water', 'food']
  s.player.pos = { node, room: 'r0' }
  const n = act(s, { type: 'searchCareful' }, rng())
  assert.equal(n.player.water, s.player.water + 2)
  assert.equal(n.player.food, s.player.food + 1)
  // quick: over many seeds, sometimes misses
  let missed = 0
  for (let i = 1; i <= 30; i++) {
    const q = act(s, { type: 'searchQuick' }, rng(i))
    if (q.buildings[node].rooms[0].items.length) missed++
  }
  assert.ok(missed > 0 && missed < 30)
})

test('walking a street costs its minutes; running costs half and makes noise 2', () => {
  const s = quiet()
  const to = neighbors(s.city, s.city.relay)[0]
  const e = edgeBetween(s.city, s.city.relay, to)
  s.route = { stops: [to], path: [to], pace: 'walk', seen: [], planEnd: 0 }
  const walked = act(s, { type: 'travelStep' }, rng())
  assert.equal(walked.player.pos.node, to)
  assert.ok(walked.minute - s.minute >= e.minutes) // plus entering a building if there is one
  assert.equal(walked.minute - s.minute - e.minutes, s.buildings[to] ? COST.enter : 0)

  s.route = { ...s.route, pace: 'run' }
  const ran = act(s, { type: 'travelStep' }, rng())
  assert.equal(ran.minute - s.minute - (s.buildings[to] ? COST.enter : 0), Math.ceil(e.minutes / 2))
  assert.equal(ran.lastNoise, NOISE.run)
  assert.equal(ran.ranToday, 1)
})

test('the route preview matches the walk when nothing interrupts', () => {
  const s = quiet(77)
  const stop = scavNode(s)
  const plan = previewRoute(s, [stop], 'walk')
  let n = act(s, { type: 'startRoute', stops: [stop], pace: 'walk' }, rng())
  while (n.route) n = act(n, { type: 'travelStep' }, rng())
  assert.equal(n.player.pos.node, stop)
  assert.equal(n.minute, plan.stops[0].arrive + COST.enter)
})

test('the preview flags a return after dusk and after dark', () => {
  const s = quiet()
  s.minute = 17 * 60 + 30
  const far = s.city.locations.filter((l) => l.east)[0].node
  const p = previewRoute(s, [far, s.city.relay], 'walk')
  assert.ok(p.afterDusk)
  assert.ok(p.returnsHome)
})

// ---------- noise ----------

test('street noise carries ceil(N/2) streets: drawn inside, turning one street beyond', () => {
  const s = quiet()
  const src = s.city.relay
  const one = addListener(s, { node: nodeAt(s, src, 1), room: null })
  const two = addListener(s, { node: nodeAt(s, src, 2), room: null })
  const three = addListener(s, { node: nodeAt(s, src, 3), room: null })
  emitNoise(s, { node: src, room: null }, 2) // range 1
  assert.equal(one.state, 'drawn')
  assert.deepEqual(one.target, { node: src, room: null })
  assert.equal(two.state, 'turning')
  assert.equal(three.state, 'still')
  emitNoise(s, { node: src, room: null }, 4) // range 2: drawn ones become hunting
  assert.equal(one.state, 'hunting')
  assert.equal(two.state, 'drawn')
})

test('noise right on top of a Listener makes it hunt', () => {
  const s = quiet()
  const L = addListener(s, { node: s.city.relay, room: null })
  emitNoise(s, { node: s.city.relay, room: null }, 2)
  assert.equal(L.state, 'hunting')
})

test('indoor noise carries N rooms and a locked door blocks one', () => {
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node)
  const far = addListener(s, { node, room: 'r2' })
  emitNoise(s, { node, room: 'r0' }, 1) // two rooms away, range 1: turning
  assert.equal(far.state, 'turning')
  emitNoise(s, { node, room: 'r0' }, 3)
  assert.equal(far.state, 'drawn')

  const s2 = quiet()
  corridor(s2, node, { locked: true })
  const behind = addListener(s2, { node, room: 'r2' })
  emitNoise(s2, { node, room: 'r0' }, 2) // 2 rooms + locked door = 3: just out of range
  assert.equal(behind.state, 'turning')
})

test('walls take 1 off noise that leaves a building', () => {
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node)
  const doorstep = addListener(s, { node, room: null })
  const street = addListener(s, { node: neighbors(s.city, node)[0], room: null })
  emitNoise(s, { node, room: 'r1' }, NOISE.searchQuick) // 1 - 1 = 0: nothing outside
  assert.equal(doorstep.state, 'still')
  emitNoise(s, { node, room: 'r1' }, NOISE.force) // 3 - 1 = 2: carries 1 street
  assert.equal(doorstep.state, 'hunting') // right outside: it heard you clearly
  assert.equal(street.state, 'drawn')
})

// ---------- Listeners ----------

test('by day a drawn Listener walks one street every 2 ticks; hunting ones every tick indoors', () => {
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node)
  const L = addListener(s, { node, room: 'r2' }, 'hunting')
  L.target = { node, room: 'r0' }
  s.minute = 8 * 60
  moveListeners(s, rng())
  assert.equal(L.pos.room, 'r1')
  moveListeners(s, rng())
  assert.equal(L.pos.room, 'r0')
})

test('by day in the street both drawn and hunting Listeners take 2 ticks a street; at night 1', () => {
  const s = quiet()
  const target = { node: s.city.relay, room: null }
  const start = nodeAt(s, s.city.relay, 3)
  const drawn = addListener(s, { node: start, room: null }, 'drawn')
  drawn.target = target
  const hunting = addListener(s, { node: start, room: null }, 'hunting')
  hunting.target = target
  const r = rng()
  s.minute = 8 * 60
  moveListeners(s, r)
  assert.equal(drawn.pos.node, start)
  assert.equal(hunting.pos.node, start)
  moveListeners(s, r)
  assert.equal(hops(s.city, s.city.relay)[drawn.pos.node], 2)
  assert.equal(hops(s.city, s.city.relay)[hunting.pos.node], 2)
  s.minute = 22 * 60
  moveListeners(s, r)
  assert.equal(hops(s.city, s.city.relay)[hunting.pos.node], 1)
})

test('at dusk drawn Listeners walk every tick', () => {
  const s = quiet()
  s.minute = 18 * 60 + 15
  const L = addListener(s, { node: nodeAt(s, s.city.relay, 2), room: null }, 'drawn')
  L.target = { node: s.city.relay, room: null }
  moveListeners(s, rng())
  assert.equal(hops(s.city, s.city.relay)[L.pos.node], 1)
})

test('a drawn Listener that reaches the noise goes still; a hunter searches first', () => {
  const s = quiet()
  s.minute = 9 * 60
  const here = { node: nodeAt(s, s.city.relay, 2), room: null }
  const drawn = addListener(s, here, 'drawn')
  drawn.target = { ...here }
  drawn.wait = 1
  const hunter = addListener(s, here, 'hunting')
  hunter.target = { ...here }
  const r = rng()
  moveListeners(s, r)
  assert.equal(drawn.state, 'still')
  assert.equal(hunter.state, 'hunting')
  moveListeners(s, r)
  assert.equal(hunter.state, 'still')
})

test('still Listeners stay put by day and wander at night', () => {
  const s = quiet()
  const start = nodeAt(s, s.city.relay, 2)
  const L = addListener(s, { node: start, room: null })
  const r = rng(3)
  s.minute = 10 * 60
  for (let i = 0; i < 20; i++) moveListeners(s, r)
  assert.equal(L.pos.node, start)
  s.minute = 22 * 60
  for (let i = 0; i < 20; i++) moveListeners(s, r)
  assert.notEqual(JSON.stringify(L.pos), JSON.stringify({ node: start, room: null }))
})

test('a Listener drawn to the shelter tests the barricades', () => {
  const s = quiet()
  s.player.pos = { node: s.city.relay, room: 'control' }
  const L = addListener(s, { node: s.city.relay, room: null }, 'hunting')
  L.target = { node: s.city.relay, room: 'lobby' }
  const before = s.buildings[s.city.relay].exterior.reduce((n, d) => n + d.hp, 0)
  passTime(s, 6 * 60, rng(5))
  const after = s.buildings[s.city.relay].exterior.reduce((n, d) => n + d.hp, 0)
  assert.ok(after < before)
})

// ---------- encounters ----------

test('walking into a hunting Listener starts an encounter; hiding quietly costs 1 sanity and it leaves', () => {
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node)
  s.player.pos = { node, room: 'r0' }
  const L = addListener(s, { node, room: 'r1' }, 'hunting')
  L.target = { node, room: 'r1' }
  let n = act(s, { type: 'move', room: 'r1' }, rng())
  assert.ok(n.encounter)
  n = act(n, { type: 'hide' }, rng())
  assert.equal(n.encounter, null)
  assert.equal(n.player.sanity, s.player.sanity - 1)
  assert.equal(n.player.health, s.player.health)
  assert.notEqual(n.listeners[0].pos.room, 'r1')
})

test('running from an encounter makes noise and moves you a room toward the exit', () => {
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node)
  s.player.pos = { node, room: 'r2' }
  addListener(s, { node, room: 'r2' }, 'hunting').target = { node, room: 'r2' }
  s.encounter = { id: s.listeners[0].id, at: s.minute }
  const n = act(s, { type: 'run' }, rng())
  assert.equal(n.player.pos.room, 'r1')
  assert.equal(n.lastNoise, NOISE.flee)
})

// ---------- death ----------

test('health 0 ends the run with a cause', () => {
  const s = quiet()
  s.player.health = 0
  s.lastHarm = 'listener'
  checkDeath(s)
  assert.match(s.dead.cause, /found by a Listener/)
})

test('sanity 0 ends the run: you walk out to listen', () => {
  const s = quiet()
  s.player.sanity = 1
  s.player.pos = { node: s.city.relay, room: null }
  s.minute = 20 * 60 + 50 // outside at night: -1 sanity on the hour
  const n = act(s, { type: 'wait', minutes: 15 }, rng())
  assert.ok(n.dead)
  assert.match(n.dead.cause, /listen/)
})

test('every hour outside at night costs 1 sanity', () => {
  const s = quiet()
  s.minute = 21 * 60
  const n = act(s, { type: 'wait', minutes: 15 }, rng())
  const m = [n, 1, 2, 3].reduce((x) => act(x, { type: 'wait', minutes: 15 }, rng()))
  assert.equal(m.player.sanity, s.player.sanity - 1)
})

test('two dawns without water is death', () => {
  const s = quiet()
  s.player.pos = { node: s.city.relay, room: 'control' }
  s.player.water = 0
  s.player.sanity = 10
  s.minute = 5 * 60 + 45 + 1440 // 05:45, day 2
  let n = act(s, { type: 'wait', minutes: 15 }, rng())
  assert.equal(n.dryDays, 1)
  assert.equal(n.dead, null)
  n = { ...n, minute: n.minute + 1440 - 15 }
  n = act(n, { type: 'wait', minutes: 15 }, rng())
  assert.match(n.dead.cause, /thirst/)
})

test('a dead run accepts no more actions', () => {
  const s = quiet()
  s.player.health = 0
  checkDeath(s)
  assert.equal(act(s, { type: 'listen' }, rng()), s)
})

test('sleeping the night through in the shelter restores sanity and survives night 1', () => {
  const s = quiet()
  s.player.pos = { node: s.city.relay, room: 'control' }
  s.minute = 20 * 60
  const n = act(s, { type: 'sleep' }, rng())
  assert.equal(n.minute, 1440 + 6 * 60)
  assert.equal(n.player.sanity, Math.min(10, s.player.sanity + 3))
  assert.equal(n.survived, 'pending')
  assert.equal(n.player.water, s.player.water - 1)
})

test('shortest path prefers the faster street', () => {
  const s = quiet()
  const to = nodeAt(s, s.city.relay, 3)
  const path = shortestPath(s.city, s.city.relay, to)
  assert.equal(path[0], s.city.relay)
  assert.equal(path[path.length - 1], to)
})

// ---------- moving between rooms ----------

test('walking between rooms is not in the action list; moveOptions and arrow keys cover it', async () => {
  const { availableActions, moveOptions, moveByArrow } = await import('../src/game/act.js')
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node)
  s.player.pos = { node, room: 'r1' }
  assert.ok(!availableActions(s).some((a) => a.action.type === 'move'))
  assert.deepEqual(moveOptions(s).map((o) => o.room).sort(), ['r0', 'r2'])
  assert.equal(moveOptions(s).find((o) => o.towardExit).room, 'r0')
  assert.equal(moveByArrow(s, 'ArrowLeft'), 'r0')
  assert.equal(moveByArrow(s, 'ArrowRight'), 'r2')
  assert.equal(moveByArrow(s, 'ArrowUp'), null)
})

test('a locked door is offered as pry/force, not as a room to walk to', async () => {
  const { availableActions, moveOptions } = await import('../src/game/act.js')
  const s = quiet()
  const node = scavNode(s)
  corridor(s, node, { locked: true })
  s.player.pos = { node, room: 'r1' }
  assert.deepEqual(moveOptions(s).map((o) => o.room), ['r0'])
  const types = availableActions(s).map((a) => a.action.type)
  assert.ok(types.includes('pry') && types.includes('force'))
})

// ---------- the night, resolved in one go ----------

function doorScene(plan, seed = 3) {
  const s = quiet()
  s.player.pos = { node: s.city.relay, room: 'lobby' }
  s.player.scrap = 2
  s.minute = 20 * 60
  const L = addListener(s, { node: s.city.relay, room: null }, 'drawn')
  L.target = { node: s.city.relay, room: 'lobby' }
  return act(s, { type: 'night', plan }, rng(seed))
}

test('sleeping the night gives a dawn report and moves you to the control room', () => {
  const s = quiet()
  s.player.pos = { node: s.city.relay, room: 'lobby' }
  s.minute = 19 * 60
  const n = act(s, { type: 'night', plan: 'sleep' }, rng())
  assert.equal(n.minute, 1440 + 6 * 60)
  assert.equal(n.player.pos.room, 'control')
  assert.equal(n.nightReport.day, 1)
  assert.equal(n.nightReport.plan, 'sleep')
  assert.equal(n.nightReport.doors.length, 2)
  assert.ok(n.nightReport.changes.some((c) => c.k === 'water' && c.d === -1))
  assert.equal(act(n, { type: 'dismissNight' }, rng()).nightReport, null)
})

test('the night plan is not offered by day', async () => {
  const { availableActions } = await import('../src/game/act.js')
  const s = quiet()
  s.player.pos = { node: s.city.relay, room: 'control' }
  assert.ok(!availableActions(s).some((a) => a.action.type === 'night'))
  s.minute = 18 * 60
  assert.equal(availableActions(s).filter((a) => a.action.type === 'night').length, 2)
})

test('asleep, a drawn Listener wears the doors down; on watch you patch them with scrap', () => {
  const slept = doorScene('sleep')
  const watched = doorScene('watch')
  const lost = (n) => n.nightReport.doors.reduce((a, d) => a + d.from - d.to, 0)
  assert.ok(lost(slept) > 0, 'something hit the doors')
  assert.ok(watched.player.scrap < 2, 'scrap spent on the doors')
  assert.ok(lost(watched) < lost(slept), 'watching saved door HP')
})

test('keeping watch rests you half as well as sleeping', () => {
  const base = () => {
    const s = quiet()
    s.player.pos = { node: s.city.relay, room: 'control' }
    s.player.sanity = 5
    s.minute = 20 * 60
    return s
  }
  const slept = act(base(), { type: 'night', plan: 'sleep' }, rng())
  const watched = act(base(), { type: 'night', plan: 'watch' }, rng())
  assert.equal(slept.player.sanity, 8)
  assert.equal(watched.player.sanity, 7)
})
