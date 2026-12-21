# Dead Air — design doc

> A turn-based survival horror game played on a map. You hide, scavenge and build in a silent city where
> something hunts by sound. Text-first, browser-based, original.

Status: **draft v0.3**. Numbers marked *(tune)* are first guesses to test in the paper prototype.

---

## 1. Pillars

Every feature has to serve at least one of these. If it doesn't, it waits.

1. **Silence is survival.** Almost every action trades speed for noise. Noise is the main thing that gets you killed.
2. **The map lies.** What you know goes stale. Cleared places fade, radar blips vanish, the log can't be trusted later on.
3. **Every choice costs time.** Turn-based, but every action spends minutes, and night always comes.
4. **Fair dread.** No cheap jump scares and no unfair deaths. Danger always has a tell (a sound, a blip, a log line) if you're paying attention.
5. **Show, don't explain.** The story arrives in fragments: notes, tapes, radio, your own log. There's no narrator.

---

## 2. Core loop

```
wake in shelter → plan the day → travel the map → search buildings room by room
      ↑                                                         ↓
survive the night ← barricade & craft ← get home before dark ← decide: push on or turn back
```

The tension in one sentence: **the good loot is far away, loud to get to, and the day is short.**

---

## 3. Time

Turn-based. Each action costs time; the clock only moves when you act. One tick = **15 minutes**.

| Period | Hours | What changes |
|---|---|---|
| Day | 06:00 – 18:00 | Listeners mostly still; react only to noise nearby |
| Dusk | 18:00 – 20:00 | Log warnings; Listeners start drifting toward sound |
| Night | 20:00 – 06:00 | Listeners roam and hunt; travel outside is deadly |

### Action costs *(tune)*

| Action | Time | Noise |
|---|---|---|
| Walk one street (map edge) | 15–45 min (per edge) | 0 |
| Run one street | half the walk time | 2 |
| Enter / leave a building | 5 min | 0 |
| Move between rooms | 5 min | 0 |
| **Listen** (reveals `?` marks nearby) | 15 min | 0 |
| **Search** a room carefully | 30 min | 0 |
| **Search** a room quickly | 15 min | 1 |
| **Pry** a locked door quietly | 30 min | 1 |
| **Force** a locked door | 5 min | 3 |
| Craft at the workbench | 30–60 min | 0–2 (by recipe) |
| Build a structure | 1–3 h | 1–3 (by structure) |
| Sleep (in shelter, at night) | 6 h | 0 |

A full day is about **48 ticks**, roughly 15–25 meaningful decisions.

---

## 4. Noise

Noise is a number 0–5 attached to an action.

- **Inside a building**, noise carries `N` rooms (through open doors; a closed door blocks 1, a barricade blocks 2).
- **On the city map**, noise carries `ceil(N / 2)` streets.
- Any Listener inside that range becomes **drawn** and moves toward where the noise was made, not where you are now.
- Noise also adds to a **heat** value for the area that slowly decays. High heat makes that area busier tomorrow.

Things that make noise passively: running the generator (2 per hour at night), a lit torch (1 per move, for light carried through windows), an injured player (1 per move when bleeding).

---

## 5. Listeners

People who heard the whole tone. They stand still until they hear something.

### States
| State | Behaviour | Tell |
|---|---|---|
| **Still** | Doesn't move. | Nothing, unless you **listen** nearby. |
| **Turning** | Heard something faint; faces it. | Log: "something shifted, east of here." |
| **Drawn** | Walks toward the last noise. | Radar blip moving; `?` marks indoors. |
| **Hunting** | Heard you clearly; follows noise and then searches. | Log in short, urgent lines. Scratching at doors. |

- **Day**: move 1 step every 2 ticks, only when drawn.
- **Night**: move 1 step per tick, and still ones start **wandering** randomly.
- **Population**: 8 on day 1 in the district, +2 per night, plus extras drawn by heat *(tune)*.

