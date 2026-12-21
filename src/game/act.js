// The pure entry point: nextState = act(state, action, rng).
import { COST, NOISE, TICK, QUICK_FIND, FOOTSTEP_CHANCE, FLEE_HIT, NOISY_HIDE_FOUND, FOUND_DAMAGE, ITEMS, DUSK, DAY_START, LINES, NIGHT_PLAN } from './content.js'
import { makeRng } from './rng.js'
import { edgeBetween, edgeMinutes, shortestPath, neighbors, nodeName, hops, dirWord } from './map.js'
import { roomOf, doorBetween, roomNeighbors, roomPath, roomDistances, roomDir } from './building.js'
import { tod, duration, isNight } from './clock.js'
import { previewRoute } from './preview.js'
import {
  log, passTime, emitNoise, checkEncounter, startEncounter, checkDeath, hurt, hurtSanity,
  buildingAt, inBuilding, inShelter, samePos, playerPos, markMap, markRoom, whereFrom,
} from './world.js'

// Convenience for the UI: carries the RNG state inside the game state.
export function step(state, action) {
  const rng = makeRng(state.rngState)
  const next = act(state, action, rng)
  if (next !== state) next.rngState = rng.state
  return next
}

export function act(state, action, rng) {
  if (state.dead) return state
  const handler = H[action.type]
  if (!handler) return state
  const s = structuredClone(state)
  if (handler(s, action, rng) === false) return state
  checkDeath(s)
  if (!s.dead && s.player.sanity <= 3 && rng.chance(0.2)) log(s, rng.pick(LINES.falseLines), 'info')
  return s
}

const free = (s) => !s.encounter && !s.interrupt && !s.dead

// ---------- rooms ----------

function enterRoom(s, b, roomId, rng) {
  const room = roomOf(b, roomId)
  room.visited = true
  const here = s.listeners.filter((L) => L.pos.node === b.node && L.pos.room === roomId && L.state !== 'searching')
  const awake = here.find((L) => L.state !== 'still')
  if (awake) return startEncounter(s, awake)
  if (here.length) {
    markRoom(s, b.node, roomId)
    if (rng && rng.chance(FOOTSTEP_CHANCE)) {
      log(s, `Someone is standing in the ${room.name}. A floorboard gives under you. Its head comes round.`, 'danger')
      return startEncounter(s, here[0])
    }
    log(s, `Someone is standing in the ${room.name}, facing the wall. It hasn't heard you.`, 'danger', 'breath')
  }
}

function enterAt(s, node, rng) {
  const b = buildingAt(s, node)
  if (!b) return
  s.player.pos = { node, room: b.entrance }
  log(s, b.shelter ? 'You get back inside the relay and bolt the door.' : `You slip into ${b.name}. The ${roomOf(b, b.entrance).name}.`)
  enterRoom(s, b, b.entrance, rng)
  if (!s.encounter) passTime(s, COST.enter, rng)
}

function gain(s, items) {
  const p = s.player
  for (const it of items) {
    if (it === 'torch') p.torch += 2
    else p[it] += 1
  }
  if (items.length) log(s, `You find ${items.map((i) => ITEMS[i].label).join(', ')}.`, 'good', 'find')
}

// ---------- the street ----------

function moveAlong(s, rng) {
  const r = s.route
  const from = s.player.pos.node
  const next = r.path.shift()
  const e = edgeBetween(s.city, from, next)
  s.player.pos = { node: next, room: null }
  s.stats.streets++
  if (r.pace === 'run') {
    s.ranToday++
    s.stats.ran++
    emitNoise(s, s.player.pos, NOISE.run)
  }
  // standing figures you walk right past
  for (const L of s.listeners) {
    if (L.pos.node !== next || L.pos.room !== null || L.state !== 'still') continue
    if (r.pace === 'walk' && rng.chance(FOOTSTEP_CHANCE)) {
      log(s, 'Your shoe scuffs grit. Its head snaps round.', 'danger')
      startEncounter(s, L)
      return
    }
    log(s, "You pass close enough to smell it. It doesn't turn.", 'tell', 'breath')
  }
  checkEncounter(s)
  if (s.encounter) return
  if (e.bridge) log(s, 'The bridge. The river underneath is the only sound in the city.', 'info', 'river')
  if (passTime(s, edgeMinutes(e, r.pace), rng)) return
  if (r.stops[0] === next) {
    r.stops.shift()
    r.reached++
    if (!r.stops.length) s.route = null
    enterAt(s, next, rng)
  } else if (!r.path.length) s.route = null
}

