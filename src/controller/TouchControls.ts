import { GAME_CONFIG } from '../config/GameConfig.ts'

export function joystickAxes(x: number, y: number, deadZone = GAME_CONFIG.multiplayer.joystickDeadZone) {
  const length = Math.hypot(x, y)
  if (!Number.isFinite(length) || length <= deadZone) return { x: 0, y: 0 }
  const scale = (Math.min(length, 1) - deadZone) / ((1 - deadZone) * length)
  return { x: x * scale, y: y * scale }
}

export class TouchControls {
  joystickPointer: number | null = null
  firePointer: number | null = null
  x = 0
  y = 0

  get fire(): boolean { return this.firePointer !== null }

  claimJoystick(pointer: number): boolean {
    if (this.joystickPointer !== null || this.firePointer === pointer) return false
    this.joystickPointer = pointer
    return true
  }

  aim(pointer: number, x: number, y: number): void {
    if (this.joystickPointer !== pointer) return
    Object.assign(this, joystickAxes(x, y))
  }

  claimFire(pointer: number): boolean {
    if (this.firePointer !== null || this.joystickPointer === pointer) return false
    this.firePointer = pointer
    return true
  }

  releaseJoystick(pointer: number): boolean {
    if (this.joystickPointer !== pointer) return false
    this.joystickPointer = null
    this.x = this.y = 0
    return true
  }

  releaseFire(pointer: number): boolean {
    if (this.firePointer !== pointer) return false
    this.firePointer = null
    return true
  }

  reset(): void {
    this.joystickPointer = this.firePointer = null
    this.x = this.y = 0
  }
}
