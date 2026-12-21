// The city: a node graph of street crossings, split by a river with one bridge.
import { LOCATION_TYPES } from './content.js'

export const COLS = 5
export const ROWS = 4
export const RIVER_COL = 2 // the river runs between column 2 and column 3
export const MAP_W = 1040
export const MAP_H = 620

export function generateCity(rng) {
  const nodes = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      nodes.push({
        id: r * COLS + c,
        r,
        c,
        x: Math.round(110 + c * 195 + (c > RIVER_COL ? 40 : 0) + rng.range(-35, 35)),
        y: Math.round(90 + r * 150 + rng.range(-28, 28)),
        loc: null,
      })
    }
  }

  let edges = []
  const add = (a, b, extra = {}) => {
    const A = nodes[a]
    const B = nodes[b]
    edges.push({ a, b, len: Math.round(Math.hypot(A.x - B.x, A.y - B.y)), minutes: 0, bridge: false, ...extra })
  }
  for (const n of nodes) {
    if (n.c < COLS - 1 && n.c !== RIVER_COL) add(n.id, n.id + 1)
    if (n.r < ROWS - 1) add(n.id, n.id + COLS)
  }
  const bridgeRow = rng.int(0, ROWS - 1)
  add(bridgeRow * COLS + RIVER_COL, bridgeRow * COLS + RIVER_COL + 1, { bridge: true })

  // Knock out a few streets (rubble, collapses) so routes differ, keeping the city connected.
  let removed = 0
  for (const e of rng.shuffle(edges)) {
    if (removed >= 5) break
    if (e.bridge) continue
    const trial = edges.filter((x) => x !== e)
    if (degree(trial, e.a) < 2 || degree(trial, e.b) < 2) continue
    if (!connected(nodes.length, trial)) continue
    edges = trial
    removed++
  }

  for (const e of edges) {
    e.minutes = Math.min(45, Math.max(15, Math.round(e.len / 90) * 15))
    if (!e.bridge && e.minutes < 45 && rng.chance(0.15)) {
      e.minutes += 15
      e.rubble = true
    }
  }

  const adj = nodes.map(() => [])
  edges.forEach((e, i) => {
    adj[e.a].push({ to: e.b, e: i })
    adj[e.b].push({ to: e.a, e: i })
  })

  // River: a wobbly line between the two middle columns.
  const river = [[0, 0]]
  for (let r = 0; r < ROWS; r++) {
    const mid = (nodes[r * COLS + RIVER_COL].x + nodes[r * COLS + RIVER_COL + 1].x) / 2
    if (r === 0) river[0] = [Math.round(mid + rng.range(-10, 10)), 0]
    river.push([Math.round(mid + rng.range(-12, 12)), nodes[r * COLS + RIVER_COL].y])
  }
  river.push([river[river.length - 1][0] + Math.round(rng.range(-10, 10)), MAP_H])

  // Locations: the relay always on the west edge, three places each side of the river.
  const relay = rng.pick(nodes.filter((n) => n.c === 0 && (n.r === 1 || n.r === 2))).id
  const types = rng.shuffle(Object.keys(LOCATION_TYPES))
  const west = rng.shuffle(nodes.filter((n) => n.c <= RIVER_COL && n.id !== relay)).slice(0, 3)
  const east = rng.shuffle(nodes.filter((n) => n.c > RIVER_COL)).slice(0, 3)
  const locations = [{ node: relay, type: 'relay', name: 'the relay', east: false }]
  ;[...west, ...east].forEach((n, i) => {
    locations.push({ node: n.id, type: types[i], name: LOCATION_TYPES[types[i]].name, east: n.c > RIVER_COL })
  })
  locations.forEach((l, i) => (nodes[l.node].loc = i))

  return { nodes, edges, adj, river, relay, locations, w: MAP_W, h: MAP_H }
}

function degree(edges, n) {
  return edges.filter((e) => e.a === n || e.b === n).length
}

function connected(count, edges) {
  const seen = new Set([0])
  const stack = [0]
  while (stack.length) {
    const n = stack.pop()
    for (const e of edges) {
      const o = e.a === n ? e.b : e.b === n ? e.a : null
      if (o !== null && !seen.has(o)) {
        seen.add(o)
        stack.push(o)
      }
    }
  }
  return seen.size === count
}

export const neighbors = (city, n) => city.adj[n].map((x) => x.to)

export function edgeBetween(city, a, b) {
  const link = city.adj[a].find((x) => x.to === b)
  return link ? city.edges[link.e] : null
}

export const edgeMinutes = (edge, pace) => (pace === 'run' ? Math.ceil(edge.minutes / 2) : edge.minutes)

// Street distance (number of streets) from one crossing to every other.
export function hops(city, from) {
  const dist = city.nodes.map(() => Infinity)
  dist[from] = 0
  const queue = [from]
  while (queue.length) {
    const n = queue.shift()
    for (const { to } of city.adj[n]) {
      if (dist[to] === Infinity) {
        dist[to] = dist[n] + 1
        queue.push(to)
      }
    }
  }
  return dist
}

// Fastest street route by time. Nodes in `avoid` cost an extra 4 hours, so the route goes
// around them when there is any other way.
export function shortestPath(city, from, to, { pace = 'walk', avoid = [] } = {}) {
  const dist = city.nodes.map(() => Infinity)
  const prev = city.nodes.map(() => null)
  dist[from] = 0
  const open = new Set([from])
  while (open.size) {
    let n = null
    for (const o of open) if (n === null || dist[o] < dist[n]) n = o
    open.delete(n)
    if (n === to) break
    for (const { to: nb, e } of city.adj[n]) {
      const cost = edgeMinutes(city.edges[e], pace) + (avoid.includes(nb) && nb !== to ? 240 : 0)
      if (dist[n] + cost < dist[nb]) {
        dist[nb] = dist[n] + cost
        prev[nb] = n
        open.add(nb)
      }
    }
  }
  if (dist[to] === Infinity) return null
  const path = [to]
  while (path[0] !== from) path.unshift(prev[path[0]])
  return path
}

export function compass(dx, dy) {
  if (Math.hypot(dx, dy) < 1) return 'here'
  const a = (Math.atan2(dy, dx) * 180) / Math.PI // 0 = east, 90 = south (y grows down)
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east']
  return dirs[((Math.round(a / 45) % 8) + 8) % 8]
}

export function dirWord(city, from, to) {
  const A = city.nodes[from]
  const B = city.nodes[to]
  return compass(B.x - A.x, B.y - A.y)
}

export function nodeName(city, n) {
  const node = city.nodes[n]
  if (node.loc !== null) return city.locations[node.loc].name
  // name a bare crossing after the nearest place
  const d = hops(city, n)
  let best = null
  for (const l of city.locations) if (best === null || d[l.node] < d[best.node]) best = l
  return `the crossing ${dirWord(city, best.node, n)} of ${best.name}`
}
