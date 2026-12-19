import { LIBRARY, MOMENT_OPTIONS } from './soundLibrary.js'

// Sound effects generated with the Web Audio API (no audio files).
// Browsers only allow sound after the user has clicked or pressed a key on the
// page, so the context is created lazily and resumed on the first interaction.

let context = null

function audio() {
  if (!context) {
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) return null
    context = new Context()
  }
  if (context.state === 'suspended') context.resume()
  return context
}

// Unlock audio on the first tap/click/key so later sounds (triggered by live
// updates, not clicks) are allowed to play.
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, audio, { once: true, capture: true })
}

function tone(ctx, { type, frequency, start, duration, volume }) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.value = frequency
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(volume, start + 0.01)
  gain.gain.setValueAtTime(volume, Math.max(start + 0.01, start + duration - 0.05))
  gain.gain.linearRampToValueAtTime(0, start + duration)
  osc.connect(gain).connect(ctx.destination)
  osc.start(start)
  osc.stop(start + duration)
}

// Old-school phone ring (two-tone, ring-ring ... ring-ring) for phone a friend.
export function playRing(times = 2) {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  for (let r = 0; r < times; r++) {
    for (const burst of [0, 0.55]) {
      const at = start + r * 1.8 + burst
      for (const frequency of [440, 480]) {
        tone(ctx, { type: 'sine', frequency, start: at, duration: 0.4, volume: 0.16 })
      }
    }
  }
}

// Loud game-show buzzer for the first team in.
export function playBuzzer() {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  for (const frequency of [110, 116, 220]) {
    tone(ctx, { type: 'sawtooth', frequency, start, duration: 0.7, volume: 0.12 })
  }
}

// Short, softer tone for teams that buzz in after the first.
export function playBlip() {
  const ctx = audio()
  if (!ctx) return
  tone(ctx, { type: 'square', frequency: 330, start: ctx.currentTime, duration: 0.15, volume: 0.06 })
}

// Loud "time's up" alarm: three harsh two-tone bursts.
export function playAlarm() {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  for (let i = 0; i < 3; i++) {
    const at = start + i * 0.35
    tone(ctx, { type: 'square', frequency: 880, start: at, duration: 0.15, volume: 0.25 })
    tone(ctx, { type: 'square', frequency: 660, start: at + 0.15, duration: 0.15, volume: 0.25 })
  }
}

// Bright two-note ding when the wheel stops.
export function playDing() {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  tone(ctx, { type: 'sine', frequency: 880, start, duration: 0.18, volume: 0.2 })
  tone(ctx, { type: 'sine', frequency: 1320, start: start + 0.16, duration: 0.4, volume: 0.2 })
}

// Break-even alarm for bonus games: a rising siren wail, then a victory fanfare.
export function playBreakEven() {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  for (let i = 0; i < 2; i++) {
    const at = start + i * 0.5
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(500, at)
    osc.frequency.exponentialRampToValueAtTime(1400, at + 0.45)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.linearRampToValueAtTime(0.15, at + 0.03)
    gain.gain.linearRampToValueAtTime(0.0001, at + 0.48)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + 0.5)
  }
  const fanfare = start + 1.05
  ;[523, 659, 784].forEach((frequency, i) =>
    tone(ctx, { type: 'square', frequency, start: fanfare + i * 0.12, duration: 0.12, volume: 0.12 }),
  )
  for (const frequency of [523, 659, 784, 1047]) {
    tone(ctx, { type: 'square', frequency, start: fanfare + 0.36, duration: 0.7, volume: 0.07 })
  }
}

// Multiplier reel: slot-machine ticks that slow down over `seconds`.
export function playReel(seconds = 2.6) {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  let t = 0
  let gap = 0.05
  while (t < seconds - 0.1) {
    tone(ctx, { type: 'square', frequency: 900 + (t * 37) % 300, start: start + t, duration: 0.04, volume: 0.07 })
    t += gap
    gap *= 1.09
  }
}

// Reel lands: a jackpot ding-ding-ding (or a sad womp for 1X).
export function playJackpot(boost) {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  if (boost <= 1) {
    tone(ctx, { type: 'sawtooth', frequency: 220, start, duration: 0.35, volume: 0.12 })
    tone(ctx, { type: 'sawtooth', frequency: 165, start: start + 0.35, duration: 0.6, volume: 0.12 })
    return
  }
  for (let i = 0; i < 2 + boost; i++) {
    tone(ctx, { type: 'square', frequency: 1047 + i * 131, start: start + i * 0.1, duration: 0.09, volume: 0.1 })
  }
}

