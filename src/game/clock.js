import { DAY_START, DUSK, NIGHT } from './content.js'

export const tod = (m) => ((m % 1440) + 1440) % 1440
export const dayOf = (m) => Math.floor(m / 1440) + 1

export function fmt(m) {
  const t = tod(m)
  const h = String(Math.floor(t / 60)).padStart(2, '0')
  const mm = String(t % 60).padStart(2, '0')
  return `${h}:${mm}`
}

export function periodOf(m) {
  const t = tod(m)
  if (t >= DAY_START && t < DUSK) return 'day'
  if (t >= DUSK && t < NIGHT) return 'dusk'
  return 'night'
}

export const isNight = (m) => periodOf(m) === 'night'

export function duration(min) {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}
