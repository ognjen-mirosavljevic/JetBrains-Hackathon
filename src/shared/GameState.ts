import type { Difficulty } from './Difficulty.ts'
import type { RouteBonusState } from './RouteBonus.ts'

export type GameLifecycleState = 'main-menu' | 'nickname-entry' | 'playing' | 'paused' | 'game-over' | 'results'

export interface GameState extends RouteBonusState {
  score: number
  ringsPassed: number
  health: number
  fuel: number
  speed: number
  difficulty: Difficulty
  elapsedTime: number
  remainingRoundTime: number
  lifecycle: GameLifecycleState
}