// Main wheel: a woody "clack" as a peg hits the flapper (a short burst of
// filtered noise plus a quick falling knock). Deliberately different from the
// multiplier reel's high slot-machine ticks.
export function playTick() {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  const length = Math.floor(ctx.sampleRate * 0.03)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 1400
  filter.Q.value = 1.5
  const noiseGain = ctx.createGain()
  noiseGain.gain.value = 0.9
  noise.connect(filter).connect(noiseGain).connect(ctx.destination)
  noise.start(start)

  const knock = ctx.createOscillator()
  const knockGain = ctx.createGain()
  knock.type = 'triangle'
  knock.frequency.setValueAtTime(420, start)
  knock.frequency.exponentialRampToValueAtTime(140, start + 0.05)
  knockGain.gain.setValueAtTime(0.35, start)
  knockGain.gain.exponentialRampToValueAtTime(0.001, start + 0.06)
  knock.connect(knockGain).connect(ctx.destination)
  knock.start(start)
  knock.stop(start + 0.07)
}

// Deep cinematic boom (a falling sub-bass thump plus a rumble of low noise).
// `big` makes it longer and louder, for the last word.
export function playBoom(big = false) {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  const length = big ? 1.4 : 0.8

  const thump = ctx.createOscillator()
  const thumpGain = ctx.createGain()
  thump.type = 'sine'
  thump.frequency.setValueAtTime(big ? 130 : 110, start)
  thump.frequency.exponentialRampToValueAtTime(32, start + length)
  thumpGain.gain.setValueAtTime(big ? 0.9 : 0.7, start)
  thumpGain.gain.exponentialRampToValueAtTime(0.001, start + length)
  thump.connect(thumpGain).connect(ctx.destination)
  thump.start(start)
  thump.stop(start + length)

  const samples = Math.floor(ctx.sampleRate * length)
  const buffer = ctx.createBuffer(1, samples, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < samples; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / samples) ** 2
  const rumble = ctx.createBufferSource()
  rumble.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = big ? 500 : 350
  const rumbleGain = ctx.createGain()
  rumbleGain.gain.value = big ? 0.8 : 0.55
  rumble.connect(filter).connect(rumbleGain).connect(ctx.destination)
  rumble.start(start)
}

// A recorded clip from public/sounds (e.g. your own voices). Missing files or
// blocked autoplay are ignored, so the game works without them.
export function playClip(name, volume = 1) {
  try {
    const clip = new Audio(`/sounds/${name}`)
    clip.volume = volume
    clip.play().catch(() => {})
  } catch {
    // No audio support: skip it.
  }
}

// Sleigh bells: a few shakes of bright, jangly metal.
export function playJingle(shakes = 4) {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  for (let s = 0; s < shakes; s++) {
    const at = start + s * 0.16
    for (let b = 0; b < 5; b++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = 2400 + Math.random() * 2600
      const t = at + Math.random() * 0.03
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.linearRampToValueAtTime(0.05, t + 0.005)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.26)
    }
  }
}

// Wrapping paper tearing open: a quick rip of noise and a pop.
export function playUnwrap() {
  const ctx = audio()
  if (!ctx) return
  const start = ctx.currentTime
  const length = Math.floor(ctx.sampleRate * 0.25)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.3 ? 1 : 0.2) * (1 - i / length)
  const rip = ctx.createBufferSource()
  rip.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'highpass'
  filter.frequency.value = 2000
  const gain = ctx.createGain()
  gain.gain.value = 0.35
  rip.connect(filter).connect(gain).connect(ctx.destination)
  rip.start(start)
  tone(ctx, { type: 'sine', frequency: 660, start: start + 0.3, duration: 0.12, volume: 0.15 })
  tone(ctx, { type: 'sine', frequency: 990, start: start + 0.38, duration: 0.2, volume: 0.15 })
}

// ---------- Recorded / chosen sounds for game moments ----------