### Encounters
If a Listener reaches your room:
- **Hide.** If you made no noise this tick, it searches the room for 1–3 ticks and leaves. You lose 1 sanity.
- **Run.** Leave through any exit at noise 2; it follows.
- **Fight** (needs a weapon). Costs 1–2 health, noise 4, and the weapon may break. Possible, never a good idea.

No combat system beyond that. This is a game about avoiding them.

### Variants
Listeners are the game's zombies: once human, everywhere, deadly in numbers. Variants arrive gradually, so
each one teaches something new *(days tune)*.

| Type | From | Behaviour | Counter |
|---|---|---|---|
| **Still** | day 1 | The common one. Frozen until it hears something. | Stay quiet, go around. |
| **Mimic** | day 3 | Repeats sounds it has heard: a door creak, a cough, your footsteps. Some `?` marks are mimics luring you. | **Listen** twice: a mimic repeats exactly. |
| **Choir** | day 4 | A cluster standing together, humming the tone. Noise near it draws the whole group. | Never make noise near one. Flares lure it away. |
| **Runner** | day 5 | Recently turned: faster (2 steps per tick at night) and erratic. | Barricades, not running. |
| **Deaf** | day 7 | Didn't hear the whole tone. Ignores sound; drawn to **light**. | Lights off. Makes the torch a danger. |

Version 1 slice: Still only. The rest arrive in the systems milestone.

### Other people *(proposed, see open question 1)*
Listeners are not people you can reason with. Other **survivors** are, and they are a different kind of threat:
- **Survivors**: met through log events and radio. Can trade, warn, or ask for help. Some can be talked down.
- **Scavengers / raiders**: want your supplies. Can be avoided, paid off, or fought; fighting people is
  possible, unlike Listeners, but always loud, and noise brings Listeners to both of you.

Version 1 keeps people to **event encounters** (a choice in the log, no roaming AI). Full human groups come later.

### Other threats
| Threat | Effect |
|---|---|
| **Environment** | Collapsing floors (fall damage), flooded basements (slow, noisy), fires (block rooms), broken glass (noise 1 when crossed). |
| **Weather** | **Rain** covers noise (−1 to all noise) but shortens sight and fog fades faster. **Storms** knock the radar out and make the night longer. |
| **Body** | Wounds can get **infected** if not bandaged within a day (−1 health per day until treated). Exhaustion after a night without sleep: every action costs +50% time. |
| **Mind** | Low sanity makes the map and log unreliable (section 6). |

---

## 6. The player

| Stat | Range | Drops when | Recovers by |
|---|---|---|---|
| **Health** | 0–5 | Fighting, traps, falls, starvation | Bandages, sleep (slowly) |
| **Water** | days left | 1 per day, 2 if you ran a lot | Bottles, rain collector + filter |
| **Food** | days left | 1 per day | Cans, rations |
| **Sanity** | 0–10, shown as a bar of 10 notches | Nights outside, encounters, seeing bodies, no sleep | Sleep in shelter, light, painkillers, personal items |
| **Light** | battery % / torch uses | Using torch, lamp, radar | Batteries, fuel, generator |

- No water for 2 days → death. No food → 1 health lost per day after day 2.
- All stats are shown in the supplies panel as bars or icons with numbers. At low sanity, the sanity bar itself starts to flicker.
- **Low sanity (≤ 3)**: the interface becomes unreliable. False radar blips, a wrong location name, a supply count that flickers, a log line you didn't cause.
- **Sanity 0**: you walk out into the dark to listen. The run ends.

### Starting state *(tune)*
Day 1, 06:00. Health 4/5 (head wound), water 2, food 1, torch (3 uses), scrap 2, sanity 7.

---

## 7. The map

