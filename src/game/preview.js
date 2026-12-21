// Route cost preview. Pure: reads the state, returns an estimate.
import { COST, PLAN_ROOMS_PER_STOP, DUSK, NIGHT, RUN_WATER_THRESHOLD } from './content.js'
import { shortestPath, edgeBetween, edgeMinutes, hops } from './map.js'
import { roomPath } from './building.js'

export const MARK_FRESH = 240 // a heard sound stays on the map this many minutes

export function recentMarks(s) {
  return Object.entries(s.marks.map)
    .filter(([, t]) => s.minute - t < MARK_FRESH)
    .map(([n]) => Number(n))
}

export function exitMinutes(s) {
  const pos = s.player.pos
  if (pos.room === null) return 0
  const b = s.buildings[pos.node]
  const p = roomPath(b, pos.room, b.entrance)
  return (p ? p.length - 1 : 0) * COST.moveRoom + COST.leave
}

export function previewRoute(s, stops, pace = 'walk') {
  if (!stops.length) return null
  const city = s.city
  const start = s.player.pos.node
  const avoid = recentMarks(s)
  let minutes = exitMinutes(s)
  let km = 0
  let streets = 0
  const path = [start]
  const stopInfo = []
  let cur = start
  stops.forEach((stop, i) => {
    const leg = shortestPath(city, cur, stop, { pace, avoid })
    if (!leg) throw new Error('unreachable stop')
    for (let j = 1; j < leg.length; j++) {
      const e = edgeBetween(city, leg[j - 1], leg[j])
      minutes += edgeMinutes(e, pace)
      km += e.len
      streets++
    }
    path.push(...leg.slice(1))
    const arrive = s.minute + minutes
    const b = s.buildings[stop]
    const last = i === stops.length - 1
    if (b && b.shelter) minutes += COST.enter + (last ? 0 : COST.leave)
    else if (b) {
      const rooms = Math.min(PLAN_ROOMS_PER_STOP, b.rooms.filter((r) => r.searched !== 'careful').length)
      minutes += COST.enter + rooms * (COST.moveRoom + COST.searchCareful) + COST.leave
    }
    stopInfo.push({ node: stop, arrive, leave: s.minute + minutes })
    cur = stop
  })

  const dayBase = Math.floor(s.minute / 1440) * 1440
  const end = s.minute + minutes
  const runStreets = pace === 'run' ? streets : 0
  const marks = recentMarks(s)
  let nearMarks = 0
  for (const m of marks) {
    const d = hops(city, m)
    if (path.some((n) => d[n] <= 1)) nearMarks++
  }
  return {
    path,
    pace,
    minutes,
    start: s.minute,
    end,
    km: Math.round((km / 250) * 10) / 10,
    streets,
    runStreets,
    noise: pace === 'run' ? 2 : 0,
    water: 1 + (s.ranToday + runStreets >= RUN_WATER_THRESHOLD ? 1 : 0),
    nearMarks,
    returnsHome: stops[stops.length - 1] === city.relay,
    afterDusk: end > dayBase + DUSK,
    afterDark: end > dayBase + NIGHT,
    stops: stopInfo,
  }
}
