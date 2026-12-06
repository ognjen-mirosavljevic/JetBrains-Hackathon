import { Scene } from 'three'
import { installFlightAudio } from '../audio/FlightAudio.ts'
import { CombatSystem } from '../combat/CombatSystem.ts'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { FuelSystem, applyFuelChange } from '../gameplay/FuelSystem.ts'
import { applyHealthChange } from '../gameplay/HealthSystem.ts'
import { BREAKPOINT_POWER_UP, getPowerUpDefinition, PowerUpInventory, selectEnemyPowerUpDrop, type PowerUpDefinition } from '../gameplay/PowerUpInventory.ts'
import { advanceSpeedProgressionTime, getBreakpointSpeedMultiplier, getProgressionMultiplier } from '../gameplay/Progression.ts'
import { applyRouteBonusScore, getRouteBonusDefinition, getRouteBonusFuelRestore, getRouteBonusHealthRestore, type RouteBonusDefinition } from '../gameplay/RouteBonus.ts'
import { Player } from '../player/Player.ts'
import type { GameContext } from '../shared/GameContext.ts'
import { TypedGameEventBus, type GameEventMap } from '../shared/GameEvents.ts'
import type { GameState } from '../shared/GameState.ts'
import type { GameSystem, GameSystemPhase } from '../shared/GameSystem.ts'
import { setActiveRouteBonus } from '../shared/RouteBonus.ts'
import { Environment } from '../world/Environment.ts'
import { BranchingFlightPath, type FlightPath } from '../world/FlightPath.ts'
import { CameraController } from './CameraController.ts'
import { GameLoop } from './GameLoop.ts'
import type { ExternalGameOptions, GameRenderView, PlayerInputSource } from './GameAdapters.ts'
import { InputManager } from './InputManager.ts'
import { Renderer } from './Renderer.ts'

export class Game {
  private readonly scene = new Scene()
  private readonly renderer: GameRenderView
  private readonly input: PlayerInputSource
  private readonly keyboard?: InputManager
  private readonly player = new Player()
  private readonly onRingsPassed: (count: number, scoreAdded: number) => void
  private readonly onRingAlignment: (onCourse: boolean) => void
  private readonly onCombatStatus: (score: number, health: number) => void
  private readonly onFuelStatus: (fuel: number) => void
  private readonly onGameOver: (reason: GameEventMap['game-over']['reason'], score: number, elapsedTime: number) => void
  private readonly onElapsedTime: (elapsedTime: number) => void
  private readonly onSpeed: (speed: number, fuelDrainPerSecond: number) => void
  private readonly onPowerUpInventoryChange: (powerUp: PowerUpDefinition | null, justPickedUp: boolean) => void
  private readonly onActivePowerUpTimersChange: (timers: { name: string; remainingSeconds: number }[]) => void
  private readonly onRouteBonusChange: (bonus: RouteBonusDefinition | null) => void
  private readonly onRouteBonusFeedback: (message: string) => void
  private readonly activePowerUpTimers = new Map<string, { name: string; remainingSeconds: number; displayedTenths: number }>()
  private readonly powerUpInventory = new PowerUpInventory()
  private readonly events = new TypedGameEventBus()
  private readonly systems: Record<GameSystemPhase, GameSystem[]> = {
    'before-player': [],
    gameplay: [],
    'after-gameplay': [],
  }
  private readonly state: GameState = {
    score: 0,
    ringsPassed: 0,
    health: GAME_CONFIG.combat.playerMaxHealth,
    fuel: GAME_CONFIG.fuel.max,
    speed: GAME_CONFIG.flight.forwardSpeed,
    difficulty: 'easy',
    routeBonus: null,
    elapsedTime: 0,
    remainingRoundTime: GAME_CONFIG.round.durationSeconds,
    lifecycle: 'playing',
  }
  private path: FlightPath = new BranchingFlightPath()
  private readonly environment: Environment
  private readonly combat: CombatSystem
  private readonly fuelSystem: FuelSystem
  private readonly cameraController: CameraController
  private readonly loop?: GameLoop
  private readonly context: GameContext
  private flightProgressValue = 0
  private autopilotRemaining = 0
  private autopilotImmunityRemaining = 0
  private debuggerRemaining = 0
  private debuggerBreakpointSpawnRemaining = 0
  private breakpointRemaining = 0
  private breakpointPausedThisFrame = false
  private speedProgressionElapsedTime = 0
  private previousRingAlignment: boolean | undefined
  private disposed = false

