import './style.css'
import { GAME_CONFIG } from './config/GameConfig.ts'
import { Game } from './core/Game.ts'
import { IdlePreview } from './core/IdlePreview.ts'
import { formatElapsedTime, normalizeNickname } from './gameplay/LeaderboardStore.ts'
import { SharedLeaderboard } from './gameplay/SharedLeaderboard.ts'
import type { RouteBonusDefinition } from './gameplay/RouteBonus.ts'
import {
  BREAKPOINT_POWER_UP,
  POWER_UPS,
  type PowerUpDefinition,
} from './gameplay/PowerUpInventory.ts'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) throw new Error('Missing #app element')

const homePowerUps = [...POWER_UPS, BREAKPOINT_POWER_UP]
const homePowerUpCards = homePowerUps.map((powerUp) => `
  <article class="power-up-card">
    <span class="power-up-card__icon"><img src="${powerUp.icon}" alt="" loading="eager"></span>
    <div class="power-up-card__copy">
      <h4>${powerUp.name}</h4>
      <p>${powerUp.description}</p>
      <span class="power-up-card__duration">${powerUp.autoActivateOnPickup ? 'Auto-activates' : powerUp.durationSeconds > 0 ? `${powerUp.durationSeconds}s effect` : 'Instant effect'}</span>
    </div>
  </article>
`).join('')

const homeScoringCards = [
  { label: 'Ring collected', points: GAME_CONFIG.scoring.ringBonusPoints },
  ...Object.entries(GAME_CONFIG.combat.difficulty).map(([difficulty, settings]) => ({
    label: `${difficulty[0]!.toUpperCase()}${difficulty.slice(1)} enemy destroyed`,
    points: settings.enemyPoints,
  })),
].map(({ label, points }) => `
  <article class="scoring-card"><span>${label}</span><strong>+${points.toLocaleString()} <small>points</small></strong></article>
`).join('')

