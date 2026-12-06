import { GAME_CONFIG } from '../config/GameConfig.ts'
import { formatElapsedTime } from '../gameplay/LeaderboardStore.ts'
import { getRouteBonusDefinition } from '../gameplay/RouteBonus.ts'
import type { GameState } from '../shared/GameState.ts'
import type { PlayerPresentation, PlayerSummary } from './protocol.ts'

export class MultiplayerHud {
  readonly element: HTMLElement
  private readonly name: HTMLElement
  private readonly score: HTMLElement
  private readonly health: HTMLMeterElement
  private readonly fuel: HTMLMeterElement
  private readonly details: HTMLElement
  private readonly routeBonus: HTMLElement
  private readonly powerUp: HTMLElement
  private readonly powerUpIcon: HTMLImageElement
  private readonly powerUpName: HTMLElement
  private readonly status: HTMLElement
  private readonly feedback: HTMLElement
  private readonly guidance: HTMLElement
  private readonly activeItems: HTMLElement
  private feedbackUntil = 0

  constructor(player: PlayerSummary) {
    this.element = document.createElement('section')
    this.element.className = 'mp-pilot'
    this.element.dataset.slot = String(player.slot)
    this.element.innerHTML = `
      <header class="mp-pilot-bar">
        <strong data-name></strong><span data-score></span>
        <label>HP <meter data-health min="0" max="${GAME_CONFIG.combat.playerMaxHealth}" low="30" optimum="${GAME_CONFIG.combat.playerMaxHealth}"></meter></label>
        <label>Fuel <meter data-fuel min="0" max="${GAME_CONFIG.fuel.max}" low="25" optimum="${GAME_CONFIG.fuel.max}"></meter></label>
        <span class="mp-pilot-power-up" data-power-up>
          <span class="mp-pilot-power-up__label">Power-up</span>
          <img data-power-up-icon alt="" hidden>
          <span data-power-up-name>Empty</span>
        </span>
        <span class="mp-pilot-active-items" data-active-items hidden></span>
      </header>
      <footer class="mp-pilot-footer"><span data-flight></span><span data-route-bonus></span><span data-guidance></span></footer>
      <p class="mp-pilot-status" data-status hidden></p>
      <p class="mp-pilot-feedback" data-feedback hidden></p>
    `
    this.name = this.element.querySelector('[data-name]')!
    this.score = this.element.querySelector('[data-score]')!
    this.health = this.element.querySelector('[data-health]')!
    this.fuel = this.element.querySelector('[data-fuel]')!
    this.details = this.element.querySelector('[data-flight]')!
    this.routeBonus = this.element.querySelector('[data-route-bonus]')!
    this.powerUp = this.element.querySelector('[data-power-up]')!
    this.powerUpIcon = this.element.querySelector('[data-power-up-icon]')!
    this.powerUpName = this.element.querySelector('[data-power-up-name]')!
    this.status = this.element.querySelector('[data-status]')!
    this.feedback = this.element.querySelector('[data-feedback]')!
    this.guidance = this.element.querySelector('[data-guidance]')!
    this.activeItems = this.element.querySelector('[data-active-items]')!
    this.name.textContent = `P${player.slot} · ${player.nickname}`
  }

  update(state: Readonly<GameState>, inventory: PlayerPresentation['inventory'], connected: boolean): void {
    this.score.textContent = `${state.score.toLocaleString()} pts`
    this.health.value = state.health
    this.fuel.value = state.fuel
    this.details.textContent = `${state.ringsPassed} rings · ${formatElapsedTime(state.elapsedTime)} · ≈ ${Math.round(state.speed * 3.6)} km/h`
    this.routeBonus.textContent = getRouteBonusDefinition(state.routeBonus)?.name ?? 'No route bonus'
    const name = inventory?.name ?? 'Empty'
    if (this.powerUpName.textContent !== name) this.powerUpName.textContent = name
    this.powerUp.classList.toggle('is-ready', inventory !== null)
    this.powerUpIcon.hidden = inventory === null
    if (inventory && this.powerUpIcon.getAttribute('src') !== inventory.icon) this.powerUpIcon.src = inventory.icon
    else if (!inventory && this.powerUpIcon.hasAttribute('src')) this.powerUpIcon.removeAttribute('src')
    const message = state.lifecycle === 'game-over'
      ? `Finished · ${state.score.toLocaleString()} pts`
      : connected ? '' : 'Controller disconnected'
    this.status.hidden = !message
    if (this.status.textContent !== message) this.status.textContent = message
    if (performance.now() >= this.feedbackUntil) this.feedback.hidden = true
  }

  flash(message: string): void {
    this.feedback.textContent = message
    this.feedback.hidden = false
    this.feedbackUntil = performance.now() + 1000
  }

  setGuidance(onCourse: boolean): void {
    this.guidance.textContent = onCourse ? 'On course' : 'Adjust course'
    this.guidance.classList.toggle('is-aligned', onCourse)
  }

  setActiveItems(timers: readonly { name: string; remainingSeconds: number }[]): void {
    this.activeItems.hidden = !timers.length
    this.activeItems.textContent = timers.map(({ name, remainingSeconds }) => `${name} ${remainingSeconds.toFixed(1)}s`).join(' · ')
  }
}