  constructor(
    container: HTMLElement,
    onRingsPassed: (count: number, scoreAdded: number) => void = () => {},
    onRingAlignment: (onCourse: boolean) => void = () => {},
    onCombatStatus: (score: number, health: number) => void = () => {},
    onFuelStatus: (fuel: number) => void = () => {},
    onGameOver: (reason: GameEventMap['game-over']['reason'], score: number, elapsedTime: number) => void = () => {},
    onElapsedTime: (elapsedTime: number) => void = () => {},
    onSpeed: (speed: number, fuelDrainPerSecond: number) => void = () => {},
    onPowerUpInventoryChange: (powerUp: PowerUpDefinition | null, justPickedUp: boolean) => void = () => {},
    onActivePowerUpTimersChange: (timers: { name: string; remainingSeconds: number }[]) => void = () => {},
    onRouteBonusChange: (bonus: RouteBonusDefinition | null) => void = () => {},
    onRouteBonusFeedback: (message: string) => void = () => {},
    external?: ExternalGameOptions,
  ) {
    this.onRingsPassed = onRingsPassed
    this.onRingAlignment = onRingAlignment
    this.onCombatStatus = onCombatStatus
    this.onFuelStatus = onFuelStatus
    this.onGameOver = onGameOver
    this.onElapsedTime = onElapsedTime
    this.onSpeed = onSpeed
    this.onPowerUpInventoryChange = onPowerUpInventoryChange
    this.onActivePowerUpTimersChange = onActivePowerUpTimersChange
    this.onRouteBonusChange = onRouteBonusChange
    this.onRouteBonusFeedback = onRouteBonusFeedback
    const localRenderer = external ? undefined : new Renderer(container)
    this.renderer = external?.renderView ?? localRenderer!
    this.keyboard = external ? undefined : new InputManager()
    this.input = external?.input ?? this.keyboard!
    this.scene.add(this.player.object)
    this.environment = new Environment(this.scene, this.path, external ? GAME_CONFIG.multiplayer.canyonRowsPerChunk : undefined)
    this.cameraController = new CameraController(this.renderer.camera, this.path)
    if (!external) this.loop = new GameLoop(this.update, GAME_CONFIG.simulation.maxDeltaTime)

    const game = this
    this.context = {
      scene: this.scene,
      camera: this.renderer.camera,
      playerWorldPosition: this.player.worldPosition,
      playerForwardDirection: this.player.forwardDirection,
      get currentFlightPath() { return game.path },
      get flightProgress() { return game.flightProgressValue },
      state: this.state,
      events: this.events,
      isPlayerDamageImmune: () => game.autopilotImmunityRemaining > 0,
      areEnemiesFrozen: () => game.breakpointRemaining > 0 || game.breakpointPausedThisFrame,
      awardScore: (amount, reason) => this.awardScore(amount, reason),
      damagePlayer: (amount, sourceId) => this.damagePlayer(amount, sourceId),
      consumeFuel: (amount) => this.consumeFuel(amount),
      restoreFuel: (amount) => this.restoreFuel(amount),
    }
    this.events.on('enemy-destroyed', ({ position, distance }) => {
      const drop = selectEnemyPowerUpDrop(Math.random(), this.debuggerRemaining > 0)
      if (drop) this.environment.spawnPowerUp(position, distance, drop.id)
    })
    this.combat = new CombatSystem(
      external
        ? { input: external.input, feedbackRoot: external.feedbackRoot, aimAtEnemies: external.aimAtEnemies }
        : localRenderer!.instance.domElement,
      this.onCombatStatus,
    )
    this.fuelSystem = new FuelSystem(
      (amount) => this.consumeFuel(amount),
      () => this.state.speed / GAME_CONFIG.flight.forwardSpeed,
      () => this.breakpointRemaining <= 0
        && !this.breakpointPausedThisFrame
        && !(this.path instanceof BranchingFlightPath && this.path.isRouteSelectionPending(this.flightProgressValue)),
    )
    this.registerSystem(this.combat)
    this.registerSystem(this.fuelSystem, 'before-player')
    if (external?.sound !== false) installFlightAudio(this.events)
  }

