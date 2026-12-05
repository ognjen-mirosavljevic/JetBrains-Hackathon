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
})
game.start()

if (import.meta.hot) import.meta.hot.dispose(() => {
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  game.dispose()
})
