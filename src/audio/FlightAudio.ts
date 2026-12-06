import type { GameEventBus, GameEventName } from '../shared/GameEvents.ts'

interface Voice {
  wave: OscillatorType
  from: number
  to: number
  duration: number
  volume: number
  delay?: number
}

type Cue = { interval: number; voices: Voice[] }

const cues = {
  'player-fired': { interval: .076, voices: [
    { wave: 'triangle', from: 1060, to: 180, duration: .10, volume: .18 },
    { wave: 'sine', from: 185, to: 78, duration: .055, volume: .1 },
  ] },
  'ring-collected': { interval: .085, voices: [
    { wave: 'sine', from: 740, to: 740, duration: .15, volume: .22 },
    { wave: 'triangle', from: 1109, to: 1109, duration: .23, volume: .13, delay: .055 },
  ] },
  'enemy-destroyed': { interval: .12, voices: [
    { wave: 'sawtooth', from: 150, to: 38, duration: .23, volume: .19 },
    { wave: 'triangle', from: 360, to: 83, duration: .12, volume: .14 },
  ] },
  'player-damaged': { interval: .16, voices: [
    { wave: 'square', from: 98, to: 61, duration: .13, volume: .11 },
    { wave: 'triangle', from: 196, to: 82, duration: .15, volume: .14, delay: .024 },
  ] },
  'power-up-collected': { interval: .13, voices: [
    { wave: 'triangle', from: 494, to: 622, duration: .13, volume: .18 },
    { wave: 'triangle', from: 740, to: 988, duration: .19, volume: .16, delay: .085 },
  ] },
  'power-up-activated': { interval: .19, voices: [
    { wave: 'triangle', from: 294, to: 880, duration: .24, volume: .19 },
    { wave: 'sine', from: 587, to: 1175, duration: .22, volume: .14, delay: .065 },
  ] },
  'route-selected': { interval: .20, voices: [
    { wave: 'sine', from: 330, to: 330, duration: .18, volume: .16 },
    { wave: 'triangle', from: 440, to: 440, duration: .20, volume: .14, delay: .08 },
    { wave: 'sine', from: 659, to: 659, duration: .29, volume: .18, delay: .16 },
  ] },
  'game-over': { interval: .30, voices: [
    { wave: 'triangle', from: 330, to: 294, duration: .21, volume: .19 },
    { wave: 'triangle', from: 220, to: 196, duration: .25, volume: .16, delay: .13 },
    { wave: 'sine', from: 147, to: 110, duration: .44, volume: .25, delay: .27 },
  ] },
} satisfies Partial<Record<GameEventName, Cue>>

type SoundEvent = keyof typeof cues
let audio: AudioContext | undefined
let master: GainNode | undefined
const lastPlayed = new Map<SoundEvent, number>()

function unlock(): void {
  if (typeof AudioContext === 'undefined') return
  try {
    if (!audio) {
      audio = new AudioContext()
      const limiter = audio.createDynamicsCompressor()
      limiter.threshold.value = -14
      limiter.ratio.value = 8
      master = audio.createGain()
      master.gain.value = .29
      master.connect(limiter)
      limiter.connect(audio.destination)
    }
    if (audio.state !== 'running') void audio.resume().catch(() => {})
  } catch {
    // Audio availability must never affect gameplay.
  }
}

function play(event: SoundEvent): void {
  if (audio?.state !== 'running' || !master) return
  const now = audio.currentTime
  const cue: Cue = cues[event]
  if (now - (lastPlayed.get(event) ?? -Infinity) < cue.interval) return
  lastPlayed.set(event, now)
  for (const voice of cue.voices) {
    const start = now + (voice.delay ?? 0)
    const end = start + voice.duration
    const oscillator = audio.createOscillator()
    const envelope = audio.createGain()
    oscillator.type = voice.wave
    oscillator.frequency.setValueAtTime(voice.from, start)
    oscillator.frequency.exponentialRampToValueAtTime(voice.to, end)
    envelope.gain.setValueAtTime(.0001, start)
    envelope.gain.exponentialRampToValueAtTime(voice.volume, start + .008)
    envelope.gain.exponentialRampToValueAtTime(.0001, end)
    oscillator.connect(envelope)
    envelope.connect(master)
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect() }
    oscillator.start(start)
    oscillator.stop(end)
  }
}

export function installFlightAudio(events: GameEventBus): void {
  if (typeof window === 'undefined') return
  for (const event of Object.keys(cues) as SoundEvent[]) events.on(event, () => play(event))
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('pointerup', unlock, true)
  window.addEventListener('keydown', unlock, true)
  import.meta.hot?.dispose(() => {
    window.removeEventListener('pointerdown', unlock, true)
    window.removeEventListener('pointerup', unlock, true)
    window.removeEventListener('keydown', unlock, true)
    if (audio) void audio.close().catch(() => {})
  })
}