app.innerHTML = `
  <main class="game-shell" data-screen="menu" aria-label="Canyon Run">
    <aside class="idle-preview-banner" aria-label="Gameplay preview">
      <strong>Demo flight</strong>
      <span data-preview-status></span>
      <span class="idle-preview-banner__hint">Move the mouse or press any key to play</span>
    </aside>
    <div class="game-viewport" data-game-viewport></div>
    <div class="game-vignette" aria-hidden="true"></div>
    <header class="game-brand">
      <h1>Canyon <span>Run</span></h1>
    </header>
    <aside class="combat-hud" aria-label="Combat status">
      <div class="combat-hud__time"><span>Time elapsed</span><time data-game-time>00:00</time></div>
      <div class="combat-hud__score"><span>Score</span><strong data-score>0</strong></div>
      <div class="combat-hud__health">
        <div class="combat-hud__health-label"><span><svg class="combat-hud__icon combat-hud__icon--heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg>HP</span><strong data-health-value>100</strong></div>
        <div class="combat-hud__health-track" role="progressbar" aria-label="Aircraft health" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
          <span data-health-bar></span>
        </div>
      </div>
      <div class="combat-hud__fuel">
        <div class="combat-hud__health-label"><span><svg class="combat-hud__icon combat-hud__icon--fuel" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M3 21h14M7 7h6v5H7zM16 8h2l2 2v7a2 2 0 0 1-4 0v-4"/></svg>Fuel</span><strong data-fuel-value>100%</strong></div>
        <div class="combat-hud__fuel-track" role="progressbar" aria-label="Aircraft fuel" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
          <span data-fuel-bar></span>
        </div>
      </div>
    </aside>
    <aside class="flight-status">
      <span class="flight-status__label">Rings passed</span>
      <strong data-rings-passed>0</strong>
      <div class="flight-status__metrics">
        <div><span>Speed</span><strong data-speed></strong></div>
        <div><span>Fuel burn</span><strong data-fuel-drain></strong></div>
      </div>
      <span class="ring-pass-indicator" data-ring-pass-indicator role="status"></span>
      <span class="ring-aim-indicator" data-ring-aim-indicator role="status">Checking next ring</span>
    </aside>
    <aside class="route-bonus-hud" data-route-bonus hidden aria-live="polite" aria-label="Active route bonus">
      <img data-route-bonus-icon alt="">
      <div class="route-bonus-hud__copy">
        <span>Active route bonus</span>
        <strong data-route-bonus-name></strong>
        <small data-route-bonus-effect></small>
      </div>
      <span class="route-bonus-hud__feedback" data-route-bonus-feedback role="status"></span>
    </aside>
    <aside class="power-up-slot" data-power-up-slot aria-label="Power-up inventory empty" aria-live="polite">
      <span class="power-up-slot__icon" aria-hidden="true"><img data-power-up-icon src="/icons/intellij-idea.svg" alt=""><span class="power-up-slot__empty">-</span></span>
      <div class="power-up-slot__content">
        <span class="power-up-slot__label">Power-up · one slot</span>
        <strong data-power-up-name>Empty slot</strong>
        <p data-power-up-description>Collect a power-up to fill this slot.</p>
        <div class="power-up-slot__details">
          <span>Duration <strong data-power-up-duration>—</strong></span>
        </div>
      </div>
    </aside>
    <div class="power-up-slot__active" data-active-power-up-timers hidden></div>
    <div class="power-up-pickup-hint" data-power-up-pickup-hint role="status" aria-live="polite" hidden>
      <kbd data-power-up-hint-key>SPACE</kbd><img data-power-up-hint-icon alt="" hidden><span data-power-up-hint-label>TO ACTIVATE</span>
    </div>
    <div class="controls-hint">
      <span class="controls-hint__keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span>
      <span>Steer into a channel</span>
      <span class="controls-hint__combat">Mouse aim · hold click to fire</span>
      <span class="controls-hint__bonus">+${GAME_CONFIG.scoring.ringBonusPoints} per ring</span>
    </div>
    <section class="screen-overlay home-menu-overlay" data-main-menu role="dialog" aria-modal="true" aria-labelledby="menu-title">
      <div class="screen-card home-card">
        <header class="home-header">
          <div class="home-brand" aria-label="JetBrains presents Canyon Run">
            <span class="home-brand__lockup">
              <img class="home-brand__logo" src="/icons/jetbrains-logo.svg" alt="JetBrains" loading="eager">
              <span>presents</span>
            </span>
            <span class="home-brand__divider" aria-hidden="true"></span>
            <span class="home-brand__game">CANYON RUN</span>
          </div>
          <span class="home-header__edition"><i aria-hidden="true"></i> FLIGHT SIMULATOR · 01</span>
        </header>
        <div class="home-main">
          <section class="home-hero" aria-labelledby="menu-title">
            <span class="screen-eyebrow">A canyon flight challenge</span>
            <h2 id="menu-title">Navigate like<br><span>JetBrains.</span></h2>
            <p class="home-hero__copy">Thread the canyon, break through the rings, and earn your place among the best pilots.</p>
            <p class="home-ready">Ready for takeoff?</p>
          </section>
          <section class="leaderboard" aria-labelledby="leaderboard-title">
            <div class="leaderboard__tools">
              <span class="leaderboard__local"><i aria-hidden="true"></i> <span data-leaderboard-source>Top 10</span></span>
              <button class="instructions-trigger" type="button" data-open-instructions aria-haspopup="dialog">
                <span aria-hidden="true">?</span> Instructions
              </button>
            </div>
            <div class="leaderboard__heading">
              <div><span class="screen-eyebrow">Hall of flight</span><h3 id="leaderboard-title">Leaderboard</h3></div>
            </div>
            <p class="leaderboard__status" data-leaderboard-status role="status">Loading saved results…</p>
            <div class="leaderboard__table-wrap">
              <table>
                <thead><tr><th scope="col">#</th><th scope="col">Pilot</th><th scope="col">Time</th><th scope="col">Score</th></tr></thead>
                <tbody data-leaderboard-body></tbody>
              </table>
            </div>
            <footer class="home-action">
              <button class="primary-action home-launch" type="button" data-open-mode>
                <span>Choose game mode</span><span class="home-launch__arrow" aria-hidden="true">↗</span>
              </button>
            </footer>
          </section>
        </div>
      </div>
    </section>
    <section class="screen-overlay info-overlay" data-instructions-screen hidden role="dialog" aria-modal="true" aria-labelledby="instructions-title">
      <div class="screen-card info-card">
        <header class="info-card__header">
          <div><span class="screen-eyebrow">Flight briefing</span><h2 id="instructions-title">Instructions</h2></div>
          <button class="icon-button" type="button" data-close-instructions aria-label="Close instructions">×</button>
        </header>
        <section class="instructions-scoring" aria-labelledby="scoring-title">
          <div class="info-section-heading"><div><span class="screen-eyebrow">Build your score</span><h3 id="scoring-title">Scoring</h3></div><p>Higher scores rank first; ties go to the faster run.</p></div>
          <div class="scoring-grid">${homeScoringCards}</div>
        </section>
        <section class="instructions-powerups" aria-labelledby="instructions-powerups-title">
          <div class="info-section-heading"><div><span class="screen-eyebrow">Flight tools</span><h3 id="instructions-powerups-title">Power-ups</h3></div><p>Press Space to activate a pickup; Breakpoint activates when collected.</p></div>
          <div class="power-up-grid">${homePowerUpCards}</div>
        </section>
        <footer class="info-card__footer"><span>WASD to steer · mouse to aim and fire</span><button class="secondary-action" type="button" data-close-instructions>Back to menu</button></footer>
      </div>
    </section>
    <section class="screen-overlay info-overlay" data-mode-screen hidden role="dialog" aria-modal="true" aria-labelledby="mode-title">
      <div class="screen-card mode-picker-card">
        <header class="info-card__header">
          <div><span class="screen-eyebrow">Select your flight</span><h2 id="mode-title">Choose game mode</h2></div>
          <button class="icon-button" type="button" data-close-mode aria-label="Back to main menu">×</button>
        </header>
        <button class="mode-option" type="button" data-singleplayer>
          <span class="mode-option__glyph" aria-hidden="true">01</span>
          <span><small>ONE PILOT · ONE CANYON</small><strong>Singleplayer</strong><em>Fly, collect rings, and compete for a place on the leaderboard.</em></span>
          <span class="mode-option__arrow" aria-hidden="true">↗</span>
        </button>
        <button class="mode-option" type="button" data-multiplayer>
          <span class="mode-option__glyph" aria-hidden="true">02</span>
          <span><strong>Multiplayer</strong><em>Four pilots on one screen. Use your phones as controllers.</em></span>
          <span class="mode-option__arrow" aria-hidden="true">↗</span>
        </button>
        <button class="secondary-action mode-back" type="button" data-close-mode>Back to main menu</button>
      </div>
    </section>
    <section class="screen-overlay" data-nickname-screen hidden role="dialog" aria-modal="true" aria-labelledby="nickname-title">
      <div class="screen-card result-card">
        <span class="screen-eyebrow">Flight ended</span>
        <h2 id="nickname-title">Save your flight</h2>
        <p data-game-over-message></p>
        <form data-nickname-form>
          <label for="pilot-nickname">Pilot nickname</label>
          <input id="pilot-nickname" name="nickname" type="text" autocomplete="nickname" maxlength="20" required>
          <p class="form-error" data-nickname-error role="alert" hidden></p>
          <button class="primary-action" type="submit" data-save-result>Save result</button>
        </form>
      </div>
    </section>
    <section class="screen-overlay" data-results-screen hidden role="dialog" aria-modal="true" aria-labelledby="results-title">
      <div class="screen-card result-card">
        <span class="screen-eyebrow">Flight saved</span>
        <h2 id="results-title">Nice flying, <span data-result-nickname></span></h2>
        <p data-result-storage></p>
        <dl class="result-stats">
          <div><dt>Time</dt><dd data-result-time>00:00.00</dd></div>
          <div><dt>Score</dt><dd data-result-score>0</dd></div>
        </dl>
        <button class="primary-action" type="button" data-fly-again>Fly again</button>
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
const speedDisplay = app.querySelector<HTMLElement>('[data-speed]')
if (!speedDisplay) throw new Error('Missing speed display')
const fuelDrainDisplay = app.querySelector<HTMLElement>('[data-fuel-drain]')
if (!fuelDrainDisplay) throw new Error('Missing fuel drain display')
const gameTimeDisplay = app.querySelector<HTMLTimeElement>('[data-game-time]')
if (!gameTimeDisplay) throw new Error('Missing elapsed game time display')
let displayedElapsedCentiseconds = -1
const updateElapsedGameTime = (elapsedTime: number): void => {
  const totalCentiseconds = Math.floor(elapsedTime * 100)
  if (totalCentiseconds === displayedElapsedCentiseconds) return
  displayedElapsedCentiseconds = totalCentiseconds
  const totalSeconds = Math.floor(totalCentiseconds / 100)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const centiseconds = totalCentiseconds % 100
  gameTimeDisplay.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}`
  gameTimeDisplay.dateTime = `PT${minutes}M${seconds}.${String(centiseconds).padStart(2, '0')}S`
}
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
const routeBonusHud = app.querySelector<HTMLElement>('[data-route-bonus]')
if (!routeBonusHud) throw new Error('Missing route bonus HUD')
const routeBonusIcon = app.querySelector<HTMLImageElement>('[data-route-bonus-icon]')
if (!routeBonusIcon) throw new Error('Missing route bonus icon')
const routeBonusName = app.querySelector<HTMLElement>('[data-route-bonus-name]')
if (!routeBonusName) throw new Error('Missing route bonus name')
const routeBonusEffect = app.querySelector<HTMLElement>('[data-route-bonus-effect]')
if (!routeBonusEffect) throw new Error('Missing route bonus effect')
const routeBonusFeedback = app.querySelector<HTMLElement>('[data-route-bonus-feedback]')
if (!routeBonusFeedback) throw new Error('Missing route bonus feedback')
const powerUpSlot = app.querySelector<HTMLElement>('[data-power-up-slot]')
if (!powerUpSlot) throw new Error('Missing power-up inventory')
const powerUpIcon = app.querySelector<HTMLImageElement>('[data-power-up-icon]')
if (!powerUpIcon) throw new Error('Missing power-up icon')
const powerUpName = app.querySelector<HTMLElement>('[data-power-up-name]')
if (!powerUpName) throw new Error('Missing power-up name')
const powerUpDescription = app.querySelector<HTMLElement>('[data-power-up-description]')
if (!powerUpDescription) throw new Error('Missing power-up description')
const powerUpDuration = app.querySelector<HTMLElement>('[data-power-up-duration]')
if (!powerUpDuration) throw new Error('Missing power-up duration')
const activePowerUpTimersDisplay = app.querySelector<HTMLElement>('[data-active-power-up-timers]')
if (!activePowerUpTimersDisplay) throw new Error('Missing active power-up timer display')
const powerUpPickupHint = app.querySelector<HTMLElement>('[data-power-up-pickup-hint]')
if (!powerUpPickupHint) throw new Error('Missing power-up pickup hint')
const powerUpHintKey = app.querySelector<HTMLElement>('[data-power-up-hint-key]')
if (!powerUpHintKey) throw new Error('Missing power-up hint key')
const powerUpHintIcon = app.querySelector<HTMLImageElement>('[data-power-up-hint-icon]')
if (!powerUpHintIcon) throw new Error('Missing power-up hint icon')
const powerUpHintLabel = app.querySelector<HTMLElement>('[data-power-up-hint-label]')
if (!powerUpHintLabel) throw new Error('Missing power-up hint label')
const gameShell = app.querySelector<HTMLElement>('.game-shell')
if (!gameShell) throw new Error('Missing game shell')
const mainMenu = app.querySelector<HTMLElement>('[data-main-menu]')
if (!mainMenu) throw new Error('Missing main menu')
const instructionsScreen = app.querySelector<HTMLElement>('[data-instructions-screen]')
if (!instructionsScreen) throw new Error('Missing instructions screen')
const modeScreen = app.querySelector<HTMLElement>('[data-mode-screen]')
if (!modeScreen) throw new Error('Missing mode selection screen')
const openInstructionsButton = app.querySelector<HTMLButtonElement>('[data-open-instructions]')
if (!openInstructionsButton) throw new Error('Missing instructions button')
const closeInstructionsButtons = app.querySelectorAll<HTMLButtonElement>('[data-close-instructions]')
const openModeButton = app.querySelector<HTMLButtonElement>('[data-open-mode]')
if (!openModeButton) throw new Error('Missing game mode button')
const closeModeButtons = app.querySelectorAll<HTMLButtonElement>('[data-close-mode]')
const firstCloseInstructionsButton = closeInstructionsButtons[0]
if (!firstCloseInstructionsButton) throw new Error('Missing close instructions button')
const nicknameScreen = app.querySelector<HTMLElement>('[data-nickname-screen]')
if (!nicknameScreen) throw new Error('Missing nickname screen')
const resultsScreen = app.querySelector<HTMLElement>('[data-results-screen]')
if (!resultsScreen) throw new Error('Missing results screen')
const gameOverMessage = app.querySelector<HTMLElement>('[data-game-over-message]')
if (!gameOverMessage) throw new Error('Missing game over message')
const singleplayerButton = app.querySelector<HTMLButtonElement>('[data-singleplayer]')
if (!singleplayerButton) throw new Error('Missing singleplayer button')
const nicknameForm = app.querySelector<HTMLFormElement>('[data-nickname-form]')
if (!nicknameForm) throw new Error('Missing nickname form')
const nicknameInput = app.querySelector<HTMLInputElement>('#pilot-nickname')
if (!nicknameInput) throw new Error('Missing nickname input')
const nicknameError = app.querySelector<HTMLElement>('[data-nickname-error]')
if (!nicknameError) throw new Error('Missing nickname error message')
const saveResultButton = app.querySelector<HTMLButtonElement>('[data-save-result]')
if (!saveResultButton) throw new Error('Missing save result button')
const flyAgainButton = app.querySelector<HTMLButtonElement>('[data-fly-again]')
if (!flyAgainButton) throw new Error('Missing Fly again button')
const resultNickname = app.querySelector<HTMLElement>('[data-result-nickname]')
if (!resultNickname) throw new Error('Missing result nickname')
const resultTime = app.querySelector<HTMLElement>('[data-result-time]')
if (!resultTime) throw new Error('Missing result time')
const resultScore = app.querySelector<HTMLElement>('[data-result-score]')
if (!resultScore) throw new Error('Missing result score')
const leaderboardBody = app.querySelector<HTMLTableSectionElement>('[data-leaderboard-body]')
if (!leaderboardBody) throw new Error('Missing leaderboard table body')
const leaderboardStatus = app.querySelector<HTMLElement>('[data-leaderboard-status]')
if (!leaderboardStatus) throw new Error('Missing leaderboard status')
const leaderboardSource = app.querySelector<HTMLElement>('[data-leaderboard-source]')!
const resultStorage = app.querySelector<HTMLElement>('[data-result-storage]')!
const leaderboardStore = new SharedLeaderboard()
let pendingResult: { score: number; elapsedTime: number; id: string } | null = null
let leaderboardRevision = 0
let powerUpHintTimeout: number | undefined
let routeBonusFeedbackTimeout: number | undefined

