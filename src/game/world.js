// The world's rules: noise, Listeners, the clock. All functions mutate the (already cloned)
// state passed to them; act() in act.js is the pure entry point.
import { TICK, DAY_START, DUSK, NIGHT, NOISE, POPULATION, NIGHT_WANDER, DOOR_TEST, PATIENCE, RUN_WATER_THRESHOLD, SLEEP, START, LINES } from './content.js'
import { makeRng } from './rng.js'
import { generateCity, hops, neighbors, shortestPath, dirWord, nodeName } from './map.js'
import { generateBuilding, makeShelter, roomOf, roomDistances, roomPath, roomNeighbors, exitRooms, roomDir } from './building.js'
import { tod, dayOf, periodOf, isNight, fmt } from './clock.js'

// ---------- new run ----------

export function newGame(seed) {
  const rng = makeRng(seed)
  const city = generateCity(rng)
  const buildings = {}
  for (const loc of city.locations) {
    buildings[loc.node] = loc.type === 'relay' ? makeShelter(loc.node) : generateBuilding(rng, loc)
  }
  const s = {
    v: 1,
    seed,
    rngState: 0,
    minute: DAY_START,
    city,
    buildings,
    listeners: [],
    nextId: 1,
    player: { ...START, pos: { node: city.relay, room: 'control' } },
    route: null,
    interrupt: null,
    rerouteStops: null,
    encounter: null,
    marks: { map: {}, rooms: {} },
    heat: {},
    log: [],
    stats: { streets: 0, ran: 0, rooms: 0, encounters: 0, loudest: 0 },
    ranToday: 0,
    lastNoiseAt: -9999,
    lastNoise: 0,
    lightUntil: -1,
    sleeping: false,
    watch: false,
    nightReport: null,
    wake: false,
    nightSleep: 0,
    dryDays: 0,
    hungryDays: 0,
    lastHarm: null,
    survived: null,
    dead: null,
  }

  // Listeners: some standing in the streets (never right next to the relay), some indoors.
  const fromRelay = hops(city, city.relay)
  const streetSpots = rng.shuffle(city.nodes.filter((n) => fromRelay[n.id] >= 2)).slice(0, POPULATION.streets)
  for (const n of streetSpots) addListener(s, { node: n.id, room: null })
  const scav = city.locations.filter((l) => l.type !== 'relay')
  const weighted = scav.flatMap((l) => (l.east ? [l, l] : [l]))
  for (let i = 0; i < POPULATION.buildings; i++) {
    const loc = rng.pick(weighted)
    const b = buildings[loc.node]
    const free = b.rooms.filter((r) => r.id !== b.entrance && !s.listeners.some((L) => L.pos.node === loc.node && L.pos.room === r.id))
    if (free.length) addListener(s, { node: loc.node, room: rng.pick(free).id })
  }

  for (const line of LINES.intro) log(s, line, 'story')
  s.rngState = rng.state
  return s
}

export function addListener(s, pos, state = 'still') {
  const L = { id: s.nextId++, pos: { ...pos }, state, target: null, wait: 0, search: 0, turn: 0, moved: false }
  s.listeners.push(L)
  return L
}

// ---------- helpers ----------

// `sfx` names a sound cue for the UI (see src/audio.js); the rules never read it.
export function log(s, text, kind = 'info', sfx = null) {
  s.log.push(sfx ? { t: s.minute, text, kind, sfx } : { t: s.minute, text, kind })
  if (s.log.length > 400) s.log.splice(0, s.log.length - 400)
}

export const samePos = (a, b) => a.node === b.node && (a.room ?? null) === (b.room ?? null)
export const playerPos = (s) => s.player.pos
export const buildingAt = (s, node) => s.buildings[node] || null
export const inBuilding = (s) => s.player.pos.room !== null
export const inShelter = (s) => inBuilding(s) && buildingAt(s, s.player.pos.node).shelter

export function placeName(s, pos) {
  if (pos.room !== null) {
    const b = buildingAt(s, pos.node)
    return `the ${roomOf(b, pos.room).name} of ${b.name}`
  }
  return nodeName(s.city, pos.node)
}

