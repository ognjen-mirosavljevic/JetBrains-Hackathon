import './style.css'
import { Game } from './core/Game.ts'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) throw new Error('Missing #app element')

app.innerHTML = `
  <main class="game-shell" aria-label="Canyon Run">
    <div class="game-viewport" data-game-viewport></div>
    <div class="game-vignette" aria-hidden="true"></div>
    <header class="game-brand">
      <h1>Canyon <span>Run</span></h1>
    </header>
    <aside class="combat-hud" aria-label="Combat status">
      <div class="combat-hud__score"><span>Score</span><strong data-score>0</strong></div>
      <div class="combat-hud__health">
        <div class="combat-hud__health-label"><span>Hull</span><strong data-health-value>100</strong></div>
        <div class="combat-hud__health-track" role="progressbar" aria-label="Aircraft health" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
          <span data-health-bar></span>
        </div>
      </div>
      <div class="combat-hud__fuel">
        <div class="combat-hud__health-label"><span>Fuel</span><strong data-fuel-value>100%</strong></div>
        <div class="combat-hud__fuel-track" role="progressbar" aria-label="Aircraft fuel" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
          <span data-fuel-bar></span>
        </div>
      </div>
    </aside>
    <aside class="flight-status">
      <span class="flight-status__label">Bonus points</span>
      <strong data-rings-passed>0</strong>
      <span class="ring-pass-indicator" data-ring-pass-indicator role="status"></span>
      <span class="ring-aim-indicator" data-ring-aim-indicator role="status">Checking next ring</span>
    </aside>
    <div class="controls-hint">
      <span class="controls-hint__keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span>
      <span>Steer into a channel</span>
      <span class="controls-hint__combat">Mouse aim · hold click to fire</span>
      <span class="controls-hint__bonus">+1 per ring</span>
    </div>
    <section class="game-over-screen" data-game-over hidden role="dialog" aria-modal="true" aria-labelledby="game-over-title">
      <div class="game-over-card">
        <span>Flight ended</span>
        <h2 id="game-over-title">Aircraft down</h2>
        <p data-game-over-message></p>
        <button type="button" data-restart>Fly again</button>
      </div>
    </section>
  </main>
`

const viewport = app.querySelector<HTMLElement>('[data-game-viewport]')
if (!viewport) throw new Error('Missing game viewport')

const ringsPassed = app.querySelector<HTMLElement>('[data-rings-passed]')
if (!ringsPassed) throw new Error('Missing ring counter')

const ringPassIndicator = app.querySelector<HTMLElement>('[data-ring-pass-indicator]')
if (!ringPassIndicator) throw new Error('Missing ring pass indicator')
const ringAimIndicator = app.querySelector<HTMLElement>('[data-ring-aim-indicator]')
if (!ringAimIndicator) throw new Error('Missing ring aim indicator')
const scoreDisplay = app.querySelector<HTMLElement>('[data-score]')
if (!scoreDisplay) throw new Error('Missing score display')
const healthValue = app.querySelector<HTMLElement>('[data-health-value]')
if (!healthValue) throw new Error('Missing health value')
const healthBar = app.querySelector<HTMLElement>('[data-health-bar]')
if (!healthBar) throw new Error('Missing health bar')
const healthTrack = healthBar.parentElement
if (!healthTrack) throw new Error('Missing health track')
const fuelValue = app.querySelector<HTMLElement>('[data-fuel-value]')
if (!fuelValue) throw new Error('Missing fuel value')
const fuelBar = app.querySelector<HTMLElement>('[data-fuel-bar]')
if (!fuelBar) throw new Error('Missing fuel bar')
const fuelTrack = fuelBar.parentElement
if (!fuelTrack) throw new Error('Missing fuel track')
const gameOverOverlay = app.querySelector<HTMLElement>('[data-game-over]')
if (!gameOverOverlay) throw new Error('Missing game over overlay')
const gameOverMessage = app.querySelector<HTMLElement>('[data-game-over-message]')
if (!gameOverMessage) throw new Error('Missing game over message')
const restartButton = app.querySelector<HTMLButtonElement>('[data-restart]')
if (!restartButton) throw new Error('Missing restart button')
let previousRingsPassed = 0
let indicatorTimeout: number | undefined
const game = new Game(viewport, (count) => {
  ringsPassed.textContent = String(count)
  const bonus = count - previousRingsPassed
  previousRingsPassed = count
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  ringPassIndicator.classList.remove('is-active')
  ringPassIndicator.textContent = ''
  if (bonus <= 0) return

  ringPassIndicator.textContent = `+${bonus}`
  void ringPassIndicator.offsetWidth
  ringPassIndicator.classList.add('is-active')
  indicatorTimeout = window.setTimeout(() => {
    ringPassIndicator.textContent = ''
    ringPassIndicator.classList.remove('is-active')
    indicatorTimeout = undefined
  }, 1550)
}, (onCourse) => {
  ringAimIndicator.classList.toggle('is-aligned', onCourse)
  ringAimIndicator.textContent = onCourse ? 'ON COURSE · HOLD' : 'ADJUST COURSE'
  ringAimIndicator.setAttribute('aria-label', onCourse
    ? 'On course to pass through the next ring if you hold position'
    : 'Adjust course to pass through the next ring')
}, (score, health) => {
  scoreDisplay.textContent = String(score)
  healthValue.textContent = String(health)
  healthBar.style.width = `${health}%`
  healthTrack.setAttribute('aria-valuenow', String(health))
  healthTrack.classList.toggle('is-critical', health <= 30)
}, (fuel) => {
  const displayFuel = Math.ceil(fuel)
  fuelValue.textContent = `${displayFuel}%`
  fuelBar.style.width = `${fuel}%`
  fuelTrack.setAttribute('aria-valuenow', String(displayFuel))
  fuelTrack.classList.toggle('is-critical', fuel <= 25)
}, (reason) => {
  gameOverMessage.textContent = reason === 'fuel'
    ? 'Fuel exhausted. The aircraft has crashed.'
    : 'The aircraft was destroyed in combat.'
  gameOverOverlay.hidden = false
})
const restartGame = (): void => {
  previousRingsPassed = 0
  gameOverOverlay.hidden = true
  game.reset()
}
restartButton.addEventListener('click', restartGame)
game.start()

if (import.meta.hot) import.meta.hot.dispose(() => {
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  restartButton.removeEventListener('click', restartGame)
  game.dispose()
})
