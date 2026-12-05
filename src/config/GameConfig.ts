import type { Difficulty, DifficultySettings } from '../shared/Difficulty.ts'

export const GAME_CONFIG = {
  simulation: { maxDeltaTime: 0.05 },
  flight: { forwardSpeed: 34, corridorHalfWidth: 10, corridorHalfHeight: 5.5, playerBaseHeight: 2.25 },
  player: { movementSpeed: 15, movementResponsiveness: 7.5, rotationResponsiveness: 9, maxBankRadians: Math.PI * 0.22, maxPitchRadians: Math.PI * 0.1 },
  camera: { fieldOfView: 62, nearPlane: 0.1, farPlane: 900, followDistance: 13.5, height: 6.2, lookAheadDistance: 26, lookHeight: 1.8, positionResponsiveness: 8 },
  environment: { markerCount: 26, markerSpacing: 18 },
  resources: { maxHealth: 100, maxFuel: 100, fuelDrainPerSecond: 0.25, ringFuelRestore: 20 },
  round: { durationSeconds: 120 },
} as const

// Initial tuning values; adjust after playtesting without changing system logic.
export const DIFFICULTY_CONFIG: Readonly<Record<Difficulty, DifficultySettings>> = {
  easy: { speedMultiplier: 1, enemyHealthInHits: 1, ringPoints: 100, enemyPoints: 50, enemySpawnRateMultiplier: 0.75 },
  medium: { speedMultiplier: 1.15, enemyHealthInHits: 2, ringPoints: 125, enemyPoints: 80, enemySpawnRateMultiplier: 1.25 },
  hard: { speedMultiplier: 1.3, enemyHealthInHits: 3, ringPoints: 150, enemyPoints: 120, enemySpawnRateMultiplier: 1.8 },
}