function flee(s, L, rng, { noHit = false } = {}) {
  s.encounter = null
  const pos = s.player.pos
  emitNoise(s, pos, NOISE.flee)
  if (!noHit && rng.chance(FLEE_HIT)) hurt(s, 1, 'listener', 'It catches your arm. You pull loose.')
  checkDeath(s)
  if (s.dead) return
  let minutes = COST.moveRoom
  if (pos.room !== null) {
    const b = buildingAt(s, pos.node)
    const goal = b.shelter ? 'control' : b.entrance
    if (!b.shelter && pos.room === b.entrance) {
      s.player.pos = { node: pos.node, room: null }
      log(s, 'You run, out through the front, into the street.', 'danger')
    } else {
      const path = roomPath(b, pos.room, goal)
      const next = path && path.length > 1 ? path[1] : roomNeighbors(b, pos.room).find((x) => !x.door.locked)?.room
      if (next) {
        s.player.pos = { node: pos.node, room: next }
        roomOf(b, next).visited = true
        log(s, `You run, into the ${roomOf(b, next).name}.`, 'danger')
      }
    }
  } else {
    const relay = s.city.relay
    if (pos.node === relay && !s.route) {
      enterAt(s, relay, rng)
      L.state = 'hunting'
      L.target = { node: relay, room: 'lobby' }
      return
    }
    let next = s.route?.path[0]
    if (next === undefined) {
      const home = shortestPath(s.city, pos.node, relay)
      next = home && home.length > 1 ? home[1] : rng.pick(neighbors(s.city, pos.node))
    } else s.route.path.shift()
    const e = edgeBetween(s.city, pos.node, next)
    minutes = edgeMinutes(e, 'run')
    s.player.pos = { node: next, room: null }
    s.stats.streets++
    s.stats.ran++
    s.ranToday++
    log(s, `You run, toward ${nodeName(s.city, next)}.`, 'danger')
    if (s.route && s.route.stops[0] === next) {
      s.route.stops.shift()
      s.route.reached++
      if (!s.route.stops.length) s.route = null
      L.state = 'hunting'
      L.target = { ...s.player.pos }
      if (passTime(s, minutes, rng)) return
      return enterAt(s, next, rng)
    }
    if (s.route && !s.route.path.length) s.route = null
  }
  L.state = 'hunting'
  L.target = { ...s.player.pos }
  L.search = 0
  passTime(s, minutes, rng)
}

// ---------- handlers ----------

