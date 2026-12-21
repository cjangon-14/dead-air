// Seeded random numbers (mulberry32). The whole run is reproducible from its seed:
// the generator's internal state is stored in the game state after every action.

export function makeRng(seed) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    range: (a, b) => a + next() * (b - a),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle: (arr) => {
      const a = arr.slice()
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[a[i], a[j]] = [a[j], a[i]]
      }
      return a
    },
    weighted: (table) => {
      const entries = Object.entries(table)
      const total = entries.reduce((n, [, w]) => n + w, 0)
      let roll = next() * total
      for (const [k, w] of entries) {
        roll -= w
        if (roll < 0) return k
      }
      return entries[entries.length - 1][0]
    },
    get state() {
      return s
    },
  }
}

export function randomSeed() {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1
}

export const seedLabel = (seed) => (seed >>> 0).toString(16).toUpperCase().padStart(8, '0')

export function parseSeed(text) {
  const n = parseInt(String(text).trim(), 16)
  return Number.isFinite(n) ? n >>> 0 : null
}
