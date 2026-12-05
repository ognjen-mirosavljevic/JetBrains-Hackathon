import './style.css'
import { Game } from './core/Game.ts'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) throw new Error('Missing #app element')

app.innerHTML = `
  <main class="game-shell" aria-label="Debug the Sky flight prototype">
    <div class="game-viewport" data-game-viewport></div>
    <div class="game-vignette" aria-hidden="true"></div>
    <header class="game-brand">
      <span class="game-brand__eyebrow">JETBRAINS ARCADE PROTOTYPE</span>
      <strong>DEBUG THE SKY</strong>
    </header>
    <aside class="flight-status" aria-label="Flight status">
      <span class="flight-status__label">ROUTE</span>
      <strong>FOUNDATION RUN</strong>
      <span class="flight-status__speed">240 <small>KM/H</small></span>
      <span class="flight-status__rings">
        <span class="flight-status__label">RINGS PASSED</span>
        <strong data-rings-passed>0</strong>
      </span>
    </aside>
    <div class="ring-pass-indicator" data-ring-pass-indicator role="status" aria-live="polite" aria-label="Ring pass indicator">
      <span class="ring-pass-indicator__text">Waiting for ring pass</span>
    </div>
    <div class="controls-hint">
      <span class="controls-hint__keys" aria-hidden="true">W A S D</span>
      <span>WASD TO FLY · PASS THROUGH THE RINGS</span>
    </div>
    <div class="center-marker" aria-hidden="true"></div>
  </main>
`

const viewport = app.querySelector<HTMLElement>('[data-game-viewport]')
if (!viewport) throw new Error('Missing game viewport')

const ringsPassed = app.querySelector<HTMLElement>('[data-rings-passed]')
if (!ringsPassed) throw new Error('Missing ring counter')

const ringPassIndicator = app.querySelector<HTMLElement>('[data-ring-pass-indicator]')
if (!ringPassIndicator) throw new Error('Missing ring pass indicator')
const ringPassStatus = ringPassIndicator.querySelector<HTMLElement>('.ring-pass-indicator__text')
if (!ringPassStatus) throw new Error('Missing ring pass status')

let previousRingsPassed = 0
let indicatorTimeout: number | undefined
const game = new Game(viewport, (count) => {
  ringsPassed.textContent = String(count)
  if (count <= previousRingsPassed) {
    previousRingsPassed = count
    return
  }

  previousRingsPassed = count
  ringPassStatus.textContent = `Ring passed ${count}`
  ringPassIndicator.classList.remove('is-active')
  void ringPassIndicator.offsetWidth
  ringPassIndicator.classList.add('is-active')
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  indicatorTimeout = window.setTimeout(() => {
    ringPassIndicator.classList.remove('is-active')
    indicatorTimeout = undefined
  }, 2500)
})
game.start()

if (import.meta.hot) import.meta.hot.dispose(() => {
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  game.dispose()
})