  start(): void {
    if (this.disposed) throw new Error('Cannot restart a disposed game')
    if (!this.loop) throw new Error('External games are driven by a session loop')
    this.keyboard?.connect()
    window.addEventListener('resize', this.handleResize)
    this.reset()
    this.state.lifecycle = 'main-menu'
    this.loop.start()
  }

  startSingleplayer(): void {
    if (this.disposed) throw new Error('Cannot start a disposed game')
    this.reset()
  }

  returnToMainMenu(): void {
    if (this.disposed) return
    this.reset()
    this.state.lifecycle = 'main-menu'
  }

  registerSystem(system: GameSystem, phase: GameSystemPhase = 'gameplay'): () => void {
    this.systems[phase].push(system)
    system.initialize?.(this.context)
    return () => {
      const index = this.systems[phase].indexOf(system)
      if (index >= 0) this.systems[phase].splice(index, 1)
      system.dispose()
    }
  }

  setFlightPath(path: FlightPath): void {
    this.path = path
    this.cameraController.setPath(path)
    this.environment.setPath(path)
  }

  reset(): void {
    this.flightProgressValue = 0
    this.autopilotRemaining = 0
    this.autopilotImmunityRemaining = 0
    this.debuggerRemaining = 0
    this.debuggerBreakpointSpawnRemaining = 0
    this.breakpointRemaining = 0
    this.breakpointPausedThisFrame = false
    this.speedProgressionElapsedTime = 0
    this.state.score = 0
    this.state.ringsPassed = 0
    this.state.health = GAME_CONFIG.combat.playerMaxHealth
    this.state.fuel = GAME_CONFIG.fuel.max
    this.state.speed = GAME_CONFIG.flight.forwardSpeed
    this.state.difficulty = 'easy'
    setActiveRouteBonus(this.state, null)
    this.state.elapsedTime = 0
    this.state.remainingRoundTime = GAME_CONFIG.round.durationSeconds
    this.state.lifecycle = 'playing'
    this.input.reset()
    this.powerUpInventory.reset()
    this.player.reset()
    if (this.path instanceof BranchingFlightPath) this.path.reset()
    Object.values(this.systems).flat().forEach((system) => system.reset())
    this.environment.reset()
    const { onCourse } = this.environment.update(this.flightProgressValue, this.player.worldPosition, 0)
    this.previousRingAlignment = undefined
    this.updateRingAlignment(onCourse)
    this.cameraController.reset()
    this.cameraController.update(this.flightProgressValue, 0, this.player.worldPosition)
    this.onRingsPassed(this.state.ringsPassed, 0)
    this.onCombatStatus(this.state.score, this.state.health)
    this.onFuelStatus(this.state.fuel)
    this.onElapsedTime(this.state.elapsedTime)
    this.onSpeed(this.state.speed, this.fuelSystem.drainPerSecond)
    this.onPowerUpInventoryChange(null, false)
    this.activePowerUpTimers.clear()
    this.onActivePowerUpTimersChange([])
    this.onRouteBonusChange(null)
  }

  dispose(): void {
    if (this.disposed) return
    if (this.loop) {
      this.loop.stop()
      window.removeEventListener('resize', this.handleResize)
    }
    this.keyboard?.dispose()
    this.input.reset()
    Object.values(this.systems).flat().forEach((system) => system.dispose())
    this.events.clear()
    this.player.dispose()
    this.environment.dispose()
    this.renderer.dispose()
    this.disposed = true
  }

  private readonly update = (deltaTime: number): void => {
    if (this.state.lifecycle !== 'playing') {
      if (this.state.lifecycle === 'game-over' || this.state.lifecycle === 'results') {
        this.player.updateCrash(deltaTime)
      }
    } else {
      this.step(deltaTime)
      if (!this.isPlaying()) this.player.updateCrash(deltaTime)
    }
    this.render()
  }

