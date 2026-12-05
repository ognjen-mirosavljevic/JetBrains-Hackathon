import type { Difficulty } from './Difficulty.ts'

export type GameLifecycleState = 'main-menu' | 'nickname-entry' | 'playing' | 'paused' | 'game-over' | 'results'

export interface GameState {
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
