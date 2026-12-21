// All sound is synthesised with the Web Audio API: no audio files, nothing to license.
// Off until the player turns it on (DESIGN.md §13). The game rules never call this.

let ctx = null
let master, ambBus, sfxBus, verb
let amb = null
let toneTimer = null
let heartTimer = null
let scene = {}

function noiseBuffer(seconds = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return b
}

function impulse(seconds = 2.8) {
  const len = ctx.sampleRate * seconds
  const b = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
  }
  return b
}

function init() {
  if (ctx) return
  ctx = new (window.AudioContext || window.webkitAudioContext)()
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)
  ambBus = ctx.createGain()
  ambBus.gain.value = 1
  ambBus.connect(master)
  sfxBus = ctx.createGain()
  sfxBus.gain.value = 0.9
  sfxBus.connect(master)
  // a cold, empty room for everything
  verb = ctx.createConvolver()
  verb.buffer = impulse()
  const wet = ctx.createGain()
  wet.gain.value = 0.35
  verb.connect(wet)
  wet.connect(master)
  startAmbience()
}

const now = () => ctx.currentTime
const ramp = (param, v, t = 1.5) => param.setTargetAtTime(v, now(), t / 3)

// ---------- ambience: wind, a low drone, and now and then the tone ----------

function startAmbience() {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(4)
  src.loop = true
  const windF = ctx.createBiquadFilter()
  windF.type = 'bandpass'
  windF.frequency.value = 420
  windF.Q.value = 0.6
  const windG = ctx.createGain()
  windG.gain.value = 0.05
  // the wind breathes
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 0.07
  const lfoAmt = ctx.createGain()
  lfoAmt.gain.value = 160
  lfo.connect(lfoAmt)
  lfoAmt.connect(windF.frequency)
  const lfo2 = ctx.createOscillator()
  lfo2.frequency.value = 0.043
  const lfo2Amt = ctx.createGain()
  lfo2Amt.gain.value = 0.025
  lfo2.connect(lfo2Amt)
  lfo2Amt.connect(windG.gain)
  src.connect(windF)
  windF.connect(windG)
  windG.connect(ambBus)

  // a drone in A, two strings slightly out of tune with each other, and a minor third
  const droneF = ctx.createBiquadFilter()
  droneF.type = 'lowpass'
  droneF.frequency.value = 320
  const droneG = ctx.createGain()
  droneG.gain.value = 0.05
  const oscs = [
    [55, 'sine', 1],
    [55.35, 'triangle', 0.7],
    [65.4, 'sine', 0.35],
    [110.2, 'sine', 0.12],
  ].map(([f, type, g]) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = f
    const og = ctx.createGain()
    og.gain.value = g
    o.connect(og)
    og.connect(droneF)
    o.start()
    return o
  })
  // unease: a slow wobble in pitch, deeper when sanity is low
  const wob = ctx.createOscillator()
  wob.frequency.value = 0.11
  const wobAmt = ctx.createGain()
  wobAmt.gain.value = 0
  wob.connect(wobAmt)
  oscs.forEach((o) => wobAmt.connect(o.detune))
  droneF.connect(droneG)
  droneG.connect(ambBus)

  for (const n of [src, lfo, lfo2, wob]) n.start()
  amb = { windF, windG, droneF, droneG, wobAmt, lfo2Amt }
  scheduleTone()
}

function scheduleTone() {
  clearTimeout(toneTimer)
  toneTimer = setTimeout(() => {
    if (scene.on) distantTone(scene.period === 'night' ? 0.022 : 0.012)
    scheduleTone()
  }, 50000 + Math.random() * 80000)
}

// The broadcast: two high sines beating against each other, swelling in and out over 11 seconds.
function distantTone(level = 0.015) {
  const g = ctx.createGain()
  g.gain.value = 0
  const t = now()
  g.gain.setTargetAtTime(level, t, 1.4)
  g.gain.setTargetAtTime(0, t + 7, 1.3)
  for (const f of [1046.5, 1049.8]) {
    const o = ctx.createOscillator()
    o.frequency.value = f
    o.connect(g)
    o.start(t)
    o.stop(t + 12)
  }
  g.connect(verb)
  g.connect(ambBus)
}