  getSnapshot(): Readonly<GameState> { return { ...this.state } }

  getStoredPowerUp(): PowerUpDefinition | null { return this.powerUpInventory.current }

  getPreviewMovement() {
    return this.environment.getPreviewMovement(
      this.flightProgressValue, this.player.worldPosition, this.state.speed, this.state.fuel,
    )
  }

  isPlaying(): boolean { return !this.disposed && this.state.lifecycle === 'playing' }

  render(): void { if (!this.disposed) this.renderer.render(this.scene) }

  step(deltaTime: number): void {
    if (!this.isPlaying() || !Number.isFinite(deltaTime) || deltaTime <= 0) return
    deltaTime = Math.min(deltaTime, GAME_CONFIG.simulation.maxDeltaTime)

    const activationShortcut = this.input.consumePowerUpActivation()
    if (activationShortcut === true) {
      const item = this.powerUpInventory.current
      if (item && !item.autoActivateOnPickup) this.activatePowerUp(item.shortcut)
    } else if (activationShortcut) this.activatePowerUp(activationShortcut)
    this.updateActivePowerUpTimers(deltaTime)
    const breakpointRemainingBeforeUpdate = this.breakpointRemaining
    this.breakpointPausedThisFrame = breakpointRemainingBeforeUpdate > 0
    this.speedProgressionElapsedTime = advanceSpeedProgressionTime(
      this.speedProgressionElapsedTime,
      deltaTime,
      breakpointRemainingBeforeUpdate,
    )
    const debuggerWasActive = this.debuggerRemaining > 0
    this.debuggerRemaining = Math.max(0, this.debuggerRemaining - deltaTime)
    this.breakpointRemaining = Math.max(0, this.breakpointRemaining - deltaTime)
    if (debuggerWasActive && this.debuggerRemaining === 0) {
      this.debuggerBreakpointSpawnRemaining = 0
      this.environment.clearPowerUps(BREAKPOINT_POWER_UP.id)
    }

    this.state.elapsedTime += deltaTime
    this.state.remainingRoundTime = Math.max(0, GAME_CONFIG.round.durationSeconds - this.state.elapsedTime)
    this.onElapsedTime(this.state.elapsedTime)
    const normalSpeed = GAME_CONFIG.flight.forwardSpeed * getProgressionMultiplier(this.speedProgressionElapsedTime)
    const breakpointFrameDuration = Math.min(deltaTime, breakpointRemainingBeforeUpdate)
    const breakpointElapsed = GAME_CONFIG.powerUps.breakpointDurationSeconds - breakpointRemainingBeforeUpdate + breakpointFrameDuration / 2
    this.state.speed = normalSpeed * (this.breakpointPausedThisFrame ? getBreakpointSpeedMultiplier(breakpointElapsed) : 1)
    this.onSpeed(this.state.speed, this.fuelSystem.drainPerSecond)
    this.flightProgressValue += this.state.speed * deltaTime
    if (this.debuggerRemaining > 0) {
      this.debuggerBreakpointSpawnRemaining -= deltaTime
      if (this.debuggerBreakpointSpawnRemaining <= 0) {
        this.environment.spawnRandomPowerUp(BREAKPOINT_POWER_UP.id, this.flightProgressValue)
        this.debuggerBreakpointSpawnRemaining = this.getDebuggerBreakpointSpawnInterval()
      }
    }

    this.systems['before-player'].forEach((system) => system.update(deltaTime))
    if (!this.isPlaying()) return

    const movement = this.autopilotRemaining > 0
      ? this.environment.getAutopilotMovement(this.flightProgressValue, this.player.worldPosition)
      : this.input.movement
    this.player.update(
      this.path,
      this.flightProgressValue,
      movement,
      deltaTime,
      this.state.speed / GAME_CONFIG.flight.forwardSpeed,
    )
    if (this.path instanceof BranchingFlightPath) {
      const selection = this.path.consumeRouteSelection()
      if (selection) {
        setActiveRouteBonus(this.state, selection.bonusId)
        this.events.emit('route-selected', {
          ...selection,
          difficulty: this.state.difficulty,
        })
        this.onRouteBonusChange(getRouteBonusDefinition(this.state.routeBonus))
      }
    }
    const { points, onCourse, collectedRings, collectedPowerUps } = this.environment.update(this.flightProgressValue, this.player.worldPosition, this.state.elapsedTime)
    this.updateRingAlignment(onCourse)
    for (const ring of collectedRings) {
      this.events.emit('ring-collected', ring)
      const restoredFuel = this.restoreFuel(getRouteBonusFuelRestore(GAME_CONFIG.fuel.ringRestore, this.state.routeBonus))
      if (restoredFuel > 0 && this.state.routeBonus === 'code-completion') {
        this.onRouteBonusFeedback(`+${restoredFuel.toFixed(1)} FUEL`)
      }
      const restoredHealth = this.restoreHealth(getRouteBonusHealthRestore(this.state.routeBonus))
      if (restoredHealth > 0 && this.state.routeBonus === 'quick-fix') {
        this.onRouteBonusFeedback(`+${restoredHealth} HP`)
      }
    }
    for (const pickup of collectedPowerUps) {
      this.events.emit('power-up-collected', pickup)
      const powerUp = getPowerUpDefinition(pickup.powerUpId)
      this.powerUpInventory.pickup(powerUp)
      if (powerUp.autoActivateOnPickup) {
        this.activatePowerUp()
        this.onPowerUpInventoryChange(powerUp, true)
      } else {
        this.onPowerUpInventoryChange(this.powerUpInventory.current, true)
      }
    }
    if (points > 0) {
      this.state.ringsPassed += points
      const scoreAdded = this.awardScore(points * GAME_CONFIG.scoring.ringBonusPoints, 'ring')
      this.onRingsPassed(this.state.ringsPassed, scoreAdded)
    }
    this.cameraController.update(this.flightProgressValue, deltaTime, this.player.worldPosition)
    this.systems.gameplay.forEach((system) => system.update(deltaTime))
    this.systems['after-gameplay'].forEach((system) => system.update(deltaTime))
    if (this.autopilotRemaining > 0) this.autopilotRemaining = Math.max(0, this.autopilotRemaining - deltaTime)
    if (this.autopilotImmunityRemaining > 0) this.autopilotImmunityRemaining = Math.max(0, this.autopilotImmunityRemaining - deltaTime)
  }

