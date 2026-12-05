import { PerspectiveCamera, Vector3 } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import { createFlightPathFrame, type FlightPath } from '../world/FlightPath.ts'

export class CameraController {
  private readonly camera: PerspectiveCamera
  private path: FlightPath
  private readonly cameraFrame = createFlightPathFrame()
  private readonly lookFrame = createFlightPathFrame()
  private readonly desiredPosition = new Vector3()
  private readonly lookTarget = new Vector3()
  private readonly smoothedLookTarget = new Vector3()
  private readonly playerOffset = new Vector3()
  private initialized = false

  constructor(camera: PerspectiveCamera, path: FlightPath) {
    this.camera = camera
    this.path = path
  }

  setPath(path: FlightPath): void {
    this.path = path
  }

  reset(): void { this.initialized = false }

  update(progress: number, deltaTime: number, playerPosition: Vector3): void {
    this.path.sample(progress, this.cameraFrame)
    this.path.sample(progress + GAME_CONFIG.camera.lookAheadDistance, this.lookFrame)
    const lateral = this.playerOffset.copy(playerPosition).sub(this.cameraFrame.position).dot(this.cameraFrame.right)

    this.desiredPosition
      .copy(this.cameraFrame.position)
      .addScaledVector(this.cameraFrame.tangent, -GAME_CONFIG.camera.followDistance)
      .addScaledVector(this.cameraFrame.up, GAME_CONFIG.camera.height)
      .addScaledVector(this.cameraFrame.right, lateral * 0.38)
    this.lookTarget
      .copy(this.lookFrame.position)
      .addScaledVector(this.lookFrame.up, GAME_CONFIG.camera.lookHeight)
      .addScaledVector(this.lookFrame.right, lateral * 0.38)

    if (!this.initialized) {
      this.camera.position.copy(this.desiredPosition)
      this.smoothedLookTarget.copy(this.lookTarget)
      this.initialized = true
    } else {
      const alpha = 1 - Math.exp(-GAME_CONFIG.camera.positionResponsiveness * deltaTime)
      this.camera.position.lerp(this.desiredPosition, alpha)
      this.smoothedLookTarget.lerp(this.lookTarget, alpha)
    }
    this.camera.lookAt(this.smoothedLookTarget)
  }
}