// Where a sound at `pos` is, in words, from where the player stands.
export function whereFrom(s, pos) {
  const me = playerPos(s)
  if (pos.node === me.node) {
    if (pos.room !== null && me.room !== null) {
      if (pos.room === me.room) return 'in here with you'
      return `${roomDir(buildingAt(s, me.node), me.room, pos.room)}, close`
    }
    if (pos.room === null) return me.room !== null ? 'right outside' : 'right here'
    return 'inside, close'
  }
  const d = hops(s.city, me.node)[pos.node]
  return `${dirWord(s.city, me.node, pos.node)} of here${d > 1 ? `, ${d} streets off` : ''}`
}

// ---------- noise ----------

// A noise of strength N at `src`. Indoors it carries N rooms (a locked door blocks 1);
// on the street it carries ceil(N/2) streets; walls take 1 off a noise that leaves a building.
export function emitNoise(s, src, N) {
  if (N <= 0) return
  s.lastNoise = s.lastNoiseAt === s.minute ? Math.max(N, s.lastNoise) : N
  s.lastNoiseAt = s.minute
  s.stats.loudest = Math.max(s.stats.loudest, N)
  s.heat[src.node] = (s.heat[src.node] || 0) + N
  const inside = src.room !== null
  const srcB = inside ? buildingAt(s, src.node) : null
  const shielded = inside && srcB.shelter && src.room === 'control'
  const outN = inside ? N - 1 - (shielded ? 1 : 0) : N
  const outRange = outN > 0 ? Math.ceil(outN / 2) : -1
  const street = hops(s.city, src.node)
  const rooms = inside ? roomDistances(srcB, src.room) : null

  const tells = { turning: [], drawn: [], hunting: [] }
  for (const L of s.listeners) {
    if (L.state === 'searching') continue
    let dist
    let range
    if (inside && L.pos.room !== null && L.pos.node === src.node) {
      dist = rooms[L.pos.room]
      range = shielded ? N - 1 : N
    } else {
      dist = street[L.pos.node] + (L.pos.room !== null ? 1 : 0)
      range = outRange
    }
    if (range < 0) continue
    const before = L.state
    if (dist <= range) {
      const clear = dist === 0 || before === 'drawn' || before === 'hunting'
      L.state = clear ? 'hunting' : 'drawn'
      L.target = { ...src }
      L.search = 0
      L.wait = 0
    } else if (dist === range + 1) {
      if (before === 'still') {
        L.state = 'turning'
        L.turn = 4
      } else if (before === 'turning') {
        L.state = 'drawn'
        L.target = { ...src }
        L.wait = 0
      }
    }
    if (L.state !== before && tells[L.state]) tells[L.state].push(L)
  }
  sayTells(s, tells)
}

function sayTells(s, tells) {
  for (const L of tells.turning) log(s, `Something shifted, ${whereFrom(s, L.pos)}.`, 'tell', 'shift')
  for (const L of tells.drawn) log(s, `Slow footsteps start up, ${whereFrom(s, L.pos)}.`, 'tell', 'steps')
  if (tells.hunting.length) {
    log(s, tells.hunting.length > 1 ? 'Several of them heard that.' : 'It heard that.', 'danger', 'hunt')
    for (const L of tells.hunting) log(s, `Coming. ${cap(whereFrom(s, L.pos))}.`, 'danger')
  }
}

const cap = (t) => t[0].toUpperCase() + t.slice(1)

// ---------- Listeners ----------

// One step toward `target`. Returns true if it moved.
export function stepToward(s, L, target) {
  const p = L.pos
  if (samePos(p, target)) return false
  if (p.room !== null) {
    const b = buildingAt(s, p.node)
    if (target.node === p.node && target.room !== null) {
      const path = roomPath(b, p.room, target.room)
      if (!path || path.length < 2) return false
      L.pos = { node: p.node, room: path[1] }
      return true
    }
    const exits = exitRooms(b)
    if (exits.includes(p.room)) {
      L.pos = { node: p.node, room: null }
      return true
    }
    let best = null
    for (const e of exits) {
      const path = roomPath(b, p.room, e)
      if (path && (!best || path.length < best.length)) best = path
    }
    if (!best) return false
    L.pos = { node: p.node, room: best[1] }
    return true
  }
  if (target.node === p.node) {
    const b = buildingAt(s, p.node)
    if (!b) return false
    const ways = exitRooms(b)
    if (!ways.length) return false // a barricaded door: see doorTests()
    L.pos = { node: p.node, room: ways[0] }
    return true
  }
  const path = shortestPath(s.city, p.node, target.node)
  if (!path) return false
  L.pos = { node: path[1], room: null }
  return true
}