const updatePowerUpInventory = (powerUp: PowerUpDefinition | null, justPickedUp: boolean): void => {
  const inventoryPowerUp = powerUp?.autoActivateOnPickup ? null : powerUp
  powerUpSlot.classList.toggle('is-ready', inventoryPowerUp !== null)
  powerUpIcon.src = inventoryPowerUp?.icon ?? '/icons/intellij-idea.svg'
  powerUpName.textContent = inventoryPowerUp?.name ?? 'Empty slot'
  powerUpDescription.textContent = inventoryPowerUp?.description ?? 'Collect a power-up to fill this slot.'
  powerUpDuration.textContent = inventoryPowerUp
    ? inventoryPowerUp.durationSeconds > 0 ? `${inventoryPowerUp.durationSeconds}s` : 'No duration'
    : '—'
  powerUpSlot.setAttribute('aria-label', inventoryPowerUp
    ? `${inventoryPowerUp.name}. ${inventoryPowerUp.description} Duration: ${powerUpDuration.textContent}.`
    : 'Power-up inventory empty')

  if (powerUpHintTimeout !== undefined) window.clearTimeout(powerUpHintTimeout)
  if (!justPickedUp || !powerUp || (!powerUp.shortcut && !powerUp.autoActivateOnPickup)) {
    powerUpPickupHint.classList.remove('is-visible')
    powerUpPickupHint.hidden = true
    powerUpHintTimeout = undefined
    return
  }

  const autoActivated = powerUp.autoActivateOnPickup === true
  powerUpHintKey.hidden = autoActivated
  powerUpHintIcon.hidden = !autoActivated
  if (autoActivated) {
    powerUpHintIcon.src = powerUp.icon
    powerUpHintLabel.textContent = 'AUTO-ACTIVATED'
  } else {
    powerUpHintKey.textContent = powerUp.shortcut!.toUpperCase()
    powerUpHintLabel.textContent = 'TO ACTIVATE'
  }
  powerUpPickupHint.hidden = false
  powerUpPickupHint.classList.remove('is-visible')
  void powerUpPickupHint.offsetWidth
  powerUpPickupHint.classList.add('is-visible')
  powerUpHintTimeout = window.setTimeout(() => {
    powerUpPickupHint.classList.remove('is-visible')
    powerUpPickupHint.hidden = true
    powerUpHintTimeout = undefined
  }, 2400)
}

