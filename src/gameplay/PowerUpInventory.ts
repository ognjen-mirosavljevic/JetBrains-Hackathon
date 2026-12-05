import { GAME_CONFIG } from '../config/GameConfig.ts'

export type PowerUpId = 'ring-refactor' | 'autopilot' | 'auto-aim' | 'quick-fix' | 'debugger' | 'breakpoint'

export interface PowerUpActivationContext {
  straightenNextRings(count: number): void
  startAutopilot(steeringDurationSeconds: number, immunityDurationSeconds: number): void
  startAutoAim(durationSeconds: number): void
  quickFix(amount: number): void
  startDebugger(durationSeconds: number): void
  startBreakpoint(durationSeconds: number): void
}

export interface PowerUpDefinition {
  readonly id: PowerUpId
  readonly name: string
  readonly icon: string
  readonly description: string
  readonly durationSeconds: number
  readonly shortcut?: string
  readonly autoActivateOnPickup?: boolean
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
  name: 'Air Pilot',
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

export const DEBUGGER_POWER_UP: PowerUpDefinition = {
  id: 'debugger',
  name: 'Debugger',
  icon: '/icons/debugger.svg',
  description: `Spawns random automatic Breakpoints and suppresses enemy power-up drops for ${GAME_CONFIG.powerUps.debuggerDurationSeconds}s.`,
  durationSeconds: GAME_CONFIG.powerUps.debuggerDurationSeconds,
  shortcut: 'Space',
  activate: (context) => context.startDebugger(GAME_CONFIG.powerUps.debuggerDurationSeconds),
}

export const BREAKPOINT_POWER_UP: PowerUpDefinition = {
  id: 'breakpoint',
  name: 'Breakpoint',
  icon: '/icons/breakpoint.svg',
  description: `Slows flight and freezes enemies for ${GAME_CONFIG.powerUps.breakpointDurationSeconds}s.`,
  durationSeconds: GAME_CONFIG.powerUps.breakpointDurationSeconds,
  autoActivateOnPickup: true,
  activate: (context) => context.startBreakpoint(GAME_CONFIG.powerUps.breakpointDurationSeconds),
}

export const POWER_UPS: readonly PowerUpDefinition[] = [
  RING_REFACTOR_POWER_UP,
  AUTOPILOT_POWER_UP,
  AUTO_AIM_POWER_UP,
  QUICK_FIX_POWER_UP,
  DEBUGGER_POWER_UP,
]
const ALL_POWER_UPS: readonly PowerUpDefinition[] = [...POWER_UPS, BREAKPOINT_POWER_UP]
const NON_DEBUGGER_POWER_UPS = POWER_UPS.filter((powerUp) => powerUp.id !== DEBUGGER_POWER_UP.id)

export function selectPowerUpDrop(randomValue = Math.random()): PowerUpDefinition {
  const probability = GAME_CONFIG.powerUps.debuggerDropProbability
  if (probability >= 1 || randomValue < probability) return DEBUGGER_POWER_UP

  const remainingRandomValue = Math.max(0, (randomValue - probability) / (1 - probability))
  const index = Math.min(NON_DEBUGGER_POWER_UPS.length - 1, Math.floor(remainingRandomValue * NON_DEBUGGER_POWER_UPS.length))
  return NON_DEBUGGER_POWER_UPS[index]!
}

export function selectEnemyPowerUpDrop(randomValue = Math.random(), debuggerActive = false): PowerUpDefinition | null {
  return debuggerActive ? null : selectPowerUpDrop(randomValue)
}

export function getPowerUpDefinition(id: string): PowerUpDefinition {
  return ALL_POWER_UPS.find((powerUp) => powerUp.id === id) ?? RING_REFACTOR_POWER_UP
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