- **Every new run generates a new city from a seed.** The seed is shown on the death screen so a run can be shared or replayed.
- Story locations (the relay, the river, the bridge, the far transmitter) are always placed; everything around them changes.
- One **district** for version 1, about **30 locations** connected by streets (a node graph, not a grid). Easier to read, and makes route choices matter.
- A **river** splits the district, with one bridge (and one hidden crossing).
- Each location has a **type** (pharmacy, apartment, school, garage, police post, transit station…), which decides its floor plan template, loot table and risk.
- **Fog**: unvisited places are blank. Visited places are drawn in pencil and fade over 3 days back toward fog. "Cleared" never stays cleared.
- **Look**: a hand-drafted survey map: locations as labelled points, streets as pencil lines, the river as an ink wash, amber or ink on dark paper. It fits one screen, with pan and zoom (pinch on mobile).
- **Radar** (after the mast): every hour, a sweep shows blips within its range. Blips are positions, not identities. 10% of blips are false *(tune)*, rising at low sanity.

### Planning a route
Travel is planned as a whole route, then committed. That makes each day a bet.

1. **Plot.** Click or tap stops in order (pharmacy → school → relay). Each stop gets a number and a dotted pencil line. Routes **snap to streets**, so some routes pass dangerous blocks no matter what. Right-click (or tap the stop again) removes a stop.
2. **Preview.** Before confirming, a panel shows the estimate:
   ```
   route: 3 stops · 4.2 km
   time:   06:30 → 16:50   (dusk 18:00 ✓)
   water:  −1
   noise:  low · passes near 2 unknown sounds (?)
   ```
   If the return lands after dusk, the arrival time is flagged in words and colour ("back after dark").
   The time estimate assumes a **careful search** of a set number of rooms per stop *(tune)*.
3. **Confirm.** The route plays out step by step on the map. You are on the map for every step, not off-screen.
4. **Interruptions.** Route events can stop you mid-way ("a blip, two streets ahead", "the bridge is blocked"): **reroute**, **hide**, or **push on**. Rerouting recalculates the preview from where you stand.
5. **At each stop** the map zooms into the floor plan. Searching more rooms than planned eats into the time the preview assumed; the clock in the supplies panel shows how far behind plan you are.

### Screen
```
┌──────────┬──────────────────────────┬──────────┐
│   log    │  city map  ⇄  floor plan │ supplies │
│          │                          │          │
│          │  [actions for here]      │ noise ▮▮▯ │
└──────────┴──────────────────────────┴──────────┘
```
Mobile: the map/plan is the main view; log and supplies become tabs.

---

## 8. Buildings and floor plans

Entering a building zooms the centre panel from the city map into the building's floor plan. Rooms are drawn as you enter them.

```
 ┌─────────┬───────────┬─────────┐
 │ storage │  office   │ ░░░░░░░ │   ░ unexplored
 │  [x]    │    •      │ ░░?░░░░ │   • you   ? heard something
 ├───  ────┴────┬──────┤ ░░░░░░░ │   [x] searched
 │   counter    │ back ═══ alley │   ═ barricaded door
 └──────  ──────┴──────┴─────────┘
```

- **Scavenge buildings**: generated from templates, 3–8 rooms, different each visit.
- **Room actions**: search (careful/quick), listen, pry/force, hide, barricade (if you carry materials).
- The way out is always visible.

### The shelter (the relay station)
Fixed plan of 7 rooms, learned over time:

| Room | Use |
|---|---|
| Control room | Shielded, quiet. Safe room of last resort. Sleep here. |
| Office | Shift logs (story), map table |
| Garage | Workbench, storage |
| Basement | Generator (loud, heard through the garage) |
| Roof | Rain collector, radio mast |
| Lobby | Front door, main barricade point |
| Stairwell | Connects everything; back door to the alley |

**Where you build matters**: the generator is loud, light leaks through unboarded windows.

---

## 9. Nights

At 20:00 the game switches to night turns (1 tick = 1 hour).

**In the shelter**
- Each hour, Listeners near the shelter may test a door or window. Barricades have hit points; noise from inside makes tests more likely.
- Choices each hour: stay dark (−1 sanity), use a light (noise 1), run the generator (radar on, noise 2), reinforce a barricade, retreat to the control room.
- If a barricade breaks, a Listener enters the outer room: hide, retreat, or fight.
- Sleep 6 hours to recover sanity and a little health. Interrupted sleep recovers half.