const H = {
  move(s, { room }, rng) {
    if (!free(s) || !inBuilding(s)) return false
    const b = buildingAt(s, s.player.pos.node)
    const d = doorBetween(b, s.player.pos.room, room)
    if (!d || d.locked) return false
    s.player.pos = { node: b.node, room }
    enterRoom(s, b, room, rng)
    if (!s.encounter) passTime(s, COST.moveRoom, rng)
  },

  searchCareful(s, _a, rng) {
    if (!free(s) || !inBuilding(s) || inShelter(s)) return false
    const b = buildingAt(s, s.player.pos.node)
    const room = roomOf(b, s.player.pos.room)
    if (room.searched === 'careful') return false
    if (s.listeners.some((L) => samePos(L.pos, s.player.pos))) hurtSanity(s, 1, 'You search with it three feet away. You do not breathe.')
    if (passTime(s, COST.searchCareful, rng)) return log(s, "You didn't finish searching.")
    if (!room.searched) s.stats.rooms++
    room.searched = 'careful'
    const items = room.items
    room.items = []
    if (items.length) gain(s, items)
    else log(s, `You go through the ${room.name} drawer by drawer. Nothing.`)
  },

  searchQuick(s, _a, rng) {
    if (!free(s) || !inBuilding(s) || inShelter(s)) return false
    const b = buildingAt(s, s.player.pos.node)
    const room = roomOf(b, s.player.pos.room)
    if (room.searched) return false
    emitNoise(s, s.player.pos, NOISE.searchQuick)
    checkEncounter(s)
    if (s.encounter || passTime(s, COST.searchQuick, rng)) return log(s, "You didn't finish searching.")
    s.stats.rooms++
    room.searched = 'quick'
    const found = []
    const left = []
    for (const it of room.items) (rng.chance(QUICK_FIND) ? found : left).push(it)
    room.items = left
    if (found.length) gain(s, found)
    else log(s, `You tear through the ${room.name}. Nothing.`)
    log(s, 'Drawers banging. You were quick, not thorough.', 'tell')
  },

  listen(s, _a, rng) {
    if (!free(s)) return false
    const me = s.player.pos
    const heard = []
    const word = { still: 'Breathing, slow and even', turning: 'Something shifting its weight', drawn: 'Footsteps, unhurried', hunting: 'Fast footsteps', searching: 'Something moving' }
    if (me.room !== null) {
      const b = buildingAt(s, me.node)
      const d = roomDistances(b, me.room)
      for (const L of s.listeners) {
        if (L.pos.node !== me.node || L.pos.room === null) continue
        if (d[L.pos.room] > 2) continue
        markRoom(s, me.node, L.pos.room)
        heard.push(L.pos.room === me.room ? 'Breathing. In here with you.' : `${word[L.state]}, ${roomDir(b, me.room, L.pos.room)}, ${d[L.pos.room] === 1 ? 'next room' : 'two rooms off'}.`)
      }
    }
    const street = hops(s.city, me.node)
    const range = me.room !== null ? 1 : 2
    for (const L of s.listeners) {
      if (L.pos.room !== null) {
        const near = me.room === null ? street[L.pos.node] <= 1 : L.pos.node !== me.node && street[L.pos.node] <= 1
        if (near) {
          markMap(s, L.pos.node)
          heard.push(`Something moving inside ${buildingAt(s, L.pos.node).name}.`)
        }
        continue
      }
      if (street[L.pos.node] > range) continue
      markMap(s, L.pos.node)
      heard.push(L.pos.node === me.node ? (me.room !== null ? 'Shuffling in the street outside.' : `${word[L.state]}. Right here.`) : `${word[L.state]}, ${whereFrom(s, L.pos)}.`)
    }
    log(s, 'You hold your breath and listen.')
    if (heard.length) for (const h of [...new Set(heard)]) log(s, h, 'tell')
    else log(s, 'Nothing. The quiet listens back.')
    passTime(s, COST.listen, rng)
  },

  pry(s, { room }, rng) {
    if (!free(s) || !inBuilding(s)) return false
    const b = buildingAt(s, s.player.pos.node)
    const d = doorBetween(b, s.player.pos.room, room)
    if (!d || !d.locked) return false
    emitNoise(s, s.player.pos, NOISE.pry)
    checkEncounter(s)
    if (s.encounter || passTime(s, COST.pry, rng)) return log(s, "The lock holds. You didn't finish.")
    d.locked = false
    log(s, 'You work the lock for half an hour. It gives with a soft click.')
  },

  force(s, { room }, rng) {
    if (!free(s) || !inBuilding(s)) return false
    const b = buildingAt(s, s.player.pos.node)
    const d = doorBetween(b, s.player.pos.room, room)
    if (!d || !d.locked) return false
    d.locked = false
    log(s, 'You put your shoulder through it. The crash goes on forever.', 'warn')
    emitNoise(s, s.player.pos, NOISE.force)
    checkEncounter(s)
    if (!s.encounter) passTime(s, COST.force, rng)
  },

  exit(s, _a, rng) {
    if (!free(s) || !inBuilding(s)) return false
    const b = buildingAt(s, s.player.pos.node)
    if (s.player.pos.room !== b.entrance) return false
    s.player.pos = { node: b.node, room: null }
    log(s, b.shelter ? 'You unbolt the door and step out.' : `You step back out of ${b.name}.`)
    for (const L of s.listeners) {
      if (samePos(L.pos, s.player.pos) && L.state === 'still') {
        markMap(s, b.node)
        log(s, 'A figure stands in the street outside, still as a post.', 'danger', 'breath')
      }
    }
    checkEncounter(s)
    if (!s.encounter) passTime(s, COST.leave, rng)
  },

  enter(s, _a, rng) {
    if (!free(s) || inBuilding(s)) return false
    if (!buildingAt(s, s.player.pos.node)) return false
    enterAt(s, s.player.pos.node, rng)
  },

  startRoute(s, { stops, pace = 'walk' }, rng) {
    if (!free(s) || s.route || !Array.isArray(stops) || !stops.length) return false
    const plan = previewRoute(s, stops, pace)
    if (!plan) return false
    s.route = { stops: stops.slice(), path: plan.path.slice(1), pace, seen: [], planEnd: plan.end, planStops: plan.stops, reached: 0 }
    s.rerouteStops = null
    log(s, `You set out: ${stops.map((n) => nodeName(s.city, n)).join(' → ')}. ${pace === 'run' ? 'Running.' : 'Walking.'}`)
    // walk out of the building first
    if (inBuilding(s)) {
      const b = buildingAt(s, s.player.pos.node)
      const path = roomPath(b, s.player.pos.room, b.entrance) || [s.player.pos.room]
      for (const room of path.slice(1)) {
        s.player.pos = { node: b.node, room }
        enterRoom(s, b, room, rng)
        if (s.encounter || passTime(s, COST.moveRoom, rng)) return
      }
      H.exit(s, {}, rng)
    }
  },

  travelStep(s, _a, rng) {
    if (!s.route || !free(s) || inBuilding(s)) return false
    const r = s.route
    if (!r.path.length) {
      s.route = null
      return
    }
    const ahead = r.path.slice(0, 2)
    const threats = s.listeners
      .filter((L) => L.pos.room === null && ahead.includes(L.pos.node) && !r.seen.includes(`${L.id}@${L.pos.node}`))
      .sort((x, y) => ahead.indexOf(x.pos.node) - ahead.indexOf(y.pos.node))
    if (threats.length) {
      const L = threats[0]
      const k = ahead.indexOf(L.pos.node) + 1
      for (const x of threats) markMap(s, x.pos.node)
      s.interrupt = { node: L.pos.node, ids: threats.map((x) => `${x.id}@${x.pos.node}`), streets: k }
      const what = L.state === 'still' ? 'A figure stands in the road, not moving.' : L.state === 'hunting' ? 'Something is moving fast up ahead.' : 'Something is walking up ahead, slow.'
      log(s, `${what} ${k === 1 ? 'One street' : 'Two streets'} ahead, at ${nodeName(s.city, L.pos.node)}.`, 'danger')
      for (const x of threats.slice(1)) {
        if (x.pos.node !== L.pos.node) log(s, `Another beyond it, at ${nodeName(s.city, x.pos.node)}.`, 'danger')
        else log(s, 'There is more than one.', 'danger')
      }
      return
    }
    moveAlong(s, rng)
  },

  pushOn(s, _a, rng) {
    if (!s.interrupt || s.encounter || !s.route) return false
    s.route.seen.push(...s.interrupt.ids)
    s.interrupt = null
    log(s, 'You keep going.')
    moveAlong(s, rng)
  },

  hideWait(s, _a, rng) {
    if (!s.interrupt || s.encounter) return false
    s.interrupt = null
    log(s, 'You crouch behind a dead car and wait.')
    passTime(s, TICK, rng)
  },

  reroute(s) {
    if (!s.interrupt || s.encounter || !s.route) return false
    s.interrupt = null
    s.rerouteStops = s.route.stops.slice()
    s.route = null
    log(s, 'You look for another way round.')
  },

  replan(s) {
    if (!free(s) || !s.route) return false
    s.rerouteStops = s.route.stops.slice()
    s.route = null
    log(s, 'You stop and rethink the way.')
  },

  hide(s, _a, rng) {
    if (!s.encounter) return false
    const L = s.listeners.find((x) => x.id === s.encounter.id)
    const noisy = s.minute - s.lastNoiseAt < TICK
    const shielded = inShelter(s) && s.player.pos.room === 'control'
    if (noisy && !shielded && rng.chance(NOISY_HIDE_FOUND)) {
      hurt(s, FOUND_DAMAGE, 'listener', 'It heard where you were. Hands, then teeth. You tear free.')
      checkDeath(s)
      if (!s.dead) flee(s, L, rng, { noHit: true })
      return
    }
    s.encounter = null
    const k = rng.int(1, 3)
    L.state = 'searching'
    L.search = k
    L.target = null
    hurtSanity(s, 1, inBuilding(s) ? 'You go still behind the door. It searches the room. You count your heartbeats.' : 'You press into a doorway. It turns its head, slowly, this way and that.')
    if (!passTime(s, k * TICK, rng)) log(s, `After ${duration(k * TICK)}, it drifts away.`, 'good', 'exhale')
  },

  run(s, _a, rng) {
    if (!s.encounter) return false
    if (inShelter(s) && s.player.pos.room === 'control') return false
    const L = s.listeners.find((x) => x.id === s.encounter.id)
    flee(s, L, rng)
  },

  wait(s, { minutes = TICK, lit = false }, rng) {
    if (!free(s)) return false
    if (lit) {
      if (s.player.torch < 1) return false
      s.player.torch--
      s.lightUntil = s.minute + minutes
      log(s, 'You light the torch. The room comes back. So does the noise of it.')
      emitNoise(s, s.player.pos, NOISE.light)
      checkEncounter(s)
      if (s.encounter) return
    } else if (isNight(s.minute) && inShelter(s)) log(s, 'You sit in the dark and wait.')
    else log(s, `You wait ${duration(minutes)}.`)
    passTime(s, minutes, rng)
  },

  reinforce(s, { door }, rng) {
    if (!free(s) || !inShelter(s) || s.player.scrap < 1) return false
    const d = buildingAt(s, s.player.pos.node).exterior.find((x) => x.id === door)
    if (!d || d.room !== s.player.pos.room || d.hp >= d.max) return false
    s.player.scrap--
    d.hp++
    log(s, `You hammer scrap across the ${d.label}. It holds better. It was loud.`, 'warn')
    emitNoise(s, s.player.pos, NOISE.reinforce)
    checkEncounter(s)
    if (!s.encounter) passTime(s, COST.reinforce, rng)
  },

  // The whole night in one go: pick a plan, wake to a report (This War of Mine style).
  night(s, { plan = 'sleep' }, rng) {
    if (!free(s) || !inShelter(s)) return false
    const t = tod(s.minute)
    if (t >= DAY_START && t < DUSK) return false
    const b = buildingAt(s, s.player.pos.node)
    const p = s.player
    const before = { health: p.health, sanity: p.sanity, water: p.water, food: p.food, scrap: p.scrap, doors: b.exterior.map((d) => d.hp) }
    const from = s.log.length
    const startDay = Math.floor((s.minute - DAY_START) / 1440) + 1
    p.pos.room = 'control'
    s.sleeping = true
    s.watch = plan === 'watch'
    s.wake = false
    log(s, s.watch ? 'You sit up in the control room with the hammer and the last of the scrap, and listen.' : 'You lie down on the control room floor and close your eyes.')
    const dawnAt = Math.ceil((s.minute - DAY_START) / 1440) * 1440 + DAY_START
    let caught = false
    while (!s.dead && s.minute < dawnAt) {
      passTime(s, Math.min(TICK, dawnAt - s.minute), rng)
      if (s.dead) break
      if (s.wake && !s.watch && s.nightSleep > 0) s.nightSleep-- // woken: an hour of sleep lost
      s.wake = false
      if (s.encounter) {
        if (!s.watch && rng.chance(NIGHT_PLAN.caughtAsleep)) {
          caught = true
          hurt(s, NIGHT_PLAN.caughtDamage, 'listener', 'It is over you before you are awake. You roll clear, into the corner.')
          checkDeath(s)
          if (s.dead) break
        }
        s.watch = true // nobody sleeps after that
        H.hide(s, {}, rng)
      }
    }
    s.sleeping = false
    s.watch = false
    if (s.dead) return
    const inside = s.listeners.filter((L) => L.pos.node === s.player.pos.node && L.pos.room !== null).map((L) => roomOf(b, L.pos.room).name)
    s.nightReport = {
      day: startDay,
      plan,
      caught,
      events: s.log.slice(from + 1).filter((l) => l.kind !== 'story' && l.kind !== 'info'),
      doors: b.exterior.map((d, i) => ({ label: d.label, from: before.doors[i], to: d.hp, max: d.max })),
      changes: ['health', 'sanity', 'water', 'food', 'scrap'].map((k) => ({ k, d: p[k] - before[k], now: p[k] })).filter((c) => c.d !== 0),
      inside,
    }
  },

  // old saves and the bot: sleeping is the night with the sleep plan
  sleep(s, _a, rng) {
    return H.night(s, { plan: 'sleep' }, rng)
  },

  dismissNight(s) {
    if (!s.nightReport) return false
    s.nightReport = null
  },

  useItem(s, { item }, rng) {
    if (!free(s)) return false
    const p = s.player
    if (item === 'bandage' && p.bandage > 0 && p.health < p.maxHealth) {
      p.bandage--
      p.health++
      log(s, 'You wrap the wound tight.', 'good')
    } else if (item === 'painkillers' && p.painkillers > 0 && p.sanity < 10) {
      p.painkillers--
      p.sanity = Math.min(10, p.sanity + 2)
      log(s, 'The edges of things go soft.', 'good')
    } else return false
    passTime(s, COST.useItem, rng)
  },

  dismissSurvived(s) {
    if (s.survived !== 'pending') return false
    s.survived = 'seen'
  },
}

