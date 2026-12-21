// Content and tuning numbers, kept as data. Numbers marked (tune) in DESIGN.md live here.

// --- time (minutes) ---
export const TICK = 15
export const DAY_START = 6 * 60
export const DUSK = 18 * 60
export const NIGHT = 20 * 60

export const COST = {
  enter: 5,
  leave: 5,
  moveRoom: 5,
  listen: 15,
  searchCareful: 30,
  searchQuick: 15,
  pry: 30,
  force: 5,
  reinforce: 30,
  useItem: 5,
}

// --- noise (0-5) ---
export const NOISE = {
  walk: 0,
  run: 2,
  searchCareful: 0,
  searchQuick: 1,
  pry: 1,
  force: 3,
  reinforce: 2,
  light: 1,
  flee: 2,
}

// Quick search finds each item in a room with this chance; the rest stay for a careful search.
export const QUICK_FIND = 0.6
// Walking past a still Listener at arm's length: chance it hears your footsteps.
export const FOOTSTEP_CHANCE = 0.3
// Fleeing an encounter: chance it lands a hit as you break away.
export const FLEE_HIT = 0.3
// Hiding after making noise this tick: chance it finds you.
export const NOISY_HIDE_FOUND = 0.6
export const FOUND_DAMAGE = 2

// --- the player ---
export const START = {
  health: 4,
  maxHealth: 5,
  water: 2,
  food: 1,
  sanity: 7,
  torch: 3,
  scrap: 2,
  bandage: 0,
  painkillers: 0,
}
export const RUN_WATER_THRESHOLD = 4 // streets run in a day that cost an extra day of water

// --- Listeners ---
export const POPULATION = { streets: 4, buildings: 4, perNight: 2 }
export const NIGHT_WANDER = 0.4 // chance per tick a still Listener takes a random step at night
export const DOOR_TEST = { drawn: 0.7, wander: 0.35, damage: 0.5 }
export const PATIENCE = 6 // ticks a blocked Listener keeps trying before it loses interest

// --- planning ---
export const PLAN_ROOMS_PER_STOP = 3 // the preview assumes a careful search of this many rooms per stop

// --- sleep ---
export const SLEEP = { full: 6, half: 3, fullSanity: 3, fullHealth: 1, halfSanity: 2 }
// --- the night, resolved in one go (sleep or keep watch) ---
// asleep: a break-in may reach you before you wake; each disturbance costs an hour of sleep.
// on watch: you rest every other hour (half recovery) but patch doors as they are hit (scrap −1, noise).
export const NIGHT_PLAN = { caughtAsleep: 0.5, caughtDamage: 1 }

export const ITEMS = {
  water: { label: 'a water bottle', short: 'water' },
  food: { label: 'a tin of food', short: 'food' },
  bandage: { label: 'a bandage', short: 'bandage' },
  painkillers: { label: 'a strip of painkillers', short: 'painkillers' },
  scrap: { label: 'some scrap', short: 'scrap' },
  torch: { label: 'a battery (torch +2)', short: 'battery' },
}

export const LOCATION_TYPES = {
  pharmacy: {
    name: 'the pharmacy',
    entrance: 'shopfront',
    rooms: ['dispensary', 'back office', 'stockroom', 'staff toilet', 'consulting room', 'loading bay', 'cold room'],
    loot: { bandage: 4, painkillers: 4, water: 2, food: 1, scrap: 1 },
  },
  apartment: {
    name: 'the apartment block',
    entrance: 'hallway',
    rooms: ['kitchen', 'bedroom', 'bathroom', 'living room', "child's room", 'box room', 'laundry'],
    loot: { food: 4, water: 3, painkillers: 1, bandage: 1, scrap: 1 },
  },
  garage: {
    name: 'the garage',
    entrance: 'forecourt',
    rooms: ['workshop', 'office', 'parts store', 'inspection pit', 'wash bay', 'tyre store', 'break room'],
    loot: { scrap: 5, water: 1, food: 1, torch: 2 },
  },
  shop: {
    name: 'the corner shop',
    entrance: 'shop floor',
    rooms: ['storeroom', 'back office', 'cold store', 'yard', 'flat upstairs', 'cellar', 'till area'],
    loot: { food: 4, water: 4, scrap: 1, torch: 1 },
  },
  school: {
    name: 'the school',
    entrance: 'front hall',
    rooms: ['classroom', 'staff room', 'canteen', 'gym', "nurse's office", 'library', "caretaker's room"],
    loot: { food: 2, water: 2, bandage: 2, painkillers: 1, scrap: 2 },
  },
  police: {
    name: 'the police post',
    entrance: 'front desk',
    rooms: ['locker room', 'cells', 'evidence room', 'break room', 'interview room', 'armoury', 'records'],
    loot: { bandage: 2, torch: 2, scrap: 3, food: 1, water: 1 },
  },
  station: {
    name: 'the transit station',
    entrance: 'ticket hall',
    rooms: ['platform', 'staff room', 'control booth', 'lost property', 'toilets', 'service tunnel', 'kiosk'],
    loot: { water: 3, food: 3, scrap: 1, torch: 1 },
  },
}

export const LINES = {
  intro: [
    'You wake on the floor of the control room. Your head is sticky. The clock on the desk says 06:00.',
    'The city outside is silent. Not quiet: silent.',
    'Water for two days. Food for one. Whatever is out there hunts by sound.',
  ],
  falseLines: [
    'A cough, somewhere behind you. Yours?',
    'The relay hums. It is switched off.',
    'Footsteps that stop when yours do.',
    'Someone said your name. Nobody is here.',
    'You counted the water again. The number changed.',
  ],
}
