import type { PerspectiveCamera, Scene, Vector2 } from 'three'

export interface PlayerInputSource {
  readonly movement: Vector2
  consumePowerUpActivation(): string | boolean | null
  reset(): void
}

export interface FireInputSource {
  isHeld(): boolean
}

export interface GameRenderView {
  readonly camera: PerspectiveCamera
  render(scene: Scene): void
  resize(): void
  dispose(): void
}

export interface ExternalGameOptions {
  readonly input: PlayerInputSource & FireInputSource
  readonly renderView: GameRenderView
  readonly feedbackRoot?: HTMLElement
  readonly sound?: boolean
  readonly aimAtEnemies?: boolean
}
