import { ACESFilmicToneMapping, PerspectiveCamera, SRGBColorSpace, WebGLRenderer } from 'three'
import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { GameRenderView } from '../core/GameAdapters.ts'

export type PlayerSlot = typeof GAME_CONFIG.multiplayer.slots[number]

export function viewportForSlot(slot: PlayerSlot, width: number, height: number) {
  const left = Math.floor(width / 2)
  const bottom = Math.floor(height / 2)
  const rightSide = slot % 2 === 0
  const topSide = slot <= 2
  return {
    x: rightSide ? left : 0,
    y: topSide ? bottom : 0,
    width: rightSide ? width - left : left,
    height: topSide ? height - bottom : bottom,
  }
}

export class SplitScreenRenderer {
  private readonly renderer: WebGLRenderer
  private readonly container: HTMLElement
  private readonly views = new Map<PlayerSlot, GameRenderView>()
  private width = 2
  private height = 2

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = new WebGLRenderer({ powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(GAME_CONFIG.multiplayer.pixelRatio)
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    container.append(this.renderer.domElement)
    this.resize()
  }

  createView(slot: PlayerSlot): GameRenderView {
    if (this.views.has(slot)) throw new Error(`Viewport ${slot} already exists`)
    const camera = new PerspectiveCamera(
      GAME_CONFIG.camera.fieldOfView, 1, GAME_CONFIG.camera.nearPlane, GAME_CONFIG.camera.farPlane,
    )
    const view: GameRenderView = {
      camera,
      resize: () => {
        const rect = viewportForSlot(slot, this.width, this.height)
        camera.aspect = rect.width / rect.height
        camera.updateProjectionMatrix()
      },
      render: (scene) => {
        if (this.views.get(slot) !== view) return
        const { x, y, width, height } = viewportForSlot(slot, this.width, this.height)
        this.renderer.setViewport(x, y, width, height)
        this.renderer.setScissor(x, y, width, height)
        this.renderer.setScissorTest(true)
        try {
          this.renderer.render(scene, camera)
        } finally {
          this.renderer.setScissorTest(false)
          this.renderer.setViewport(0, 0, this.width, this.height)
          this.renderer.setScissor(0, 0, this.width, this.height)
        }
      },
      dispose: () => { if (this.views.get(slot) === view) this.views.delete(slot) },
    }
    this.views.set(slot, view)
    view.resize()
    return view
  }

  resize(): void {
    this.width = Math.max(2, this.container.clientWidth)
    this.height = Math.max(2, this.container.clientHeight)
    this.renderer.setSize(this.width, this.height, false)
    this.views.forEach((view) => view.resize())
  }

  dispose(): void {
    this.views.clear()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
