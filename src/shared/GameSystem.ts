import type { GameContext } from './GameContext.ts'

export interface GameSystem {
  initialize?(context: GameContext): void
  update(deltaTime: number): void
  reset(): void
  dispose(): void
}

export type GameSystemPhase = 'before-player' | 'gameplay' | 'after-gameplay'