function wander(s, L, rng) {
  const p = L.pos
  if (p.room !== null) {
    const b = buildingAt(s, p.node)
    if (exitRooms(b).includes(p.room) && rng.chance(0.25)) {
      L.pos = { node: p.node, room: null }
      return true
    }
    const opts = roomNeighbors(b, p.room).filter((x) => !x.door.locked)
    if (!opts.length) return false
    L.pos = { node: p.node, room: rng.pick(opts).room }
    return true
  }
  const b = buildingAt(s, p.node)
  if (b && rng.chance(0.2)) {
    const ways = exitRooms(b)
    if (ways.length) {
      L.pos = { node: p.node, room: ways[0] }
      return true
    }
  }
  L.pos = { node: rng.pick(neighbors(s.city, p.node)), room: null }
  return true
}

export function moveListeners(s, rng) {
  const period = periodOf(s.minute)
  for (const L of s.listeners) {
    L.moved = false
    switch (L.state) {
      case 'still':
        if (period === 'night' && rng.chance(NIGHT_WANDER)) L.moved = wander(s, L, rng)
        break
      case 'turning':
        if (--L.turn <= 0) L.state = 'still'
        break
      case 'drawn': {
        L.wait++
        const every = period === 'day' ? 2 : 1
        if (L.wait >= every) {
          L.wait = 0
          L.moved = stepToward(s, L, L.target)
          L.stuck = L.moved ? 0 : (L.stuck || 0) + 1
        }
        if (samePos(L.pos, L.target) || L.stuck >= PATIENCE) {
          L.state = 'still'
          L.target = null
          L.stuck = 0
        }
        break
      }
      case 'hunting': {
        // by day, in the street, even a hunting one covers a street only every 2 ticks:
        // a runner can get away. Indoors, and after dusk, it moves every tick.
        const every = period === 'day' && L.pos.room === null && L.target && L.target.node !== L.pos.node ? 2 : 1
        if (++L.wait < every) break
        L.wait = 0
        L.moved = stepToward(s, L, L.target)
        if (L.moved) L.search = 0
        // at the noise it searches a little; blocked (a barricade) it keeps trying a while
        else if (++L.search >= (samePos(L.pos, L.target) ? 2 : PATIENCE)) {
          L.state = 'still'
          L.target = null
          L.search = 0
        }
        break
      }
      case 'searching':
        if (--L.search <= 0) {
          // it gives up on the room and wanders off
          const me = playerPos(s)
          const before = L.pos
          wander(s, L, rng)
          if (samePos(L.pos, me)) L.pos = before
          L.state = 'still'
          L.search = 0
        }
        break
    }
  }
}

// Listeners outside the relay try the doors. Barricades have hit points.
export function doorTests(s, rng) {
  const relay = s.city.relay
  const b = buildingAt(s, relay)
  const night = isNight(s.minute)
  for (const L of s.listeners) {
    if (L.pos.node !== relay || L.pos.room !== null) continue
    const wants = (L.state === 'drawn' || L.state === 'hunting') && L.target && L.target.node === relay && L.target.room !== null
    const p = wants ? DOOR_TEST.drawn : night ? DOOR_TEST.wander : 0
    if (!rng.chance(p)) continue
    const intact = b.exterior.filter((d) => d.hp > 0)
    if (!intact.length) continue
    const door = rng.pick(intact)
    const hearIt = inShelter(s)
    if (rng.chance(DOOR_TEST.damage)) {
      door.hp--
      if (hearIt && s.watch && s.player.scrap > 0) {
        // on watch: you are at the door with scrap before it can get through
        s.player.scrap--
        door.hp++
        log(s, `Something leans on the ${door.label}. You are there with scrap and a hammer before it gives. Loud.`, 'warn', 'hammer')
        emitNoise(s, { node: relay, room: door.room }, NOISE.reinforce)
      } else if (hearIt) {
        log(s, door.hp <= 0 ? `The ${door.label} gives way.` : `Something leans on the ${door.label}. The boards creak.`, 'danger', door.hp <= 0 ? 'break' : 'creak')
        s.wake = true
      }
    } else if (hearIt) {
      log(s, `Scratching at the ${door.label}.`, 'tell', 'scratch')
    }
  }
}

