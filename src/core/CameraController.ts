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
  private initialized = false

  constructor(camera: PerspectiveCamera, path: FlightPath) {
    this.camera = camera
    this.path = path
  }

  setPath(path: FlightPath): void {
    this.path = path
    this.initialized = false
  }

  update(progress: number, deltaTime: number): void {
    this.path.sample(progress, this.cameraFrame)
    this.path.sample(progress + GAME_CONFIG.camera.lookAheadDistance, this.lookFrame)

    this.desiredPosition
      .copy(this.cameraFrame.position)
      .addScaledVector(this.cameraFrame.tangent, -GAME_CONFIG.camera.followDistance)
      .addScaledVector(this.cameraFrame.up, GAME_CONFIG.camera.height)
    this.lookTarget
      .copy(this.lookFrame.position)
      .addScaledVector(this.lookFrame.up, GAME_CONFIG.camera.lookHeight)

    if (!this.initialized) {
      this.camera.position.copy(this.desiredPosition)
      this.initialized = true
    } else {
      const alpha = 1 - Math.exp(-GAME_CONFIG.camera.positionResponsiveness * deltaTime)
      this.camera.position.lerp(this.desiredPosition, alpha)
    }
    this.camera.lookAt(this.lookTarget)
  }
}
