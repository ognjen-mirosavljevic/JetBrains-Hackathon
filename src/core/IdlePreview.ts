import { Vector2 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { PowerUpDefinition } from '../gameplay/PowerUpInventory.ts'
import type { GameState } from '../shared/GameState.ts'
import type { Game } from './Game.ts'
import type { ExternalGameOptions, FireInputSource, PlayerInputSource } from './GameAdapters.ts'
import { GameLoop } from './GameLoop.ts'
import { Renderer } from './Renderer.ts'

const IDLE_DELAY_MS = 15_000
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const

export class PreviewPilot implements PlayerInputSource, FireInputSource {
  readonly movement = new Vector2()
  private item: PowerUpDefinition | null = null
  private activationAt = 0
  private activate = false

  update(movement: Vector2, { elapsedTime: elapsed, health, fuel }: Readonly<GameState>, item: PowerUpDefinition | null): void {
    this.movement.copy(movement)
    if (item !== this.item) {
      this.item = item
      this.activationAt = elapsed + 0.55
    }
    const useful = item?.id !== 'quick-fix'
      || health <= GAME_CONFIG.combat.playerMaxHealth - 12
      || fuel <= GAME_CONFIG.fuel.max - 12
    this.activate = Boolean(item?.shortcut) && elapsed >= this.activationAt && useful
  }

  // The demo combat system only fires when it has an on-screen target.
  isHeld(): boolean { return true }

  consumePowerUpActivation(): boolean {
    if (!this.activate || !this.item) return false
    this.item = null
    this.activate = false
    return true
  }

  reset(): void {
    this.movement.set(0, 0)
    this.item = null
    this.activationAt = 0
    this.activate = false
  }
}

export class IdlePreview {
  private readonly viewport: HTMLElement
  private readonly createGame: (options: ExternalGameOptions) => Game
  private readonly canStart: () => boolean
  private readonly enter: () => void
  private readonly leave: () => void
  private readonly timer: number
  private readonly input = new PreviewPilot()
  private readonly loop = new GameLoop((deltaTime) => this.frame(deltaTime), GAME_CONFIG.simulation.maxDeltaTime)
  private game?: Game
  private renderer?: Renderer
  private lastActivity = performance.now()

  constructor(viewport: HTMLElement, createGame: (options: ExternalGameOptions) => Game, canStart: () => boolean, enter: () => void, leave: () => void) {
    this.viewport = viewport
    this.createGame = createGame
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
      this.game = this.createGame({
        input: this.input,
        renderView: this.renderer,
        feedbackRoot: this.viewport,
        sound: false,
        aimAtEnemies: true,
      })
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
    this.input.update(game.getPreviewMovement(), before, game.getStoredPowerUp())
    game.step(deltaTime)
    if (!game.isPlaying() || before.elapsedTime + deltaTime >= GAME_CONFIG.round.durationSeconds) game.reset()
    game.render()
  }

  private stop(): void {
    this.loop.stop()
    if (this.game) this.game.dispose()
    else this.renderer?.dispose()
    this.game = this.renderer = undefined
  }
}