// Footsteps inside the building you're in, one room away: the tell before it walks in.
function insideTells(s) {
  const me = playerPos(s)
  if (me.room === null) return
  const b = buildingAt(s, me.node)
  let dists = null
  for (const L of s.listeners) {
    if (!L.moved || L.pos.node !== me.node || L.pos.room === null || L.pos.room === me.room) continue
    dists = dists || roomDistances(b, me.room)
    if (dists[L.pos.room] <= 1) {
      log(s, `Footsteps, inside. ${cap(whereFrom(s, L.pos))}.`, 'danger', 'steps')
      markRoom(s, me.node, L.pos.room)
      s.wake = true
    }
  }
}

export function startEncounter(s, L) {
  s.encounter = { id: L.id, at: s.minute }
  L.state = 'hunting'
  L.target = { ...playerPos(s) }
  L.search = 0
  s.stats.encounters++
  const where = s.player.pos.room !== null ? `in the ${roomOf(buildingAt(s, s.player.pos.node), s.player.pos.room).name}` : 'in the street with you'
  log(s, `It's here. ${cap(where)}. Its head is tilted, listening.`, 'danger', 'encounter')
  s.wake = true
}

// Does anything awake share the player's spot?
export function checkEncounter(s) {
  if (s.encounter || s.dead) return
  const me = playerPos(s)
  for (const L of s.listeners) {
    if (!samePos(L.pos, me)) continue
    if (L.state === 'drawn' || L.state === 'hunting' || (L.moved && L.state !== 'searching')) {
      startEncounter(s, L)
      return
    }
  }
}

// ---------- the clock ----------

// Advance the clock, running the world every 15-minute tick. Returns true if something
// cut the action short (an encounter, death, or being woken).
export function passTime(s, minutes, rng) {
  const end = s.minute + minutes
  let next = Math.floor(s.minute / TICK) * TICK + TICK
  while (next <= end) {
    s.minute = next
    tickWorld(s, rng)
    if (s.dead || s.encounter) return true
    next += TICK
  }
  s.minute = end
  return false
}

export function tickWorld(s, rng) {
  const t = tod(s.minute)
  const outside = !inShelter(s)

  if (t % 60 === 0) {
    for (const k of Object.keys(s.heat)) {
      s.heat[k] = Math.round(s.heat[k] * 0.8 * 10) / 10
      if (s.heat[k] < 0.5) delete s.heat[k]
    }
    // the hour that just ended was a night hour
    if (t > NIGHT || t <= DAY_START) {
      if (s.sleeping) {
        if (!s.watch || (t / 60) % 2 === 0) s.nightSleep++
      }
      else if (outside) {
        hurtSanity(s, 1, 'Another hour in the dark, outside.')
      } else if (s.lightUntil < s.minute) {
        hurtSanity(s, 1, 'The dark in here has weight.')
      }
    }
  }

  if (t === 17 * 60 && outside) log(s, 'The light is going. An hour to dusk.', 'warn')
  if (t === DUSK) log(s, 'Dusk. Somewhere, something starts walking.', 'warn', 'tone')
  if (t === 19 * 60 && outside) log(s, 'One hour to full dark. You are not home.', 'warn')
  if (t === NIGHT) nightfall(s, rng)
  if (t === DAY_START && s.minute > DAY_START) dawn(s)

  moveListeners(s, rng)
  doorTests(s, rng)
  insideTells(s)
  checkEncounter(s)
  checkDeath(s)
}