export function setScene(next) {
  scene = { ...scene, ...next }
  if (!ctx || !amb) return
  const { period = 'day', inside = false, shelter = false, sanity = 7, encounter = false, dead = false } = scene
  const night = period === 'night'
  const dusk = period === 'dusk'
  const muffle = shelter ? 0.25 : inside ? 0.45 : 1
  ramp(amb.windG.gain, (night ? 0.07 : dusk ? 0.06 : 0.045) * muffle, 3)
  ramp(amb.windF.frequency, inside ? 260 : night ? 320 : 460, 3)
  ramp(amb.droneG.gain, dead ? 0.02 : encounter ? 0.025 : night ? 0.085 : dusk ? 0.07 : 0.05, 2)
  ramp(amb.droneF.frequency, night ? 220 : 340, 3)
  ramp(amb.wobAmt.gain, sanity <= 3 ? 35 : sanity <= 5 ? 12 : 3, 4)
  if (encounter && !heartTimer) startHeart()
  if (!encounter && heartTimer) stopHeart()
}

function startHeart() {
  const beat = () => {
    thump(48, 0.18, 0.5)
    setTimeout(() => thump(44, 0.16, 0.35), 230)
  }
  beat()
  heartTimer = setInterval(beat, 820)
}
function stopHeart() {
  clearInterval(heartTimer)
  heartTimer = null
}

// ---------- building blocks ----------

function out(node, { wet = 0.5, pan = 0 } = {}) {
  const p = ctx.createStereoPanner()
  p.pan.value = pan
  node.connect(p)
  p.connect(sfxBus)
  if (wet) {
    const w = ctx.createGain()
    w.gain.value = wet
    p.connect(w)
    w.connect(verb)
  }
}

function burst({ at = 0, dur = 0.1, freq = 1000, q = 1, type = 'bandpass', gain = 0.1, attack = 0.004, wet, pan } = {}) {
  const t = now() + at
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(Math.max(0.2, dur + 0.1))
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f)
  f.connect(g)
  out(g, { wet, pan })
  src.start(t)
  src.stop(t + dur + 0.1)
}

function thump(freq = 60, dur = 0.3, gain = 0.4, at = 0) {
  const t = now() + at
  const o = ctx.createOscillator()
  o.frequency.setValueAtTime(freq * 1.8, t)
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.05)
  const g = ctx.createGain()
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g)
  out(g, { wet: 0.3 })
  o.start(t)
  o.stop(t + dur + 0.05)
}

function creak({ at = 0, dur = 1.1, from = 190, to = 120, gain = 0.05 } = {}) {
  const t = now() + at
  const o = ctx.createOscillator()
  o.type = 'sawtooth'
  o.frequency.setValueAtTime(from, t)
  o.frequency.linearRampToValueAtTime(to, t + dur)
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = 700
  f.Q.value = 9
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain, t + 0.1)
  g.gain.linearRampToValueAtTime(0, t + dur)
  o.connect(f)
  f.connect(g)
  out(g, { wet: 0.6 })
  o.start(t)
  o.stop(t + dur + 0.05)
}

function ping(freq, at = 0, gain = 0.04, dur = 0.5) {
  const t = now() + at
  const o = ctx.createOscillator()
  o.frequency.value = freq
  const g = ctx.createGain()
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g)
  out(g, { wet: 0.7 })
  o.start(t)
  o.stop(t + dur + 0.05)
}

function steps(n, gap, { gain = 0.12, freq = 900, at = 0, far = false } = {}) {
  for (let i = 0; i < n; i++) {
    const j = Math.random() * gap * 0.2
    burst({ at: at + i * gap + j, dur: far ? 0.12 : 0.07, freq: far ? 350 : freq, q: 1.2, gain: gain * (0.8 + Math.random() * 0.4), wet: far ? 0.9 : 0.3, type: far ? 'lowpass' : 'bandpass' })
  }
}

function breath(at = 0, gain = 0.035) {
  burst({ at, dur: 1.3, freq: 650, q: 0.8, gain, attack: 0.6, wet: 0.4 })
}

function duck(seconds = 2) {
  const t = now()
  ambBus.gain.cancelScheduledValues(t)
  ambBus.gain.setTargetAtTime(0.15, t, 0.2)
  ambBus.gain.setTargetAtTime(1, t + seconds, 0.8)
}

// ---------- cues ----------