const updateActivePowerUpTimers = (timers: { name: string; remainingSeconds: number }[]): void => {
  activePowerUpTimersDisplay.hidden = timers.length === 0
  activePowerUpTimersDisplay.textContent = timers
    .map(({ name, remainingSeconds }) => `${name} · ${remainingSeconds.toFixed(1)}s remaining${name === 'Autopilot' ? ' · SHIELD ACTIVE' : ''}`)
    .join('  ·  ')
}

const updateRouteBonus = (bonus: RouteBonusDefinition | null): void => {
  routeBonusHud.hidden = bonus === null
  routeBonusFeedback.textContent = ''
  routeBonusFeedback.classList.remove('is-active')
  if (routeBonusFeedbackTimeout !== undefined) window.clearTimeout(routeBonusFeedbackTimeout)
  routeBonusFeedbackTimeout = undefined
  if (!bonus) return

  routeBonusHud.style.setProperty('--route-bonus-color', `#${bonus.color.toString(16).padStart(6, '0')}`)
  routeBonusIcon.src = bonus.icon
  routeBonusIcon.alt = `${bonus.name} icon`
  routeBonusName.textContent = bonus.name
  routeBonusEffect.textContent = bonus.effect
}

const flashRouteBonusFeedback = (message: string): void => {
  routeBonusFeedback.textContent = message
  routeBonusFeedback.classList.remove('is-active')
  void routeBonusFeedback.offsetWidth
  routeBonusFeedback.classList.add('is-active')
  if (routeBonusFeedbackTimeout !== undefined) window.clearTimeout(routeBonusFeedbackTimeout)
  routeBonusFeedbackTimeout = window.setTimeout(() => {
    routeBonusFeedback.textContent = ''
    routeBonusFeedback.classList.remove('is-active')
    routeBonusFeedbackTimeout = undefined
  }, 1400)
}

