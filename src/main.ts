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
    </aside>
    <div class="controls-hint">
      <span class="controls-hint__keys" aria-hidden="true">W A S D</span>
      <span>WASD TO FLY · PASS THROUGH THE RINGS</span>
    </div>
    <div class="center-marker" aria-hidden="true"></div>
  </main>
`

const viewport = app.querySelector<HTMLElement>('[data-game-viewport]')
if (!viewport) throw new Error('Missing game viewport')

const game = new Game(viewport)
game.start()

if (import.meta.hot) import.meta.hot.dispose(() => game.dispose())