// Moments that can have their own sound (recorded in Set up questions).
// Anything without one keeps the built-in sound.
export const MOMENTS = [
  ['buzz', 'First buzz-in'],
  ['correct', 'Correct answer'],
  ['wrong', 'Wrong answer'],
  ['timesup', "Time's up"],
  ['wheel', 'Wheel comes up'],
  ['wheel_land', 'Wheel stops'],
  ['bonus', 'Bonus game offered'],
  ['bonus_accept', 'Team chooses to play the bonus game'],
  ['break_even', 'Bonus game break even'],
  ['bonus_room', 'Bonus room opens'],
  ['bonus_room_win', 'Bonus room three of a kind'],
  ['winner', 'Crown the winner'],
  ['hotseat', 'Hot seat'],
  ['phone_friend', 'Hot seat: phone a friend'],
  ['santa', "Santa's 2X squares"],
  ['final', 'Final Jeopardy starts'],
  ['final_think', 'Final Jeopardy think music'],
  ['board_music', 'Board music (loops quietly on the board)'],
]

// The board's sounds: { moments: { key: recorded url }, stock: { key: library id } }.
let boardSounds = {}

// Loaded clips, so they start instantly and can be replayed.
const clips = new Map()
function clipFor(url) {
  let clip = clips.get(url)
  if (!clip) {
    clip = new Audio(url)
    clip.preload = 'auto'
    clips.set(url, clip)
  }
  return clip
}

// The sound a moment will use: a recording, a library effect, or null (built-in).
export function momentUrl(key, sounds = boardSounds) {
  const recorded = sounds.moments?.[key]
  if (recorded) return recorded
  const id = sounds.stock?.[key] ?? MOMENT_OPTIONS[key]?.[0]
  // A soundboard clip picked for this moment is stored as its URL.
  if (id?.startsWith('http')) return id
  return id && id !== 'builtin' ? (LIBRARY[id]?.url ?? null) : null
}

// The TV loads the board's sounds once and registers them here (and preloads them).
export function setMomentSounds(sounds) {
  boardSounds = sounds ?? {}
  for (const [key] of MOMENTS) {
    if (key === 'board_music') continue // streamed by setBoardMusic
    const url = momentUrl(key)
    if (url) clipFor(url)
  }
}

// Plays a clip from a full URL. If it can't play (missing, offline, blocked),
// `fallback` runs instead.
export function playUrl(url, fallback, volume = 1) {
  try {
    const clip = clipFor(url)
    clip.volume = volume
    clip.currentTime = 0
    clip.play().catch(() => fallback?.())
  } catch {
    fallback?.()
  }
}

// Editor preview: play a clip, or stop it if it's already playing (for songs).
export function toggleUrl(url) {
  const clip = clipFor(url)
  if (!clip.paused) clip.pause()
  else playUrl(url)
}

// A moment happened: play its recording or library effect, otherwise `fallback`
// (the built-in sound).
export function playMoment(key, fallback) {
  const url = momentUrl(key)
  if (url) playUrl(url, fallback)
  else fallback?.()
}

// ---------- Board music ----------

// Background music that loops quietly while the board is showing, and fades
// out for questions, the wheel, bonus games, etc. Set in Sounds ("Board music").
const MUSIC_VOLUME = 0.4
const FADE_MS = 1200
let music = null // { url, audio }
let musicOn = false
let fadeTimer = null

function fadeTo(audio, target, done) {
  clearInterval(fadeTimer)
  const steps = 20
  const start = audio.volume
  let step = 0
  fadeTimer = setInterval(() => {
    step += 1
    audio.volume = Math.max(0, Math.min(1, start + ((target - start) * step) / steps))
    if (step >= steps) {
      clearInterval(fadeTimer)
      done?.()
    }
  }, FADE_MS / steps)
}

// Turn the board music on or off (fades). Does nothing if no music is set.
export function setBoardMusic(on) {
  musicOn = on
  const url = momentUrl('board_music')
  if (music && music.url !== url) {
    music.audio.pause()
    music = null
  }
  if (!url) return
  if (!music) {
    const audio = new Audio(url)
    audio.loop = true
    audio.preload = 'auto'
    audio.volume = 0
    music = { url, audio }
  }
  const { audio } = music
  if (on) {
    // Autoplay can be blocked until the page is clicked; try again then.
    audio.play().catch(() => {
      window.addEventListener('pointerdown', () => musicOn && setBoardMusic(true), { once: true })
      window.addEventListener('keydown', () => musicOn && setBoardMusic(true), { once: true })
    })
    fadeTo(audio, MUSIC_VOLUME)
  } else {
    fadeTo(audio, 0, () => !musicOn && audio.pause())
  }
}