// ---------- what the player can do right now ----------

export function availableActions(s) {
  if (s.dead) return []
  const a = []
  const add = (label, action, hint = '') => a.push({ label, action, hint })
  const p = s.player
  if (s.encounter) {
    const noisy = s.minute - s.lastNoiseAt < TICK
    const shielded = inShelter(s) && p.pos.room === 'control'
    add('Hide', { type: 'hide' }, shielded ? 'the control room is shielded' : noisy ? 'you made noise just now: it may find you' : 'you have been quiet: it should pass')
    if (!shielded) add('Run', { type: 'run' }, 'noise 2, it follows')
    return a
  }
  if (s.interrupt) {
    add('Push on', { type: 'pushOn' }, 'walk past it')
    add('Hide and wait', { type: 'hideWait' }, '15 min')
    add('Reroute', { type: 'reroute' }, 'plan around it')
    return a
  }
  const pos = p.pos
  if (pos.room !== null) {
    const b = buildingAt(s, pos.node)
    // walking between rooms is done on the floor plan (click, or arrow keys); only locked doors get buttons
    for (const { room, door } of roomNeighbors(b, pos.room)) {
      if (!door.locked) continue
      const name = roomOf(b, room).name
      add(`Pry the locked door (${name})`, { type: 'pry', room }, '30 min, noise 1')
      add(`Force the locked door (${name})`, { type: 'force', room }, '5 min, noise 3')
    }
    if (!b.shelter) {
      const room = roomOf(b, pos.room)
      if (room.searched !== 'careful') add('Search carefully', { type: 'searchCareful' }, '30 min, silent')
      if (!room.searched) add('Search quickly', { type: 'searchQuick' }, '15 min, noise 1')
    }
    add('Listen', { type: 'listen' }, '15 min')
    if (pos.room === b.entrance) add(b.shelter ? 'Go outside' : s.route ? 'Leave, back on the route' : 'Leave', { type: 'exit' }, '5 min')
    if (b.shelter) {
      const night = isNight(s.minute)
      add(night ? 'Wait an hour in the dark' : 'Wait an hour', { type: 'wait', minutes: 60 }, night ? 'sanity −1' : '')
      if (p.torch > 0) add('Wait an hour, torch lit', { type: 'wait', minutes: 60, lit: true }, 'torch −1, noise 1')
      for (const d of b.exterior) {
        if (d.room === pos.room && d.hp < d.max && p.scrap > 0) add(`Reinforce the ${d.label}`, { type: 'reinforce', door: d.id }, '30 min, scrap −1, noise 2')
      }
      const t = tod(s.minute)
      if (!(t >= DAY_START && t < DUSK)) {
        add('Sleep through the night', { type: 'night', plan: 'sleep' }, 'full rest if undisturbed; a break-in may reach you asleep')
        add('Keep watch all night', { type: 'night', plan: 'watch' }, p.scrap > 0 ? 'half rest; patch doors as they are hit (scrap, loud)' : 'half rest; ready if one gets in (no scrap to patch with)')
      }
    } else add('Wait', { type: 'wait', minutes: TICK }, '15 min')
  } else {
    if (s.route) {
      add('Next street', { type: 'travelStep' }, s.route.pace === 'run' ? 'running, noise 2' : 'walking, silent')
      add('Change the route', { type: 'replan' }, 'free')
    }
    const b = buildingAt(s, pos.node)
    if (b) add(b.shelter ? 'Go inside the relay' : `Enter ${b.name}`, { type: 'enter' }, '5 min')
    add('Listen', { type: 'listen' }, '15 min')
    add('Wait', { type: 'wait', minutes: TICK }, '15 min')
  }
  if (p.bandage > 0 && p.health < p.maxHealth) add('Use a bandage', { type: 'useItem', item: 'bandage' }, 'health +1')
  if (p.painkillers > 0 && p.sanity < 10) add('Take painkillers', { type: 'useItem', item: 'painkillers' }, 'sanity +2')
  return a
}

