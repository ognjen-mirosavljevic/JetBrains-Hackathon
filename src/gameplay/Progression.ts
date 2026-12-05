import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { Difficulty } from '../shared/Difficulty.ts'

export function getProgressionMultiplier(elapsedTime: number): number {
  const completedSeconds = Math.floor(Math.max(0, elapsedTime))
  return (1 + GAME_CONFIG.progression.accelerationPerSecond) ** completedSeconds
}

export function advanceSpeedProgressionTime(elapsedTime: number, deltaTime: number, breakpointRemaining: number): number {
  const frameTime = Math.max(0, deltaTime)
  const pausedTime = Math.min(frameTime, Math.max(0, breakpointRemaining))
  return elapsedTime + frameTime - pausedTime
}

export function getEnemySpawnInterval(elapsedTime: number, difficulty: Difficulty): number {
  const difficultyMultiplier = GAME_CONFIG.combat.difficulty[difficulty].enemySpawnRateMultiplier
  return GAME_CONFIG.combat.enemySpawnInterval / (difficultyMultiplier * getProgressionMultiplier(elapsedTime))
}

export function getEnemyAttackInterval(difficulty: Difficulty): number {
  const fireRate = GAME_CONFIG.combat.playerFireRate * GAME_CONFIG.combat.difficulty[difficulty].enemyFireRateMultiplier
  return 1 / fireRate
}

export function getEnemyMaxCount(elapsedTime: number): number {
  const { enemyMaxCount, enemyMaxCountIncreaseInterval, enemyMaxCountIncrease, enemyMaxCountCap } = GAME_CONFIG.combat
  const completedIntervals = Math.floor(Math.max(0, elapsedTime) / enemyMaxCountIncreaseInterval)
  return Math.min(enemyMaxCountCap, enemyMaxCount + completedIntervals * enemyMaxCountIncrease)
}

export function getBreakpointSpeedMultiplier(elapsedSeconds: number): number {
  const { breakpointDurationSeconds, breakpointDecelerationRate } = GAME_CONFIG.powerUps
  if (elapsedSeconds <= 0 || elapsedSeconds >= breakpointDurationSeconds) return 1
  return Math.exp(-breakpointDecelerationRate * elapsedSeconds)
}