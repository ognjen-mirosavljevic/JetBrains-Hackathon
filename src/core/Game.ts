import { Color, FogExp2, Scene } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { Player } from '../player/Player.ts'
import type { GameContext } from '../shared/GameContext.ts'
import { TypedGameEventBus } from '../shared/GameEvents.ts'
import type { GameState } from '../shared/GameState.ts'
import type { GameSystem, GameSystemPhase } from '../shared/GameSystem.ts'
import { Environment } from '../world/Environment.ts'
import { StraightFlightPath, TransitionFlightPath, type FlightPath } from '../world/FlightPath.ts'
import { CameraController } from './CameraController.ts'
import { GameLoop } from './GameLoop.ts'
import { InputManager } from './InputManager.ts'
import { Renderer } from './Renderer.ts'

export class Game {
  private readonly scene = new Scene()
  private readonly renderer: Renderer
  private readonly input = new InputManager()
  private readonly player = new Player()
  private readonly onRingsPassed: (count: number) => void
  private readonly events = new TypedGameEventBus()
  private readonly systems: Record<GameSystemPhase, GameSystem[]> = {
    'before-player': [],
    gameplay: [],
    'after-gameplay': [],
  }
  private readonly state: GameState = {
    score: 0,
    ringsPassed: 0,
    health: 100,
    fuel: 100,
    speed: GAME_CONFIG.flight.forwardSpeed,
    difficulty: 'easy',
    elapsedTime: 0,
    remainingRoundTime: GAME_CONFIG.round.durationSeconds,
    lifecycle: 'playing',
  }
  private path: FlightPath = new StraightFlightPath()
  private readonly environment: Environment
  private readonly cameraController: CameraController
  private readonly loop: GameLoop
  private readonly context: GameContext
  private flightProgressValue = 0
  private disposed = false

  constructor(container: HTMLElement, onRingsPassed: (count: number) => void = () => {}) {
    this.onRingsPassed = onRingsPassed
    this.scene.background = new Color(0x061225)
    this.scene.fog = new FogExp2(0x061225, 0.012)
    this.renderer = new Renderer(container)
    this.scene.add(this.player.object)
    this.environment = new Environment(this.scene, this.path)
    this.cameraController = new CameraController(this.renderer.camera, this.path)
    this.loop = new GameLoop(this.update, GAME_CONFIG.simulation.maxDeltaTime)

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
    }
  }

  start(): void {
    if (this.disposed) throw new Error('Cannot restart a disposed game')
    this.input.connect()
    window.addEventListener('resize', this.handleResize)
    this.reset()
    this.loop.start()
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
    if (path === this.path || path.id === this.path.id) return

    const transitionPath = new TransitionFlightPath(
      this.path,
      path,
      this.flightProgressValue,
      GAME_CONFIG.environment.routeTransitionDistance,
    )
    this.path = transitionPath
    this.cameraController.setPath(transitionPath)
    this.environment.setPath(transitionPath)
  }

  reset(): void {
    this.flightProgressValue = 0
    this.state.score = 0
    this.state.ringsPassed = 0
    this.state.health = 100
    this.state.fuel = 100
    this.state.speed = GAME_CONFIG.flight.forwardSpeed
    this.state.difficulty = 'easy'
    this.state.elapsedTime = 0
    this.state.remainingRoundTime = GAME_CONFIG.round.durationSeconds
    this.state.lifecycle = 'playing'
    this.input.reset()
    this.player.reset()
    Object.values(this.systems).flat().forEach((system) => system.reset())
    this.environment.reset()
    this.environment.update(this.flightProgressValue, this.player.worldPosition)
    this.cameraController.update(this.flightProgressValue, GAME_CONFIG.simulation.maxDeltaTime)
    this.onRingsPassed(this.state.ringsPassed)
  }

  dispose(): void {
    if (this.disposed) return
    this.loop.stop()
    window.removeEventListener('resize', this.handleResize)
    this.input.dispose()
    Object.values(this.systems).flat().forEach((system) => system.dispose())
    this.events.clear()
    this.player.dispose()
    this.environment.dispose()
    this.renderer.dispose()
    this.disposed = true
  }

  private readonly update = (deltaTime: number): void => {
    if (this.state.lifecycle !== 'playing') {
      this.renderer.render(this.scene)
      return
    }

    this.state.elapsedTime += deltaTime
    this.state.remainingRoundTime = Math.max(0, GAME_CONFIG.round.durationSeconds - this.state.elapsedTime)
    this.flightProgressValue += this.state.speed * deltaTime

    this.systems['before-player'].forEach((system) => system.update(deltaTime))
    this.player.update(this.path, this.flightProgressValue, this.input.movement, deltaTime)
    const ringsPassed = this.environment.update(this.flightProgressValue, this.player.worldPosition, this.state.elapsedTime)
    if (ringsPassed > 0) {
      this.state.ringsPassed += ringsPassed
      this.onRingsPassed(this.state.ringsPassed)
    }
    this.cameraController.update(this.flightProgressValue, deltaTime)
    this.systems.gameplay.forEach((system) => system.update(deltaTime))
    this.systems['after-gameplay'].forEach((system) => system.update(deltaTime))
    this.renderer.render(this.scene)
  }

  private readonly handleResize = (): void => this.renderer.resize()
}
