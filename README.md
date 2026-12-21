# Dead Air: vertical slice (milestone 3)

A turn-based survival horror game on a map. See `DESIGN.md` for the design; this is the slice that tests
whether choosing between quick-and-loud and slow-and-quiet is fun.

```
npm install
npm run dev      # play at the printed localhost URL; add ?debug to see Listeners on the map
npm test         # node --test: core rules
node scripts/simulate.mjs 200 careful   # bot playthroughs for balancing (careful | loud)
```

## What's in
- A district generated from a seed: 20 crossings, 7 places (the relay + 6 to scavenge), a river with one bridge.
- Route planning: click places in order (or Tab + Enter), `H` adds home, `R` walk/run, `Enter`/`G` sets out.
  Preview shows time, dusk warning, water and noise. Travel is step by step; Listeners ahead interrupt
  (push on / hide / reroute). "Change the route" is free while on the street.
- One scavenge template (grid of rooms, random doors, maybe a locked one), the 7-room relay.
  Room actions: search carefully/quickly, listen, pry/force, wait.
- 15-minute ticks, noise per DESIGN.md §4, Still Listeners with still / turning / drawn / hunting.
- Water, food, sanity (10 notches), health; one night in the shelter (barricades, sleep, light).
- Autosave to `localStorage` after every action; a field report on death with the seed.

## Code
- `src/game/` is pure game logic: `act(state, action, rng)` in `act.js` returns a new state.
  `step(state, action)` carries the seeded RNG inside the state. Tuning numbers are in `content.js`.
- `src/components/` is the Vue UI (log | map or floor plan | supplies).
