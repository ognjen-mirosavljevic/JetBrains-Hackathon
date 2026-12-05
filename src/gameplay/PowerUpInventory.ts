import { GAME_CONFIG } from '../config/GameConfig.ts'

export type PowerUpId = 'ring-refactor' | 'autopilot' | 'auto-aim' | 'quick-fix'

export interface PowerUpActivationContext {
  straightenNextRings(count: number): void
  startAutopilot(steeringDurationSeconds: number, immunityDurationSeconds: number): void
  startAutoAim(durationSeconds: number): void
  quickFix(amount: number): void
}

export interface PowerUpDefinition {
  readonly id: PowerUpId
  readonly name: string
  readonly icon: string
  readonly description: string
  readonly durationSeconds: number
  readonly shortcut?: string
  activate(context: PowerUpActivationContext): void
}

export const RING_REFACTOR_POWER_UP: PowerUpDefinition = {
  id: 'ring-refactor',
  name: 'Ring Refactor',
  icon: '/icons/intellij-idea.svg',
  description: 'Aligns the next four rings with your aircraft.',
  durationSeconds: 0,
  shortcut: 'Space',
  activate: (context) => context.straightenNextRings(4),
}

export const AUTOPILOT_POWER_UP: PowerUpDefinition = {
  id: 'autopilot',
  name: 'Autopilot',
  icon: '/icons/pycharm.svg',
  description: `Steers through rings automatically for ${GAME_CONFIG.powerUps.autopilotSteeringSeconds}s.`,
  durationSeconds: GAME_CONFIG.powerUps.autopilotDurationSeconds,
  shortcut: 'Space',
  activate: (context) => context.startAutopilot(
    GAME_CONFIG.powerUps.autopilotSteeringSeconds,
    GAME_CONFIG.powerUps.autopilotDurationSeconds,
  ),
}

export const AUTO_AIM_POWER_UP: PowerUpDefinition = {
  id: 'auto-aim',
  name: 'Auto Aim',
  icon: '/icons/junie.svg',
  description: `Automatically fires projectiles at enemies for ${GAME_CONFIG.powerUps.autoAimDurationSeconds}s.`,
  durationSeconds: GAME_CONFIG.powerUps.autoAimDurationSeconds,
  shortcut: 'Space',
  activate: (context) => context.startAutoAim(GAME_CONFIG.powerUps.autoAimDurationSeconds),
}

export const QUICK_FIX_POWER_UP: PowerUpDefinition = {
  id: 'quick-fix',
  name: 'Quick Fix',
  icon: '/icons/quick-fix.svg',
  description: `Restores ${GAME_CONFIG.powerUps.quickFixRestoreAmount} HP and ${GAME_CONFIG.powerUps.quickFixRestoreAmount} fuel.`,
  durationSeconds: 0,
  shortcut: 'Space',
  activate: (context) => context.quickFix(GAME_CONFIG.powerUps.quickFixRestoreAmount),
}

export const POWER_UPS: readonly PowerUpDefinition[] = [RING_REFACTOR_POWER_UP, AUTOPILOT_POWER_UP, AUTO_AIM_POWER_UP, QUICK_FIX_POWER_UP]

export function selectPowerUpDrop(randomValue = Math.random()): PowerUpDefinition {
  const index = Math.min(POWER_UPS.length - 1, Math.floor(Math.max(0, randomValue) * POWER_UPS.length))
  return POWER_UPS[index]!
}

export function getPowerUpDefinition(id: string): PowerUpDefinition {
  return POWER_UPS.find((powerUp) => powerUp.id === id) ?? RING_REFACTOR_POWER_UP
}

export class PowerUpInventory {
  private storedPowerUp: PowerUpDefinition | null = null

  get current(): PowerUpDefinition | null {
    return this.storedPowerUp
  }

  pickup(powerUp: PowerUpDefinition): PowerUpDefinition | null {
    const replaced = this.storedPowerUp
    this.storedPowerUp = powerUp
    return replaced
  }

  activate(context: PowerUpActivationContext): PowerUpDefinition | null {
    const powerUp = this.storedPowerUp
    if (!powerUp) return null

    powerUp.activate(context)
    this.storedPowerUp = null
    return powerUp
  }

  reset(): void {
    this.storedPowerUp = null
  }
}
