import { Vector2 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { Game } from './Game.ts'
import type { FireInputSource, PlayerInputSource } from './GameAdapters.ts'
import { GameLoop } from './GameLoop.ts'
import { Renderer } from './Renderer.ts'

const IDLE_DELAY_MS = 18_000
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const

class PreviewPilot implements PlayerInputSource, FireInputSource {
  readonly movement = new Vector2()
  private nextManeuver = 0.65
  private nextBurst = 0.9
  private firingUntil = 0
  private activationAt = 0
  private activate = false
  private elapsed = 0

  update(elapsed: number, hasItem: boolean): void {
    this.elapsed = elapsed
    if (elapsed >= this.nextManeuver) {
      this.nextManeuver = elapsed + 0.45 + Math.random() * 0.8
      // Mix holds with imprecise corrections so the demonstration misses some rings.
      this.movement.set(
        Math.random() < 0.32 ? 0 : (Math.random() - 0.5) * 1.65,
        Math.random() < 0.6 ? 0 : (Math.random() - 0.53) * 1.1,
      ).clampLength(0, 1)
    }
    if (elapsed >= this.nextBurst) {
      this.firingUntil = elapsed + 0.4 + Math.random() * 0.9
      this.nextBurst = this.firingUntil + 0.45 + Math.random() * 1.3
    }
    if (hasItem && this.activationAt === 0) this.activationAt = elapsed + 0.8 + Math.random() * 1.8
    if (!hasItem) this.activationAt = 0
    this.activate = hasItem && elapsed >= this.activationAt
  }

  isHeld(): boolean { return this.elapsed < this.firingUntil }

  consumePowerUpActivation(): string | null {
    const activate = this.activate
    this.activate = false
    return activate ? 'Space' : null
  }

  reset(): void {
    this.movement.set(0, 0)
    this.nextManeuver = 0.65
    this.nextBurst = 0.9
    this.firingUntil = this.elapsed = this.activationAt = 0
    this.activate = false
  }
}

export class IdlePreview {
  private readonly viewport: HTMLElement
  private readonly status: HTMLElement
  private readonly canStart: () => boolean
  private readonly enter: () => void
  private readonly leave: () => void
  private readonly timer: number
  private readonly input = new PreviewPilot()
  private readonly loop = new GameLoop((deltaTime) => this.frame(deltaTime), GAME_CONFIG.simulation.maxDeltaTime)
  private game?: Game
  private renderer?: Renderer
  private lastActivity = performance.now()

  constructor(viewport: HTMLElement, status: HTMLElement, canStart: () => boolean, enter: () => void, leave: () => void) {
    this.viewport = viewport
    this.status = status
    this.canStart = canStart
    this.enter = enter
    this.leave = leave
    for (const event of ACTIVITY) window.addEventListener(event, this.activity, { capture: true, passive: true })
    window.addEventListener('resize', this.resize)
    this.timer = window.setInterval(() => this.checkIdle(), 250)
  }

  dispose(): void {
    window.clearInterval(this.timer)
    window.removeEventListener('resize', this.resize)
    for (const event of ACTIVITY) window.removeEventListener(event, this.activity, true)
    this.stop()
  }

  private readonly activity = (): void => {
    this.lastActivity = performance.now()
    if (!this.game) return
    this.stop()
    this.leave()
  }

  private readonly resize = (): void => this.renderer?.resize()

  private checkIdle(): void {
    if (this.game) return
    if (!this.canStart() || document.hidden) {
      this.lastActivity = performance.now()
      return
    }
    if (performance.now() - this.lastActivity < IDLE_DELAY_MS) return

    this.enter()
    try {
      this.renderer = new Renderer(this.viewport)
      this.game = new Game(this.viewport, undefined, undefined, undefined, undefined, undefined,
        undefined, undefined, undefined, undefined, undefined, undefined,
        { input: this.input, renderView: this.renderer, feedbackRoot: this.viewport, sound: false },
      )
      this.game.reset()
      this.frame(0)
      this.loop.start()
    } catch (error) {
      this.stop()
      this.lastActivity = performance.now()
      this.leave()
      console.error('Unable to start the idle preview.', error)
    }
  }

  private frame(deltaTime: number): void {
    const game = this.game
    if (!game) return
    const before = game.getSnapshot()
    this.input.update(before.elapsedTime, Boolean(game.getStoredPowerUp()?.shortcut))
    game.step(deltaTime)
    if (!game.isPlaying() || before.elapsedTime + deltaTime >= GAME_CONFIG.round.durationSeconds) game.reset()
    game.render()
    const { score, ringsPassed, health, fuel } = game.getSnapshot()
    const status = `${score.toLocaleString()} pts · ${ringsPassed} rings · ${Math.ceil(health)} HP · ${Math.ceil(fuel)}% fuel`
    if (this.status.textContent !== status) this.status.textContent = status
  }

  private stop(): void {
    this.loop.stop()
    if (this.game) this.game.dispose()
    else this.renderer?.dispose()
    this.game = this.renderer = undefined
  }
}
