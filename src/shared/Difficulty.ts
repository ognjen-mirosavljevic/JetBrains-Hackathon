export type Difficulty = 'easy' | 'medium' | 'hard'

export interface DifficultySettings {
  readonly speedMultiplier: number
  readonly enemyHealthInHits: number
  readonly ringPoints: number
  readonly enemyPoints: number
  readonly enemySpawnRateMultiplier: number
}