  private readonly handleResize = (): void => this.renderer.resize()

  private updateRingAlignment(onCourse: boolean): void {
    if (onCourse === this.previousRingAlignment) return
    this.previousRingAlignment = onCourse
    this.onRingAlignment(onCourse)
  }

  private activatePowerUp(shortcut?: string): void {
    const storedPowerUp = this.powerUpInventory.current
    if (!storedPowerUp || (shortcut ? storedPowerUp.shortcut !== shortcut : !storedPowerUp.autoActivateOnPickup)) return
    let activeDurationSeconds = 0
    const powerUp = this.powerUpInventory.activate({
      straightenNextRings: (count) => {
        this.environment.straightenUpcomingRings(count, this.flightProgressValue, this.player.worldPosition)
      },
      startAutopilot: (steeringDurationSeconds, immunityDurationSeconds) => {
        this.autopilotRemaining = steeringDurationSeconds
        this.autopilotImmunityRemaining = immunityDurationSeconds
        activeDurationSeconds = immunityDurationSeconds
      },
      startAutoAim: (durationSeconds) => {
        this.combat.startAutoAim(durationSeconds)
        activeDurationSeconds = durationSeconds
      },
      quickFix: (amount) => {
        this.restoreHealth(amount)
        this.restoreFuel(amount)
      },
      startDebugger: (durationSeconds) => {
        this.debuggerRemaining = durationSeconds
        this.debuggerBreakpointSpawnRemaining = 0
        activeDurationSeconds = durationSeconds
      },
      startBreakpoint: (durationSeconds) => {
        this.breakpointRemaining = durationSeconds
        activeDurationSeconds = durationSeconds
      },
    })
    if (!powerUp) return

    if (activeDurationSeconds > 0) {
      const displayedTenths = Math.ceil(activeDurationSeconds * 10)
      this.activePowerUpTimers.set(powerUp.id, {
        name: powerUp.name,
        remainingSeconds: activeDurationSeconds,
        displayedTenths,
      })
      this.publishActivePowerUpTimers()
    }

    this.events.emit('power-up-activated', { powerUpId: powerUp.id })
    this.onPowerUpInventoryChange(null, false)
  }