**Caught outside**
- Hole up in the current building: barricade one room with what you carry, keep quiet, wait.
- Every hour outside at night: −1 sanity, and a chance a wanderer passes through.

---

## 10. Crafting

About 10 recipes in version 1, all at the **workbench**. Every item is a trade-off, not a straight upgrade.

| Recipe | Cost *(tune)* | Effect |
|---|---|---|
| Torch | cloth 1, fuel 1 | Bright light, 3 uses; noise +1 per move |
| Shielded lamp | scrap 2, battery 1 | Dim light, silent |
| Flare | parts 1, fuel 1 | Throw to a location: noise 5 there, draws Listeners away |
| Wrapped boots | cloth 2 | Running costs noise 1 instead of 2 |
| Oiled hinges | oil 1 | Shelter doors open silently |
| Plank barricade | wood 2, nails 1 | Door barricade, 3 HP |
| Window boards | wood 1, nails 1 | Stops light leaking, 2 HP |
| Water filter | cloth 1, scrap 1 | Makes collected rainwater drinkable |
| Bandage | cloth 1 | +1 health |
| Mast part | parts 2, scrap 2 | Story progress (3 needed) |

### Structures (built in shelter rooms)
Rain collector (roof) → workbench upgrade (garage) → generator (basement) → radio mast (roof, needs 3 mast parts).

---

## 11. Story

Told only through fragments. Full outline in the story notes; the spine:

- **The event**: at 3:12 a.m. every speaker in the city played an 11-second tone. Everyone who heard it all became Listeners.
- **You**: the night-shift engineer at a radio relay, inside the shielded control room when it played. You woke with a head wound and missing memory.
- **Act 1 (days 1–3), The Quiet.** Learn to survive. Find the shift log: the patch that routed the "emergency test" to every tower is signed with your name.
- **Act 2 (days 4–8), The Mast.** Build the mast; a counting signal comes from across the river. Log entries you don't remember writing start warning you where not to go. They're always right.
- **Act 3 (days 9–12), Across the River.** Listeners start facing your relay. The signal is another relay playing a recording of you, made that night, leaving yourself instructions.
- **Ending choice at the transmitter**: **Silence it**, **Answer it**, or **Finish it** (see story notes).

### Endings
| Ending | How you get it | What happens |
|---|---|---|
| **Silence it** | Destroy the far transmitter | The counting stops. Listeners stop facing your relay, but the radar dies with it. The game continues as a final stretch alone in the dark: survive 3 more nights to see the last log entry. |
| **Answer it** *(true ending)* | Broadcast your own voice from the far transmitter | Every Listener hears you at once and turns toward you. If you survive the trek back and the final night, voices answer on the radio: other survivors. |
| **Finish it** | Play the full tone again, unshielded | The city goes completely still. So do you. A short, quiet final screen. |
| **Listening** *(death)* | Sanity reaches 0 | You walk out into the dark to listen. The log keeps writing for a few lines without you. |
| **Stayed home** *(hidden)* | Survive 20 days without ever crossing the river | You never find out. The signal stops on its own one night. |

### The true ending: Answer it (built first)
The same act that broke the city, done again on purpose. No rescue, no cure; the world stays broken and you change.

1. **The broadcast.** At the far transmitter you choose to speak. Noise 5 there; every Listener in the district becomes **drawn** to it at once.
2. **The final night.** The hardest night in the game: get back across the river to the relay while the city converges. Uses the normal night systems at their limit (all Listeners drawn, wanderers doubled, no dusk grace period). Everything built and crafted during the run is tested here.
3. **Dawn.** If you survive, the radio is quiet. Then one voice answers, faint and far away. Then two more.
4. **Epilogue (text only).** Short radio exchanges and a last log entry: you stay at the relay and transmit each morning, quietly, telling others which streets are safe. You become the voice you recorded that night, this time telling the truth.