function nightfall(s, rng) {
  const heat = Object.values(s.heat).reduce((a, b) => a + b, 0)
  const extra = Math.floor(heat / 10)
  const count = POPULATION.perNight + extra
  const me = playerPos(s).node
  const near = new Set([me, ...neighbors(s.city, me), s.city.relay])
  const edgeNodes = s.city.nodes.filter((n) => (n.r === 0 || n.r === 3 || n.c === 4) && !near.has(n.id))
  const hot = Object.entries(s.heat).sort((a, b) => b[1] - a[1])
  for (let i = 0; i < count; i++) {
    let node
    if (hot.length && rng.chance(0.5)) {
      const h = Number(hot[0][0])
      const around = [h, ...neighbors(s.city, h)].filter((n) => !near.has(n))
      node = around.length ? rng.pick(around) : rng.pick(edgeNodes).id
    } else node = rng.pick(edgeNodes).id
    addListener(s, { node, room: null })
  }
  log(s, inShelter(s) ? 'Night. Through the walls, the city starts to move.' : 'Night. The street is no place to be now.', 'warn')
  if (extra) log(s, 'More of them than last night. Today was loud.', 'tell')
}

function dawn(s) {
  const p = s.player
  // sleep recovery for the night just gone
  if (s.nightSleep >= SLEEP.full) {
    p.sanity = Math.min(10, p.sanity + SLEEP.fullSanity)
    p.health = Math.min(p.maxHealth, p.health + SLEEP.fullHealth)
    log(s, 'You slept. It helped.', 'good')
  } else if (s.nightSleep >= SLEEP.half) {
    p.sanity = Math.min(10, p.sanity + SLEEP.halfSanity)
    log(s, 'Broken sleep. Better than none.', 'info')
  }
  s.nightSleep = 0

  // a day of water and food
  const need = 1 + (s.ranToday >= RUN_WATER_THRESHOLD ? 1 : 0)
  s.ranToday = 0
  if (p.water >= need) {
    p.water -= need
    s.dryDays = 0
  } else {
    p.water = 0
    s.dryDays++
    log(s, 'Not enough water. Your tongue is a stone.', 'danger')
  }
  if (p.food >= 1) {
    p.food -= 1
    s.hungryDays = 0
  } else {
    s.hungryDays++
    if (s.hungryDays >= 2) {
      p.health -= 1
      s.lastHarm = 'hunger'
      log(s, 'Hunger is a wound now.', 'danger')
    } else log(s, 'Nothing to eat this morning.', 'warn')
  }

  const day = dayOf(s.minute)
  log(s, `Day ${day}. ${fmt(s.minute)}. Grey light.`, 'story')
  if (day === 2 && !s.survived) s.survived = 'pending'
}

export function hurtSanity(s, n, text) {
  s.player.sanity = Math.max(0, s.player.sanity - n)
  if (text) log(s, text, 'warn')
}

export function hurt(s, n, cause, text) {
  s.player.health = Math.max(0, s.player.health - n)
  s.lastHarm = cause
  if (text) log(s, text, 'danger')
}

export function checkDeath(s) {
  if (s.dead) return
  const p = s.player
  let cause = null
  const where = placeName(s, p.pos)
  const day = dayOf(s.minute)
  if (p.sanity <= 0) cause = `walked out into the dark to listen, day ${day}, ${where}`
  else if (p.health <= 0) {
    if (s.lastHarm === 'hunger') cause = `starved, day ${day}, ${where}`
    else {
      const when = isNight(s.minute) ? (inShelter(s) ? 'at home, at night' : 'caught outside after dark') : 'caught in daylight'
      cause = `found by a Listener, ${when}, day ${day}, ${where}`
    }
  } else if (s.dryDays >= 2) cause = `died of thirst, day ${day}, ${where}`
  if (!cause) return
  s.dead = { cause, minute: s.minute, day }
  s.route = null
  s.interrupt = null
  s.encounter = null
  if (p.sanity <= 0) {
    log(s, 'You open the door. You walk until the quiet is everywhere. You listen.', 'story', 'tone')
    log(s, 'The log keeps writing for a while without you.', 'story')
  } else log(s, 'Nothing else.', 'story', 'tone')
}

export function markMap(s, node) {
  s.marks.map[node] = s.minute
}

export function markRoom(s, node, room) {
  s.marks.rooms[node] = s.marks.rooms[node] || {}
  s.marks.rooms[node][room] = s.minute
}

export { NOISE }