  private updateActivePowerUpTimers(deltaTime: number): void {
    let changed = false
    for (const [id, timer] of this.activePowerUpTimers) {
      timer.remainingSeconds = Math.max(0, timer.remainingSeconds - deltaTime)
      const displayedTenths = Math.ceil(timer.remainingSeconds * 10)
      if (timer.remainingSeconds === 0) {
        this.activePowerUpTimers.delete(id)
        changed = true
      } else if (displayedTenths !== timer.displayedTenths) {
        timer.displayedTenths = displayedTenths
        changed = true
      }
    }
    if (changed) this.publishActivePowerUpTimers()
  }

  private getDebuggerBreakpointSpawnInterval(): number {
    const { breakpointSpawnIntervalMinSeconds, breakpointSpawnIntervalMaxSeconds } = GAME_CONFIG.powerUps
    return breakpointSpawnIntervalMinSeconds
      + Math.random() * (breakpointSpawnIntervalMaxSeconds - breakpointSpawnIntervalMinSeconds)
  }

  private publishActivePowerUpTimers(): void {
    this.onActivePowerUpTimersChange(Array.from(this.activePowerUpTimers.values(), ({ name, remainingSeconds }) => ({
      name,
      remainingSeconds,
    })))
  }

  private awardScore(amount: number, reason: string): number {
    if (amount <= 0) return 0
    const awarded = applyRouteBonusScore(amount, this.state.routeBonus)
    this.state.score += awarded
    this.events.emit('score-awarded', { amount: awarded, reason })
    this.onCombatStatus(this.state.score, this.state.health)
    if (this.state.routeBonus === 'refactor') this.onRouteBonusFeedback(`2× SCORE · +${awarded} PTS`)
    return awarded
  }

  private damagePlayer(amount: number, sourceId: string): void {
    if (this.state.lifecycle !== 'playing' || this.autopilotImmunityRemaining > 0 || amount <= 0) return
    const previousHealth = this.state.health
    this.state.health = applyHealthChange(previousHealth, -amount)
    this.events.emit('player-damaged', { amount: previousHealth - this.state.health, sourceId })
    this.onCombatStatus(this.state.score, this.state.health)
    if (this.state.health !== 0) return

    this.endGame('health')
  }

  private consumeFuel(amount: number): void {
    if (this.state.lifecycle !== 'playing' || amount <= 0) return
    this.state.fuel = applyFuelChange(this.state.fuel, -amount)
    this.onFuelStatus(this.state.fuel)
    if (this.state.fuel === 0) this.endGame('fuel')
  }

  private restoreHealth(amount: number): number {
    if (this.state.lifecycle !== 'playing' || amount <= 0) return 0
    const previousHealth = this.state.health
    this.state.health = applyHealthChange(previousHealth, amount)
    const restored = this.state.health - previousHealth
    if (restored > 0) this.onCombatStatus(this.state.score, this.state.health)
    return restored
  }

  private restoreFuel(amount: number): number {
    if (this.state.lifecycle !== 'playing' || amount <= 0) return 0
    const previousFuel = this.state.fuel
    this.state.fuel = applyFuelChange(previousFuel, amount)
    const restored = this.state.fuel - previousFuel
    if (restored > 0) this.events.emit('fuel-restored', { amount: restored })
    if (restored > 0) this.onFuelStatus(this.state.fuel)
    return restored
  }

  private endGame(reason: GameEventMap['game-over']['reason']): void {
    if (this.state.lifecycle !== 'playing') return
    this.state.lifecycle = 'game-over'
    if (!this.loop) this.input.reset()
    if (this.activePowerUpTimers.size > 0) {
      this.activePowerUpTimers.clear()
      this.onActivePowerUpTimersChange([])
    }
    this.player.startCrash()
    this.events.emit('game-over', { reason })
    this.onGameOver(reason, this.state.score, this.state.elapsedTime)
  }
}
