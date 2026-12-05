import type { PerspectiveCamera, Scene, Vector3 } from 'three'
import type { FlightPath } from '../world/FlightPath.ts'
import type { GameEventBus } from './GameEvents.ts'
import type { GameState } from './GameState.ts'

export interface GameContext {
  readonly scene: Scene
  readonly camera: PerspectiveCamera
  readonly playerWorldPosition: Vector3
  readonly playerForwardDirection: Vector3
  readonly currentFlightPath: FlightPath
  readonly flightProgress: number
  readonly state: Readonly<GameState>
  readonly events: GameEventBus
  isPlayerDamageImmune(): boolean
  areEnemiesFrozen(): boolean
  awardScore(amount: number, reason: string): void
  damagePlayer(amount: number, sourceId: string): void
  consumeFuel(amount: number): void
  restoreFuel(amount: number): number
}
