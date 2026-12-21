// Floor plans: one scavenge template (a grid of rooms joined by a random tree of doors)
// and the fixed relay station.
import { LOCATION_TYPES } from './content.js'
import { compass } from './map.js'

const LAYOUTS = [
  [2, 2],
  [3, 2],
  [3, 2],
  [2, 3],
  [4, 2],
]

export function generateBuilding(rng, loc) {
  const type = LOCATION_TYPES[loc.type]
  const [cols, rows] = rng.pick(LAYOUTS)
  const names = rng.shuffle(type.rooms)
  const entranceX = rng.int(0, cols - 1)
  const rooms = []
  let k = 0
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const isEntrance = y === rows - 1 && x === entranceX
      rooms.push({
        id: `r${y * cols + x}`,
        name: isEntrance ? type.entrance : names[k++ % names.length],
        x,
        y,
        w: 1,
        h: 1,
        items: [],
        searched: null, // null | 'quick' | 'careful'
        visited: false,
      })
    }
  }
  const entrance = `r${(rows - 1) * cols + entranceX}`
  const at = (x, y) => rooms.find((r) => r.x === x && r.y === y)

  // random spanning tree of doors from the entrance
  const doors = []
  const inTree = new Set([entrance])
  const parentDoor = {}
  const stack = [entrance]
  while (stack.length) {
    const cur = rooms.find((r) => r.id === stack[stack.length - 1])
    const options = rng
      .shuffle([
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
      .map(([dx, dy]) => at(cur.x + dx, cur.y + dy))
      .filter((r) => r && !inTree.has(r.id))
    if (!options.length) {
      stack.pop()
      continue
    }
    const next = options[0]
    const door = { a: cur.id, b: next.id, locked: false }
    doors.push(door)
    parentDoor[next.id] = door
    inTree.add(next.id)
    stack.push(next.id)
  }
  // sometimes one extra door, making a loop
  if (rng.chance(0.5)) {
    const pairs = []
    for (const r of rooms) {
      for (const o of [at(r.x + 1, r.y), at(r.x, r.y + 1)]) {
        if (o && !doors.some((d) => (d.a === r.id && d.b === o.id) || (d.a === o.id && d.b === r.id))) pairs.push([r.id, o.id])
      }
    }
    if (pairs.length) {
      const [a, b] = rng.pick(pairs)
      doors.push({ a, b, locked: false })
    }
  }
  // one locked door (often), with better loot behind it
  const lockable = doors.filter((d) => d.a !== entrance && d.b !== entrance)
  const behind = new Set()
  if (lockable.length && rng.chance(0.7)) {
    const door = rng.pick(lockable)
    door.locked = true
    // rooms you can't reach from the entrance without this door
    const reach = reachable({ rooms, doors }, entrance, (d) => !d.locked)
    for (const r of rooms) if (!reach.has(r.id)) behind.add(r.id)
  }

  for (const room of rooms) {
    let rolls = room.id === entrance ? rng.int(0, 1) : rng.int(0, 2)
    if (loc.east && rng.chance(0.5)) rolls++
    if (behind.has(room.id)) rolls++
    for (let i = 0; i < rolls; i++) room.items.push(rng.weighted(type.loot))
  }

  return { node: loc.node, name: loc.name, type: loc.type, shelter: false, cols, rows, rooms, doors, entrance, exterior: [] }
}

export function makeShelter(node) {
  const room = (id, name, x, y, h = 1) => ({ id, name, x, y, w: 1, h, items: [], searched: 'careful', visited: true })
  return {
    node,
    name: 'the relay',
    type: 'relay',
    shelter: true,
    cols: 3,
    rows: 3,
    rooms: [
      room('roof', 'roof', 0, 0),
      room('office', 'office', 0, 1),
      room('lobby', 'lobby', 0, 2),
      room('stairwell', 'stairwell', 1, 0, 3),
      room('control', 'control room', 2, 0),
      room('garage', 'garage', 2, 1),
      room('basement', 'basement', 2, 2),
    ],
    doors: [
      { a: 'stairwell', b: 'roof', locked: false },
      { a: 'stairwell', b: 'office', locked: false },
      { a: 'stairwell', b: 'lobby', locked: false },
      { a: 'stairwell', b: 'control', locked: false },
      { a: 'stairwell', b: 'garage', locked: false },
      { a: 'garage', b: 'basement', locked: false },
      { a: 'office', b: 'lobby', locked: false },
    ],
    entrance: 'lobby',
    exterior: [
      { id: 'front', room: 'lobby', label: 'front door', hp: 3, max: 5, side: 'left' },
      { id: 'back', room: 'stairwell', label: 'back door', hp: 2, max: 5, side: 'bottom' },
    ],
  }
}

export const roomOf = (b, id) => b.rooms.find((r) => r.id === id)

export function doorBetween(b, x, y) {
  return b.doors.find((d) => (d.a === x && d.b === y) || (d.a === y && d.b === x)) || null
}

export function roomNeighbors(b, id) {
  return b.doors.filter((d) => d.a === id || d.b === id).map((d) => ({ room: d.a === id ? d.b : d.a, door: d }))
}

function reachable(b, from, pass) {
  const seen = new Set([from])
  const stack = [from]
  while (stack.length) {
    const cur = stack.pop()
    for (const { room, door } of roomNeighbors(b, cur)) {
      if (!seen.has(room) && pass(door)) {
        seen.add(room)
        stack.push(room)
      }
    }
  }
  return seen
}

// Room distances for noise: each door is 1, a closed (locked) door blocks 1 more.
export function roomDistances(b, from) {
  const dist = Object.fromEntries(b.rooms.map((r) => [r.id, Infinity]))
  dist[from] = 0
  const open = [from]
  while (open.length) {
    open.sort((x, y) => dist[x] - dist[y])
    const cur = open.shift()
    for (const { room, door } of roomNeighbors(b, cur)) {
      const d = dist[cur] + (door.locked ? 2 : 1)
      if (d < dist[room]) {
        dist[room] = d
        open.push(room)
      }
    }
  }
  return dist
}

// Walking path between rooms through open doors. Returns [from, ..., to] or null.
export function roomPath(b, from, to) {
  const prev = { [from]: null }
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()
    if (cur === to) break
    for (const { room, door } of roomNeighbors(b, cur)) {
      if (!door.locked && !(room in prev)) {
        prev[room] = cur
        queue.push(room)
      }
    }
  }
  if (!(to in prev)) return null
  const path = [to]
  while (path[0] !== from) path.unshift(prev[path[0]])
  return path
}

// Rooms a Listener can use to get in or out of a building.
export function exitRooms(b) {
  if (!b.shelter) return [b.entrance]
  return b.exterior.filter((d) => d.hp <= 0).map((d) => d.room)
}

export function roomDir(b, from, to) {
  const A = roomOf(b, from)
  const B = roomOf(b, to)
  return compass(B.x + B.w / 2 - (A.x + A.w / 2), B.y + B.h / 2 - (A.y + A.h / 2))
}