const showScreen = (screen: 'menu' | 'playing' | 'nickname' | 'results' | 'preview'): void => {
  gameShell.dataset.screen = screen
  mainMenu.hidden = screen !== 'menu'
  instructionsScreen.hidden = true
  modeScreen.hidden = true
  nicknameScreen.hidden = screen !== 'nickname'
  resultsScreen.hidden = screen !== 'results'
}

const showInstructions = (): void => {
  mainMenu.hidden = true
  instructionsScreen.hidden = false
  modeScreen.hidden = true
  firstCloseInstructionsButton.focus()
}

const showModePicker = (): void => {
  mainMenu.hidden = true
  instructionsScreen.hidden = true
  modeScreen.hidden = false
  singleplayerButton.focus()
}

const returnToMainMenu = (): void => {
  showScreen('menu')
}

const handleMenuEscape = (event: KeyboardEvent): void => {
  if (event.key === 'Escape' && (!instructionsScreen.hidden || !modeScreen.hidden)) returnToMainMenu()
}

const refreshLeaderboard = async (): Promise<void> => {
  const revision = ++leaderboardRevision
  leaderboardBody.replaceChildren()
  leaderboardStatus.textContent = 'Loading saved results…'
  try {
    const { entries, shared } = await leaderboardStore.getTopEntries()
    if (revision !== leaderboardRevision) return
    leaderboardSource.textContent = shared ? 'LAN top 10' : 'Browser top 10'
    if (entries.length === 0) {
      leaderboardStatus.textContent = 'No flights recorded yet. Be the first pilot on the board.'
      return
    }

    leaderboardStatus.textContent = shared ? 'Singleplayer and Multiplayer scores saved on the host.' : 'Best scores saved in this browser.'
    entries.forEach((entry, index) => {
      const row = document.createElement('tr')
      const rankCell = document.createElement('td')
      const nicknameCell = document.createElement('td')
      const timeCell = document.createElement('td')
      const scoreCell = document.createElement('td')
      rankCell.textContent = String(index + 1).padStart(2, '0')
      nicknameCell.textContent = entry.nickname
      if ('mode' in entry) {
        const mode = document.createElement('small')
        mode.className = 'leaderboard__mode'
        mode.textContent = entry.mode === 'multiplayer' ? 'MP' : 'SP'
        mode.title = entry.mode === 'multiplayer' ? 'Multiplayer' : 'Singleplayer'
        nicknameCell.append(' ', mode)
      }
      timeCell.textContent = formatElapsedTime(entry.elapsedTime)
      scoreCell.textContent = entry.score.toLocaleString()
      row.append(rankCell, nicknameCell, timeCell, scoreCell)
      leaderboardBody.append(row)
    })
  } catch (error) {
    if (revision !== leaderboardRevision) return
    leaderboardStatus.textContent = error instanceof Error
      ? `Leaderboard unavailable: ${error.message}`
      : 'Leaderboard storage is unavailable in this browser.'
  }
}

