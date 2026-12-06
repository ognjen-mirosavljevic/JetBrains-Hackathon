import { ACESFilmicToneMapping, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'

export class Renderer {
  readonly camera: PerspectiveCamera
  readonly instance: WebGLRenderer
  private readonly container: HTMLElement

  constructor(container: HTMLElement) {
    this.container = container
    this.camera = new PerspectiveCamera(
      GAME_CONFIG.camera.fieldOfView,
      1,
      GAME_CONFIG.camera.nearPlane,
      GAME_CONFIG.camera.farPlane,
    )
    this.instance = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.instance.shadowMap.enabled = true
    this.instance.shadowMap.type = PCFSoftShadowMap
    this.instance.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.instance.outputColorSpace = SRGBColorSpace
    this.instance.toneMapping = ACESFilmicToneMapping
    this.instance.toneMappingExposure = 1.05
    this.container.append(this.instance.domElement)
    this.resize()
  }

  resize(): void {
    const width = Math.max(this.container.clientWidth, 1)
    const height = Math.max(this.container.clientHeight, 1)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.instance.setSize(width, height, false)
  }

  render(scene: Scene): void { this.instance.render(scene, this.camera) }

  dispose(): void {
    this.instance.dispose()
    this.instance.forceContextLoss()
    this.instance.domElement.remove()
  }
}