export { dirWord }

// Rooms you can walk to from here, for the floor plan and the arrow keys.
export function moveOptions(s) {
  const pos = s.player.pos
  if (pos.room === null || s.encounter || s.interrupt || s.dead) return []
  const b = buildingAt(s, pos.node)
  const out = roomPath(b, pos.room, b.entrance)
  const towardExit = out && out.length > 1 ? out[1] : null
  const A = roomOf(b, pos.room)
  return roomNeighbors(b, pos.room)
    .filter(({ door }) => !door.locked)
    .map(({ room }) => {
      const B = roomOf(b, room)
      const dx = B.x + B.w / 2 - (A.x + A.w / 2)
      const dy = B.y + B.h / 2 - (A.y + A.h / 2)
      return { room, name: B.name, dx, dy, towardExit: room === towardExit }
    })
}

// The room an arrow key points at: the open neighbour most in that direction.
export function moveByArrow(s, key) {
  const v = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[key]
  if (!v) return null
  let best = null
  for (const o of moveOptions(s)) {
    const len = Math.hypot(o.dx, o.dy) || 1
    const score = (o.dx * v[0] + o.dy * v[1]) / len
    if (score > 0.3 && (!best || score > best.score)) best = { ...o, score }
  }
  return best ? best.room : null
}

