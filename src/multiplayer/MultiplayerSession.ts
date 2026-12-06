import { GAME_CONFIG } from '../config/GameConfig.ts'
import { Game } from '../core/Game.ts'
import { GameLoop } from '../core/GameLoop.ts'
import type { HostSessionClient } from './HostSessionClient.ts'
import { MultiplayerHud } from './MultiplayerHud.ts'
import type { PlayerSummary } from './protocol.ts'
import type { RemoteInput } from './RemoteInput.ts'
import { SplitScreenRenderer, type PlayerSlot } from './SplitScreenRenderer.ts'

interface SessionView {
  game: Pick<Game, 'isPlaying' | 'step' | 'render'>
  input: Pick<RemoteInput, 'expire'>
}

export function renderSessionFrame(views: readonly SessionView[], deltaTime: number, now: number): void {
  for (const { game, input } of views) {
    if (!game.isPlaying()) continue
    input.expire(now)
    game.step(deltaTime)
  }
  for (const { game } of views) game.render()
}

interface PilotView extends SessionView {
  game: Game
  hud: MultiplayerHud
  slot: PlayerSlot
  connected: boolean
  submitted: boolean
}

export class MultiplayerSession {
  private readonly root: HTMLElement
  private readonly renderer: SplitScreenRenderer
  private readonly resizeObserver: ResizeObserver
  private readonly client: HostSessionClient
  private readonly onError: (message: string) => void
  private readonly pilots: PilotView[] = []
  private readonly loop = new GameLoop((deltaTime) => this.frame(deltaTime), GAME_CONFIG.simulation.maxDeltaTime)
  private startAt = Infinity
  private nextPresentation = 0
  private disposed = false

  constructor(parent: HTMLElement, players: PlayerSummary[], client: HostSessionClient, onError: (message: string) => void) {
    this.client = client
    this.onError = onError
    const root = this.root = document.createElement('div')
    root.className = 'mp-flight'
    root.setAttribute('aria-label', 'Multiplayer flight')
    const overlay = document.createElement('div')
    overlay.className = 'mp-flight-huds'
    root.append(overlay)
    parent.prepend(root)
    try {
      this.renderer = new SplitScreenRenderer(root)
    } catch (error) {
      root.remove()
      throw error
    }
    this.resizeObserver = new ResizeObserver(() => {
      this.renderer.resize()
      if (this.pilots.every(({ game }) => !game.isPlaying())) this.pilots.forEach(({ game }) => game.render())
    })
    try {
      for (const slot of GAME_CONFIG.multiplayer.slots) {
        const player = players.find((entry) => entry.slot === slot)
        if (!player) throw new Error(`Missing pilot ${slot}.`)
        const hud = new MultiplayerHud(player)
        const input = client.inputs.get(slot)!
        overlay.append(hud.element)
        const game = new Game(
          root,
          (_count, score) => { if (score) hud.flash(`+${score} pts`) },
          (onCourse) => hud.setGuidance(onCourse),
          undefined, undefined, undefined, undefined, undefined, undefined,
          (timers) => hud.setActiveItems(timers),
          undefined,
          (message) => hud.flash(message),
          { renderView: this.renderer.createView(slot), input, feedbackRoot: hud.element },
        )
        this.pilots.push({ slot, game, input, hud, connected: player.connected, submitted: false })
        game.reset()
      }
      this.resizeObserver.observe(root)
      this.pilots.forEach(({ game }) => game.render())
      this.publish(false)
    } catch (error) {
      this.dispose()
      throw error
    }
  }

  updateConnections(players: PlayerSummary[]): void {
    for (const pilot of this.pilots) pilot.connected = !!players.find((entry) => entry.slot === pilot.slot)?.connected
  }

  start(startAt: number): void {
    if (this.startAt !== Infinity) return
    this.startAt = startAt
    this.root.classList.add('is-playing')
    this.loop.start()
  }

  private frame(deltaTime: number): void {
    const now = performance.now()
    if (this.client.serverNow() < this.startAt) return
    renderSessionFrame(this.pilots, deltaTime, now)
    let finished = false
    for (const pilot of this.pilots) {
      if (pilot.submitted || pilot.game.isPlaying()) continue
      pilot.submitted = true
      finished = true
      const { score, elapsedTime } = pilot.game.getSnapshot()
      void this.client.finish(pilot.slot, score, elapsedTime).catch((error: unknown) => {
        if (this.disposed) return
        const message = error instanceof Error ? error.message : 'Check the LAN server connection.'
        this.onError(`Could not submit flight results. ${message}`)
      })
    }
    const allFinished = this.pilots.every(({ submitted }) => submitted)
    if (finished || now >= this.nextPresentation) {
      this.nextPresentation = now + 125
      this.publish(true)
    }
    if (allFinished) this.loop.stop()
  }

  private publish(send: boolean): void {
    for (const pilot of this.pilots) {
      const item = pilot.game.getStoredPowerUp()
      const inventory = item ? { name: item.name, icon: item.icon } : null
      pilot.hud.update(pilot.game.getSnapshot(), inventory, pilot.connected)
      if (send && pilot.connected && pilot.game.isPlaying()) this.client.publish(pilot.slot, { inventory })
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.loop.stop()
    this.resizeObserver.disconnect()
    this.pilots.forEach(({ game }) => game.dispose())
    this.renderer.dispose()
    this.root.remove()
  }
}
