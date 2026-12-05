import './style.css'
import { GAME_CONFIG } from './config/GameConfig.ts'
import { Game } from './core/Game.ts'
import { formatElapsedTime, LeaderboardStore, normalizeNickname } from './gameplay/LeaderboardStore.ts'
import type { PowerUpDefinition } from './gameplay/PowerUpInventory.ts'

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) throw new Error('Missing #app element')

app.innerHTML = `
  <main class="game-shell" data-screen="menu" aria-label="Canyon Run">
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
    <section class="screen-overlay" data-main-menu role="dialog" aria-modal="true" aria-labelledby="menu-title">
      <div class="screen-card home-card">
        <span class="screen-eyebrow">A canyon flight challenge</span>
        <h2 id="menu-title">Canyon <span>Run</span></h2>
        <p>Fly the canyon, pass through rings, and climb the leaderboard.</p>
        <button class="primary-action" type="button" data-singleplayer>Singleplayer</button>
        <section class="leaderboard" aria-labelledby="leaderboard-title">
          <div class="leaderboard__heading">
            <div><span class="screen-eyebrow">Hall of flight</span><h3 id="leaderboard-title">Top 10</h3></div>
            <span class="leaderboard__local">Local</span>
          </div>
          <p class="leaderboard__status" data-leaderboard-status role="status">Loading saved results…</p>
          <div class="leaderboard__table-wrap">
            <table>
              <thead><tr><th scope="col">#</th><th scope="col">Pilot</th><th scope="col">Time</th><th scope="col">Score</th></tr></thead>
              <tbody data-leaderboard-body></tbody>
            </table>
          </div>
        </section>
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
        <p>Your result is saved on this device.</p>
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
const leaderboardStore = new LeaderboardStore()
let pendingResult: { score: number; elapsedTime: number } | null = null
let powerUpHintTimeout: number | undefined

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

const showScreen = (screen: 'menu' | 'playing' | 'nickname' | 'results'): void => {
  gameShell.dataset.screen = screen
  mainMenu.hidden = screen !== 'menu'
  nicknameScreen.hidden = screen !== 'nickname'
  resultsScreen.hidden = screen !== 'results'
}

const refreshLeaderboard = async (): Promise<void> => {
  leaderboardBody.replaceChildren()
  leaderboardStatus.textContent = 'Loading saved results…'
  try {
    const entries = await leaderboardStore.getTopEntries(10)
    if (entries.length === 0) {
      leaderboardStatus.textContent = 'No flights recorded yet. Be the first pilot on the board.'
      return
    }

    leaderboardStatus.textContent = 'Best scores saved in this browser.'
    entries.forEach((entry, index) => {
      const row = document.createElement('tr')
      const rankCell = document.createElement('td')
      const nicknameCell = document.createElement('td')
      const timeCell = document.createElement('td')
      const scoreCell = document.createElement('td')
      rankCell.textContent = String(index + 1).padStart(2, '0')
      nicknameCell.textContent = entry.nickname
      timeCell.textContent = formatElapsedTime(entry.elapsedTime)
      scoreCell.textContent = entry.score.toLocaleString()
      row.append(rankCell, nicknameCell, timeCell, scoreCell)
      leaderboardBody.append(row)
    })
  } catch (error) {
    leaderboardStatus.textContent = error instanceof Error
      ? `Leaderboard unavailable: ${error.message}`
      : 'Leaderboard storage is unavailable in this browser.'
  }
}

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

  ringPassIndicator.textContent = `+${bonus * GAME_CONFIG.scoring.ringBonusPoints}`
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
  pendingResult = { score, elapsedTime }
  nicknameInput.value = ''
  nicknameError.hidden = true
  showScreen('nickname')
  nicknameInput.focus()
}, updateElapsedGameTime, (speed, fuelDrainPerSecond) => {
  // Treat a world unit as roughly one meter for the arcade readout.
  speedDisplay.textContent = `≈ ${Math.round(speed * 3.6)} km/h`
  const percentPerSecond = (fuelDrainPerSecond / GAME_CONFIG.fuel.max) * 100
  fuelDrainDisplay.textContent = `${percentPerSecond.toFixed(1)}%/s`
}, updatePowerUpInventory, updateActivePowerUpTimers)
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
    await leaderboardStore.saveResult(nickname, pendingResult.elapsedTime, pendingResult.score)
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

singleplayerButton.addEventListener('click', startSingleplayer)
nicknameForm.addEventListener('submit', submitResult)
flyAgainButton.addEventListener('click', flyAgain)
game.start()
void refreshLeaderboard()

if (import.meta.hot) import.meta.hot.dispose(() => {
  if (indicatorTimeout !== undefined) window.clearTimeout(indicatorTimeout)
  singleplayerButton.removeEventListener('click', startSingleplayer)
  nicknameForm.removeEventListener('submit', submitResult)
  flyAgainButton.removeEventListener('click', flyAgain)
  game.dispose()
})