const CUES = {
  // things you do
  step: () => steps(2, 0.38, { gain: 0.08 }),
  walk: () => steps(4, 0.42, { gain: 0.09 }),
  run: () => steps(8, 0.17, { gain: 0.2, freq: 1200 }),
  door: () => {
    creak({ gain: 0.035 })
    thump(70, 0.25, 0.15, 1.0)
  },
  rustle: () => {
    for (let i = 0; i < 7; i++) burst({ at: i * 0.22 + Math.random() * 0.1, dur: 0.15, freq: 2600, q: 0.7, gain: 0.025 })
  },
  drawers: () => {
    for (let i = 0; i < 3; i++) {
      thump(90, 0.2, 0.35, i * 0.35)
      burst({ at: i * 0.35, dur: 0.25, freq: 1500, q: 0.6, gain: 0.16 })
    }
  },
  pry: () => {
    creak({ dur: 1.6, from: 420, to: 380, gain: 0.03 })
    ping(2200, 1.7, 0.03, 0.15)
  },
  force: () => {
    thump(45, 0.6, 0.8)
    burst({ dur: 1.4, freq: 1400, q: 0.4, gain: 0.4, wet: 1 })
    burst({ at: 0.15, dur: 0.6, freq: 300, type: 'lowpass', gain: 0.3, wet: 1 })
  },
  hammer: () => {
    for (let i = 0; i < 4; i++) {
      thump(110, 0.15, 0.4, i * 0.45)
      ping(820, i * 0.45, 0.04, 0.12)
    }
  },
  listen: () => duck(2.5),
  torch: () => {
    ping(1500, 0, 0.03, 0.05)
    burst({ at: 0.05, dur: 0.8, freq: 4000, q: 0.5, gain: 0.015 })
  },
  // things the world does
  find: () => {
    ping(1760, 0, 0.03, 0.4)
    ping(2349, 0.12, 0.02, 0.5)
  },
  shift: () => burst({ dur: 0.9, freq: 260, type: 'lowpass', gain: 0.08, attack: 0.3, wet: 1, pan: Math.random() - 0.5 }),
  steps: () => steps(3, 0.8, { gain: 0.1, far: true }),
  hunt: () => {
    steps(6, 0.22, { gain: 0.14, far: true })
    breath(0.2, 0.05)
  },
  scratch: () => {
    for (let i = 0; i < 6; i++) burst({ at: i * 0.18, dur: 0.14, freq: 3200, q: 3, gain: 0.05, wet: 0.6 })
  },
  creak: () => {
    creak({ dur: 1.6, from: 120, to: 90, gain: 0.06 })
    thump(55, 0.5, 0.3, 0.3)
  },
  break: () => {
    thump(40, 0.8, 0.8)
    burst({ dur: 1.6, freq: 900, q: 0.4, gain: 0.35, wet: 1 })
  },
  breath: () => {
    breath(0)
    breath(2.2)
  },
  exhale: () => breath(0, 0.03),
  encounter: () => burst({ dur: 2.5, freq: 80, type: 'lowpass', gain: 0.25, attack: 1.2, wet: 1 }),
  river: () => burst({ dur: 4, freq: 700, type: 'lowpass', gain: 0.06, attack: 1.5, wet: 0.8 }),
  tone: () => distantTone(0.03),
}

export function cue(name, delay = 0) {
  if (!ctx || !scene.on || !CUES[name]) return
  if (delay) setTimeout(() => CUES[name](), delay)
  else CUES[name]()
}

// The sound of what the player just did.
export function actionCue(action, before) {
  const pace = before?.route?.pace
  switch (action.type) {
    case 'move':
      return cue('step')
    case 'travelStep':
    case 'pushOn':
      return cue(pace === 'run' ? 'run' : 'walk')
    case 'run':
      return cue('run')
    case 'enter':
    case 'exit':
    case 'startRoute':
      return before?.player.pos.room !== null || action.type === 'enter' ? cue('door') : null
    case 'searchCareful':
      return cue('rustle')
    case 'searchQuick':
      return cue('drawers')
    case 'pry':
      return cue('pry')
    case 'force':
      return cue('force')
    case 'reinforce':
      return cue('hammer')
    case 'listen':
    case 'hide':
    case 'hideWait':
      return cue('listen')
    case 'wait':
      return action.lit ? cue('torch') : null
  }
}

export function soundOn(on) {
  if (on) init()
  scene.on = on
  if (!ctx) return
  if (on && ctx.state === 'suspended') ctx.resume()
  ramp(master.gain, on ? 0.8 : 0, 0.6)
  if (!on) stopHeart()
  else setScene({})
}

// Browsers only start audio after a click or key press.
export function wake() {
  if (ctx && scene.on && ctx.state === 'suspended') ctx.resume()
}