let previousRingsPassed = 0
let indicatorTimeout: number | undefined
const createSingleplayer = () => new Game(viewport, (count, scoreAdded) => {
  ringsPassed.textContent = String(count)
  const bonus = count - previousRingsPassed
  previousRingsPassed = count
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  ringPassIndicator.classList.remove('is-active')
  ringPassIndicator.textContent = ''
  if (bonus <= 0) return

  ringPassIndicator.textContent = `+${scoreAdded.toLocaleString()}`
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
}, (reason, score, elapsedTime) => {
  gameOverMessage.textContent = reason === 'fuel'
    ? 'Fuel exhausted. The aircraft has crashed.'
    : reason === 'health'
      ? 'The aircraft was destroyed in combat.'
      : 'Flight complete.'
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
  pendingResult = { score, elapsedTime, id }
  nicknameInput.value = ''
  nicknameError.hidden = true
  showScreen('nickname')
  nicknameInput.focus()
}, updateElapsedGameTime, (speed, fuelDrainPerSecond) => {
  // Treat a world unit as roughly one meter for the arcade readout.
  speedDisplay.textContent = `≈ ${Math.round(speed * 3.6)} km/h`
  const percentPerSecond = (fuelDrainPerSecond / GAME_CONFIG.fuel.max) * 100
  fuelDrainDisplay.textContent = `${percentPerSecond.toFixed(1)}%/s`
}, updatePowerUpInventory, updateActivePowerUpTimers, updateRouteBonus, flashRouteBonusFeedback)
let game = createSingleplayer()
let hostLobby: import('./multiplayer/HostLobby.ts').HostLobby | undefined
let pageDisposed = false
const multiplayerButton = app.querySelector<HTMLButtonElement>('[data-multiplayer]')!
const openMultiplayer = async (): Promise<void> => {
  multiplayerButton.disabled = true
  try {
    const { HostLobby } = await import('./multiplayer/HostLobby.ts')
    if (pageDisposed || modeScreen.hidden) return
    game.dispose()
    gameShell.hidden = true
    hostLobby = new HostLobby(app, () => {
      hostLobby = undefined
      gameShell.hidden = false
      game = createSingleplayer()
      game.start()
      showScreen('menu')
      openModeButton.focus()
      void refreshLeaderboard()
    })
  } catch (error) {
    console.error('Unable to open multiplayer', error)
  } finally {
    multiplayerButton.disabled = false
  }
}
const startSingleplayer = (): void => {
  previousRingsPassed = 0
  game.startSingleplayer()
  showScreen('playing')
}
const submitResult = async (event: SubmitEvent): Promise<void> => {
  event.preventDefault()
  if (!pendingResult) return

  const nickname = normalizeNickname(nicknameInput.value)
  if (!nickname) {
    nicknameError.textContent = 'Enter a nickname to save your result.'
    nicknameError.hidden = false
    nicknameInput.focus()
    return
  }

  saveResultButton.disabled = true
  nicknameError.hidden = true
  try {
    const shared = await leaderboardStore.saveResult(nickname, pendingResult.elapsedTime, pendingResult.score, pendingResult.id)
    resultStorage.textContent = shared ? 'Your result is saved on the host leaderboard.' : 'Your result is saved in this browser.'
    resultNickname.textContent = nickname
    resultTime.textContent = formatElapsedTime(pendingResult.elapsedTime)
    resultScore.textContent = pendingResult.score.toLocaleString()
    showScreen('results')
  } catch (error) {
    nicknameError.textContent = error instanceof Error ? error.message : 'Unable to save the result. Please try again.'
    nicknameError.hidden = false
  } finally {
    saveResultButton.disabled = false
  }
}
const flyAgain = (): void => {
  pendingResult = null
  game.returnToMainMenu()
  showScreen('menu')
  void refreshLeaderboard()
}

