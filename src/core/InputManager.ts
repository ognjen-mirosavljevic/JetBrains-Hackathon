import { Vector2 } from 'three'

const CONTROL_KEYS = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD'])

const isEditableTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select, [role="textbox"]'))

export class InputManager {
  readonly movement = new Vector2()
  private readonly pressedKeys = new Set<string>()
  private listening = false
  private powerUpActivationRequested: string | null = null

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      if (isEditableTarget(event.target)) return
      event.preventDefault()
      if (!event.repeat) this.powerUpActivationRequested = 'Space'
      return
    }
    if (!CONTROL_KEYS.has(event.code)) return
    if (isEditableTarget(event.target)) {
      this.pressedKeys.delete(event.code)
      this.refreshMovement()
      return
    }
    event.preventDefault()
    this.pressedKeys.add(event.code)
    this.refreshMovement()
  }

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (!CONTROL_KEYS.has(event.code)) return
    if (isEditableTarget(event.target)) {
      this.pressedKeys.delete(event.code)
      this.refreshMovement()
      return
    }
    event.preventDefault()
    this.pressedKeys.delete(event.code)
    this.refreshMovement()
  }

  private readonly handleBlur = (): void => this.reset()

  connect(): void {
    if (this.listening) return
    window.addEventListener('keydown', this.handleKeyDown, { passive: false })
    window.addEventListener('keyup', this.handleKeyUp, { passive: false })
    window.addEventListener('blur', this.handleBlur)
    this.listening = true
  }

  reset(): void {
    this.pressedKeys.clear()
    this.movement.set(0, 0)
    this.powerUpActivationRequested = null
  }

  consumePowerUpActivation(): string | null {
    const requested = this.powerUpActivationRequested
    this.powerUpActivationRequested = null
    return requested
  }

  dispose(): void {
    if (!this.listening) return
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
    window.removeEventListener('blur', this.handleBlur)
    this.reset()
    this.listening = false
  }

  private refreshMovement(): void {
    const horizontal = Number(this.pressedKeys.has('KeyD')) - Number(this.pressedKeys.has('KeyA'))
    const vertical = Number(this.pressedKeys.has('KeyW')) - Number(this.pressedKeys.has('KeyS'))
    this.movement.set(horizontal, vertical)
    if (this.movement.lengthSq() > 1) this.movement.normalize()
  }
}
