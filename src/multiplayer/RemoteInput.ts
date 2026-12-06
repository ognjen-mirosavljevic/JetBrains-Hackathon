import { Vector2 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { PlayerInputSource, FireInputSource } from '../core/GameAdapters.ts'
import type { ControllerInput } from './protocol.ts'

export class RemoteInput implements PlayerInputSource, FireInputSource {
  readonly movement = new Vector2()
  private sequence = -1
  private activationSequence = -1
  private lastReceived = -Infinity
  private firing = false
  private activationPending = false

  accept(input: ControllerInput, now = performance.now()): void {
    if (!Number.isSafeInteger(input.sequence) || input.sequence <= this.sequence
      || !Number.isFinite(input.x) || !Number.isFinite(input.y) || typeof input.fire !== 'boolean') return
    this.sequence = input.sequence
    this.lastReceived = now
    this.movement.set(Math.max(-1, Math.min(1, input.x)), Math.max(-1, Math.min(1, input.y)))
    if (this.movement.lengthSq() > 1) this.movement.normalize()
    this.firing = input.fire
  }

  requestActivation(sequence: number): void {
    if (!Number.isSafeInteger(sequence) || sequence <= this.activationSequence) return
    this.activationSequence = sequence
    this.activationPending = true
  }

  consumePowerUpActivation(): boolean {
    const pending = this.activationPending
    this.activationPending = false
    return pending
  }

  isHeld(): boolean { return this.firing }

  expire(now = performance.now()): void {
    if (now - this.lastReceived >= GAME_CONFIG.multiplayer.inputTimeoutMs) {
      this.movement.set(0, 0)
      this.firing = false
    }
  }

  clear(sequence = this.sequence): void {
    if (sequence < this.sequence) return
    this.sequence = sequence
    this.movement.set(0, 0)
    this.firing = false
    this.activationPending = false
  }

  reset(): void {
    this.sequence = this.activationSequence = -1
    this.lastReceived = -Infinity
    this.clear()
  }
}