openInstructionsButton.addEventListener('click', showInstructions)
closeInstructionsButtons.forEach((button) => button.addEventListener('click', returnToMainMenu))
openModeButton.addEventListener('click', showModePicker)
closeModeButtons.forEach((button) => button.addEventListener('click', returnToMainMenu))
singleplayerButton.addEventListener('click', startSingleplayer)
multiplayerButton.addEventListener('click', openMultiplayer)
nicknameForm.addEventListener('submit', submitResult)
flyAgainButton.addEventListener('click', flyAgain)
document.addEventListener('keydown', handleMenuEscape)
game.start()
const preview = new IdlePreview(
  viewport,
  gameShell.querySelector<HTMLElement>('[data-preview-status]')!,
  () => gameShell.dataset.screen === 'menu' && !gameShell.hidden && !multiplayerButton.disabled,
  () => {
    game.dispose()
    showScreen('preview')
  },
  () => {
    showScreen('menu')
    game = createSingleplayer()
    game.start()
  },
)
void refreshLeaderboard()

if (import.meta.hot) import.meta.hot.dispose(() => {
  pageDisposed = true
  preview.dispose()
  hostLobby?.dispose()
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  openInstructionsButton.removeEventListener('click', showInstructions)
  closeInstructionsButtons.forEach((button) => button.removeEventListener('click', returnToMainMenu))
  openModeButton.removeEventListener('click', showModePicker)
  closeModeButtons.forEach((button) => button.removeEventListener('click', returnToMainMenu))
  singleplayerButton.removeEventListener('click', startSingleplayer)
  multiplayerButton.removeEventListener('click', openMultiplayer)
  nicknameForm.removeEventListener('submit', submitResult)
  flyAgainButton.removeEventListener('click', flyAgain)
  document.removeEventListener('keydown', handleMenuEscape)
  game.dispose()
})