If you die during the final night, it ends as a normal death, with a field report noting how close you got.

After any ending, **Endless mode** unlocks: a new city each run, story fragments scattered, score = days survived.

---

## 12. Losing and runs

- A run ends at health 0, sanity 0, or 2 days without water.
- **Death screen**: a torn field report: days survived, streets walked, rooms searched, structures built, cause of death ("caught outside after dark, day 4, the transit station"), best run.
- Target: a new player's first run ends around **day 3–4 (15–20 minutes)**. The story campaign takes about **60–90 minutes** for a careful player.
- Save automatically at every action (local, in the browser). One active run.
- Starting a new run always generates a new city seed.

---

## 13. Accessibility and tone

- Turn-based: nothing depends on reaction speed.
- Fully playable by keyboard; the log is announced to screen readers.
- Information never relies on colour alone (shapes and labels too).
- Reduced motion: no sweep animation or shake; the same information appears instantly.
- Sound is off until the player turns it on.
- No gore, no flashing. A short content note before starting.

---

## 14. Tech

- **Vue 3 + Vite**, its own repo and deploy.
- **SVG** for the city map and floor plans.
- **Game state as pure functions**: `nextState = act(state, action, rng)`. Easy to test, easy to save, easy to replay a bug.
- **Seeded random numbers**, so a run can be reproduced from its seed (and daily seeds work later).
- **Save**: the state is serialized to `localStorage` after every action.
- **Content as data**: locations, room templates, loot tables, recipes and log lines live in JSON-like files, not in code.

---

## 15. Version 1 scope

**In**
- One district (~30 locations), the shelter, ~8 building templates
- Time, noise, Listeners (4 states), health/water/food/sanity/light
- ~10 recipes, 4 structures, radar
- Nights in and out of the shelter
- Story campaign (3 acts) with the **true ending (Answer it)**, and Endless mode
- Death screen, autosave, keyboard and mobile, sound (optional)

**Out (later, maybe)**
- The other endings (Silence it, Finish it, Stayed home), built after the true ending
- More districts, other survivors/NPCs, weapons beyond one crude tool, a skill tree, online leaderboards, daily seeds

---

## 16. Milestones

| # | Stage | Done when |
|---|---|---|
| 1 | **Design doc** | This document's numbers are agreed for a first test |
| 2 | **Paper prototype** | One in-game day played on paper; the noise vs. time choice feels tense |
| 3 | **Vertical slice** | 6 locations with route planning and the cost preview, the shelter, 1 scavenge template, Still Listeners, water/food/sanity, 1 night, autosave, death screen. Ugly but playable start to death. The question it answers: is choosing between quick-and-loud and slow-and-quiet fun? |
| 4 | **Systems** | All of sections 3–10 working; first balancing pass |
| 5 | **Content and story** | 30 locations, notes, radio, 3 acts, log lines, then the **true ending** (broadcast, final night, epilogue) |
| 6 | **Look and feel** | Map style, radar, transitions, sound, mobile, accessibility |
| 7 | **Ship** | 5+ outside playtesters, deployed, added to the portfolio as Build 05 |

**Focus now: milestone 2–3.** Everything else hangs off whether the core loop is fun.

---

## 17. Decisions and open questions

**Decided**
- Sanity is visible as a bar of 10 notches (plus its effects at low values).
- Every new run generates a new city from a seed.
- **Answer it** is the true ending and the first ending built. The others follow later.
- Travel is planned as a multi-stop route with a cost preview, then confirmed; routes snap to streets.
- Listeners are the zombies, with variants (Still, Mimic, Choir, Runner, Deaf) arriving over the days.
- The paper prototype is skipped; the vertical slice is the prototype.

**Open**
1. Other people: are survivors/raiders in version 1 (as log events), or later? Fighting Listeners stays possible but costly.
2. If the shelter is overrun: always death, or escape with what you carry and the shelter is ruined until reclaimed? (Leaning: escape.)
